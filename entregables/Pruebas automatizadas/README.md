# Pruebas y evidencias

## Pruebas automatizadas

Desde la raíz del repositorio, ejecuta:

```powershell
& ".\entregables\Pruebas automatizadas\verificar-entrega.ps1"
```

El script ejecuta las pruebas de Users, Orders y Products, valida la configuración Compose y compila los scripts de ambas colecciones Postman. También comprueba directamente en MySQL que el `CHECK` de cantidad rechaza un ítem inválido y que el rollback deja la orden temporal sin persistir. La comprobación de base de datos requiere que `docker compose up --build -d --wait` ya esté activo y que el job de sincronización de referencias haya terminado.

La validación de MySQL usa una transacción que siempre termina con `ROLLBACK`; no crea datos persistentes ni borra volúmenes.

## Cobertura funcional ya incluida en el código

- [`OrderSecurityTests.java`](../../order/src/test/java/ec/edu/espe/order/OrderSecurityTests.java): 26 casos de autenticación, permisos, propiedad de órdenes, creación válida, rechazo de roles, stock, cambios de estado, concurrencia optimista y compensación ante errores.
- [`ReferenceSyncJobTests.java`](../../order/src/test/java/ec/edu/espe/order/sync/ReferenceSyncJobTests.java): 3 casos de sincronización de referencias.
- [`OrderApplicationTests.java`](../../order/src/test/java/ec/edu/espe/order/OrderApplicationTests.java): carga del contexto.
- [`test_products_api.py`](../../product-service/tests/test_products_api.py): alta, listado, consulta y actualización de productos, validación de datos y permisos; ejecutadas dentro de la imagen de Product Service.
- Pruebas de Users: [`src/`](../../ms-users-nestjs/src/) y [`test/`](../../ms-users-nestjs/test/), ejecutadas con `npm test`.
- Las restricciones reales de MySQL están definidas en [`01-schema.sql`](../../order/db/init/01-schema.sql).

## Resultados observados

Los últimos resultados reproducibles se guardan en [`evidencia/`](evidencia/). Vuelve a ejecutar el script para producir un registro actualizado en esa carpeta.

## Límite de cobertura STRIDE

La matriz [`02_matriz_stride.md`](../Documentos/02_matriz_stride.md) vincula las amenazas a las pruebas disponibles y señala qué verificaciones son manuales y cuáles automatizadas. La ejecución de esta carpeta demuestra los recorridos automatizados actuales y añade la prueba real de MySQL; no equivale a una prueba individual de cada uno de los 44 controles STRIDE. Las filas pendientes de test deben permanecer identificadas como brechas, no como evidencia de éxito.
