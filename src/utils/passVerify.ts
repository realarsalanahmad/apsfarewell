/**
 * Shared helpers for generating unguessable pass verification tokens
 * and building scannable QR proof URLs.
 */

export function generateVerifyToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function buildPassVerifyUrl(
  passId: string,
  verifyToken?: string
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://apsfarewell.app';
  const token = (verifyToken || '').trim();
  if (token) {
    return `${origin}/?verify=${encodeURIComponent(token)}`;
  }
  return `${origin}/?pass=${encodeURIComponent(passId)}`;
}
