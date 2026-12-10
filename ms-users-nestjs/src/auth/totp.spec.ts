import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  totpCodeAt,
  totpProvisioningUri,
  verifyTotpCode,
} from './totp.js';

describe('TOTP', () => {
  const timestamp = 1_700_000_000_000;

  it('genera secretos base32 y provisioning URI compatible con authenticator', () => {
    const secret = generateTotpSecret();
    const uri = new URL(totpProvisioningUri(secret, 'qa-user'));

    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(uri.protocol).toBe('otpauth:');
    expect(uri.searchParams.get('secret')).toBe(secret);
    expect(uri.searchParams.get('issuer')).toBe('SecureShop');
    expect(uri.searchParams.get('digits')).toBe('6');
    expect(uri.searchParams.get('period')).toBe('30');
    expect(decodeURIComponent(uri.pathname)).toBe('/SecureShop:qa-user');
  });

  it('verifica el código vigente y no acepta códigos ya usados', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const { code, counter } = totpCodeAt(secret, timestamp);

    expect(totpCodeAt(secret, 59_000).code).toBe('287082');
    expect(verifyTotpCode(secret, code, timestamp)).toBe(counter);
    expect(verifyTotpCode(secret, code, timestamp, counter)).toBeNull();
    expect(verifyTotpCode(secret, 'not-code', timestamp)).toBeNull();
  });

  it('cifra el secreto para almacenamiento y detecta claves incorrectas', () => {
    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret, 'local-test-encryption-key-with-entropy');

    expect(encrypted).not.toContain(secret);
    expect(decryptTotpSecret(encrypted, 'local-test-encryption-key-with-entropy')).toBe(secret);
    expect(() => decryptTotpSecret(encrypted, 'another-test-key-with-entropy')).toThrow();
  });
});
