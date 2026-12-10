import { envSchema, placeholderSecrets } from './env.schema.js';

const base = {
  DB_HOST: 'localhost',
  DB_USERNAME: 'users_app',
  DB_PASSWORD: 'App_Test_1234',
  DB_DATABASE: 'users_db',
  JWT_SECRET: 'q9Vw3Lr8Zt1Kp6Nx2Hc7Bm4Jd5Gf0Ys8Ua3Ei',
  PRODUCTS_API_KEY: 'Xk2Lm9Pq4Rs7Tv1Wy6Za3Bc8De5Fg0Hj2Kn4',
  ORDERS_API_KEY: 'pQ8sT2vW5xY1zA6bC9dE3fG7hJ4kL0mN',
};

describe('envSchema (CWE-798 / CWE-250)', () => {
  it('sin NODE_ENV asume producción y exige MFA', () => {
    const result = envSchema.safeParse(base);
    expect(result.success).toBe(false);
    expect(result.error?.issues.some(issue => issue.path[0] === 'EMAIL_MFA_ENABLED')).toBe(true);
  });

  it('detecta valores de ejemplo', () => {
    expect(placeholderSecrets({ JWT_SECRET: 'CHANGE_ME_WITH_A_SECURE_RANDOM_SECRET' })).toEqual(['JWT_SECRET']);
    expect(placeholderSecrets({ PRODUCTS_API_KEY: 'replace_with_something' })).toEqual(['PRODUCTS_API_KEY']);
    expect(placeholderSecrets({ SEED_USERS_PASSWORD: 'MySecretPassword' })).toEqual(['SEED_USERS_PASSWORD']);
    expect(placeholderSecrets({ JWT_SECRET: base.JWT_SECRET })).toEqual([]);
  });

  it.each(['JWT_SECRET', 'PRODUCTS_API_KEY', 'ORDERS_API_KEY', 'SEED_USERS_PASSWORD'])('rechaza %s de ejemplo en producción', key => {
    const result = envSchema.safeParse({ ...base, NODE_ENV: 'production', [key]: 'CHANGE_ME_WITH_A_SECURE_RANDOM_VALUE_123' });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some(issue => issue.path[0] === key)).toBe(true);
  });

  it('rechaza DEMO_ACCESS_CODE en producción', () => {
    const result = envSchema.safeParse({ ...base, NODE_ENV: 'production', DEMO_ACCESS_CODE: '123456' });
    expect(result.success).toBe(false);
  });

  it('exige MFA y credenciales de Gmail para producción', () => {
    const disabled = envSchema.safeParse({ ...base, NODE_ENV: 'production', EMAIL_MFA_ENABLED: 'false' });
    expect(disabled.success).toBe(false);
    expect(disabled.error?.issues.some(issue => issue.path[0] === 'EMAIL_MFA_ENABLED')).toBe(true);

    const missingGmail = envSchema.safeParse({ ...base, NODE_ENV: 'production', EMAIL_MFA_ENABLED: 'true' });
    expect(missingGmail.success).toBe(false);
    expect(missingGmail.error?.issues.some(issue => issue.path[0] === 'GMAIL_SENDER_EMAIL')).toBe(true);
    expect(missingGmail.error?.issues.some(issue => issue.path[0] === 'GMAIL_REFRESH_TOKEN')).toBe(true);
    expect(missingGmail.error?.issues.some(issue => issue.path[0] === 'GOOGLE_CLIENT_ID')).toBe(true);
    expect(missingGmail.error?.issues.some(issue => issue.path[0] === 'GOOGLE_CLIENT_SECRET')).toBe(true);
  });

  it('permite producción con MFA y Gmail configurados', () => {
    const result = envSchema.safeParse({
      ...base,
      NODE_ENV: 'production',
      EMAIL_MFA_ENABLED: 'true',
      GMAIL_SENDER_EMAIL: 'secure@example.com',
      GMAIL_REFRESH_TOKEN: 'refresh-token',
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
    });
    expect(result.success).toBe(true);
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
