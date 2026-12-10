import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;

export function generateTotpSecret(): string {
  const bytes = randomBytes(20);
  let bits = 0;
  let value = 0;
  let encoded = '';

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      encoded += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) encoded += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return encoded;
}

function decodeBase32(secret: string): Buffer {
  const normalized = secret.replace(/=+$/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const character of normalized) {
    const digit = BASE32_ALPHABET.indexOf(character);
    if (digit < 0) throw new Error('Invalid TOTP secret');
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

export function totpCodeAt(secret: string, timestampMs = Date.now()): { code: string; counter: number } {
  const counter = Math.floor(timestampMs / 1000 / TOTP_PERIOD_SECONDS);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', decodeBase32(secret)).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  return {
    code: String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0'),
    counter,
  };
}

export function verifyTotpCode(
  secret: string,
  code: string,
  timestampMs = Date.now(),
  lastAcceptedCounter = -1,
): number | null {
  if (!/^[0-9]{6}$/.test(code)) return null;

  const currentCounter = Math.floor(timestampMs / 1000 / TOTP_PERIOD_SECONDS);
  const submitted = Buffer.from(code);
  let matchedCounter: number | null = null;

  for (const counter of [currentCounter - 1, currentCounter, currentCounter + 1]) {
    if (counter <= lastAcceptedCounter || counter < 0) continue;
    const expected = Buffer.from(totpCodeAt(secret, counter * TOTP_PERIOD_SECONDS * 1000).code);
    if (timingSafeEqual(submitted, expected)) matchedCounter = counter;
  }

  return matchedCounter;
}

export function encryptTotpSecret(secret: string, encryptionKey: string): string {
  const key = createHash('sha256').update(`secure-shop:totp:v1:${encryptionKey}`).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptTotpSecret(encrypted: string, encryptionKey: string): string {
  const [version, ivText, tagText, ciphertextText, ...extra] = encrypted.split('.');
  if (version !== 'v1' || !ivText || !tagText || !ciphertextText || extra.length) {
    throw new Error('Invalid encrypted TOTP secret');
  }

  const key = createHash('sha256').update(`secure-shop:totp:v1:${encryptionKey}`).digest();
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivText, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextText, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export function totpProvisioningUri(secret: string, username: string): string {
  const issuer = 'SecureShop';
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(username)}`;
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}
