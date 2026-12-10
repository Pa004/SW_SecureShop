# SecureShop

SecureShop es una tienda compuesta por servicios de usuarios, productos, órdenes y facturas, usando PostgreSQL, FastApi y NestJs.  Detrás de un API Gateway Traefik. El alcance es únicamente el backend y los servicios se ejecutan juntos con Docker Compose.

## Integrantes y aportes

| Integrante      | Aportes principales                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Pablo Dominguez | Desarrollo e integración de las APIs de usuarios, productos y órdenes; configuración del gateway, Compose, bases de datos y seeds. |
| Steven Egas     | Modelado de amenazas STRIDE/CWE, controles de seguridad, MFA TOTP con QR, automatización de Postman y documentación de las pruebas. |

## Inicio rápido

Necesitas Docker y Compose v2. Desde esta carpeta, inicia el sistema:

```bash
docker compose up --build -d --wait
```

No necesitas crear `.env` para el inicio rápido: Compose aplica valores locales de demostración y la contraseña seed coincide con el environment Postman **Sin MFA**. Si quieres personalizar credenciales, copia `.env.example` a `.env` (PowerShell: `Copy-Item .env.example .env`), reemplaza los valores de ejemplo y actualiza `seed_password` en el environment Postman. Estos valores son únicamente para desarrollo local.

La API base es `http://localhost:8080/api/v1`; puedes probarla con Postman, curl o websocat. La documentación estructurada según la evaluación, incluido el modelado STRIDE, está en [entregables/README.md](entregables/README.md).

### Probar con Postman

El Compose local usa `MFA_METHOD=none` por defecto para que el recorrido Postman sin MFA funcione directamente con `docker compose up`. Este modo es solo para desarrollo local y no se debe exponer. También existe un recorrido TOTP; consulta [postman/README.md](postman/README.md) para elegirlo.

Durante el inicio:

- `users-seed` crea los roles y usuarios de demostración. Repetirlo no restablece contraseñas ni recupera cuentas eliminadas.
- Product Service carga el catálogo de prueba cuando `PRODUCT_ENABLE_SEED=true`.
- Al crear por primera vez el volumen de MySQL, se ejecuta `order/db/init/01-schema.sql` para preparar tablas, relaciones, restricciones, triggers, procedimientos y permisos de base de datos.
- La colección Postman sin MFA crea una orden de demostración por la API después de crear usuarios y productos. Así se comprueban las referencias entre servicios, el precio consultado al catálogo y la reserva real de inventario; no se inserta una orden directamente en SQL.

Si ya tenías una base local con los usuarios demo anteriores, el seed no los renombra ni los elimina: crea las nuevas cuentas y conserva los datos existentes. Para borrar todos los datos locales y volver a inicializar las bases, ejecuta:

```bash
docker compose down --volumes
```

## Cuentas de demostración

Las cuentas comparten la contraseña definida en `SEED_USERS_PASSWORD`. Si no existe `.env`, Compose usa la contraseña local que ya está configurada en el environment Postman **Sin MFA**.

| Usuario                     | Rol      | Permisos principales                                                                                        |
| --------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| `vrios`                   | ADMIN    | Administra usuarios y roles; consulta órdenes y catálogo; no crea órdenes ni modifica productos          |
| `sherrera`, `mcardenas` | OPERADOR | Gestiona productos/categorías y cambia estados de órdenes ajenas; no administra usuarios ni crea órdenes |
| `dparedes`, `ctorres`   | CLIENTE  | Crea órdenes y consulta únicamente las propias                                                            |

Para dar de alta a un cliente:

1. Un ADMIN envía `POST /api/v1/users` con una contraseña inicial de al menos 12 caracteres, distinta de la cédula, el usuario y el correo, y `roleId` asignado a CLIENTE.
2. Con MFA habilitado, verifica TOTP o enrola la app si aún no tiene factor; la API no entrega tokens antes de confirmar MFA.
3. La cuenta nueva recibe `requiresPasswordChange` después de MFA. Envía `POST /api/v1/auth/password-change-required` con `challengeId` y `newPassword` para elegir la contraseña definitiva y continuar el inicio de sesión.

### Autenticación multifactor (backend)

El Compose local desactiva MFA por defecto para acelerar las pruebas de demostración en localhost. Selecciona la colección y el environment **Sin MFA** de Postman. No uses este modo con datos reales ni en entornos expuestos; el backend rechaza `MFA_METHOD=none` fuera de `USERS_NODE_ENV=development`.

Para exigir TOTP, configura `MFA_METHOD=totp` en `.env` o en la variable de entorno antes de iniciar/recrear `users-seed`, `users` y `gateway`. El primer login correcto devuelve un QR y no emite sesión; escanéalo con una app autenticadora y confirma el código de seis dígitos con `POST /api/v1/auth/totp/verify`. Los siguientes inicios piden el código vigente. El desafío vence en cinco minutos, permite hasta cinco intentos y se consume al verificarse. `MFA_METHOD=email` conserva el método anterior por correo como alternativa configurable; requiere Gmail/OAuth y `EMAIL_MFA_ENABLED=true`.

Configura `TOTP_ENCRYPTION_KEY` en `.env` con un valor aleatorio propio de al menos 32 caracteres (puedes generarlo con `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`) y mantenlo estable: cifra el secreto TOTP guardado en la base. Para producción, usa un secreto de alta entropía y configura `MFA_METHOD=totp`; nunca uses el valor de ejemplo. Los controles están descritos en [entregables/Documentos/03_controles_backend.md](entregables/Documentos/03_controles_backend.md), y los pasos de Postman en [postman/README.md](postman/README.md).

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

## Productos: registrar, consultar, listar y actualizar

Product Service ofrece `POST /api/v1/products/` para registrar, `GET /api/v1/products/` para listar, `GET /api/v1/products/{id}` para consultar y `PATCH /api/v1/products/{id}` para actualizar. Las consultas permiten ADMIN, OPERADOR y CLIENTE; todas las operaciones de escritura del catálogo requieren OPERADOR, nunca ADMIN. La documentación incluye ejemplos de solicitud y respuesta en [05_reproduccion_y_endpoints.md](entregables/Documentos/05_reproduccion_y_endpoints.md), y estos cuatro recorridos tienen pruebas automatizadas.

## Actualizaciones de stock por WebSocket

El endpoint es `ws://localhost:8080/api/v1/ws/stock`.

1. Conéctate desde un origen incluido en `WS_ALLOWED_ORIGINS` o sin cabecera Origin; otros orígenes reciben `403`.
2. En cinco segundos, envía `{"type":"auth","token":"<JWT>"}`. El servidor confirma con `{"type":"auth.ok"}`. No incluyas el token en la URL.
3. La conexión recibe `stock.update` cuando se reserva o libera inventario o se actualiza un producto.
4. Envía `{"type":"ping"}` periódicamente para conservar la conexión.

Prueba el canal con `websocat ws://localhost:8080/api/v1/ws/stock` y envía el mensaje de autenticación.

Consulta [entregables/Documentos/05_reproduccion_y_endpoints.md](entregables/Documentos/05_reproduccion_y_endpoints.md) para el arranque y las operaciones HTTP, y [postman/README.md](postman/README.md) para los recorridos automatizados.

## Seeds desde bases vacías

Los seeds de Users y Products corren durante el inicio de Compose; el script [seed-completo.ps1](entregables/Seed/seed-completo.ps1) prepara 10 usuarios, 10 productos y 10 órdenes de ejemplo vía API. Las órdenes se distribuyen entre dos clientes, cinco por cuenta, para respetar el límite de órdenes pendientes. Para una instalación local realmente vacía, primero elimina deliberadamente los volúmenes con `docker compose down --volumes --remove-orphans` (esto borra los datos locales) y luego ejecuta:

```powershell
& ".\entregables\Seed\seed-completo.ps1"
```

Consulta [entregables/Seed/README.md](entregables/Seed/README.md) para ejecutar cada seed, el orden, la cuenta demo y la sincronización de referencias entre servicios.

## Pruebas reproducibles

Las pruebas automatizadas están organizadas en [entregables/Pruebas automatizadas/](<entregables/Pruebas%20automatizadas/>). Para correrlas:

1. Inicia el stack con `docker compose up --build -d --wait` y espera a que Orders sincronice las referencias.
2. Desde la raíz, ejecuta:

   ```powershell
   & ".\entregables\Pruebas automatizadas\verificar-entrega.ps1"
   ```

   Ejecuta pruebas de Users, Orders y Products, valida Compose y los scripts Postman, y comprueba el `CHECK` y el rollback en MySQL.
3. La evidencia queda en `entregables\Pruebas automatizadas\evidencia\validacion-*.log`.

Para ejecutar una comprobación puntual: `node ".\entregables\Pruebas automatizadas\validar-postman.js"` valida los exports; `& ".\entregables\Pruebas automatizadas\validar-integridad-mysql.ps1"` prueba la restricción y el rollback reales (requiere Compose activo y referencias sincronizadas). Consulta [entregables/Pruebas automatizadas/README.md](<entregables/Pruebas%20automatizadas/README.md>) para detalles y cobertura.
