# 2. Backend, autorización y controles de seguridad

## Operaciones de Orders

| Método y ruta | Propósito | Autorización y reglas |
|---|---|---|
| `GET /api/v1/orders` | Listar órdenes paginadas | ADMIN y OPERADOR ven todas; CLIENTE solo las propias. |
| `GET /api/v1/orders/{id}` | Consultar una orden | ADMIN y OPERADOR pueden consultar; CLIENTE solo la propia. Una ajena responde `404`. |
| `POST /api/v1/orders` | Crear una orden con ítems | Solo CLIENTE; el propietario sale del token verificado. |
| `PATCH /api/v1/orders/{id}/status` | Cambiar estado | Solo OPERADOR y nunca una orden propia. Requiere `version` actual. |
| Rutas de reemplazo, edición de ítems y borrado | No disponibles | Responden `501`; no se exponen como operaciones de negocio activas. |

Roles:

- **ADMIN:** gestiona usuarios/roles; consulta órdenes y catálogo; no crea órdenes ni modifica productos/categorías.
- **OPERADOR:** crea/actualiza productos y categorías, consulta el catálogo y cambia el estado de órdenes ajenas; no administra usuarios ni crea órdenes.
- **CLIENTE:** crea órdenes y ve solamente las propias.

En Product Service, `PRODUCT_WRITE_ROLES`, `CATEGORY_WRITE_ROLES` y `PRODUCT_CATEGORY_WRITE_ROLES` contienen solo `OPERADOR`; `READ_ROLES` permite lectura a los roles autenticados conocidos.

## Zero Trust

El sistema no toma como prueba de identidad la red, una cabecera arbitraria del Gateway ni un `userId` de la petición:

1. Cada servicio protegido valida el Bearer JWT mediante User Service y obtiene identidad/roles verificados.
2. Orders toma el actor del principal autenticado y consulta la propiedad de cada orden concreta; conocer el UUID no concede acceso.
3. El cambio de estado vuelve a revisar el rol, la propiedad, la versión y la transición en la solicitud.
4. Orders valida usuario y producto en sus servicios antes de persistir, y considera fallos/timeout de dependencias como errores, no como referencias válidas.
5. Los endpoints internos usan claves API dedicadas. El Gateway no enruta `/internal`.
6. La base vuelve a validar referencias mediante procedimientos, FK y triggers.

## Mínimo privilegio

- **Roles de negocio:** ADMIN gestiona usuarios/roles; OPERADOR gestiona el catálogo y cambia estados de órdenes ajenas; CLIENTE crea/consulta órdenes propias.
- **Orden Service y MySQL:** `order_app` puede leer/insertar/actualizar `orders` e `order_items` y ejecutar los procedimientos de referencia. No tiene DDL, `DELETE` físico ni acceso directo a `users_ref` y `products_ref`.
- **PostgreSQL:** el dueño crea esquema/migraciones; las API usan usuarios `*_app` limitados a DML.
- **Contenedores:** imágenes ejecutan el proceso con usuario no root; solo Gateway publica puerto en Compose y lo enlaza a loopback en local.
- **Configuración:** `.env` queda fuera de Git; `.env.example` contiene marcadores y no debe usarse como almacén de secretos reales.

## Shift Left

La integración continua en [ci.yml](../../.github/workflows/ci.yml) valida Compose, ejecuta pruebas de Users, Orders y Products, levanta el stack y comprueba healthchecks y que Orders rechace llamadas sin token. La ejecución local reproducible está descrita en [04_integridad_y_pruebas.md](04_integridad_y_pruebas.md) y en [Pruebas automatizadas](../Pruebas%20automatizadas/README.md).

La suite de Product Service verifica alta, listado, consulta, actualización, validación y autorización de productos. La colección Postman verifica recorridos de integración; la colección sin MFA requiere exclusivamente un backend de desarrollo local configurado con `MFA_METHOD=none`.

## Defensa en profundidad y auditoría

- Gateway: rate limit general y de autenticación, límite de cuerpo de 5 MB, timeouts, circuit breaker, headers de seguridad y access log con campos permitidos.
- Users: Argon2id, MFA, bloqueo progresivo, validación estricta, JWT de corta duración y refresh token rotativo.
- Products: autorización por rol, límites de paginación, bloqueo transaccional e idempotencia para movimientos de stock.
- Orders: validación de rol y propietario, valores comerciales calculados por servidor, timeout de dependencias, compensación de stock y validación optimista.
- Bases de datos: separación de cuentas propietarias y cuentas de aplicación, restricciones estructurales y transacciones.
- Auditoría: eventos estructurados JSON con actor, IP, recurso, resultado y `requestId`. No se registran contraseñas, tokens, códigos MFA ni claves API.

## Autenticación multifactor

El servicio Users usa TOTP RFC 6238 cuando `MFA_METHOD=totp`; el Compose local selecciona explícitamente `none` para el inicio rápido de demostración. `none` solo se admite en desarrollo y no debe usarse con datos reales ni entornos expuestos. Con TOTP, el primer acceso puede devolver un QR de enrolamiento; hasta confirmar un código válido no se emite sesión. Los secretos TOTP se cifran en base de datos con AES-256-GCM y `TOTP_ENCRYPTION_KEY`, que debe ser aleatoria, estable y secreta. TOTP reduce el riesgo de robo de contraseña, pero no evita por sí solo el phishing en tiempo real.
