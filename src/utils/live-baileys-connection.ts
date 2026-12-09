import type { wa } from '@api/types/wa.types';

/** An old connection event cannot prove that the underlying transport is still open. */
export function liveBaileysConnection(
  reported: wa.StateConnection,
  socketIsOpen: boolean | undefined,
): wa.StateConnection {
  if (reported.state === 'open' && socketIsOpen !== true) {
    return { ...reported, state: 'close', statusReason: 428 };
  }
  return { ...reported };
}
