# 4. Entrega reproducible y endpoints de Órdenes

## Requisitos

- Docker Desktop con Docker Compose v2.
- Node.js 24 para ejecutar las pruebas locales de Users.
- Java 21 para ejecutar las pruebas locales de Orders.
- Postman, opcional, para ejecutar las colecciones completas de API.

Products y las bases de datos se ejecutan dentro de las imágenes declaradas por Dockerfiles y Compose.

## Inicio desde bases vacías

Desde la raíz del repositorio:

1. Para personalizar la configuración local, copia `.env.example` y sustituye los valores de ejemplo. No publiques `.env` ni uses los marcadores de ejemplo en un entorno expuesto:

   ```powershell
   Copy-Item .env.example .env
   ```

2. El Compose local usa `MFA_METHOD=none` para el recorrido rápido de demostración. El environment de Postman no configura el backend. Si `.env` o una variable de PowerShell activa `totp`, aplica el modo local y recrea Users/Gateway:

   ```powershell
   $env:MFA_METHOD = 'none'
   docker compose up -d --build --force-recreate users-seed users gateway
   docker compose exec -T users sh -c 'printf "MFA_METHOD=%s\n" "$MFA_METHOD"'
   ```

   Confirma que el último comando muestre `MFA_METHOD=none`. Para TOTP, usa `MFA_METHOD=totp`; el seed automático de órdenes requiere el modo local sin MFA.
3. Si necesitas empezar con las bases realmente vacías, elimina deliberadamente los volúmenes locales:

   ```powershell
   docker compose down --volumes --remove-orphans
   ```

   Esto elimina todos los datos de las bases locales. Omite el comando si necesitas conservarlos.

4. Ejecuta el seed reproducible completo:

   ```powershell
   & ".\entregables\Seed\seed-completo.ps1"
   ```

   Este script ejecuta `docker compose up --build -d --wait`, vuelve a ejecutar los seeds idempotentes de Users y Products, espera la sincronización de referencias y crea diez órdenes de demostración por la API, distribuidas entre dos clientes seed. Los seeds cargan 10 usuarios, 10 productos y 10 órdenes, con datos relacionados entre servicios; cada cliente recibe como máximo cinco órdenes pendientes. La contraseña proviene de `SEED_USERS_PASSWORD`; sin `.env`, el valor por defecto de Compose es únicamente una credencial de demostración.

También puedes iniciar el stack sin sembrar la orden y ejecutar cada paso:

```powershell
docker compose up --build -d --wait
& ".\entregables\Seed\seed-usuarios.ps1"
& ".\entregables\Seed\seed-productos.ps1"
Start-Sleep -Seconds 35
& ".\entregables\Seed\seed-ordenes.ps1"
```

Las diez órdenes se crean a través de `POST /api/v1/orders`, con el token de cada cliente y el UUID/precio leídos desde los servicios. No se insertan directamente en MySQL. Las marcas `SEED-DEMO-ORDER-001` a `SEED-DEMO-ORDER-010` evitan duplicarlas si el script se repite; las cuentas se reparten para no superar el límite de cinco órdenes PENDING por cliente.

Los seeds originales viven en [`seed.ts`](../../ms-users-nestjs/src/database/seed.ts), [`seed.py`](../../product-service/app/db/seed.py) y [`01-schema.sql`](../../order/db/init/01-schema.sql). Los scripts ejecutables y el orden de ejecución están en [`entregables/Seed`](../Seed/README.md). Al primer arranque, Compose ejecuta usuarios/roles y productos/categorías; Orders crea el esquema al inicializar el volumen MySQL.

Revisa el estado con `docker compose ps`. El Gateway local es `http://localhost:8080` y la base de las APIs es `http://localhost:8080/api/v1`.

## Cuentas de demostración y MFA

Las cuentas seed y sus roles son:

| Cuenta | Rol | Operaciones representativas |
|---|---|---|
| `vrios` | ADMIN | Administra usuarios y roles; consulta órdenes/catálogo; no crea órdenes ni modifica productos. |
| `sherrera` | OPERADOR | Gestiona productos/categorías y cambia estados de órdenes ajenas; no administra usuarios ni crea órdenes. |
| `dparedes` | CLIENTE | Crea órdenes y consulta solo las propias. |

La contraseña es el valor local de `SEED_USERS_PASSWORD`; no se publica una contraseña real en la documentación. Los marcadores de `.env.example` y el fallback del Compose son solo para demostración local.

Con `MFA_METHOD=totp`, el primer login devuelve un QR/desafío y no emite sesión hasta verificar el código de seis dígitos. La colección TOTP tiene puntos de control manuales. No compartas QR, secreto, código, JWT o `.env`. Consulta [`postman/README.md`](../../postman/README.md) para ambos flujos.

## Autenticación de ejemplo

En modo local `MFA_METHOD=none`, el login de una cuenta seed devuelve un `accessToken`:

```http
POST http://localhost:8080/api/v1/auth/login
Content-Type: application/json
```

```json
{
  "identifier": "dparedes",
  "password": "<valor local de SEED_USERS_PASSWORD>"
}
```

Respuesta esperada: `200 OK`, con `accessToken` y el usuario/rol CLIENTE. En modo TOTP se recibe un desafío en vez del token hasta completar la verificación.

## Endpoints de Users

Las operaciones de alta, consulta individual y listado requieren ADMIN. El registro público y el registro Google no crean cuentas sin autorización de ADMIN.

| Operación | Solicitud | Respuesta esperada |
|---|---|---|
| Registrar usuario | `POST /api/v1/users` con `Authorization: Bearer <JWT de ADMIN>` y los datos de `CreateUserDto`, incluido el `roleId` del rol que se asignará. | `201 Created`; el usuario queda sujeto al cambio inicial de contraseña. |
| Consultar usuario | `GET /api/v1/users/<UUID>` con JWT de ADMIN. | `200 OK`; `404` si el usuario no existe. |
| Listar usuarios | `GET /api/v1/users?page=1&limit=5` con JWT de ADMIN. | `200 OK`, con `data` y `meta` de paginación. |

Antes de crear la cuenta, consulta `GET /api/v1/roles` con el JWT ADMIN y copia el UUID del rol deseado en `roleId`. Ejemplo con valores exclusivamente ficticios:

```http
POST http://localhost:8080/api/v1/users
Authorization: Bearer <JWT de ADMIN>
Content-Type: application/json
```

```json
{
  "cedula": "1790012345",
  "nombres": "Usuario",
  "apellidos": "Demostración",
  "fechaNacimiento": "1995-01-20",
  "email": "usuario.demo@example.com",
  "telefono": "0991234567",
  "password": "DemoPass2026!",
  "roleId": "<UUID del rol CLIENTE>"
}
```

La contraseña ilustrativa cumple la política de demostración y la cuenta debe cambiarla en el primer acceso. Reemplaza el UUID de rol por el valor real devuelto por la API. Sin JWT responde `401`; con un rol distinto de ADMIN responde `403`.

## Endpoints de Products

Las rutas de consulta requieren un JWT de un rol conocido (ADMIN, OPERADOR o CLIENTE). Crear/actualizar productos y administrar categorías requiere OPERADOR; ADMIN no puede escribir en el catálogo. El Product Service valida JWT/roles y además valida los datos; un token ausente produce `401` y un rol no autorizado, `403`.

El path canónico de alta/listado es `/api/v1/products`; se conserva `/api/v1/products/` como alias para clientes existentes.

### Registrar un producto

```http
POST http://localhost:8080/api/v1/products
Authorization: Bearer <JWT de OPERADOR>
Content-Type: application/json
```

```json
{
  "sku": "DEMO-POSTMAN-001",
  "nombre": "Producto de demostración",
  "descripcion": "Registro de ejemplo del catálogo",
  "marca": "SecureShop",
  "precio_venta": 19.99,
  "stock": 12,
  "stock_minimo": 2,
  "estado": true
}
```

Respuesta esperada: `201 Created`, con el producto y sus identificadores/fechas generados por el servicio:

```json
{
  "id": "<UUID>",
  "sku": "DEMO-POSTMAN-001",
  "nombre": "Producto de demostración",
  "descripcion": "Registro de ejemplo del catálogo",
  "marca": "SecureShop",
  "precio_venta": "19.99",
  "stock": 12,
  "stock_minimo": 2,
  "estado": true,
  "fecha_creacion": "<fecha ISO-8601>",
  "fecha_actualizacion": "<fecha ISO-8601>",
  "fecha_eliminacion": null
}
```

Un SKU duplicado devuelve `409`; los datos inválidos devuelven `422`.

### Listar productos

```http
GET http://localhost:8080/api/v1/products?page=1&limit=20
Authorization: Bearer <JWT>
```

Respuesta esperada: `200 OK` con un arreglo JSON de productos activos. `page` inicia en 1 y `limit` admite de 1 a 100.

### Consultar un producto

```http
GET http://localhost:8080/api/v1/products/<UUID>
Authorization: Bearer <JWT>
```

Respuesta esperada: `200 OK` con el producto; si no existe o fue eliminado, `404`.

### Actualizar un producto

```http
PATCH http://localhost:8080/api/v1/products/<UUID>
Authorization: Bearer <JWT de OPERADOR>
Content-Type: application/json
```

```json
{
  "precio_venta": 24.50,
  "stock": 8
}
```

Respuesta esperada: `200 OK` con los valores actualizados. Solo se modifican los campos enviados; un precio no positivo o un SKU inválido produce `422`.

Los cuatro recorridos de Products (alta, listado, consulta y actualización), sus permisos y validación de datos tienen pruebas automatizadas en [`test_products_api.py`](../../product-service/tests/test_products_api.py).

## Endpoints de Órdenes

### Health

```http
GET http://localhost:8080/api/v1/health
GET http://localhost:8080/api/v1/health/products
```

Ambas rutas devuelven `200` si los servicios están sanos. Las rutas de órdenes requieren autenticación; sin token responden `401`.

### Crear una orden

Solo CLIENTE puede crear órdenes. El servidor obtiene el propietario del JWT, consulta el producto y calcula precio/subtotal/total.

```http
POST http://localhost:8080/api/v1/orders
Authorization: Bearer <JWT de CLIENTE>
Content-Type: application/json
```

```json
{
  "observations": "Pedido de demostración",
  "items": [
    {
      "productId": "<UUID de PROD-002>",
      "quantity": 1
    }
  ]
}
```

Respuesta esperada: `201 Created`:

```json
{
  "id": "<UUID de orden>",
  "userId": "<UUID de dparedes>",
  "status": "PENDING",
  "observations": "Pedido de demostración",
  "total": 25.90,
  "items": [
    {
      "productId": "<UUID de PROD-002>",
      "productName": "Mouse Inalámbrico",
      "productSku": "PROD-002",
      "unitPrice": 25.90,
      "quantity": 1,
      "subtotal": 25.90
    }
  ],
  "version": 0,
  "createdAt": "<fecha ISO-8601>",
  "updatedAt": "<fecha ISO-8601>"
}
```

ADMIN/OPERADOR reciben `403`; datos inválidos se rechazan antes de persistir; falta de stock responde `409`; dependencia no disponible responde `503`.

### Listar y consultar órdenes

```http
GET http://localhost:8080/api/v1/orders?page=0&size=5
Authorization: Bearer <JWT>

GET http://localhost:8080/api/v1/orders/<UUID>
Authorization: Bearer <JWT>
```

Respuesta esperada: `200 OK`. ADMIN/OPERADOR ven todas las órdenes y CLIENTE solamente las propias. Un CLIENTE que solicita una orden ajena recibe `404`, igual que para una orden inexistente.

### Cambiar estado

Solo OPERADOR puede cambiar el estado de una orden ajena. La transición requiere la versión actual:

```http
PATCH http://localhost:8080/api/v1/orders/<UUID>/status
Authorization: Bearer <JWT de OPERADOR>
Content-Type: application/json
```

```json
{
  "status": "CONFIRMED",
  "version": 0
}
```

Respuesta esperada: `200 OK`, con `status: "CONFIRMED"` y versión incrementada a `1`. Transiciones válidas: `PENDING → CONFIRMED/CANCELLED` y `CONFIRMED → COMPLETED/CANCELLED`. Una transición inválida o una versión obsoleta devuelve `409`; un OPERADOR no cambia una orden propia. Cancelar libera el inventario reservado.

## Pruebas automatizadas y evidencias

Desde la raíz del repositorio, con Compose activo y referencias sincronizadas:

```powershell
& ".\entregables\Pruebas automatizadas\verificar-entrega.ps1"
```

El script comprueba que los seeds declaren al menos 10 usuarios, 10 productos y 10 órdenes repartidas entre dos clientes; ejecuta pruebas de Users, Orders y Products; valida Compose, comprueba que Gateway no exponga `/api/v1/internal`, valida la estructura de las colecciones Postman y verifica triggers/checks con rollback en MySQL. Los registros quedan en [`entregables/Pruebas automatizadas/evidencia`](../Pruebas%20automatizadas/evidencia/). La validación estructural de Postman no sustituye ejecutar el Runner completo; la comprobación de TOTP, rate limit en ráfaga y cuerpo mayor a 5 MiB se realizan manualmente.

## Fuentes de configuración y seeds

- Compose canónico: [`compose.yaml`](../../compose.yaml).
- Valores de entorno de ejemplo: [`.env.example`](../../.env.example).
- Seeds de usuarios: [`seed.ts`](../../ms-users-nestjs/src/database/seed.ts) y [`seed-administracion.ts`](../../ms-users-nestjs/src/database/seed-administracion.ts).
- Catálogo y categorías: [`seed.py`](../../product-service/app/db/seed.py).
- Esquema y privilegios de órdenes: [`01-schema.sql`](../../order/db/init/01-schema.sql).
- Scripts para ejecutar todos los seeds: [`entregables/Seed/README.md`](../Seed/README.md).
- Colecciones y pasos de Postman: [`postman/README.md`](../../postman/README.md).
- Pruebas automatizadas y evidencia: [`entregables/Pruebas automatizadas/README.md`](../Pruebas%20automatizadas/README.md).
