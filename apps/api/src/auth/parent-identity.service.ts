import { NotFoundError } from '@/errors';
import type { ParentRepository } from '@/repositories/parent.repository';
import type { ParentActor } from '@/types/auth';
import type { Parent } from '@/types/parent';

import type { VerifiedParentToken } from './supabase-jwt.verifier';

/**
 * The family a verified token belongs to (P2H-12).
 *
 * A parent row is created on the first authenticated call rather than by a webhook from
 * Supabase. Sign-up and first use are the same moment for a parent, and a webhook we have not
 * received yet would show them an empty child list they cannot fix — the ticket names this as
 * an edge case and this is the answer to it.
 *
 * The Supabase subject is the key, never the email. An address can be changed in the auth
 * provider, and a family whose account survived that change must not become a second family.
 */
export type ParentIdentityService = Readonly<{
  resolve(token: VerifiedParentToken): Promise<ParentActor>;
}>;

/** Shown until a parent sets their own; never spoken to a child. */
const PLACEHOLDER_NAME = 'Parent';

export function createParentIdentityService(deps: {
  parents: Pick<ParentRepository, 'findBySupabaseUserId' | 'insertIfAbsent'>;
}): ParentIdentityService {
  return {
    resolve: async (token) => {
      const parent =
        (await deps.parents.findBySupabaseUserId(token.supabaseUserId)) ??
        (await firstSignIn(deps, token));
      return { id: parent.id, supabaseUserId: token.supabaseUserId, email: parent.email };
    },
  };
}

/**
 * An app opening several screens sends a new parent's first requests together. Each finds no
 * row and tries to make one; the losers used to get a 409 from the unique index. Now they read
 * back the row the winner wrote — a new statement, so it sees the winner's commit.
 */
async function firstSignIn(
  deps: Parameters<typeof createParentIdentityService>[0],
  token: VerifiedParentToken,
): Promise<Parent> {
  const created = await deps.parents.insertIfAbsent({
    email: token.email,
    supabaseUserId: token.supabaseUserId,
    displayName: PLACEHOLDER_NAME,
  });
  if (created !== null) return created;
  const existing = await deps.parents.findBySupabaseUserId(token.supabaseUserId);
  // Only if the family was erased in the instant between the two statements.
  if (existing === null) throw new NotFoundError('parent disappeared during first sign-in');
  return existing;
}
