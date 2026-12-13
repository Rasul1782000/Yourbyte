const WINDOWS_RESERVED = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

/**
 * Normalizes and confines virtual drive paths inside `/`.
 * Blocks `..` traversal, null/control characters, invalid OS characters, and Windows reserved device names.
 */
export function sanitizeVirtualPath(
  raw: string,
): { ok: true; value: string } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'string' || raw.length > 4096) {
    return { ok: false, error: 'Path must be between 1 and 4096 characters.' };
  }

  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code === 0 || code < 0x20) {
      return { ok: false, error: 'Path contains null or control bytes.' };
    }
  }

  const normalized = raw.replace(/\\/g, '/').replace(/^[Yy]:\//, '/');
  const segments: string[] = [];

  for (const seg of normalized.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      return { ok: false, error: "Parent directory traversal ('..') is forbidden." };
    }
    if (/[:*?"<>|]/.test(seg)) {
      return { ok: false, error: `Segment '${seg}' contains forbidden filename characters.` };
    }
    const stem = seg.split('.')[0].toUpperCase();
    if (WINDOWS_RESERVED.has(stem)) {
      return { ok: false, error: `Segment '${seg}' uses a reserved OS device name.` };
    }
    segments.push(seg);
  }

  if (segments.length === 0) {
    return { ok: false, error: 'File path must include a filename.' };
  }

  return { ok: true, value: `/${segments.join('/')}` };
}

/**
 * Validates S3 endpoint URLs against SSRF, cloud metadata IPs, and non-HTTPS remote endpoints.
 */
export function validateS3Endpoint(
  endpoint: string,
  bucket: string,
  allowPrivateLan: boolean,
): { ok: true } | { ok: false; error: string } {
  if (!bucket || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) {
    return {
      ok: false,
      error: 'Invalid S3 bucket name (must be 3-63 lowercase alphanumeric or hyphen characters).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return { ok: false, error: 'Malformed S3 endpoint URL.' };
  }

  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && allowPrivateLan)) {
    return { ok: false, error: 'Remote S3 endpoints must use HTTPS.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.internal') ||
    host.startsWith('169.254.') ||
    host === '0.0.0.0' ||
    host === '::'
  ) {
    return { ok: false, error: 'Cloud metadata and link-local addresses are strictly blocked.' };
  }

  const isPrivateOrLocal =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.local') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);

  if (isPrivateOrLocal && !allowPrivateLan) {
    return {
      ok: false,
      error: 'Private/LAN endpoint blocked unless Private LAN opt-in is enabled.',
    };
  }

  return { ok: true };
}
