/**
 * `not_now` (X-02): the API is fine and said this family cannot start a session now. The child
 * is told so calmly — never why, never a price — and nothing retries, because nothing will
 * change until a grown-up does something.
 */
export type ConnectionStatus = 'online' | 'degraded' | 'offline' | 'not_now';

export type ConnectionState = Readonly<{ status: ConnectionStatus }>;
export type ConnectionAction =
  | Readonly<{ kind: 'PROVIDER_FAILED' }>
  | Readonly<{ kind: 'CONTENT_EXHAUSTED' }>
  | Readonly<{ kind: 'NOT_NOW' }>
  | Readonly<{ kind: 'CONNECTION_RESTORED' }>;

export const ONLINE: ConnectionState = { status: 'online' };

export function reduceConnection(
  state: ConnectionState,
  action: ConnectionAction,
): ConnectionState {
  if (action.kind === 'PROVIDER_FAILED') {
    return state.status === 'offline' ? state : { status: 'degraded' };
  }
  if (action.kind === 'CONTENT_EXHAUSTED') return { status: 'offline' };
  if (action.kind === 'NOT_NOW') return { status: 'not_now' };
  return ONLINE;
}
