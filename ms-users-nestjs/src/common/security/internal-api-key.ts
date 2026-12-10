import { createHash, timingSafeEqual } from 'node:crypto';

export const INTERNAL_API_KEY_HEADER = 'x-internal-api-key';

export const internalKeyDigest = (value: string) => createHash('sha256').update(value).digest();

/*
 * Se comparan digests SHA-256 para que la
 * comparación sea de tiempo constante y
 * no dependa de la longitud recibida.
 */
export function matchesInternalApiKey(provided: unknown, expected: Buffer): boolean {
  return typeof provided === 'string' && timingSafeEqual(internalKeyDigest(provided), expected);
}

/*
 * Cada servicio tiene su propia clave: users puede identificar
 * al llamador y auditarlo, en vez de atribuir todas las llamadas
 * a un actor genérico.
 */
export function resolveInternalActor(
  provided: unknown,
  keys: { products: Buffer; orders: Buffer },
): 'product-service' | 'order-service' | null {
  if (matchesInternalApiKey(provided, keys.orders)) return 'order-service';
  if (matchesInternalApiKey(provided, keys.products)) return 'product-service';
  return null;
}
