import { failed, failedMany, passed } from '@/quality/checks/check-result';
import { checkDecodable, type DecodableOffence } from '@/quality/decodable';
import type { GateCheckResult, GateInput } from '@/quality/gate.types';

/**
 * P4-02: the fifth deterministic check. `master-plan.md` §11 sets the bar at 100%: no passage
 * reaches a child to read aloud with a word outside their taught patterns.
 *
 * It fails closed. Text meant for reading aloud must come as `decodable`, carrying the child's
 * taught set; the same text arriving as any other kind has had no decodable verdict, and a
 * missing verdict is a refusal, never a pass.
 */
export function checkDecodableText(input: GateInput): GateCheckResult {
  if (input.kind !== 'decodable') {
    return input.purpose === 'read_aloud'
      ? failed(
          'decodable',
          'decodable_verdict_missing',
          'Text for reading aloud must be checked against the child’s taught patterns.',
        )
      : passed('decodable');
  }
  const verdict = checkDecodable({ text: input.childText, taught: input.taught });
  return verdict.ok
    ? passed('decodable')
    : failedMany('decodable', verdict.offending.map(reasonFor));
}

function reasonFor(offence: DecodableOffence) {
  return {
    code: 'not_decodable',
    message: `"${offence.word}" needs ${offence.requiredPattern} (word ${offence.positions.map((at) => String(at + 1)).join(', ')})`,
  };
}
