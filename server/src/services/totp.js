// RFC 4226 (HOTP) / RFC 6238 (TOTP) with Base32 secrets, compatible with Google/Microsoft Authenticator.
import crypto from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function b32enc(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function b32dec(str) {
  let bits = 0, value = 0; const out = [];
  for (const ch of String(str).toUpperCase().replace(/=+$/, '')) {
    const i = ALPHABET.indexOf(ch); if (i < 0) throw new Error('Invalid base32');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

/** 6-digit HOTP code for a counter. */
export function hotp(secret, counter) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', b32dec(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}

/** Accepts the current 30-second code and one step either side (clock drift). */
export function verifyTotp(secret, code, now = Date.now(), window = 1) {
  if (!secret || !/^\d{6}$/.test(String(code ?? ''))) return false;
  const step = Math.floor(now / 30_000); const given = Buffer.from(String(code));
  let ok = false;
  try {
    for (let i = -window; i <= window; i++) ok = crypto.timingSafeEqual(Buffer.from(hotp(secret, step + i)), given) || ok;
  } catch { return false; }
  return ok;
}
