import { z } from 'zod';

const optionalSecret = z.preprocess(value => value === '' ? undefined : value, z.string().min(1).optional());

/*
 * CWE-798: Use of Hard-coded Credentials.
 * Valores de ejemplo (example.env.dist) que
 * nunca deben llegar a producción.
 */
export const PLACEHOLDER_PATTERN = /change_me|replace_with|changeme|secret/i;

export const PLACEHOLDER_CHECKED_KEYS = ['JWT_SECRET', 'PRODUCTS_API_KEY', 'ORDERS_API_KEY', 'SEED_USERS_PASSWORD', 'TOTP_ENCRYPTION_KEY'] as const;

export function placeholderSecrets(configuration: Partial<Record<(typeof PLACEHOLDER_CHECKED_KEYS)[number], string | undefined>>): string[] {
  return PLACEHOLDER_CHECKED_KEYS.filter(key => {
    const value = configuration[key];
    return typeof value === 'string' && PLACEHOLDER_PATTERN.test(value);
  });
}

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    /*
     * Seguro por defecto: sin NODE_ENV explícito
     * se asume producción (Swagger, DEMO y
     * mensajes de validación desactivados).
     */
    .default('production'),

  PORT: z.coerce.number().int().min(1).max(65535).default(3001),

  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  TRUST_PROXY: z.string().optional(),

  DB_HOST: z.string().min(1),

  DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),

  DB_USERNAME: z.string().min(1),

  DB_PASSWORD: z.string().min(12),

  DB_DATABASE: z.string().min(1),

  DB_SSL: z.enum(['true', 'false']).default('false'),

  /*
   * CWE-250: Execution with Unnecessary Privileges.
   * Solo el job de esquema/seed (rol dueño)
   * usa 'true'. La API corre con un rol DML
   * (sin CREATE) y DB_SYNCHRONIZE=false.
   */
  DB_SYNCHRONIZE: z.enum(['true', 'false']).default('false'),

  RATE_LIMIT_TTL_MS: z.coerce.number().int().positive().default(60000),

  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),

  RATE_LIMIT_BLOCK_MS: z.coerce.number().int().positive().default(60000),

  /*
   * JWT
   */

  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),

  JWT_EXPIRES_IN_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(3600)
    .default(900),

  JWT_ISSUER: z.string().min(1).default('user-service'),

  JWT_AUDIENCE: z.string().min(1).default('secure-shop-api'),

  /*
   * Vigencia del refresh token (cookie HttpOnly).
   * Entre 1 hora y 30 días; por defecto 7 días.
   */
  REFRESH_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(3600)
    .max(2592000)
    .default(604800),

  /*
   * Clave propia de cada servicio: permite identificar
   * al llamador de /internal y /auth/me en la auditoría.
   */
  PRODUCTS_API_KEY: z
    .string()
    .min(32, 'PRODUCTS_API_KEY debe tener al menos 32 caracteres'),
  ORDERS_API_KEY: z
    .string()
    .min(32, 'ORDERS_API_KEY debe tener al menos 32 caracteres'),

  GOOGLE_CLIENT_ID: optionalSecret,
  GOOGLE_CLIENT_SECRET: optionalSecret,
  GOOGLE_REDIRECT_URI: z.url().default('http://localhost:3001/api/v1/auth/google/callback'),
  AUTH_FRONTEND_URL: z.url().default('http://localhost:3000'),
  GMAIL_SENDER_EMAIL: z.preprocess(value => value === '' ? undefined : value, z.email().optional()),
  GMAIL_REFRESH_TOKEN: optionalSecret,
  DEMO_ACCESS_CODE: z.preprocess(value => value === '' ? undefined : value, z.string().regex(/^[0-9]{6}$/).optional()),
  EMAIL_MFA_ENABLED: z.enum(['true', 'false']).default('false'),
  MFA_METHOD: z.preprocess(
    value => value === '' ? undefined : value,
    z.enum(['email', 'totp', 'none']).optional(),
  ),
  TOTP_ENCRYPTION_KEY: optionalSecret,
  SEED_USERS_PASSWORD: optionalSecret,
}).superRefine((configuration, context) => {
  /*
   * CWE-798: en producción se rechazan los
   * secretos de ejemplo y el código DEMO; en
   * desarrollo solo se advierte.
   */
  const placeholders = placeholderSecrets(configuration);
  const mfaMethod = configuration.MFA_METHOD ??
    (configuration.EMAIL_MFA_ENABLED === 'true' ? 'email' : 'totp');

  if (configuration.EMAIL_MFA_ENABLED === 'true' && configuration.MFA_METHOD && configuration.MFA_METHOD !== 'email') {
    context.addIssue({
      code: 'custom',
      path: ['MFA_METHOD'],
      message: 'MFA_METHOD=email es obligatorio cuando EMAIL_MFA_ENABLED=true',
    });
  }

  if (mfaMethod === 'none' && configuration.NODE_ENV !== 'development') {
    context.addIssue({
      code: 'custom',
      path: ['MFA_METHOD'],
      message: 'MFA_METHOD=none solo se permite con NODE_ENV=development',
    });
  }

  if (mfaMethod === 'totp' && (!configuration.TOTP_ENCRYPTION_KEY || configuration.TOTP_ENCRYPTION_KEY.length < 32)) {
    context.addIssue({
      code: 'custom',
      path: ['TOTP_ENCRYPTION_KEY'],
      message: 'TOTP_ENCRYPTION_KEY debe tener al menos 32 caracteres aleatorios',
    });
  }

  if (configuration.NODE_ENV === 'production') {
    for (const key of placeholders) {
      context.addIssue({
        code: 'custom', path: [key],
        message: `${key} contiene un valor de ejemplo (CHANGE_ME/REPLACE_WITH/secret). Genera un secreto aleatorio antes de iniciar en producción`,
      });
    }
    if (configuration.DEMO_ACCESS_CODE) {
      context.addIssue({ code: 'custom', path: ['DEMO_ACCESS_CODE'], message: 'DEMO_ACCESS_CODE no está permitido con NODE_ENV=production' });
    }
    if (mfaMethod === 'email' && configuration.EMAIL_MFA_ENABLED !== 'true' && configuration.MFA_METHOD !== 'email') {
      context.addIssue({
        code: 'custom',
        path: ['MFA_METHOD'],
        message: 'Selecciona MFA_METHOD=email o MFA_METHOD=totp en producción',
      });
    }
  }

  if (configuration.NODE_ENV !== 'production' && placeholders.length) {
    console.warn(`[config] ADVERTENCIA: ${placeholders.join(', ')} usa un valor de ejemplo; no lo uses fuera de desarrollo`);
  }

  const needs = mfaMethod === 'email'
    ? (['GMAIL_SENDER_EMAIL', 'GMAIL_REFRESH_TOKEN', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] as const)
    : [];
  for (const key of needs) {
    if (!configuration[key]) context.addIssue({ code: 'custom', path: [key], message: 'Requerido para enviar códigos por Gmail' });
  }
});
