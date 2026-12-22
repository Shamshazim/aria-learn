import { createHash } from 'node:crypto';

import { RUNG_1_PASSAGES } from './rung-1.data';
import { RUNG_2A_PASSAGES } from './rung-2a.data';
import { RUNG_2B_PASSAGES } from './rung-2b.data';
import { RUNG_3A_PASSAGES } from './rung-3a.data';
import { RUNG_3B_PASSAGES } from './rung-3b.data';
import { RUNG_4_PASSAGES } from './rung-4.data';

import type { BankPassage } from './bank.types';

export type { BankPassage } from './bank.types';

/**
 * P4-03: the reviewed seed bank, so a child never waits on a model to read (`master-plan.md`
 * §4.5). Five passages per pattern for rungs 1–4. Every one is human reviewed before merge
 * and passes the decodable filter against its own declared pattern set.
 */
export const PASSAGE_BANK: readonly BankPassage[] = [
  ...RUNG_1_PASSAGES,
  ...RUNG_2A_PASSAGES,
  ...RUNG_2B_PASSAGES,
  ...RUNG_3A_PASSAGES,
  ...RUNG_3B_PASSAGES,
  ...RUNG_4_PASSAGES,
];

/**
 * The `content_item` id a bank passage is stored under. Derived from its bank id, so a reseed
 * keeps the same row and an oral reading (P4-04) still points at the passage it was of.
 */
export function bankContentId(passageId: string): string {
  const hex = createHash('sha256').update(`aria:passage-bank:${passageId}`).digest('hex');
  const variant = ((parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
