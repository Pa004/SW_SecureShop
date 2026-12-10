import { envSchema, placeholderSecrets } from './env.schema.js';

const base = {
  DB_HOST: 'localhost',
  DB_USERNAME: 'users_app',
  DB_PASSWORD: 'App_Test_1234',
  DB_DATABASE: 'users_db',
  JWT_SECRET: 'q9Vw3Lr8Zt1Kp6Nx2Hc7Bm4Jd5Gf0Ys8Ua3Ei',
  PRODUCTS_API_KEY: 'Xk2Lm9Pq4Rs7Tv1Wy6Za3Bc8De5Fg0Hj2Kn4',
  ORDERS_API_KEY: 'pQ8sT2vW5xY1zA6bC9dE3fG7hJ4kL0mN',
  TOTP_ENCRYPTION_KEY: 'r4T8y2U6i0O4p8A2s6D0f4G8h2J6k0M4',
};

describe('envSchema (CWE-798 / CWE-250)', () => {
  it('sin clave de cifrado no inicia el MFA TOTP obligatorio', () => {
    const { TOTP_ENCRYPTION_KEY: _key, ...withoutTotpKey } = base;
    const result = envSchema.safeParse(withoutTotpKey);
    expect(result.success).toBe(false);
    expect(result.error?.issues.some(issue => issue.path[0] === 'TOTP_ENCRYPTION_KEY')).toBe(true);
  });

  it('detecta valores de ejemplo', () => {
    expect(placeholderSecrets({ JWT_SECRET: 'CHANGE_ME_WITH_A_SECURE_RANDOM_SECRET' })).toEqual(['JWT_SECRET']);
    expect(placeholderSecrets({ PRODUCTS_API_KEY: 'replace_with_something' })).toEqual(['PRODUCTS_API_KEY']);
    expect(placeholderSecrets({ SEED_USERS_PASSWORD: 'MySecretPassword' })).toEqual(['SEED_USERS_PASSWORD']);
    expect(placeholderSecrets({ JWT_SECRET: base.JWT_SECRET })).toEqual([]);
  });

  it.each(['JWT_SECRET', 'PRODUCTS_API_KEY', 'ORDERS_API_KEY', 'SEED_USERS_PASSWORD', 'TOTP_ENCRYPTION_KEY'])('rechaza %s de ejemplo en producción', key => {
    const result = envSchema.safeParse({ ...base, NODE_ENV: 'production', [key]: 'CHANGE_ME_WITH_A_SECURE_RANDOM_VALUE_123' });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some(issue => issue.path[0] === key)).toBe(true);
  });

  it('rechaza DEMO_ACCESS_CODE en producción', () => {
    const result = envSchema.safeParse({ ...base, NODE_ENV: 'production', DEMO_ACCESS_CODE: '123456' });
    expect(result.success).toBe(false);
  });

  it('exige credenciales de Gmail al seleccionar email para producción', () => {
    const missingGmail = envSchema.safeParse({
      ...base,
      NODE_ENV: 'production',
      MFA_METHOD: 'email',
      EMAIL_MFA_ENABLED: 'true',
    });
    expect(missingGmail.success).toBe(false);
    expect(missingGmail.error?.issues.some(issue => issue.path[0] === 'GMAIL_SENDER_EMAIL')).toBe(true);
    expect(missingGmail.error?.issues.some(issue => issue.path[0] === 'GMAIL_REFRESH_TOKEN')).toBe(true);
    expect(missingGmail.error?.issues.some(issue => issue.path[0] === 'GOOGLE_CLIENT_ID')).toBe(true);
    expect(missingGmail.error?.issues.some(issue => issue.path[0] === 'GOOGLE_CLIENT_SECRET')).toBe(true);
  });

  it('permite producción con MFA email y Gmail configurados', () => {
    const result = envSchema.safeParse({
      ...base,
      NODE_ENV: 'production',
      MFA_METHOD: 'email',
      EMAIL_MFA_ENABLED: 'true',
      GMAIL_SENDER_EMAIL: 'secure@example.com',
      GMAIL_REFRESH_TOKEN: 'refresh-token',
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
    });
    expect(result.success).toBe(true);
  });

  it('permite producción con MFA TOTP y una clave de cifrado propia', () => {
    const result = envSchema.safeParse({
      ...base,
      NODE_ENV: 'production',
      MFA_METHOD: 'totp',
      EMAIL_MFA_ENABLED: 'false',
    });
    expect(result.success).toBe(true);
  });

  it('permite desactivar MFA solo en desarrollo local', () => {
    const { TOTP_ENCRYPTION_KEY: _key, ...withoutTotpKey } = base;
    const development = envSchema.safeParse({
      ...withoutTotpKey,
      NODE_ENV: 'development',
      MFA_METHOD: 'none',
      EMAIL_MFA_ENABLED: 'false',
    });
    expect(development.success).toBe(true);

    for (const NODE_ENV of ['test', 'production']) {
      const result = envSchema.safeParse({
        ...base,
        NODE_ENV,
        MFA_METHOD: 'none',
        EMAIL_MFA_ENABLED: 'false',
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues.some(issue => issue.path[0] === 'MFA_METHOD')).toBe(true);
    }

    const conflictingEmail = envSchema.safeParse({
      ...withoutTotpKey,
      NODE_ENV: 'development',
      MFA_METHOD: 'none',
      EMAIL_MFA_ENABLED: 'true',
    });
    expect(conflictingEmail.success).toBe(false);
  });

  it('no permite seleccionar email y TOTP simultáneamente', () => {
    const result = envSchema.safeParse({
      ...base,
      NODE_ENV: 'development',
      MFA_METHOD: 'totp',
      EMAIL_MFA_ENABLED: 'true',
      TOTP_ENCRYPTION_KEY: 'local-test-key-with-at-least-thirty-two-characters',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some(issue => issue.path[0] === 'MFA_METHOD')).toBe(true);
  });

  it('en desarrollo solo advierte', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const result = envSchema.safeParse({
      ...base, NODE_ENV: 'development', JWT_SECRET: 'CHANGE_ME_WITH_A_SECURE_RANDOM_SECRET', DEMO_ACCESS_CODE: '123456',
    });
    expect(result.success).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
