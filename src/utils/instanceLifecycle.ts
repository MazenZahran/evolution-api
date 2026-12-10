const TERMINAL_DISCONNECT_CODES = new Set([401, 402, 403, 406]);

export type ConnectingSinceEvent = {
  state?: string;
  paired: boolean;
  statusReason?: number | null;
  hasQr?: boolean;
  now?: string;
};

export function nextConnectingSince(current: string | null, event: ConnectingSinceEvent): string | null {
  if (event.hasQr && !event.paired) {
    return null;
  }

  if (event.state === 'open') {
    return null;
  }

  if (event.state === 'connecting') {
    if (!event.paired) {
      return null;
    }
    return current ?? event.now ?? new Date().toISOString();
  }

  if (event.state === 'close') {
    if (event.statusReason === 515 && event.paired) {
      return current ?? event.now ?? new Date().toISOString();
    }
    if (!event.paired || (event.statusReason != null && TERMINAL_DISCONNECT_CODES.has(event.statusReason))) {
      return null;
    }
    return current;
  }

  return current;
}

export function isClosedSocketLogoutError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : String(error ?? '');
  const normalized = message.toLowerCase();
  return (
    normalized.includes('connection closed') ||
    normalized.includes('websocket is not open') ||
    normalized.includes('socket closed')
  );
}
