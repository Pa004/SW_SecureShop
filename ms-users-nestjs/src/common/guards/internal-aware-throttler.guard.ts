import { ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import {
  INTERNAL_API_KEY_HEADER,
  internalKeyDigest,
  resolveInternalActor,
} from '../security/internal-api-key.js';

/*
 * Product y Order comparten IP de contenedor al llamar
 * a /auth/me y /internal/users/:id. Solo esas rutas
 * internas se eximen: una clave válida NUNCA permite
 * saltarse los límites de login, registro o reset.
 */
@Injectable()
export class InternalAwareThrottlerGuard extends ThrottlerGuard {
  private readonly keys: { products: Buffer; orders: Buffer };

  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
    config: ConfigService,
  ) {
    super(options, storageService, reflector);
    this.keys = {
      products: internalKeyDigest(config.getOrThrow<string>('PRODUCTS_API_KEY')),
      orders: internalKeyDigest(config.getOrThrow<string>('ORDERS_API_KEY')),
    };
  }

  protected override async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      url?: string;
    }>();
    const url = request.url ?? '';
    if (!url.includes('/internal') && !url.includes('/auth/me')) return false;
    return resolveInternalActor(request.headers?.[INTERNAL_API_KEY_HEADER], this.keys) !== null;
  }
}
