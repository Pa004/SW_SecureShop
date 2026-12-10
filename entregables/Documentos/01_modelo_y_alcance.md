# 1. Modelo de amenazas STRIDE: alcance y arquitectura

## Alcance del backend

SecureShop es un sistema de microservicios de tienda. Este análisis se concentra en la creación, consulta y cambio de estado de órdenes, y en los servicios de usuarios y productos que verifican la identidad, los permisos, los productos, los precios y el inventario.

La arquitectura evaluada contiene:

- **API Gateway (Traefik):** entrada HTTP pública del entorno local; enruta `/api/v1` y aplica límites y timeouts.
- **User Service (NestJS y PostgreSQL):** usuarios, roles, autenticación, JWT, MFA y endpoints internos de identidad.
- **Product Service (FastAPI y PostgreSQL):** catálogo, precios, inventario y reserva/liberación de stock.
- **Order Service (Spring Boot y MySQL):** órdenes, ítems, autorización por recurso y transiciones de estado.
- **Clientes:** Postman/curl para llamadas HTTP y la app autenticadora TOTP para el segundo factor.

El análisis es escrito y tabular; no incluye diagramas.

## Actores

| Actor | Identidad y permisos relevantes |
|---|---|
| CLIENTE | Usuario autenticado; crea órdenes y lista/consulta solo las propias. |
| OPERADOR | Recaudador autenticado; gestiona productos/categorías y cambia estados de órdenes ajenas. Solo lee usuarios; no crea órdenes ni administra usuarios. |
| ADMIN | Administra usuarios y roles; consulta todas las órdenes y el catálogo, pero no escribe productos/categorías ni crea órdenes o cambia su estado. |
| Servicio interno | Users, Products y Orders se autentican entre sí con JWT introspectado y claves API internas; no se confía en un `userId` enviado por el cliente. |
| Atacante externo o interno | Puede enviar peticiones malformadas, repetir credenciales, manipular identificadores o intentar llamar a servicios internos. El modelo no presupone que una red interna sea confiable. |

Los nombres y roles de demostración se cargan desde los seeds: `vrios` (ADMIN), `sherrera` y `mcardenas` (OPERADOR), `dparedes` y `ctorres` (CLIENTE). La contraseña se configura localmente mediante `SEED_USERS_PASSWORD`.

## Activos

- Contraseñas, secretos TOTP, claves de cifrado, claves API internas, JWT y refresh tokens.
- Identidad del actor, roles, propiedad de la orden y separación de funciones.
- Órdenes, ítems, cantidades, precios unitarios históricos, totales y versiones.
- Existencias y movimientos de inventario, incluidas las reservas idempotentes.
- Datos personales y de contacto de usuarios; catálogo, precios y referencias de usuario/producto.
- Evidencia de auditoría y correlación de solicitudes.
- Disponibilidad e integridad de Users, Products, Orders y sus bases de datos.

## Puntos de entrada y dependencias

| Entrada o dependencia | Operaciones relevantes |
|---|---|
| Gateway `/api/v1/auth/*` | Login, enrolamiento/verificación MFA, refresh y logout. |
| Gateway `/api/v1/orders` | Crear, listar y consultar órdenes. |
| Gateway `/api/v1/orders/{id}/status` | Solicitar una transición de estado. |
| Gateway `/api/v1/products/*` y `/api/v1/categories/*` | Consultar catálogo; las escrituras exigen OPERADOR. |
| Rutas internas Users/Products | Validar usuarios/productos, reservar/liberar stock y sincronizar referencias; requieren autenticación interna y no se publican en el Gateway. |
| PostgreSQL Users/Products | Persisten identidad, roles, catálogo y stock. |
| MySQL Orders | Persiste órdenes, ítems, referencias, checks, claves foráneas, triggers y permisos de `order_app`. |
| Authenticator TOTP | Genera códigos temporales RFC 6238 para completar el login. |

## Límites de confianza

1. **Cliente → Gateway:** toda entrada se considera no confiable; se aplican autenticación, validación, autorización, límites de cuerpo y rate limiting.
2. **Gateway → microservicios:** el enrutamiento no convierte al Gateway en autoridad de identidad. Users, Products y Orders verifican el JWT mediante User Service.
3. **Servicio → servicio:** las llamadas internas usan claves API propias y timeouts; las respuestas y referencias se validan antes de usarse.
4. **Aplicación → base de datos:** MySQL vuelve a comprobar referencias e invariantes con FK, `CHECK` y triggers. La cuenta de Orders no tiene permisos de DDL ni acceso directo a tablas de referencia.
5. **Configuración local → despliegue expuesto:** `MFA_METHOD=none` solo se admite con `USERS_NODE_ENV=development`; no es un modo de producción.

La matriz de [02_matriz_stride.md](02_matriz_stride.md) selecciona 18 amenazas, tres por categoría STRIDE, y relaciona cada una con CWE, control, implementación y una prueba verificable.
