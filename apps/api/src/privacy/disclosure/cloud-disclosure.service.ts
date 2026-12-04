import { ConflictError, DisclosureRequiredError } from '@/errors';
import type { Clock } from '@/lib/clock';
import type { CloudDisclosure } from '@/privacy/disclosure/cloud-disclosure';
import type { CloudDisclosureRepository } from '@/repositories/cloud-disclosure.repository';

/**
 * Whether a parent has accepted *this* cloud disclosure (X-02). Accepting an older wording does
 * not count: when the vendors or the sentences change, the parent is asked again.
 */
export type CloudDisclosureService = Readonly<{
  statusFor(
    parentId: string,
  ): Promise<Readonly<{ disclosure: CloudDisclosure; accepted: boolean }>>;
  /** Refuses a version other than the current one: the parent must have been shown this one. */
  accept(parentId: string, version: string): Promise<void>;
  /** Called before a child row is written. */
  requireAccepted(parentId: string): Promise<void>;
}>;

export function createCloudDisclosureService(deps: {
  disclosure: CloudDisclosure;
  repository: CloudDisclosureRepository;
  clock: Clock;
}): CloudDisclosureService {
  const accepted = async (parentId: string) =>
    (await deps.repository.acceptedVersion(parentId)) === deps.disclosure.version;
  return {
    statusFor: async (parentId) => ({
      disclosure: deps.disclosure,
      accepted: await accepted(parentId),
    }),
    accept: async (parentId, version) => {
      if (version !== deps.disclosure.version) {
        throw new ConflictError(
          `disclosure ${version} accepted, current is ${deps.disclosure.version}`,
        );
      }
      await deps.repository.accept(parentId, version, deps.clock.now());
    },
    requireAccepted: async (parentId) => {
      if (!(await accepted(parentId))) {
        throw new DisclosureRequiredError(
          `parent ${parentId} has not accepted the current disclosure`,
        );
      }
    },
  };
}
