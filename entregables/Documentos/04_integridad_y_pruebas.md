# 3. Integridad de órdenes y pruebas

## Validaciones en el backend

`POST /api/v1/orders` valida antes de persistir:

- El cuerpo incluye `items` no vacío, con máximo 100 ítems.
- Cada ítem requiere `productId` UUID y `quantity` entre 1 y 100.
- No se permite repetir el mismo producto en dos ítems de la orden.
- `observations` admite hasta 500 caracteres.
- No se aceptan como fuente de verdad el dueño, nombre, SKU, precio, subtotal o total enviados por el cliente.
- El dueño se obtiene del JWT validado; Orders confirma que el usuario existe y está activo.
- Orders consulta cada producto activo y disponible en Product Service; toma allí nombre, SKU y precio.
- El servidor calcula subtotales y total con `BigDecimal`.
- Antes de reservar, verifica el máximo de cinco órdenes PENDING del cliente.

## Restricciones de MySQL

El esquema canónico está en [`order/db/init/01-schema.sql`](../../order/db/init/01-schema.sql). Define:

- Claves primarias para `orders` y `order_items`.
- FK de `orders.user_id` a `users_ref`; FK de `order_items.order_id` a `orders`; FK de `order_items.product_id` a `products_ref`.
- `NOT NULL` en identidad, estado, versión, importe y campos obligatorios de ítems.
- `CHECK`: total no negativo; versión no negativa; estados válidos; cantidad de 1 a 100; precio unitario positivo; subtotal igual a precio × cantidad.
- `UNIQUE(order_id, product_id)` para evitar duplicar un producto en una orden.
- Triggers para referencias activas y transiciones permitidas de estado.
- Procedimientos `sp_registrar_usuario_ref` y `sp_registrar_producto_ref`; `order_app` solo recibe permiso `EXECUTE` para mantener sus privilegios mínimos.

MySQL no puede declarar claves foráneas a las bases PostgreSQL de otros servicios. Por eso se replica una referencia mínima en `users_ref`/`products_ref`, se sincroniza desde las APIs internas y se valida con FK/triggers.

## Atomicidad, dependencias y compensación

Las llamadas HTTP se realizan antes de abrir la transacción de persistencia. Orders reserva todo el stock en una llamada idempotente; después una transacción MySQL registra referencias y persiste la orden con sus ítems mediante `saveAndFlush` y cascade. Si la persistencia falla, la aplicación solicita liberar la reserva y propaga el error. La operación de cancelación actualiza estado/version y libera stock; un fallo de la dependencia revierte el cambio de estado.

Las llamadas HTTP a servicios tienen timeout de 3 segundos. Un producto/usuario inexistente o inactivo produce rechazo; una dependencia indisponible falla cerrada con `503`. No se persiste una orden con un precio enviado por el cliente ni una orden parcialmente guardada.

## Pruebas que exige la evaluación

| Caso | Verificación | Resultado esperado |
|---|---|---|
| Creación válida | `clienteCreatesOrderReservingStockAndRegisteringReferences` en [OrderSecurityTests.java](../../order/src/test/java/ec/edu/espe/order/OrderSecurityTests.java). | `201`; propietario del token; estado `PENDING`; total calculado; reserva de stock y referencias registradas. |
| Falta de autorización | `adminCannotCreateOrder`, `operadorCannotCreateOrder`, `clienteCannotChangeStatus`. | `403`; la operación no modifica la orden ni reserva stock no autorizado. |
| Datos inválidos | `requestWithMoreThanOneHundredItemsIsRejectedBeforeDependenciesOrPersistence`, `missingVersionIs400`, `sortByInternalFieldIs400` y límites de DTO. | `400` antes de consultar dependencias o persistir; base sin fila parcial. |
| Restricción directa de base de datos | Ejecutar `.\entregables\Pruebas automatizadas\validar-integridad-mysql.ps1`. | MySQL rechaza usuario/producto inexistente por triggers y `quantity=0` por `ck_items_quantity` (`ERROR 3819`). |
| Reversión de transacción | El script MySQL intenta crear órdenes/ítems inválidos dentro de transacciones y consulta cada UUID temporal tras `ROLLBACK`. | Conteos temporales en cero; ningún registro parcial queda persistido. |
| Límite de órdenes pendientes | `fifthPendingOrderIsAllowedButSixthIsRejectedBeforeStockReservation`. | La sexta orden responde `429`, no se persiste y no invoca reserva de inventario. |
| Dependencia/compensación | `productServiceDownOnReserveIs503AndCompensates` y `persistenceFailureAfterReserveReleasesStockAndMapsDbValidationTo422`. | `503`/`422`, orden ausente y reserva compensada. |
| Cambio de estado | `invalidTransitionIs409`, `staleVersionIs409`, `terminalStateCannotChange` y `cancelWhenReleaseFailsIs503AndKeepsStatus`. | `409` para transición/version inválida; fallo de liberación deja estado original. |
| Alta, listado, consulta y actualización de productos | [`test_products_api.py`](../../product-service/tests/test_products_api.py) ejercita las rutas HTTP de Products con almacenamiento aislado, validación de respuesta y roles. | `201` en alta; `200` al listar/consultar/actualizar; `401/403` sin sesión o con rol no permitido; datos inválidos reciben `422`. |

### Ejecutar pruebas y consultar resultados

Desde la raíz, con Compose activo y referencias ya sincronizadas:

```powershell
& ".\entregables\Pruebas automatizadas\verificar-entrega.ps1"
```

El script ejecuta Users, Orders y Products, valida `compose.yaml`, compila los scripts Postman, comprueba que Gateway devuelve `404` para la ruta interna, prueba los triggers/checks y rollback reales en MySQL, y guarda un registro en [evidencia](../Pruebas%20automatizadas/evidencia/). Las pruebas de MySQL usan transacciones con rollback y no dejan datos persistentes.

## Cobertura STRIDE y alcance de la evidencia

La matriz [02_matriz_stride.md](02_matriz_stride.md) relaciona cada una de las 18 amenazas con controles concretos y pruebas por nombre. Los casos añadidos cubren:

- **Users:** límite/guard del login, challenges TOTP sin emitir sesión, error genérico entre usuario inexistente y contraseña incorrecta, mensaje de reset uniforme, redacción de hashes/tokens en auditoría y validación del request-id.
- **Orders:** spoofing de propietario/precio, límite de cinco pendientes, rechazo de 101 ítems antes de dependencias/persistencia, respuesta sin stacktrace, request-id válido/malformado y evento de creación con actor/correlación sin Bearer token.
- **Products:** JSON de auditoría con actor/recurso/resultado/request-id y serialización de valores controlados en una sola línea.
- **MySQL/Gateway:** rechazo y rollback de referencias inexistentes; verificación de ruta interna no publicada en Gateway; comprobación estructural de los límites configurados para autenticación y tamaño de cuerpo.

La verificación automática comprueba la configuración de rate limit (no ejecuta una ráfaga HTTP), el límite de cuerpo de 5 MiB (no envía un cuerpo >5 MiB) y el formato/aserciones declaradas por los scripts Postman. El Runner completo de Postman y una verificación real de segundo factor TOTP requieren ejecutarse manualmente; no se contabilizan como ejecutados por `validar-postman.js`.
