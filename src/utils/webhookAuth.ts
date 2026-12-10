const SENSITIVE_QUERY_KEYS = new Set(['token', 'secret', 'key', 'apikey', 'api_key', 'access_token', 'auth']);

export function buildGlobalWebhookHeaders(authToken?: string | null): Record<string, string> | undefined {
  const token = typeof authToken === 'string' ? authToken.trim() : '';
  if (!token) {
    return undefined;
  }

  return { 'X-Evolution-Token': token };
}

export function sanitizeWebhookUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return '';
  }

  try {
    const parsed = new URL(rawUrl);
    let redacted = false;
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        parsed.searchParams.set(key, '[REDACTED]');
        redacted = true;
      }
    }
    return redacted ? parsed.toString() : rawUrl;
  } catch {
    return rawUrl.replace(/([?&](?:token|secret|key|apikey|api_key|access_token|auth)=)[^&#]+/gi, '$1[REDACTED]');
  }
}
