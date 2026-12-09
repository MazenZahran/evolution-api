import type { AuthenticationCreds, ConnectionState } from 'baileys';

/** Phone-number pairing can set me before approval; an account signature is required too. */
export function hasPairedCredentials(creds?: Partial<AuthenticationCreds>): boolean {
  return Boolean(creds?.me?.id && creds.account?.accountSignature?.length);
}

/** A post-pairing restart must not reload credentials before their write completes. */
export async function processBaileysAuthEvents(
  events: { 'creds.update'?: unknown; 'connection.update'?: Partial<ConnectionState> },
  saveCredentials: () => void | Promise<void>,
  updateConnection: (update: Partial<ConnectionState>) => void | Promise<void>,
): Promise<void> {
  if (events['creds.update']) {
    await saveCredentials();
  }
  if (events['connection.update']) {
    await updateConnection(events['connection.update']);
  }
}
