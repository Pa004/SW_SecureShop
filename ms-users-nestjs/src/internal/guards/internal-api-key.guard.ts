import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  INTERNAL_API_KEY_HEADER,
  internalKeyDigest,
  resolveInternalActor,
} from '../../common/security/internal-api-key.js';

export { INTERNAL_API_KEY_HEADER };

/*
 * Cada servicio interno tiene su propia clave. Se identifican
 * digests con comparación de tiempo constante y se deja el
 * actor resuelto en la petición para la auditoría.
 */
@Injectable()
export class InternalApiKeyGuard implements CanActivate {
  private readonly keys: { products: Buffer; orders: Buffer };

  constructor(config: ConfigService) {
    this.keys = {
      products: internalKeyDigest(config.getOrThrow<string>('PRODUCTS_API_KEY')),
      orders: internalKeyDigest(config.getOrThrow<string>('ORDERS_API_KEY')),
    };
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      internalActor?: string;
    }>();
    const actor = resolveInternalActor(request.headers[INTERNAL_API_KEY_HEADER], this.keys);
    if (!actor) throw new UnauthorizedException('Acceso no autorizado');

    request.internalActor = actor;
    return true;
  }
}
