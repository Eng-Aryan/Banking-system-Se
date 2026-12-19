// AES-256-GCM field encryption for data at rest (TOTP secrets, full card numbers).
// Stored format:  enc:v1:<iv>:<authTag>:<ciphertext>   (all base64)
import crypto from 'node:crypto';
import { env } from '../config/env.js';

const PREFIX = 'enc:v1:';
const key = () => {
  if (!/^[0-9a-f]{64}$/i.test(env.encKey)) throw new Error('ENC_KEY must be 64 hex characters (openssl rand -hex 32)');
  return Buffer.from(env.encKey, 'hex');
};

export function encrypt(plain) {
  if (plain === undefined || plain === null || plain === '') return plain;
  const iv = crypto.randomBytes(12);                                   // fresh 96-bit nonce for every value
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return PREFIX + [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join(':');
}

export function decrypt(stored) {
  if (typeof stored !== 'string' || !stored.startsWith(PREFIX)) return stored;   // empty or not encrypted: pass through
  const [iv, tag, data] = stored.slice(PREFIX.length).split(':').map((p) => Buffer.from(p, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);                                                   // tampered data makes final() throw
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}
