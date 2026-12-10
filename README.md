# SecureShop

SecureShop es una tienda compuesta por servicios de usuarios (NestJS y PostgreSQL), catálogo (FastAPI y PostgreSQL), órdenes y facturas (Spring Boot y MySQL), detrás de un API Gateway Traefik. El alcance es únicamente el backend y los servicios se ejecutan juntos con Docker Compose.

## Inicio rápido

Necesitas Docker y Compose v2. Desde esta carpeta, inicia el sistema:

```bash
docker compose up --build -d --wait
```

La configuración local incluye secretos de ejemplo para facilitar el arranque. Antes de usarla fuera de desarrollo, crea `.env` a partir de `.env.example` (PowerShell: `Copy-Item .env.example .env`) y reemplaza los valores de ejemplo por secretos propios.

La API base es `http://localhost:8080/api/v1`; puedes probarla con Postman, curl o websocat. Las amenazas y sus controles están documentados en [docs/STRIDE/00_indice.md](docs/STRIDE/00_indice.md).

### Probar con Postman

Importa la colección y el entorno de [postman/](postman/), inicia el stack con Docker Compose y ejecuta la colección completa en orden. El flujo valida los servicios y automatiza el inicio de sesión por rol, la creación de producto/categoría y una orden de prueba. Consulta [postman/README.md](postman/README.md) para los pasos y la configuración de MFA.

Durante el inicio:

- `users-seed` crea los roles y usuarios de demostración. Repetirlo no restablece contraseñas ni recupera cuentas eliminadas.
- Product Service carga el catálogo de prueba cuando `PRODUCT_ENABLE_SEED=true`.
- Al crear por primera vez el volumen de MySQL, se ejecuta `order/db/init/01-schema.sql` para preparar tablas, relaciones, restricciones, triggers, procedimientos y permisos de base de datos.

Si ya tenías una base local con los usuarios demo anteriores, el seed no los renombra ni los elimina: crea las nuevas cuentas y conserva los datos existentes. Para borrar todos los datos locales y volver a inicializar las bases, ejecuta:

```bash
docker compose down --volumes
```

## Cuentas de demostración

Las cuentas comparten la contraseña definida en `SEED_USERS_PASSWORD` dentro de `.env`.

| Usuario | Rol | Permisos principales |
|---|---|---|
| `vrios` | ADMIN | Gestiona usuarios, roles, productos y categorías; consulta órdenes, pero no las crea |
| `sherrera`, `mcardenas` | OPERADOR | Cambia estados de órdenes ajenas; no administra usuarios y solo consulta productos |
| `dparedes`, `ctorres` | CLIENTE | Crea órdenes y consulta únicamente las propias |

Para dar de alta a un cliente:

1. Un ADMIN envía `POST /api/v1/users` con una contraseña inicial de al menos 12 caracteres, distinta de la cédula, el usuario y el correo, y `roleId` asignado a CLIENTE.
2. En el primer `POST /api/v1/auth/login`, la cuenta aún no obtiene una sesión: recibe `requiresPasswordChange` y un `challengeId`.
3. Envía `POST /api/v1/auth/password-change-required` con `challengeId` y `newPassword` para elegir la contraseña definitiva y continuar el inicio de sesión.

### Autenticación multifactor (backend)

El servicio de usuarios aplica el segundo paso después de validar la contraseña: envía un código de seis dígitos al correo y no emite la sesión hasta que se confirme en `POST /api/v1/auth/email-code/verify`. El desafío vence en cinco minutos, permite hasta cinco intentos y se consume al verificarse. En producción, el servicio exige `EMAIL_MFA_ENABLED=true` y la configuración de Gmail/OAuth; sin estas variables, no inicia. El MFA opera en las rutas de autenticación del backend, no requiere cambios de interfaz.

Para habilitarlo localmente, configura Gmail en `.env` y ejecuta `node ms-users-nestjs/scripts/authorize-gmail.mjs`; luego reinicia el servicio `users`. En desarrollo, `DEMO_ACCESS_CODE` se permite solo para cuentas sembradas con correo `@example.com`; no es un segundo factor apropiado para cuentas reales. Los pasos, el flujo HTTP y las limitaciones están en [docs/STRIDE/04_mfa_backend.md](docs/STRIDE/04_mfa_backend.md).

### Restablecimiento de contraseña

- `POST /api/v1/auth/password-reset/request` responde siempre `202`, tanto si la cuenta existe como si no.
- En desarrollo y sin Gmail, el enlace de recuperación se escribe en los logs de `users`.
- Confirma el cambio con `POST /api/v1/auth/password-reset/confirm`, enviando `token` y `newPassword`.

La asignación de roles aplica separación de funciones: una cuenta no puede combinar CLIENTE con OPERADOR o ADMIN. La API y el trigger `trg_user_roles_sod_check` de PostgreSQL rechazan estas combinaciones con conflicto.

## Crear y gestionar órdenes

1. Un CLIENTE crea una orden con `POST /api/v1/orders`, por ejemplo:
   `{"observations":"...","items":[{"productId":"<uuid>","quantity":2}]}`
   El servicio obtiene el propietario del JWT y recupera nombre, SKU y precio desde Product Service.
2. Order Service valida el usuario y cada producto mediante sus endpoints internos.
3. La reserva de inventario se hace de forma atómica: se aplica completa o no se aplica, y no se duplica.
4. MySQL registra las referencias con `sp_registrar_usuario_ref` y `sp_registrar_producto_ref`; las claves foráneas y triggers impiden asociar referencias inactivas o inexistentes.
5. Un OPERADOR modifica el estado con `PATCH /api/v1/orders/{id}/status`, enviando por ejemplo `{"status":"CONFIRMED","version":0}`. Las transiciones permitidas son PENDING → CONFIRMED/CANCELLED y CONFIRMED → COMPLETED/CANCELLED. Cancelar devuelve el inventario reservado.

Cada cliente puede tener hasta cinco órdenes PENDING simultáneamente; si supera el límite, la API responde `429`.

## Actualizaciones de stock por WebSocket

El endpoint es `ws://localhost:8080/api/v1/ws/stock`.

1. Conéctate desde un origen incluido en `WS_ALLOWED_ORIGINS` o sin cabecera Origin; otros orígenes reciben `403`.
2. En cinco segundos, envía `{"type":"auth","token":"<JWT>"}`. El servidor confirma con `{"type":"auth.ok"}`. No incluyas el token en la URL.
3. La conexión recibe `stock.update` cuando se reserva o libera inventario o se actualiza un producto.
4. Envía `{"type":"ping"}` periódicamente para conservar la conexión.

Prueba el canal con `websocat ws://localhost:8080/api/v1/ws/stock` y envía el mensaje de autenticación.

Consulta también [api-gateway/docs/GUIA-ENDPOINTS.md](api-gateway/docs/GUIA-ENDPOINTS.md) y [docs/GUIA-DOCKER-COMPOSE.md](docs/GUIA-DOCKER-COMPOSE.md).
