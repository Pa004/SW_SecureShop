# Modelado de amenazas STRIDE de SecureShop — documento consolidado

Documento **canónico** del modelado de amenazas. Cruza cada amenaza con su identificador CWE, la causa raíz que la origina, el control aplicado y la evidencia en el código.

## 0. Fases y trazabilidad entre documentos

El trabajo se hizo en este orden, y los documentos se conservan con ese mismo orden:

| Fase | Documento canónico | Contenido |
|---|---|---|
| 1. Análisis STRIDE | `01_analisis_stride.md` | 36 amenazas, 6 categorías, 3 zonas. **Sin CWE**, como se solicitó inicialmente. IDs estables `A1-…` a `A3-…` |
| 2. CWE + causa raíz | `02_tabla_stride.md`, sección 1 | 44 amenazas con CWE, causa raíz y riesgo. 27 filas derivan de la fase 1; 17 son ampliación |
| 3. Control preventivo | `02_tabla_stride.md`, sección 1 y apéndice A | Control textual por amenaza y catálogo de medidas implementadas |
| 4. Implementación y demostración | `02_tabla_stride.md`, evidencia en código y apéndice C | `archivo:línea` de cada control y estado de la demostración |

La fuente de verdad es este Markdown. La tabla compacta de entrega (`03_tabla_stride.docx` y `03_tabla_stride.pdf`) se regenera con `generar_artefactos.py`; el orden de los archivos se indica en `00_indice.md`.

**Estado de cada fila**

- `Implementado`: el control existe y está activo por defecto.
- `Parcial`: el control existe pero está desactivado por configuración, es incompleto o depende de una comprobación manual.

**Origen**: ID de la fase 1 (`A1-…`, `A2-…`, `A3-…`) o `Ampliación fase 2` cuando la amenaza se identificó al catalogar CWE y no estaba en las 36 originales.

## 1. Matriz amenaza → CWE → causa raíz → control

### S — Spoofing (suplantación de identidad)

| ID | Origen | Componente / Alcance | Amenaza y escenario | CWE | Causa raíz | Riesgo | Control aplicado | Evidencia | Estado |
|---|---|---|---|---|---|---|---|---|---|
| S-01 | A1-S1 | Gateway + Users | Robo del token de sesión: un atacante obtiene el token de un cliente y lo reusa en el gateway para ver y crear pedidos | CWE-294 | Captura y reuso de credenciales de sesión sin invalidación | Alto | Access token de 15 min; refresh rotativo con `familyId`, hash SHA-256 en BD y detección de reuso que revoca la familia y sube `tokenVersion`; cookie HttpOnly/SameSite=Strict (Secure solo en producción); HSTS configurado pero inefectivo sobre el listener HTTP local; access log sin `Authorization` ni cookies | `ms-users-nestjs/src/auth/auth.module.ts:31-34`, `ms-users-nestjs/src/auth/auth.service.ts:421-484`, `ms-users-nestjs/src/auth/auth.controller.ts:30-62`, `api-gateway/traefik.yml:24-29`, `api-gateway/routes.yml:82-83`, `api-gateway/traefik.yml:1-3`, `ms-users-nestjs/src/auth/auth.controller.ts:41-48` | Parcial: HSTS no protege en el stack local |
| S-02 | A2-S1, A2-D1 | Gateway + Users (ecosistema) | Prueba masiva de contraseñas: un programa prueba credenciales filtradas hasta entrar en cuentas reales | CWE-307 | Limitación insuficiente de intentos de autenticación | Alto | 20/min por IP en el gateway (ruta auth) y `ThrottlerModule` en users; bloqueo progresivo de 1 a 30 min desde el 5.º fallo con mensaje genérico; Argon2id con hash ficticio para igualar tiempos; MFA TOTP obligatorio por defecto o email como método configurado | `api-gateway/routes.yml`, `ms-users-nestjs/src/app.module.ts:69-78`, `ms-users-nestjs/src/users/users.service.ts:34,588-619`, `ms-users-nestjs/src/auth/auth.service.ts`, `ms-users-nestjs/src/config/env.schema.ts` | Implementado: producción exige un método MFA y la clave TOTP o las credenciales Gmail/OAuth correspondientes |
| S-03 | A1-T2, A3-S2 | Gateway + servicios (ecosistema) | Suplantación del gateway: un atacante en la red interna envía peticiones directas a órdenes con un `userId` falso | CWE-290 | Confianza incorrecta en la identidad del solicitante | Alto | Ningún servicio confía en el gateway: usuarios, productos y órdenes introspeccionan el JWT en User Service; `userId` se toma del token, nunca del body; solo el gateway publica puerto, enlazado a `127.0.0.1` | `compose.yaml:181-184`, `ms-users-nestjs/src/auth/strategies/jwt.strategy/jwt.strategy.ts:43-45`, `product-service/app/security/dependencies.py:85-104`, `order/src/main/java/ec/edu/espe/order/security/AuthenticationFilter.java:73-74` | Implementado |
| S-04 | A2-S2 | Users | Registrar una cuenta con el correo de otra persona para hacerse pasar por él | CWE-287 | Autenticación incorrecta al registrar la identidad | Medio | Registro limitado a 20/min en gateway y por `ThrottlerModule` en users; la solicitud de registro responde siempre 202 con el mismo mensaje y avisa al correo; TOTP se exige antes de entregar sesión, pero el enrolamiento inicial requiere proteger la contraseña y el QR | `api-gateway/routes.yml`, `ms-users-nestjs/src/users/users.service.ts:37-40,102-121`, `ms-users-nestjs/src/users/users.controller.ts:41-47`, `ms-users-nestjs/src/auth/auth.service.ts` | Parcial: el MFA mitiga el acceso posterior, pero el registro no verifica el correo antes de activar la cuenta |
| S-05 | A1-S2 | Users | Página falsa de SecureShop que captura contraseñas para entrar en la tienda real | CWE-308 | Autenticación de un solo factor | Alto | TOTP RFC 6238 con secreto cifrado AES-256-GCM, QR de enrolamiento, desafío de cinco minutos, cinco intentos, ventana de ±1 período y rechazo de contadores usados. No se emiten tokens hasta verificar. Email sigue como modo alternativo explícito. TOTP no resiste phishing en tiempo real | `ms-users-nestjs/src/auth/totp.ts`, `ms-users-nestjs/src/auth/auth.service.ts`, `ms-users-nestjs/src/auth/auth.controller.ts`, `ms-users-nestjs/src/config/env.schema.ts` | Implementado; requiere proteger y conservar `TOTP_ENCRYPTION_KEY` en los despliegues TOTP |
| S-06 | Ampliación fase 2 | Users | Abuso de la recuperación de contraseña: adivinar o reutilizar un enlace de reset | CWE-640 | Mecanismo débil de recuperación de contraseña | Alto | Token aleatorio de 256 bits guardado solo como SHA-256, TTL 15 min, un enlace vigente por usuario (transacción sin lock de fila), confirmación con `usedAt IS NULL`, `tokenVersion++` y revocación de refresh al usarlo; el token nunca se escribe en logs; solicitud siempre 202 | `ms-users-nestjs/src/users/password-reset.service.ts:16,94-188`, `ms-users-nestjs/src/auth/auth.controller.ts:139-149` | Implementado |
| S-07 | A1-I2, A3-S1 | Users + Products + Gateway | Llamar directamente a endpoints `/internal` entre microservicios para devolver stock o consultar usuarios | CWE-306 | Autenticación ausente en una función crítica | Alto | Claves propias `PRODUCTS_API_KEY`/`ORDERS_API_KEY` de mínimo 32 caracteres, comparadas en tiempo constante; users identifica al llamador y orders auditado por su clave; orders solo envía la suya, no valida entrantes; el gateway no enruta `/internal` (404); la liberación solo devuelve lo reservado por esa orden y una sola vez | `ms-users-nestjs/src/common/security/internal-api-key.ts:12-27`, `ms-users-nestjs/src/internal/guards/internal-api-key.guard.ts:18-38`, `product-service/app/security/internal.py:18-40`, `product-service/app/crud/stock.py:301-361`, `order/src/main/java/ec/edu/espe/order/config/ServiceClientsConfig.java:16-28` | Implementado |
| S-08 | Ampliación fase 2 | Product Service | Secuestro del WebSocket de stock desde otro sitio | CWE-1385 | Validación ausente del `Origin` en WebSocket | Medio | `Origin` validado contra whitelist y rechazado con 403 antes de `accept()`; la conexión no usa cookies: exige mensaje de auth con JWT introspeccionado en User Service; RBAC `READ_ROLES` | `product-service/app/api/v1/endpoints/ws.py:168-239,327-351`, `product-service/app/core/config.py:67-69` | Implementado |
| S-09 | Ampliación fase 2 | Users | Contraseña inicial predecible en cuentas creadas por el administrador | CWE-1393 | Uso de contraseña inicial predecible | Alto | El ADMIN debe enviar una contraseña de 12–128 caracteres, 3 clases y sin cédula, usuario ni correo; la cuenta queda con `mustChangePassword` y el primer login no entrega sesión hasta cambiarla | `ms-users-nestjs/src/common/security/password-policy.ts:9-73`, `ms-users-nestjs/src/users/users.service.ts:140-150`, `ms-users-nestjs/src/auth/auth.service.ts:198-220` | Implementado |

### T — Tampering (manipulación de datos)

| ID | Origen | Componente / Alcance | Amenaza y escenario | CWE | Causa raíz | Riesgo | Control aplicado | Evidencia | Estado |
|---|---|---|---|---|---|---|---|---|---|
| T-01 | A1-T2, A3-S2, A3-T1 | Order Service + MySQL | Cambiar precio o cantidad al crear un pedido | CWE-472 | Control externo de un parámetro considerado inmutable | Alto | El body solo admite `productId` y `quantity` (1–100); nombre, SKU y precio se toman de Product Service; el dueño sale del token; CHECK en MySQL de `quantity 1-100`, `unit_price > 0` y `subtotal = unit_price * quantity` | `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:61-73,283-313`, `order/src/main/java/ec/edu/espe/order/dto/CreateOrderItemRequest.java:10,19-22`, `order/db/init/01-schema.sql:71-73` | Implementado |
| T-02 | A2-T2 | Los tres servicios (ecosistema) | Inyección SQL para insertar o modificar registros | CWE-89 | Neutralización incorrecta de caracteres especiales en comandos SQL | Crítico | Solo ORM/consultas parametrizadas; el `text()` de stock usa bind parameter y `init_db.py` usa SQL estático; lista blanca `^[A-Za-z0-9._-]+$` en sku/código y `SORTABLE` en órdenes; `extra="forbid"` y whitelist de DTOs; `order_app` sin DDL ni DELETE | `product-service/app/crud/stock.py:71-82`, `product-service/app/schemas/common.py:6-29`, `order/src/main/java/ec/edu/espe/order/repository/JdbcReferenceRegistry.java:9-24`, `order/db/init/01-schema.sql:161-166` | Implementado |
| T-03 | A1-E2 | Users + Gateway | Alterar el contenido del token de sesión para cambiar el `sub` | CWE-347 | Verificación incorrecta de la firma criptográfica | Crítico | HS256 fijo, verificación de firma, `iss`, `aud`, `exp` y `typ: access`; `alg=none` rechazado; clave JWT ≥32 caracteres; roles leídos de BD, no del token | `ms-users-nestjs/src/auth/auth.module.ts:31-34`, `ms-users-nestjs/src/auth/strategies/jwt.strategy/jwt.strategy.ts:26,34,43-45`, `ms-users-nestjs/src/config/env.schema.ts:43,67-69` | Implementado |
| T-04 | A3-E2 | Order Service + MySQL | El cliente cambia por su cuenta el estado de un pedido | CWE-841 | Aplicación incorrecta del flujo de estados | Alto | Solo OPERADOR cambia el estado, con `version` para bloqueo optimista (409 si cambió); máquina de estados en la app y repetida en el trigger `trg_orders_bu`; crear la orden ignora cualquier estado enviado | `order/src/main/java/ec/edu/espe/order/entity/OrderStatus.java:6-24`, `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:134-144`, `order/db/init/01-schema.sql:51,101-116` | Implementado |
| T-05 | A1-T1 | Gateway + red (ecosistema) | Interceptar y modificar la comunicación (MITM) | CWE-319 | Transmisión en claro de información sensible | Alto | HSTS configurado pero no emitido sobre HTTP (Traefik escucha HTTP en local); cabeceras CSP y Permissions-Policy; timeouts de entrada y reenvío; único puerto publicado y enlazado a `127.0.0.1`; red interna de Compose sin exponer | `api-gateway/routes.yml:82-83,91-97`, `api-gateway/traefik.yml:5-9`, `compose.yaml:181-184` | Parcial: HSTS no se emite sobre HTTP; el tráfico interno de Docker tampoco usa TLS |
| T-06 | Ampliación fase 2 | Gateway + Products | Insertar un script en la descripción de un producto | CWE-79 | Neutralización incorrecta de entrada durante generación web | Medio | API que responde JSON con `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Referrer-Policy: no-referrer`; longitudes máximas y lista blanca en sku/código; solo ADMIN escribe productos; `escapeHtml` en los correos | `api-gateway/routes.yml:84-86`, `product-service/app/schemas/common.py:6-11`, `product-service/app/api/v1/endpoints/products.py:77,129`, `ms-users-nestjs/src/auth/gmail-sender.service.ts:10,105,121-129` | Implementado |
| T-07 | Ampliación fase 2 | Product Service | Descuento doble o stock negativo por pedidos simultáneos | CWE-362 | Sincronización incorrecta de recursos compartidos | Alto | `SELECT ... FOR UPDATE` ordenado por id y `pg_advisory_xact_lock` por `order_id`; UPDATE condicional `stock >= quantity` sobre producto activo; idempotencia en app por orden (no revalida un payload distinto) y en BD con `UNIQUE(order_id, product_id, movement_type)`; CHECK `stock >= 0` | `product-service/app/crud/stock.py:71-105,165-196,237-252,284-292`, `product-service/app/models/stock_movement.py:25-51`, `product-service/app/models/product.py:28-41` | Implementado |
| T-08 | Ampliación fase 2 | Order Service + MySQL | Registrar órdenes con usuarios o productos inexistentes o inactivos en la otra BD | CWE-20 | Validación de entrada insuficiente | Alto | Tres capas: API valida `/internal/users/{id}` y `/internal/products/{id}`; los procedimientos `sp_registrar_*_ref` copian la referencia validada; MySQL exige FK a `users_ref`/`products_ref` y triggers con SQLSTATE 45000 | `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:209-234`, `order/db/init/01-schema.sql:19-33,49,70,80-150`, `order/src/main/java/ec/edu/espe/order/sync/ReferenceSyncJob.java:51-107` | Implementado |

### R — Repudiation (repudio)

| ID | Origen | Componente / Alcance | Amenaza y escenario | CWE | Causa raíz | Riesgo | Control aplicado | Evidencia | Estado |
|---|---|---|---|---|---|---|---|---|---|
| R-01 | A1-R1, A3-R1 | Order Service + Products | El cliente niega haber hecho un pedido | CWE-778 | Registro insuficiente | Medio | Evento `order.create` en JSON con usuario del token, IP real, `requestId`, total y productos; `stock.reserve` en products con el mismo `order_id` | `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:44-53`, `order/src/main/java/ec/edu/espe/order/audit/AuditLogger.java:50-78`, `product-service/app/api/v1/endpoints/internal.py:74-108` | Implementado |
| R-02 | A2-R1, A2-R2, A3-R2 | Users + Products | El administrador niega haber cambiado precios o datos, o haber consultado datos de clientes | CWE-223 | Omisión de información relevante para seguridad en los registros | Medio | Auditoría de cambios en productos, categorías, usuarios, roles y módulos con actor, IP, valor anterior y nuevo; lecturas administrativas generan eventos; salida por stdout | `ms-users-nestjs/src/common/audit/audit.service.ts:22-60`, `ms-users-nestjs/src/users/users.service.ts:253-305`, `product-service/app/core/audit.py:76-151` | Implementado |
| R-03 | A1-R1, A1-R2 | Los tres servicios + Gateway (ecosistema) | No se puede rastrear quién hizo cada petición | CWE-778 | Registro insuficiente | Medio | `X-Request-Id` validado con regex o generado como UUID, eco en la respuesta y propagado a usuarios/productos; access log JSON del gateway; cada evento de auditoría incluye `requestId`, IP y usuario | `ms-users-nestjs/src/common/middleware/request-id/request-id.middleware.ts:16-35`, `order/src/main/java/ec/edu/espe/order/security/RequestIdFilter.java:29-40`, `product-service/app/core/request_context.py:28-46`, `api-gateway/traefik.yml:19-29` | Implementado |
| R-04 | Ampliación fase 2 | Contenedores | El atacante borra los registros para ocultar el ataque | CWE-732 | Asignación incorrecta de permisos sobre un recurso crítico | Alto | Los servicios no escriben archivos de log: todo va a stdout y lo recoge el motor de contenedores; users y orders usan imágenes multi-stage; products es de una sola etapa; los tres corren como `USER node`/`USER app`, sin root | `ms-users-nestjs/Dockerfile:1-25`, `product-service/Dockerfile:1-14`, `order/Dockerfile:1-17` | Implementado |
| R-05 | Ampliación fase 2 | Users | Varios empleados usan la misma cuenta de administrador | CWE-286 | Gestión incorrecta de cuentas de usuario | Medio | Cuentas personales por empleado creadas por el seed (no existe usuario `admin` genérico); cada acción se audita con el id del usuario; MFA obligatorio en producción | `ms-users-nestjs/src/database/seed.ts:376-448`, `ms-users-nestjs/src/common/audit/audit.service.ts:31-60`, `ms-users-nestjs/src/config/env.schema.ts` | Implementado en producción; depende de la configuración del método MFA seleccionado |
| R-06 | A2-R1 | Users | El cliente niega haber cambiado su dirección de envío | CWE-223 | Omisión de información relevante para seguridad en los registros | Medio | Cambiar email o teléfono exige la contraseña actual y cuenta para el bloqueo; cada cambio se audita con valor anterior y nuevo; cambiar el correo sube `tokenVersion` y cierra las sesiones | `ms-users-nestjs/src/users/dto/update-profile.dto.ts:14-22`, `ms-users-nestjs/src/users/users.service.ts:246-305` | Implementado |

### I — Information disclosure (divulgación de información)

| ID | Origen | Componente / Alcance | Amenaza y escenario | CWE | Causa raíz | Riesgo | Control aplicado | Evidencia | Estado |
|---|---|---|---|---|---|---|---|---|---|
| I-01 | A3-I1 | Order Service | Ver pedidos de otros clientes cambiando el identificador en la URL | CWE-639 | Bypass de autorización mediante clave controlada por el usuario | Alto | Identificadores UUID; un CLIENTE solo lista y lee los suyos; una orden ajena responde 404 igual que una inexistente y genera `order.access_denied` | `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:57-87` | Implementado |
| I-02 | A1-I1, A2-I2 | Los tres servicios (ecosistema) | Mostrar datos sensibles en respuestas o errores | CWE-200, CWE-209 | Exposición de información sensible / error con detalle interno | Alto | `passwordHash`, `googleSub` y campos internos con `select:false` y `@Exclude`; proyecciones explícitas; DTOs de salida y `response_model`; filtro global de excepciones con 500 genérico y detalle solo en logs; `include-stacktrace: never` | `ms-users-nestjs/src/users/entities/user.entity.ts:82-137`, `ms-users-nestjs/src/common/filters/all-exceptions/all-exceptions.filter.ts:17-75`, `product-service/app/main.py:158-218`, `order/src/main/resources/application.yaml:16,20-24` | Implementado |
| I-03 | A2-I1 | Users | Descubrir qué correos están registrados por diferencias de respuesta o de tiempo | CWE-204 | Discrepancia observable en la respuesta | Medio | Login con mensaje y tiempo uniformes (hash Argon2 ficticio) exista o no el usuario; registro y recuperación responden siempre 202 con el mismo mensaje; auditoría sin identificadores | `ms-users-nestjs/src/auth/auth.service.ts:60-101`, `ms-users-nestjs/src/users/users.service.ts:37-40,102-121`, `ms-users-nestjs/src/users/password-reset.service.ts:71-92` | Implementado |
| I-04 | Ampliación fase 2 | Gateway + Products | Copiar todo el catálogo automáticamente | CWE-799 | Control incorrecto de la frecuencia de interacción | Medio | Catálogo exige token; 50 peticiones/s por IP en el gateway; `limit <= 100` en productos; orden determinista | `api-gateway/routes.yml:53-57`, `product-service/app/api/v1/endpoints/products.py:120-128`, `product-service/app/crud/product.py:26-34` | Implementado |
| I-05 | Ampliación fase 2 | Compose + Users | Contraseñas y claves expuestas en el código o en la configuración | CWE-798 | Credenciales embebidas en código o configuración | Crítico | Secretos por variables de entorno con defaults de desarrollo para que el compose funcione solo; en producción el esquema rechaza valores `change_me`/`replace_with` y exige longitudes mínimas; Render genera JWT y claves por servicio | `compose.yaml:13-167`, `ms-users-nestjs/src/config/env.schema.ts:5-19,43,97-108,110-129` | Parcial: los defaults locales son predecibles; no hay `${VAR:?}` |
| I-06 | A2-T2 | Order Service | Inyección SQL para leer datos de otras tablas | CWE-89 | Neutralización incorrecta de caracteres especiales en comandos SQL | Crítico | Consultas parametrizadas; una BD por microservicio; `order_app` solo tiene `SELECT/INSERT/UPDATE` sobre sus tablas y `EXECUTE` de dos procedimientos, sin acceso directo a las tablas de referencia | `order/src/main/java/ec/edu/espe/order/repository/JdbcReferenceRegistry.java:9-24`, `order/db/init/01-schema.sql:161-166`, `compose.yaml:42-58` | Implementado |
| I-07 | Ampliación fase 2 | Product Service | Token de sesión expuesto en la URL del WebSocket | CWE-598 | Método GET con parámetros sensibles en la URL | Medio | El token no se envía en la query string: se exige un primer mensaje `{"type":"auth","token":...}` en 5 s o se cierra con 1008; el evento `stock.update` expone solo `product_id`, `sku` y `stock` | `product-service/app/api/v1/endpoints/ws.py:168-212`, `product-service/app/core/stock_events.py:309-345` | Implementado |

### D — Denial of service (denegación de servicio)

| ID | Origen | Componente / Alcance | Amenaza y escenario | CWE | Causa raíz | Riesgo | Control aplicado | Evidencia | Estado |
|---|---|---|---|---|---|---|---|---|---|
| D-01 | A2-D2 | Gateway + Products | Saturar el catálogo con peticiones y páginas enormes | CWE-770 | Recursos sin límite ni throttling | Medio | Límite por IP en el gateway; `limit <= 100` en todos los listados REST; paginación aplicada en SQL | `api-gateway/routes.yml:53-57`, `product-service/app/api/v1/endpoints/products.py:120-128`, `product-service/app/crud/product.py:26-34` | Implementado |
| D-02 | A1-D1 | Gateway | Saturar la única puerta de entrada | CWE-400 | Consumo incontrolado de recursos | Alto | Rate limiting, timeouts de lectura/escritura contra conexiones lentas y circuit breaker con fallback de 30 s | `api-gateway/traefik.yml:5-9`, `api-gateway/routes.yml:53-77` | Implementado |
| D-03 | A3-D1, A2-D1 | Order Service | Crear pedidos falsos que bloquean el inventario | CWE-770 | Recursos sin límite ni throttling | Alto | Máximo 5 órdenes PENDING por cliente antes de reservar stock (429); solo CLIENTE crea órdenes; cancelar devuelve el stock; registro limitado por IP | `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:45-46,64-68`, `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:41-47` | Implementado |
| D-04 | Ampliación fase 2 | Users | Bloquear a propósito las cuentas de otros clientes | CWE-645 | Mecanismo de bloqueo excesivamente restrictivo | Medio | Bloqueo temporal que crece de 1 a 30 min, nunca permanente, y se reinicia con un acceso correcto; el límite por IP frena al atacante antes de bloquear varias cuentas | `ms-users-nestjs/src/users/users.service.ts:34,588-619`, `api-gateway/routes.yml:60-64` | Implementado |
| D-05 | A3-D2 | Gateway + clientes HTTP (ecosistema) | Caída en cadena entre microservicios | CWE-1088 | Acceso remoto síncrono sin timeout | Alto | Timeouts de 3 s en los clientes HTTP de órdenes y productos; errores de dependencia devuelven 503; circuit breaker y timeouts en Traefik; healthchecks en Compose | `order/src/main/java/ec/edu/espe/order/config/ServiceClientsConfig.java:41-47`, `product-service/app/main.py:116-125`, `api-gateway/routes.yml:71-97`, `compose.yaml:19-23,36-40,53-58,105-110,147-152,174-179` | Parcial: circuit breaker solo en el gateway; ni Order ni Product Service lo tienen |
| D-06 | A1-D2, A2-D2 | Gateway + Order Service | Enviar peticiones demasiado pesadas | CWE-405 | Consumo asimétrico de recursos | Medio | Cuerpo máximo de 5 MB en el gateway (413); máximo 100 ítems por orden; paginación y lista blanca de ordenamiento; índices por `user_id` y `product_id` | `api-gateway/routes.yml:66-69`, `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:31-32,143-149`, `order/db/init/01-schema.sql:53-55,74`, `order/src/main/java/ec/edu/espe/order/client/ProductClient.java:22-23,110-119` | Implementado |
| D-07 | Ampliación fase 2 | Product Service | Abrir miles de conexiones WebSocket o enviar mensajes enormes | CWE-770 | Recursos sin límite ni throttling | Alto | Máximo 200 conexiones (cierre 1013), 5 s para autenticarse, mensajes de 4 KB (cierre 1009), cierre por inactividad de 300 s y timeout de envío de 2 s por cliente; rate limit en el gateway | `product-service/app/core/config.py:71-86`, `product-service/app/api/v1/endpoints/ws.py:122-165,185-196,353-373`, `product-service/app/core/stock_events.py:101-115,151-176`, `api-gateway/routes.yml:27-33` | Implementado |

### E — Elevation of privilege (elevación de privilegios)

| ID | Origen | Componente / Alcance | Amenaza y escenario | CWE | Causa raíz | Riesgo | Control aplicado | Evidencia | Estado |
|---|---|---|---|---|---|---|---|---|---|
| E-01 | A2-E1 | Users + Products | Asignarse el rol de administrador al registrarse (mass assignment) | CWE-915 | Modificación incorrecta de atributos determinados dinámicamente | Crítico | `ValidationPipe` con `whitelist`, `forbidNonWhitelisted` y `forbidUnknownValues` (campo extra → 400); el registro asigna siempre CLIENTE; roles solo por ADMIN en `/user-roles`; `extra="forbid"` en los DTO de productos | `ms-users-nestjs/src/main.ts:54-69`, `ms-users-nestjs/src/users/users.service.ts:140-150`, `product-service/app/schemas/common.py:18-29` | Implementado |
| E-02 | A1-E1, A1-I2, A2-E2 | Los tres servicios (ecosistema) | Usar funciones de administrador sin permiso, saltándose el gateway | CWE-285, CWE-288 | Autorización incorrecta / bypass por ruta alternativa | Crítico | Guards globales con denegación por defecto en usuarios; `require_roles` en productos; `requireKnownRole` y comprobación por rol en órdenes; roles leídos de BD, nunca del token; servicios sin puertos publicados | `ms-users-nestjs/src/app.module.ts:90-119`, `product-service/app/security/dependencies.py:111-152`, `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:134-141`, `compose.yaml:8-179` | Implementado |
| E-03 | Ampliación fase 2 | Users + PostgreSQL | Inyección SQL para asignarse más roles | CWE-89 | Neutralización incorrecta de caracteres especiales en comandos SQL | Crítico | Consultas parametrizadas; ningún otro servicio tiene credenciales de la BD de usuarios; el trigger `trg_user_roles_sod_check` (instalado por el seed con `DB_SYNCHRONIZE=true`) rechaza combinaciones prohibidas incluso con SQL directo; cada alta o baja de rol queda auditada; API con `users_app`, sin DDL | `ms-users-nestjs/src/common/security/role-conflicts.ts:71-158`, `ms-users-nestjs/src/database/seed.ts:604-614`, `ms-users-nestjs/src/config/env.schema.ts:110-129` | Implementado |
| E-04 | Ampliación fase 2 | Users + Orders | Acumular roles que juntos dan demasiado poder | CWE-269 | Gestión incorrecta de privilegios | Alto | CLIENTE no se combina con OPERADOR ni ADMIN: validación en la API (409), trigger PostgreSQL con `FOR UPDATE` y advisory lock, y un OPERADOR no cambia el estado de una orden propia (403) | `ms-users-nestjs/src/common/security/role-conflicts.ts:8-44,71-158,208-239`, `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:110-115` | Implementado |
| E-05 | Ampliación fase 2 | Users + Gateway | Conservar permisos de un rol que ya fue retirado | CWE-613 | Expiración insuficiente de la sesión | Alto | Los roles no viajan en el token: se recargan desde la BD en cada petición; `tokenVersion` invalida sesiones; access tokens de 15 min | `ms-users-nestjs/src/auth/strategies/jwt.strategy/jwt.strategy.ts:43-45,86-96`, `ms-users-nestjs/src/auth/auth.service.ts:405,489`, `ms-users-nestjs/src/auth/auth.module.ts:32` | Implementado |
| E-06 | Ampliación fase 2 | Compose + BD | Conectarse a la BD con el usuario administrador del motor | CWE-250 | Ejecución con privilegios innecesarios | Alto | Un usuario y una BD por microservicio; las APIs nunca usan la cuenta propietaria: `users_app`/`product_app` sin CREATE y `order_app` solo SELECT/INSERT/UPDATE y EXECUTE de 2 procedimientos; el esquema lo crean los contenedores `users-seed` y `products-migrate`; `ddl-auto=validate` | `compose.yaml:3-5,89-91,121-123,161`, `order/db/init/01-schema.sql:161-166`, `product-service/app/core/config.py:20-33`, `product-service/app/main.py:73-105`, `order/src/main/resources/application.yaml:4-9` | Implementado |
| E-07 | A2-E2, A3-T2, A3-E1 | Users + Products + Orders (ecosistema) | Un rol actúa fuera de su función (ADMIN crea órdenes, OPERADOR administra usuarios) | CWE-266 | Asignación incorrecta de privilegios | Alto | Solo CLIENTE crea órdenes (ADMIN y OPERADOR → 403); OPERADOR solo cambia estados de órdenes; endpoints administrativos de usuarios y productos exigen ADMIN; métodos no expuestos de orden devuelven 501 | `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:41-47,92-102`, `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:124-127,155-178`, `product-service/app/api/v1/endpoints/products.py:77,129,154,186,260` | Implementado |

## 2. Glosario de causas raíz por CWE

La columna `Causa raíz` de la matriz resume aquí su significado completo: qué debilidad origina la amenaza y qué puede ocasionar. Es la respuesta a `docs/Especificaciones2.txt:5,11` (el CWE identifica la causa, no solo el nombre).

| CWE | Causa raíz y consecuencia |
|---|---|
| CWE-20 | Validación de entrada insuficiente: datos no verificados llegan a lógica de negocio o SQL y producen estados inválidos. |
| CWE-79 | Entrada no neutralizada antes de generarse como HTML/JSON consumido por un cliente: ejecución de script y robo de sesión. |
| CWE-89 | Caracteres especiales no neutralizados en comandos SQL: lectura, alteración o destrucción de datos. |
| CWE-200 | Información sensible expuesta a un actor no autorizado: divulgación de datos, hashes o configuración interna. |
| CWE-204 | Respuestas observables distintas según exista o no un recurso: enumeración de cuentas y focalización de ataques. |
| CWE-209 | Mensajes de error con detalle interno: revelación de consultas, rutas o estructura de la base. |
| CWE-223 | Omisión de información relevante para seguridad en los registros: imposibilidad de reconstruir quién hizo qué. |
| CWE-250 | Ejecución con privilegios innecesarios: un servicio comprometido controla esquemas o bases enteras. |
| CWE-266 | Asignación incorrecta de privilegios: un rol ejecuta acciones fuera de su función (separación de funciones rota). |
| CWE-269 | Gestión incorrecta de privilegios: acumulación de roles que juntos superan lo permitido. |
| CWE-285 | Autorización incorrecta: un usuario accede a funciones ajenas a su rol. |
| CWE-287 | Autenticación incorrecta: identidad no verificada de forma suficiente al registrar o iniciar sesión. |
| CWE-288 | Bypass de autenticación por ruta o canal alternativo: se evita el control entrando por otro endpoint. |
| CWE-290 | Autenticación por suplantación: confiar en quién llamó en vez de verificar credenciales. |
| CWE-294 | Captura y reuso de credenciales de sesión: un token robado funciona hasta que se revoca. |
| CWE-306 | Autenticación ausente en función crítica: endpoints internos o sensibles llamables sin credenciales. |
| CWE-307 | Intentos de autenticación sin límite: fuerza bruta y credential stuffing. |
| CWE-308 | Autenticación de un solo factor: compromise de la contraseña implica compromiso de la cuenta. |
| CWE-319 | Transmisión en claro de información sensible: interceptación y manipulación en tránsito. |
| CWE-347 | Verificación incorrecta de firma criptográfica: tokens alterados o con `alg=none` son aceptados. |
| CWE-362 | Sincronización incorrecta de recursos compartidos: condiciones de carrera, stock duplicado o negativo. |
| CWE-400 | Consumo incontrolado de recursos: agotamiento de memoria, CPU o conexiones. |
| CWE-405 | Consumo asimétrico de recursos: una petición pequeña obliga a un trabajo desproporcionado. |
| CWE-472 | Control externo de parámetro considerado inmutable: el cliente fija precio, dueño o estado. |
| CWE-598 | Parámetros sensibles en la URL: el token queda en logs, historial y referencias. |
| CWE-613 | Expiración insuficiente de sesión: permisos retirados siguen vigentes hasta que caduca el token. |
| CWE-640 | Recuperación de contraseña débil: tokens predecibles, reutilizables o sin caducidad. |
| CWE-645 | Bloqueo de cuenta excesivamente restrictivo: un atacante puede dejar fuera a los usuarios. |
| CWE-732 | Permisos incorrectos sobre recurso crítico: el atacante elimina o modifica los registros del ataque. |
| CWE-770 | Recursos sin límite ni throttling: abuso de catálogo, registro, órdenes o conexiones WebSocket. |
| CWE-778 | Registro insuficiente: no hay evidencia para atribuir acciones ni investigar incidentes. |
| CWE-798 | Credenciales embebidas en código o configuración: cualquiera con el repositorio obtiene los secretos. |
| CWE-799 | Control incorrecto de la frecuencia de interacción: copia masiva de catálogo o abuso de endpoints. |
| CWE-841 | Flujo de estados aplicado incorrectamente: el cliente cambia estados sin el proceso de negocio. |
| CWE-915 | Modificación incorrecta de atributos dinámicos: mass assignment para asignarse roles. |
| CWE-1088 | Acceso remoto síncrono sin timeout: una dependencia lenta derriba toda la cadena de servicios. |
| CWE-1385 | Validación ausente del `Origin` en WebSocket: un sitio ajeno recibe datos del usuario. |
| CWE-1393 | Contraseña inicial predecible: acceso antes de que el legítimo dueño active la cuenta. |

## Apéndice A — Catálogo de medidas de seguridad implementadas

Todas las medidas presentes en el backend, incluidas las que no corresponden a una fila concreta de la tabla. La columna `Cubre` referencia los IDs de la sección 1.

### A.1 API Gateway (Traefik)

| Medida | CWE | Cubre | Evidencia |
|---|---|---|---|
| Cuota general 50 peticiones/s por IP, burst 100, aplicada a auth/users/products/ws/orders | CWE-770, CWE-400 | D-01, D-02, I-04 | `api-gateway/routes.yml:53-57` |
| Cuota estricta 20/min, burst 10, en login/registro | CWE-307, CWE-287 | S-02, S-04 | `api-gateway/routes.yml:60-64` |
| `maxRequestBodyBytes: 5242880` (5 MB) → 413 | CWE-405 | D-06 | `api-gateway/routes.yml:66-69` |
| Timeouts de entrada: read 30 s, write 60 s, idle 60 s | CWE-400 | D-02 | `api-gateway/traefik.yml:5-9` |
| Timeouts de reenvío: dial 5 s, response header 30 s, idle 90 s | CWE-1088 | D-05 | `api-gateway/routes.yml:91-97` |
| Circuit breaker por ratio de errores y tiempo de respuesta, con fallback de 30 s | CWE-400, CWE-1088 | D-02, D-05 | `api-gateway/routes.yml:71-77` |
| HSTS 1 año e `includeSubdomains` | CWE-319 | S-01, T-05 | `api-gateway/routes.yml:82-83` |
| `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` | CWE-79, CWE-200 | T-06, I-02 | `api-gateway/routes.yml:84-86` |
| `X-Powered-By` y `Server` vacíos | CWE-200 | I-02 | `api-gateway/routes.yml:87-89` |
| Único puerto publicado, enlazado a `127.0.0.1` | CWE-319, CWE-290 | S-03, T-05 | `compose.yaml:181-184` |
| Las rutas `/internal` no se enrutan (404) | CWE-306 | S-07 | `api-gateway/routes.yml:4-45` |
| Access log JSON con `defaultMode=drop`: solo User-Agent, X-Request-Id y X-Forwarded-For | CWE-294, CWE-598 | S-01, I-07 | `api-gateway/traefik.yml:19-29` |
| `X-Request-Id` conservado en el access log | CWE-778 | R-03 | `api-gateway/traefik.yml:26-29` |
| CORS restringido por `CORS_ORIGINS` y IP real con `TRUST_PROXY=1` | CWE-307 | S-02 | `compose.yaml:70-72`, `.env.example:17` |
| Configuración inmutable en runtime (`watch=false`) | — | S-03 | `api-gateway/traefik.yml:11-14` |
| Prioridad 100 en las rutas de auth y WebSocket | — | S-02, S-08 | `api-gateway/routes.yml:9,31` |
| WebSocket sin buffering de cuerpo, solo rate limit | CWE-400 | D-07 | `api-gateway/routes.yml:27-33` |
| Healthcheck `/ping` y arranque condicionado a los tres servicios sanos | — | D-05 | `api-gateway/traefik.yml:16-17`, `compose.yaml:194-198` |

### A.2 User Service (NestJS)

| Medida | CWE | Cubre | Evidencia |
|---|---|---|---|
| JWT HS256 fijo, 900 s, `iss`/`aud`, `typ: access` | CWE-347 | T-03 | `ms-users-nestjs/src/auth/auth.module.ts:31-34`, `ms-users-nestjs/src/auth/strategies/jwt.strategy/jwt.strategy.ts:26,34,43-45` |
| `tokenVersion` emitido y comparado en cada petición | CWE-613 | E-05 | `ms-users-nestjs/src/auth/auth.service.ts:405`, `ms-users-nestjs/src/auth/strategies/jwt.strategy/jwt.strategy.ts:73-75` |
| Refresh con hash SHA-256 en BD, `familyId`, lock pessimista y detección de reuso | CWE-294 | S-01 | `ms-users-nestjs/src/auth/auth.service.ts:421-484`, `ms-users-nestjs/src/auth/refresh-token.entity.ts:4-28` |
| Cookie HttpOnly, SameSite=Strict, Secure en producción y `Cache-Control: no-store` | CWE-294, CWE-598 | S-01, I-07 | `ms-users-nestjs/src/auth/auth.controller.ts:30-62` |
| TOTP RFC 6238: secreto aleatorio, AES-256-GCM en reposo, QR, TTL 5 min, 5 intentos, tolerancia ±1 período y contador anti-replay transaccional | CWE-308, CWE-345 | S-05 | `ms-users-nestjs/src/auth/totp.ts`, `ms-users-nestjs/src/auth/auth.service.ts`, `ms-users-nestjs/src/users/entities/user.entity.ts` |
| MFA por email alternativo: código de 6 dígitos, salt, HMAC-SHA256, TTL 5 min, 5 intentos y `timingSafeEqual` | CWE-308 | S-05 | `ms-users-nestjs/src/auth/auth.service.ts` |
| OAuth con PKCE S256, nonce y state de un solo uso | CWE-308 | S-05 | `ms-users-nestjs/src/auth/auth.service.ts:289-315,386-395` |
| Argon2id en registro, login, cambio, reset y seed; hash ficticio para igualar tiempos | CWE-307, CWE-204 | S-02, I-03 | `ms-users-nestjs/src/auth/auth.service.ts:60-84`, `ms-users-nestjs/src/users/users.service.ts:37-40,102-121,170,474` |
| Política de contraseña 12–128 caracteres, 3 clases, sin cédula/usuario/correo | CWE-521, CWE-1393 | S-09 | `ms-users-nestjs/src/common/security/password-policy.ts:9-73` |
| `mustChangePassword`: el primer login no entrega sesión | CWE-1393 | S-09 | `ms-users-nestjs/src/auth/auth.service.ts:198-220`, `ms-users-nestjs/src/users/users.service.ts:140-150` |
| Bloqueo progresivo 1→30 min, reset tras éxito y mensaje genérico | CWE-307, CWE-645 | S-02, D-04 | `ms-users-nestjs/src/users/users.service.ts:34,588-619` |
| Reset con token de 256 bits solo hasheado, 15 min, un vigente y siempre 202 | CWE-640, CWE-204 | S-06, I-03 | `ms-users-nestjs/src/users/password-reset.service.ts:16,94-188` |
| API key interna comparada con `timingSafeEqual` | CWE-306 | S-07 | `ms-users-nestjs/src/common/security/internal-api-key.ts:3-13`, `ms-users-nestjs/src/internal/guards/internal-api-key.guard.ts:21-35` |
| Guards globales `Throttler → JWT → Roles`, roles desde BD | CWE-285, CWE-288 | E-02, E-05 | `ms-users-nestjs/src/app.module.ts:90-119`, `ms-users-nestjs/src/auth/guards/roles/roles.guard.ts:21-58` |
| Separación de funciones CLIENTE+OPERADOR/ADMIN en aplicación y trigger SQL | CWE-269 | E-04 | `ms-users-nestjs/src/common/security/role-conflicts.ts:8-44,71-158,208-239` |
| `ValidationPipe` con whitelist y `forbidNonWhitelisted` | CWE-915, CWE-20 | E-01, T-08 | `ms-users-nestjs/src/main.ts:54-69` |
| `@Exclude` y `select:false` en campos sensibles; proyecciones explícitas | CWE-200 | I-02 | `ms-users-nestjs/src/users/entities/user.entity.ts:82-137`, `ms-users-nestjs/src/users/users.service.ts:226-244,351-380` |
| Paginación con `@Max(100)` público y `@Max(500)` interno | CWE-770 | D-01, D-06 | `ms-users-nestjs/src/common/dto/pagination-query.dto/pagination-query.dto.ts:12-17` |
| Filtro global de excepciones: 500 genérico, stack solo en logs | CWE-209 | I-02 | `ms-users-nestjs/src/common/filters/all-exceptions/all-exceptions.filter.ts:17-75` |
| Auditoría JSON con actor, IP, `requestId` y `outcome`; campos sensibles excluidos | CWE-223, CWE-778 | R-02, R-03 | `ms-users-nestjs/src/common/audit/audit.service.ts:22-60` |
| `X-Request-Id` validado por regex, UUID de fallback y `AsyncLocalStorage` | CWE-778 | R-03 | `ms-users-nestjs/src/common/middleware/request-id/request-id.middleware.ts:16-35` |
| `ThrottlerModule` global y `@Throttle` por endpoint (login 5/min, reset 3/min, refresh 10/min) | CWE-307, CWE-770 | S-02, D-01 | `ms-users-nestjs/src/app.module.ts:69-78`, `ms-users-nestjs/src/auth/auth.controller.ts:74,112,120,133,146,154,162,174,192-197` |
| Validación de entorno fail-closed: anti `change_me`/`replace_with`, longitudes mínimas y `NODE_ENV=production` por defecto | CWE-798 | I-05 | `ms-users-nestjs/src/config/env.schema.ts:5-19,43,67-69,97-99,110-129` |
| `synchronize` solo con el rol dueño en el seed; SSL con `rejectUnauthorized` | CWE-250 | E-06 | `ms-users-nestjs/src/app.module.ts:42-60`, `ms-users-nestjs/src/database/seed.ts:604-614` |
| CORS acotado, `useSecurityHeaders`, `trust proxy` explícito y Swagger solo en desarrollo | CWE-287 | S-02, I-02 | `ms-users-nestjs/src/main.ts:19-52,89-112` |
| Seed idempotente: no cambia contraseñas ni restaura usuarios borrados | — | R-04 | `ms-users-nestjs/src/database/seed.ts:225-231,376-448` |
| `escapeHtml` y bloqueo de CRLF en los correos | CWE-79 | T-06 | `ms-users-nestjs/src/auth/gmail-sender.service.ts:10,105,121-129` |
| Imagen multi-stage, `npm ci`, `npm prune --omit=dev` y `USER node` | CWE-250 | R-04 | `ms-users-nestjs/Dockerfile:1-19` |

### A.3 Product Service (FastAPI)

| Medida | CWE | Cubre | Evidencia |
|---|---|---|---|
| `HTTPBearer` e introspección del token en User Service `/auth/me` | CWE-290, CWE-347 | S-03, T-03 | `product-service/app/security/dependencies.py:29-104` |
| `X-Internal-Api-Key` y `X-Request-Id` en llamadas internas, timeout 3 s, sin redirects | CWE-306, CWE-1088 | S-07, D-05 | `product-service/app/clients/user_service.py:27-36`, `product-service/app/main.py:116-125` |
| Mapeo de 401/403/429/5xx y timeouts a 401/403/503/502 | CWE-1088 | D-05 | `product-service/app/clients/user_service.py:45-119` |
| `require_roles` con normalización e intersección; 403 por defecto | CWE-285 | E-02, E-07 | `product-service/app/security/dependencies.py:111-152`, `product-service/app/security/roles.py:1-33` |
| Paginación `limit <= 100` REST y `<= 500` interna | CWE-770 | D-01, D-06 | `product-service/app/api/v1/endpoints/products.py:120-128`, `product-service/app/api/v1/endpoints/internal.py:258-266` |
| Lista blanca `^[A-Za-z0-9._-]+$` en sku y código | CWE-20, CWE-89 | T-02, T-08 | `product-service/app/schemas/common.py:6-11`, `product-service/app/schemas/product.py:31` |
| Orden fijo en código, sin campo `sort` controlable por el cliente | CWE-472 | T-01 | `product-service/app/crud/product.py:32,65` |
| ORM y único `text()` con bind parameter | CWE-89 | T-02, I-06 | `product-service/app/crud/product.py:18-34`, `product-service/app/crud/stock.py:71-82` |
| `extra="forbid"` y `reject_explicit_nulls` en los DTO de entrada | CWE-915, CWE-20 | E-01, T-08 | `product-service/app/schemas/common.py:18-61` |
| DTO de salida reducidos y `response_model` en todos los endpoints | CWE-200 | I-02 | `product-service/app/schemas/product.py:68-94`, `product-service/app/api/v1/endpoints/products.py:72` |
| Evento WebSocket limitado a `product_id`, `sku` y `stock` | CWE-200 | I-02 | `product-service/app/core/stock_events.py:309-345` |
| `Origin` validado contra whitelist, 403 antes de `accept()` | CWE-1385 | S-08 | `product-service/app/api/v1/endpoints/ws.py:327-351` |
| Auth por mensaje, token no en URL, TTL 5 s y máximo 4096 caracteres | CWE-598, CWE-306 | I-07, S-08 | `product-service/app/api/v1/endpoints/ws.py:168-239` |
| RBAC `READ_ROLES` en el WebSocket | CWE-285 | E-07 | `product-service/app/api/v1/endpoints/ws.py:68,230-237` |
| Máximo 200 conexiones WebSocket | CWE-770 | D-07 | `product-service/app/core/config.py:71-73`, `product-service/app/core/stock_events.py:101-115` |
| Mensaje máximo 4 KB en app y en uvicorn, cierre 1009 | CWE-400 | D-07 | `product-service/app/core/config.py:81-82`, `product-service/app/api/v1/endpoints/ws.py:122-165`, `product-service/Dockerfile:13-15` |
| Inactividad de 300 s, timeout de envío de 2 s y códigos de cierre 1000/1003/1008/1009/1013 | CWE-400 | D-07 | `product-service/app/core/config.py:78-86`, `product-service/app/api/v1/endpoints/ws.py:242-280,450-529` |
| Auditoría de `ws.connect` y `ws.disconnect` | CWE-778 | R-03 | `product-service/app/api/v1/endpoints/ws.py:89-118,395-435` |
| `SELECT ... FOR UPDATE` ordenado y `pg_advisory_xact_lock` por `order_id` | CWE-362 | T-07 | `product-service/app/crud/stock.py:71-105` |
| UPDATE condicional `stock >= quantity` sobre producto activo | CWE-362 | T-07 | `product-service/app/crud/stock.py:237-252` |
| Idempotencia en app y `UNIQUE(order_id, product_id, movement_type)` en BD | CWE-362 | T-07 | `product-service/app/crud/stock.py:165-196,284-292`, `product-service/app/models/stock_movement.py:25-43` |
| CHECK `stock >= 0`, `quantity > 0` y `movement_type` restringido | CWE-20 | T-01, T-07 | `product-service/app/models/product.py:28-41`, `product-service/app/models/stock_movement.py:44-51` |
| Liberación solo de lo reservado y rollback ante excepción | CWE-362 | T-07 | `product-service/app/crud/stock.py:294-308,335-361` |
| `require_internal_key` con `hmac.compare_digest` y router oculto en OpenAPI | CWE-306 | S-07 | `product-service/app/security/internal.py:19-32`, `product-service/app/api/v1/endpoints/internal.py:51-62` |
| `DB_INIT_SCHEMA=False`: la API no ejecuta DDL y aborta si faltan tablas | CWE-250 | E-06 | `product-service/app/core/config.py:20-33`, `product-service/app/main.py:73-105` |
| Handler global: detalle técnico solo en servidor, `DataError` → 422 genérico | CWE-209 | I-02 | `product-service/app/main.py:158-218` |
| `X-Request-Id` validado contra log injection (CWE-117) | CWE-117 | R-03 | `product-service/app/core/request_context.py:28-46` |
| Imagen slim con `useradd --system app` y `USER app` | CWE-250 | R-04 | `product-service/Dockerfile:1-12` |
| Healthcheck `/health` y `pg_isready` | — | D-05 | `product-service/app/main.py:275-289` |

### A.4 Order Service (Spring Boot)

| Medida | CWE | Cubre | Evidencia |
|---|---|---|---|
| Introspección del JWT en User Service y denegación por defecto salvo `/health` | CWE-290, CWE-306 | S-03, E-02 | `order/src/main/java/ec/edu/espe/order/security/AuthenticationFilter.java:23-24,41-44` |
| Bearer de máximo 4096 caracteres con regex de JWT compacto; 401 con `WWW-Authenticate` y auditoría | CWE-306, CWE-778 | S-03, R-03 | `order/src/main/java/ec/edu/espe/order/security/AuthenticationFilter.java:30-33,49-59,78-84` |
| `userId` tomado del token, nunca del body | CWE-472 | T-01 | `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:61-73` |
| API key interna de mínimo 32 caracteres en todas las llamadas salientes | CWE-306 | S-07 | `order/src/main/java/ec/edu/espe/order/config/ServiceClientsConfig.java:16,21-28,48` |
| Roles conocidos, `requireKnownRole`, crear solo CLIENTE y cambiar estado solo OPERADOR | CWE-285, CWE-266 | E-02, E-07 | `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:41-47,92-102,134-141` |
| Orden ajena responde 404 y dispara `order.access_denied` | CWE-639 | I-01 | `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:83-87` |
| Operador no puede cambiar una orden propia | CWE-269 | E-04 | `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:110-115` |
| Métodos no expuestos (`replace`, `addItem`, `removeItem`, `softDelete`) → 501 | CWE-266 | E-07 | `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:124-127,155-178` |
| `@Version` y validación de versión → 409 | CWE-841 | T-04 | `order/src/main/java/ec/edu/espe/order/entity/Order.java:49-51`, `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:134-138` |
| Máquina de estados en la app, en CHECK y en trigger `trg_orders_bu` | CWE-841 | T-04 | `order/src/main/java/ec/edu/espe/order/entity/OrderStatus.java:6-24`, `order/db/init/01-schema.sql:51,101-116` |
| Máximo 5 órdenes PENDING por cliente → 429 | CWE-770 | D-03 | `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:45-46,64-68` |
| Validación de usuario y producto por API interna antes de reservar | CWE-20 | T-08 | `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:209-234` |
| Snapshot de nombre, SKU y precio desde Product Service | CWE-472 | T-01 | `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:283-290` |
| Bean Validation en DTO y lista blanca `SORTABLE` | CWE-20, CWE-472 | T-01, T-08 | `order/src/main/java/ec/edu/espe/order/dto/CreateOrderItemRequest.java:16-22`, `order/src/main/java/ec/edu/espe/order/controller/OrderController.java:31-32,143-149` |
| Respuestas inmutables, sin entidades JPA expuestas | CWE-200 | I-02 | `order/src/main/java/ec/edu/espe/order/dto/OrderResponse.java:12-23` |
| `CALL` con parámetros enlazados, sin concatenación de SQL | CWE-89 | T-02, I-06 | `order/src/main/java/ec/edu/espe/order/repository/JdbcReferenceRegistry.java:9-24` |
| FK y triggers a `users_ref`/`products_ref`; procedimientos con regex de UUID | CWE-20 | T-08 | `order/db/init/01-schema.sql:19-33,49,70,80-150` |
| CHECK de total, estado, versión, cantidad, precio y subtotal; `UNIQUE(order_id, product_id)` | CWE-20 | T-01, T-04 | `order/db/init/01-schema.sql:50-52,68,71-73` |
| Mapeo de SQLSTATE 45000/45001/1452/3819 a 422/409 con detalle solo en log | CWE-209 | I-02 | `order/src/main/java/ec/edu/espe/order/exception/ApiExceptionHandler.java:32-37,107-147` |
| Timeouts de 3 s en clientes HTTP y fallo cerrado con 503 | CWE-1088 | D-05 | `order/src/main/java/ec/edu/espe/order/config/ServiceClientsConfig.java:41-47`, `order/src/main/resources/application.yaml:38` |
| Reserva atómica, compensación `releaseQuietly` y liberación al cancelar | CWE-362 | T-07 | `order/src/main/java/ec/edu/espe/order/service/impl/OrderServiceImpl.java:85-101,129-152,236-260` |
| Cuerpo de error de Product Service leído con límite de 4096 bytes | CWE-400 | D-06 | `order/src/main/java/ec/edu/espe/order/client/ProductClient.java:22-23,110-119` |
| Sincronización de referencias con `PAGE_SIZE=500` y `MAX_PAGES=2000` | CWE-20 | T-08 | `order/src/main/java/ec/edu/espe/order/sync/ReferenceSyncJob.java:29-43,51-107` |
| `X-Request-Id` validado, puesto en MDC y propagado a usuarios/productos | CWE-778 | R-03 | `order/src/main/java/ec/edu/espe/order/security/RequestIdFilter.java:24,29-40`, `order/src/main/java/ec/edu/espe/order/config/ServiceClientsConfig.java:49-56` |
| `include-stacktrace/message/binding-errors: never` | CWE-209 | I-02 | `order/src/main/resources/application.yaml:16,20-24` |
| `ddl-auto: validate` y `open-in-view: false` | CWE-250 | E-06 | `order/src/main/resources/application.yaml:4-9` |
| Auditoría JSON con actor, IP, `requestId`, recurso y resultado | CWE-223, CWE-778 | R-01, R-03 | `order/src/main/java/ec/edu/espe/order/audit/AuditLogger.java:20-35,50-78` |
| Imagen JRE con `USER app` y `no-new-privileges: true` | CWE-250 | R-04 | `order/Dockerfile:1,8,11-19`, `order/docker-compose.yml:30-31` |
| Healthcheck `/health` excluido del filtro de autenticación | — | D-05 | `order/src/main/java/ec/edu/espe/order/controller/HealthController.java:8-15` |

### A.5 Transversal (Compose, bases de datos y secretos)

| Medida | CWE | Cubre | Evidencia |
|---|---|---|---|
| Separación de roles: dueño para migración/seed y usuario de API solo DML | CWE-250 | E-06 | `compose.yaml:3-5,62-96,112-127,154-166`, `db/postgres-init/01-app-role.sh:8-34` |
| Secretos obligatorios con `${VAR:?}` en Compose | CWE-798 | I-05 | `compose.yaml:13,15,30,32,47,48,77,79,80,90,92,122,137,141,159,166` |
| Healthchecks en los siete servicios persistentes con `depends_on` condicionado | CWE-1088 | D-05 | `compose.yaml:19-23,36-40,53-58,105-110,147-152,174-179,194-198` |
| Red interna: solo el gateway publica puerto | CWE-319, CWE-290 | S-03, T-05 | `compose.yaml:8-179,181-184` |
| Logs solo en stdout, sin archivos ni volúmenes de log | CWE-732 | R-04 | `ms-users-nestjs/src/common/audit/audit.service.ts:31-60`, `product-service/app/core/audit.py:27-68` |
| Scripts `initdb` ejecutados solo al crear el volumen y seeds idempotentes | — | R-04 | `compose.yaml:18,35,52`, `db/postgres-init/01-app-role.sh:5-8`, `ms-users-nestjs/src/database/seed.ts:225-231` |
| `.env` excluido de git y del contexto Docker | CWE-798 | I-05 | `.gitignore:1-3`, `order/.dockerignore:2-3` |

## Apéndice B — Medidas del análisis por integrante no incluidas en la tabla

El análisis de la fase 1 propuso controles que no aparecen en la tabla de la fase 2. Se conservan aquí con su estado real. A2-T1 (IDOR de perfil) y A3-I2 (costo/márgenes) son las dos amenazas de fase 1 sin fila propia en fase 2.

| Medida propuesta | Origen | Zona del análisis | Estado | Observación |
|---|---|---|---|---|
| Verificar en el servidor que el ID del perfil pertenece al usuario autenticado | A2-T1 | User Service | Implementado sin fila propia | `ms-users-nestjs/src/users/users.service.ts:246-305` toma el ID del usuario autenticado |
| DTOs públicos que filtren costo del proveedor o márgenes | A3-I2 | Product y Order | Parcial | `response_model` filtra campos; el modelo no expone costo ni márgenes |
| Firma de solicitudes críticas | — | Cliente y Gateway | No implementado | Se compensa con autenticación, whitelist de DTO y checks en BD |
| Validación de dominio en el cliente | A1-S2 | Cliente y Gateway | No implementado | Fuera del alcance: la evaluación es solo backend |
| Registro de solicitudes rechazadas con ID de correlación | A1-R2 | Cliente y Gateway | Parcial | Hay access log JSON y `X-Request-Id`, pero no un evento de auditoría dedicado a rechazos |
| Política deny by default y pruebas de configuración de rutas | A1-E1 | Cliente y Gateway | Parcial | Denegación por defecto en los tres servicios; no hay tests automatizados de rutas |
| Verificación de correo antes de activar la cuenta | A2-S2 | User Service | No implementado | El registro es público con correo arbitrario; contradice la mitigación de S-04 |
| CAPTCHA | A2-S1, A2-D1 | User Service | No implementado | Se compensa con rate limiting y bloqueo progresivo |
| mTLS / service mesh | A3-S1 | Product y Order | No implementado | La autenticación entre servicios usa `X-Internal-Api-Key` de 32 caracteres |
| Historial de versiones del producto con usuario responsable | A3-R2 | Product y Order | Parcial | La auditoría guarda valor anterior y nuevo, pero no hay un historial consultable |
| Confirmación por correo del pedido | A3-R1 | Product y Order | No implementado | Solo se audita `order.create` y se registran movimientos de stock |
| Expiración de pedidos impagos | A3-D1 | Product y Order | No implementado | Existe límite de 5 órdenes PENDING, pero no expiración temporal |
| Reintentos con backoff | A3-D2 | Product y Order | No implementado | Hay timeouts de 3 s y circuit breaker en el gateway, sin backoff |
| WAF / protección anti-DDoS | A1-D1 | Cliente y Gateway | No implementado | Se compensa con rate limiting, circuit breaker y límites de cuerpo en Traefik |

## Apéndice C — Trazabilidad fase 1 → fase 2 y demostración

### C.1 Puente de las 36 amenazas a las 44 filas

| ID fase 1 | Amenaza (fase 1) | ID canónico | Relación |
|---|---|---|---|
| A1-S1 | Robo de token JWT | S-01 | Equivalente |
| A1-S2 | Suplantación del API Gateway | S-05 | Equivalente |
| A1-T1 | Modificación de solicitudes HTTP en tránsito | T-05 | Equivalente |
| A1-T2 | Manipulación de headers | S-03, T-01 | Fusionada |
| A1-R1 | Negación de acciones realizadas | R-01, R-03 | Equivalente |
| A1-R2 | Logs incompletos en el Gateway | R-03 | Parcial |
| A1-I1 | Mensajes de error detallados | I-02 | Equivalente |
| A1-I2 | Exposición de rutas internas | S-07, E-02 | Fusionada |
| A1-D1 | Inundación de solicitudes (flood) | D-02 | Equivalente |
| A1-D2 | Payloads excesivamente grandes | D-06 | Equivalente |
| A1-E1 | Bypass de autenticación en el Gateway | E-02 | Parcial |
| A1-E2 | Manipulación de claims del JWT | T-03 | Equivalente |
| A2-S1 | Credential stuffing | S-02 | Equivalente |
| A2-S2 | Registro con identidad ajena | S-04 | Equivalente |
| A2-T1 | Modificación de datos de otro usuario (IDOR perfil) | — | Sin equivalente en fase 2; control en `ms-users-nestjs/src/users/users.service.ts:246-305` |
| A2-T2 | Inyección SQL en el registro | T-02, I-06 | Equivalente |
| A2-R1 | Cambio de datos sin trazabilidad | R-06, R-02 | Equivalente |
| A2-R2 | Administrador niega haber consultado datos | R-02 | Equivalente |
| A2-I1 | Enumeración de usuarios | I-03 | Equivalente |
| A2-I2 | Listado expone datos sensibles | I-02 | Equivalente |
| A2-D1 | Registro masivo automatizado | S-04, D-03 | Parcial |
| A2-D2 | Consulta de listado sin paginación | D-01, D-06 | Fusionada |
| A2-E1 | Asignación masiva de rol (mass assignment) | E-01 | Equivalente |
| A2-E2 | Acceso de usuario normal a "Listar usuarios" | E-02, E-07 | Equivalente |
| A3-S1 | Servicio interno falso | S-07 | Parcial: control distinto (API key, no mTLS) |
| A3-S2 | Pedido a nombre de otro usuario | T-01, S-03 | Equivalente |
| A3-T1 | Alteración del precio en el pedido | T-01 | Equivalente |
| A3-T2 | Actualización no autorizada de productos | E-07 | Equivalente |
| A3-R1 | Cliente niega haber hecho un pedido | R-01 | Equivalente |
| A3-R2 | Cambios de producto sin autor | R-02 | Equivalente |
| A3-I1 | Consulta de pedidos ajenos (IDOR) | I-01 | Equivalente |
| A3-I2 | Exposición de datos internos del producto | — | Sin equivalente en fase 2; ver apéndice B |
| A3-D1 | Creación masiva de pedidos | D-03 | Equivalente |
| A3-D2 | Fallo en cascada entre servicios | D-05 | Equivalente |
| A3-E1 | Cliente accede a "Registrar productos" | E-07 | Equivalente |
| A3-E2 | Cambio de estado del pedido | T-04 | Equivalente |

Resumen: 27 equivalente, 3 fusionada, 4 parcial, 2 sin equivalente = 36 amenazas de fase 1. Las 44 filas de fase 2 = 27 filas con origen en fase 1 + 17 ampliaciones.

### C.2 Demostración disponible

`docs/Especificaciones2.txt:9,11` exige demostrar el funcionamiento, no solo citar el código. Estado real:

| ID | Evidencia de prueba | Resultado |
|---|---|---|
| S-09 | `ms-users-nestjs/src/common/security/password-policy.spec.ts:11-50` | Test automatizado (no se ejecuta en CI) |
| T-01, T-04, E-02, E-07, I-01, D-03 | `order/src/test/java/ec/edu/espe/order/OrderSecurityTests.java:107-315` | Tests con mocks: 401, RBAC, 404, `sort` → 400, versiones y transiciones |
| T-08 | `order/src/test/java/ec/edu/espe/order/sync/ReferenceSyncJobTests.java:65-128` | Test con mocks de sincronización de referencias |
| I-05, E-06 | `ms-users-nestjs/src/config/env.schema.spec.ts:12-45` | Test de secretos de ejemplo rechazados |
| D-05, S-03 | `.github/workflows/ci.yml:33-39` | Smoke en CI: health y 401 sin token |
| T-03, E-01, E-06, T-07 | Sin test | Las afirmaciones "probado" del artefacto histórico se retiraron: no hay evidencia versionada de `alg=none` → 401, campo extra → 400, `permission denied` ni de la prueba de concurrencia de stock |

El resto de las filas tiene evidencia de código pero no demostración automatizada. Product Service no tiene tests (`product-service/requirements.txt` no incluye pytest) y `.github/workflows/ci.yml` no ejecuta `npm test`, `mvn test` ni pytest.

## Apéndice D — Decisiones de consolidación

1. El análisis STRIDE de 36 amenazas se conserva sin CWE en `01_analisis_stride.md`, con IDs estables y enlace a la fase 2.
2. La fase 2 tiene 44 filas: 27 con origen trazable y 17 marcadas como ampliación.
3. La fuente de verdad es este Markdown; el `.docx` y el `.pdf` entregables se regeneran con `generar_artefactos.py` en versión compacta de 6 columnas.
4. La tabla compacta del paper lleva `Categoría | Amenaza | CWE | Causa raíz | Control | Componente`; el escenario, el riesgo, la evidencia y la demostración viven aquí.
5. La numeración de los archivos (`00` a `03`) indica el orden de las fases; la "Tabla 6" es el número de tabla del paper.
