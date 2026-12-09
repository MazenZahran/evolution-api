/** A failed/corrupt read must never be interpreted as a new WhatsApp account. */
export async function readCredentialRecord(load: () => Promise<{ creds: string } | null>): Promise<any> {
  try {
    const record = await load();
    if (record === null) return null;
    const value = JSON.parse(record.creds);
    const decoded = typeof value === 'string' ? JSON.parse(value) : value;
    if (decoded === null || typeof decoded !== 'object' || Array.isArray(decoded)) {
      throw new Error('Invalid credentials');
    }
    return value;
  } catch {
    throw new Error('Failed to load WhatsApp credentials');
  }
}
