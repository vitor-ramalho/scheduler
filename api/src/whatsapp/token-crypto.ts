import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Format: v1:<iv b64>:<tag b64>:<ciphertext b64> (AES-256-GCM, random 12-byte IV).
function keyBuffer(keyB64: string): Buffer {
  const key = Buffer.from(keyB64 ?? '', 'base64');
  if (key.length !== 32) {
    throw new Error('WHATSAPP_TOKEN_KEY must be base64 of exactly 32 bytes');
  }
  return key;
}

export function encryptToken(plain: string, keyB64: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBuffer(keyB64), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64')))
    .join(':');
}

export function decryptToken(blob: string, keyB64: string): string {
  const [version, iv, tag, data] = (blob ?? '').split(':');
  if (version !== 'v1' || !iv || !tag || data === undefined) {
    throw new Error('Invalid encrypted token format');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    keyBuffer(keyB64),
    Buffer.from(iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(data, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}
