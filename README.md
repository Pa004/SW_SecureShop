# SecureShop

Tienda en microservicios: usuarios (NestJS + PostgreSQL), productos (FastAPI + PostgreSQL), órdenes/facturas (Spring Boot + MySQL) y API Gateway (Traefik). Solo backend. Todo se levanta con un solo `docker compose`.

## Ejecutar

Requisitos: Docker con Compose v2.

```bash
docker compose up --build -d --wait
```

El compose trae valores de desarrollo para todos los secretos, así que no hace falta crear `.env`. Para cambiarlos, copia `.env.example` a `.env` (en Windows PowerShell: `Copy-Item .env.example .env`) o exporta las variables antes de ejecutar. El modelado de amenazas está en `docs/STRIDE/00_indice.md`.

La API está en `http://localhost:8080/api/v1` (solo backend; se prueba con Postman, curl o websocat).

Al arrancar, el stack se configura solo:

- `users-seed` crea los roles y los usuarios de demostración. Es idempotente: no cambia contraseñas ni restaura usuarios borrados.
- Product Service carga el catálogo de ejemplo (`PRODUCT_ENABLE_SEED=true`).
- MySQL ejecuta `order/db/init/01-schema.sql` la primera vez que se crea el volumen. El script crea las tablas, las llaves foráneas hacia las tablas de referencia, las restricciones CHECK, los triggers, los procedimientos almacenados y los permisos mínimos.

Para reiniciar con datos limpios: `docker compose down --volumes`.

## Usuarios de demostración

La contraseña de todos es `SEED_USERS_PASSWORD` de `.env`.

| Usuario | Rol | Puede |
|---|---|---|
| `jperez` | ADMIN | Administrar usuarios, roles, productos y categorías. Ver todas las órdenes. **No** crea órdenes |
| `cvega`, `amendoza` | OPERADOR (recaudador) | Cambiar el estado de las órdenes, salvo las propias. **Nada** en usuarios; productos solo lectura |
| `mgomez`, `lcastro` | CLIENTE | Crear órdenes y ver solo las propias |

Pasos para crear un cliente nuevo:

1. El ADMIN hace `POST /api/v1/users` e incluye en el cuerpo un `password` inicial (12 o más caracteres; no puede contener la cédula, el usuario ni el correo) y `roleId` = CLIENTE.
2. El primer `POST /api/v1/auth/login` de ese usuario no devuelve sesión: responde `{"requiresPasswordChange": true, "challengeId": ...}`.
3. El usuario elige su contraseña con `POST /api/v1/auth/password-change-required`, enviando `{"challengeId": ..., "newPassword": ...}`, y recibe la sesión.

Recuperar contraseña:

- `POST /api/v1/auth/password-reset/request` siempre responde 202, exista o no la cuenta.
- En desarrollo y sin Gmail configurado, el token aparece en `docker compose logs users`.
- Se confirma con `POST /api/v1/auth/password-reset/confirm`, enviando `{"token": ..., "newPassword": ...}`.

Un usuario no puede ser CLIENTE y OPERADOR, ni CLIENTE y ADMIN (separación de funciones). La API rechaza esa combinación con `409` y el trigger `trg_user_roles_sod_check` la rechaza en PostgreSQL.

## Flujo de una orden (factura)

1. `POST /api/v1/orders` con token de CLIENTE: `{"observations":"...","items":[{"productId":"<uuid>","quantity":2}]}`.
   - El dueño de la orden se toma del token.
   - Nombre, SKU y precio se toman de Product Service.
2. Order Service valida el usuario (`/internal/users/{id}`) y cada producto (`/internal/products/{id}`) por API.
3. Order Service descuenta el stock real con `/internal/products/stock/reserve`. El descuento es todo o nada y no se aplica dos veces.
4. MySQL registra el usuario y los productos con `sp_registrar_usuario_ref` y `sp_registrar_producto_ref`. Las FK y los triggers rechazan referencias inexistentes o inactivas.
5. El OPERADOR cambia el estado con `PATCH /api/v1/orders/{id}/status`, enviando `{"status":"CONFIRMED","version":0}`. Transiciones permitidas:
   - PENDING → CONFIRMED o CANCELLED
   - CONFIRMED → COMPLETED o CANCELLED

   Al cancelar, el stock vuelve a productos.

Un cliente puede tener como máximo 5 órdenes PENDING a la vez; con más recibe `429`.

## Stock en tiempo real (WebSocket)

Endpoint: `ws://localhost:8080/api/v1/ws/stock`.

1. Abre la conexión desde un origen permitido (`WS_ALLOWED_ORIGINS`) o sin cabecera Origin. Un origen distinto se rechaza con 403.
2. En menos de 5 s envía `{"type":"auth","token":"<JWT>"}`. El servidor responde `{"type":"auth.ok"}`. El token nunca va en la URL.
3. Recibirás `{"type":"stock.update","reason":"order.reserve|order.release|product.update","order_id":...,"items":[{"product_id","sku","stock"}]}` cada vez que una orden descuente stock o una cancelación lo devuelva.
4. Envía `{"type":"ping"}` cada cierto tiempo para mantener la conexión abierta.

Prueba rápida con `websocat`: `websocat ws://localhost:8080/api/v1/ws/stock` y escribe el mensaje de auth.

Modelado de amenazas STRIDE: índice y orden de los documentos en `docs/STRIDE/00_indice.md`.

Más detalle: `api-gateway/docs/GUIA-ENDPOINTS.md` y `docs/GUIA-DOCKER-COMPOSE.md`.
