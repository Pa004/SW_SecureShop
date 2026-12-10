import 'reflect-metadata';
import * as argon2 from 'argon2';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { GmailSender } from './auth/gmail-sender.service.js';
import { AuditLogger } from './common/audit/audit.service.js';
import { RequestIdMiddleware } from './common/middleware/request-id/request-id.middleware.js';
import { requestContext } from './common/context/request-context.js';
import { PasswordResetService, RESET_REQUEST_MESSAGE } from './users/password-reset.service.js';
import { UserNotices } from './users/user-notices.service.js';
import { UsersService } from './users/users.service.js';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const userId = 'c216cc83-2e5a-4f82-a369-4c4e28751d3a';
const validPassword = 'DemoPassword!2026';

function createAuthHarness(totpState: {
  totpEnabled: boolean;
  totpSecretEncrypted: string | null;
}) {
  const user = {
    id: userId,
    username: 'stride-user',
    email: 'stride-user@example.com',
    passwordHash: '',
    tokenVersion: 3,
    lockedUntil: null,
    userRoles: [],
  };
  const userState = { ...user, ...totpState };
  const queryBuilder = {
    addSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(userState),
  };
  const challengeQueryBuilder = {
    delete: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue({ affected: 0 }),
  };
  const usersService = {
    findForAuthentication: vi.fn().mockResolvedValue(user),
    findActiveWithRoles: vi.fn().mockResolvedValue(user),
    clearFailedLogins: vi.fn().mockResolvedValue(undefined),
    registerFailedLogin: vi.fn().mockResolvedValue({ attempts: 1, lockedUntil: null }),
  };
  const challenges = {
    createQueryBuilder: vi.fn().mockReturnValue(challengeQueryBuilder),
    delete: vi.fn().mockResolvedValue({ affected: 0 }),
    create: vi.fn((challenge: object) => challenge),
    save: vi.fn(async (challenge: object) => ({ ...challenge, id: 'challenge-demo-id' })),
  };
  const users = {
    createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
  };
  const config = {
    get: vi.fn((key: string) => (key === 'MFA_METHOD' ? 'totp' : undefined)),
    getOrThrow: vi.fn(() => 'local-test-totp-encryption-key'),
  };
  const audit = { log: vi.fn() };
  const service = new AuthService(
    usersService as unknown as UsersService,
    {} as JwtService,
    config as unknown as ConfigService,
    {} as GmailSender,
    challenges as never,
    users as never,
    {} as never,
    audit as unknown as AuditLogger,
    {} as UserNotices,
  );
  return { service, user, usersService, challenges, config, audit };
}

describe('STRIDE security controls', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces the configured login throttle through the global guard', () => {
    const loginHandler = Object.getOwnPropertyDescriptor(AuthController.prototype, 'login')?.value;
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', loginHandler)).toBe(5);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', loginHandler)).toBe(60_000);

    const appModuleSource = readFileSync(new URL('./app.module.ts', import.meta.url), 'utf8');
    expect(appModuleSource).toMatch(/provide:\s*APP_GUARD,\s*useClass:\s*InternalAwareThrottlerGuard/s);
    const throttlerGuardSource = readFileSync(
      new URL('./common/guards/internal-aware-throttler.guard.ts', import.meta.url),
      'utf8',
    );
    expect(throttlerGuardSource).toMatch(/extends ThrottlerGuard/);
  });

  it('returns a TOTP enrollment challenge without issuing a session', async () => {
    const harness = createAuthHarness({ totpEnabled: false, totpSecretEncrypted: null });
    harness.user.passwordHash = await argon2.hash(validPassword);

    const result = await harness.service.login({
      identifier: harness.user.username,
      password: validPassword,
    });

    expect('requiresTotpEnrollment' in result && result.requiresTotpEnrollment).toBe(true);
    expect('challengeId' in result && result.challengeId).toBe('challenge-demo-id');
    expect('accessToken' in result).toBe(false);
    expect(harness.challenges.save).toHaveBeenCalledOnce();
    expect(harness.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.login',
        details: expect.objectContaining({ mfaPending: true }),
      }),
    );
  });

  it('returns only a verification challenge for an enrolled TOTP account', async () => {
    const harness = createAuthHarness({
      totpEnabled: true,
      totpSecretEncrypted: 'encrypted-test-secret',
    });
    harness.user.passwordHash = await argon2.hash(validPassword);

    const result = await harness.service.login({
      identifier: harness.user.username,
      password: validPassword,
    });

    expect(result).toEqual({ requiresTotp: true, challengeId: 'challenge-demo-id' });
    expect(result).not.toHaveProperty('accessToken');
    expect(result).not.toHaveProperty('secret');
    expect(result).not.toHaveProperty('totpSecretEncrypted');
  });

  it('uses the same public login error for unknown users and wrong passwords', async () => {
    const harness = createAuthHarness({ totpEnabled: false, totpSecretEncrypted: null });
    harness.user.passwordHash = await argon2.hash(validPassword);
    await harness.service.onModuleInit();
    harness.usersService.findForAuthentication
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(harness.user);

    await expect(
      harness.service.login({ identifier: 'missing-user', password: 'wrong-password' }),
    ).rejects.toMatchObject({ message: 'Credenciales inválidas' });
    await expect(
      harness.service.login({ identifier: harness.user.username, password: 'wrong-password' }),
    ).rejects.toMatchObject({ message: 'Credenciales inválidas' });
  });

  it('returns the same password-reset response for existing and missing accounts', async () => {
    const resetTokenRepository = {
      delete: vi.fn().mockResolvedValue(undefined),
      update: vi.fn().mockResolvedValue(undefined),
      insert: vi.fn().mockResolvedValue(undefined),
    };
    const manager = { getRepository: vi.fn(() => resetTokenRepository) };
    const tokens = {
      manager: {
        transaction: vi.fn(async (callback: (manager: unknown) => Promise<unknown>) => callback(manager)),
      },
    };
    const usersService = {
      findForAuthentication: vi.fn()
        .mockResolvedValueOnce({ id: userId, email: 'stride-user@example.com' })
        .mockResolvedValueOnce(null),
    };
    const gmail = { sendPasswordResetLink: vi.fn().mockResolvedValue(undefined) };
    const config = { getOrThrow: vi.fn(() => 'http://localhost:3000') };
    const service = new PasswordResetService(
      tokens as never,
      usersService as never,
      gmail as never,
      {} as UserNotices,
      config as never,
      { log: vi.fn() } as unknown as AuditLogger,
    );

    const existing = await service.requestPublic('stride-user');
    const missing = await service.requestPublic('not-a-user');
    await vi.waitFor(() => expect(gmail.sendPasswordResetLink).toHaveBeenCalledOnce());

    expect(existing).toEqual({ message: RESET_REQUEST_MESSAGE });
    expect(missing).toEqual(existing);
  });

  it('redacts sensitive audit fields and preserves actor and request context', () => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const logger = new AuditLogger();
    requestContext.run(
      {
        requestId: 'stride-user-audit-01',
        ip: '192.0.2.10',
        request: { user: { userId } },
      },
      () => logger.log({
        action: 'user.update',
        resource: 'user',
        resourceId: userId,
        changes: {
          nombres: { old: 'Demo', new: 'Actualizado' },
          passwordHash: { old: 'old-hash', new: 'new-hash' },
          refreshToken: { old: 'old-token', new: 'new-token' },
        },
      }),
    );

    const entry = JSON.parse(String(write.mock.calls[0][0]));
    expect(entry).toMatchObject({
      type: 'AUDIT',
      action: 'user.update',
      actorId: userId,
      requestId: 'stride-user-audit-01',
      ip: '192.0.2.10',
    });
    expect(entry.changes).toEqual({ nombres: { old: 'Demo', new: 'Actualizado' } });
    expect(JSON.stringify(entry)).not.toContain('old-hash');
    expect(JSON.stringify(entry)).not.toContain('old-token');
  });

  it.each([
    ['valid request ID', 'stride-request-01', 'stride-request-01'],
    ['malformed request ID', 'invalid request id', /^[0-9a-f-]{36}$/i],
  ])('propagates a safe %s through request context', (_label, incoming, expected) => {
    const middleware = new RequestIdMiddleware();
    const request = {
      header: vi.fn((_name: string) => incoming),
      ip: '192.0.2.10',
    };
    const response = { setHeader: vi.fn((_name: string, _value: string) => undefined) };
    const next = vi.fn(() => {
      expect(requestContext.getStore()?.requestId).toBe(response.setHeader.mock.calls[0][1]);
    });

    middleware.use(request as never, response as never, next);

    const requestId = response.setHeader.mock.calls[0][1];
    if (expected instanceof RegExp) expect(requestId).toMatch(expected);
    else expect(requestId).toBe(expected);
    expect(next).toHaveBeenCalledOnce();
    expect(requestContext.getStore()).toBeUndefined();
  });
});
