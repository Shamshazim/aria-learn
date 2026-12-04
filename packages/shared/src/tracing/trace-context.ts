/**
 * W3C Trace Context (X-04): the `traceparent` header that lets one voice turn be one trace
 * across the browser, the API and the voice worker. Version `00` only; anything else is treated
 * as absent, and a fresh trace starts — a malformed header never fails a request.
 *
 *   traceparent: 00-<32 hex trace id>-<16 hex parent span id>-<2 hex flags>
 */
export type TraceContext = Readonly<{ traceId: string; spanId: string; sampled: boolean }>;

export const TRACEPARENT_HEADER = 'traceparent';

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/u;
const ALL_ZERO = /^0+$/u;

export function parseTraceparent(value: string | null | undefined): TraceContext | null {
  const match = TRACEPARENT.exec(value?.trim().toLowerCase() ?? '');
  if (match === null) return null;
  const [, traceId = '', spanId = '', flags = '00'] = match;
  // The spec makes all-zero ids invalid: they mean "no trace", not a trace.
  if (ALL_ZERO.test(traceId) || ALL_ZERO.test(spanId)) return null;
  return { traceId, spanId, sampled: (Number.parseInt(flags, 16) & 1) === 1 };
}

export function formatTraceparent(context: TraceContext): string {
  return `00-${context.traceId}-${context.spanId}-${context.sampled ? '01' : '00'}`;
}

type RandomSource = Readonly<{ getRandomValues(array: Uint8Array): unknown }>;

/**
 * The platform's crypto, in both the browser and Node 19+. `packages/shared` is built without
 * either environment's types, so it is reached for here, once, and typed by what is used.
 */
function platformRandom(): RandomSource {
  const candidate: unknown = Reflect.get(globalThis, 'crypto');
  if (!isRandomSource(candidate)) throw new Error('no crypto.getRandomValues on this platform');
  return candidate;
}

function isRandomSource(value: unknown): value is RandomSource {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'getRandomValues') === 'function'
  );
}

/** Random lowercase hex. */
export function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  platformRandom().getRandomValues(buffer);
  return [...buffer].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const newTraceId = (): string => randomHex(16);
export const newSpanId = (): string => randomHex(8);
