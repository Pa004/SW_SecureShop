# Análisis STRIDE — fase 1 (36 amenazas)

Este documento conserva el **primer análisis STRIDE**, anterior a la catalogación CWE. Tiene exactamente 36 amenazas (2 por categoría y 3 zonas de la arquitectura: Cliente y API Gateway, User Service, Product Service y Order Service). No tiene columna CWE por decisión deliberada: la catalogación CWE es la fase siguiente.

La columna `ID canónico` genera la trazabilidad hacia `02_tabla_stride.md`, donde cada amenaza quedó anclada a un CWE, a su causa raíz, a un control y a su evidencia en código. Los IDs `A1-…`, `A2-…` y `A3-…` son estables y se usan en el apéndice C del documento canónico.

Fuente: primer análisis STRIDE de SecureShop, conservado sin CWE para respetar el orden de las fases.

## Integrante 1 — Cliente y API Gateway

| ID | Categoría | Amenaza | Escenario | Riesgo | Mitigación (fase 1) | ID canónico |
|---|---|---|---|---|---|---|
| A1-S1 | Spoofing | Robo de token JWT | Un atacante intercepta el token del usuario y lo reutiliza en el Gateway | Alto | HTTPS/TLS, tokens de vida corta, refresh tokens y revocación | S-01 |
| A1-S2 | Spoofing | Suplantación del API Gateway | Un sitio falso imita el endpoint del Gateway para capturar credenciales | Alto | Certificados TLS válidos, HSTS y validación de dominio en el cliente | S-05 |
| A1-T1 | Tampering | Modificación de solicitudes HTTP en tránsito | Un ataque MITM altera el cuerpo de una petición entre el cliente y el Gateway | Alto | TLS 1.2+ obligatorio y firma de solicitudes críticas | T-05 |
| A1-T2 | Tampering | Manipulación de headers | El atacante altera headers como X-User-Id para engañar a los servicios internos | Alto | El Gateway reescribe los headers de identidad a partir del token validado | S-03, T-01 |
| A1-R1 | Repudiation | Negación de acciones realizadas | Un usuario niega haber enviado ciertas solicitudes | Medio | Logs centralizados en el Gateway con usuario, IP y timestamp | R-01, R-03 |
| A1-R2 | Repudiation | Logs incompletos en el Gateway | No se registran las solicitudes rechazadas, lo que impide rastrear ataques | Medio | Registrar todas las solicitudes (éxito y error) con un ID de correlación | R-03 (parcial) |
| A1-I1 | Information Disclosure | Mensajes de error detallados | El Gateway devuelve stack traces o rutas internas de los servicios | Medio | Mensajes de error genéricos y detalle solo en los logs internos | I-02 |
| A1-I2 | Information Disclosure | Exposición de rutas internas | Se descubren endpoints de los microservicios accesibles sin pasar por el Gateway | Alto | Red privada para los servicios; solo el Gateway queda expuesto | S-07, E-02 |
| A1-D1 | Denial of Service | Inundación de solicitudes (flood) | Bots envían miles de peticiones por segundo al Gateway | Alto | Rate limiting, WAF y protección anti-DDoS | D-02 |
| A1-D2 | Denial of Service | Payloads excesivamente grandes | Se envían cuerpos JSON enormes que agotan la memoria | Medio | Límite de tamaño de request y timeouts | D-06 |
| A1-E1 | Elevation of Privilege | Bypass de autenticación en el Gateway | Una ruta mal configurada no exige token | Crítico | Política "deny by default" y pruebas de configuración de rutas | E-02 (parcial) |
| A1-E2 | Elevation of Privilege | Manipulación de claims del JWT | Se cambia role: user por role: admin con un algoritmo none | Crítico | Validar la firma y el algoritmo (rechazar none) con claves robustas | T-03 |

## Integrante 2 — User Service

| ID | Categoría | Amenaza | Escenario | Riesgo | Mitigación (fase 1) | ID canónico |
|---|---|---|---|---|---|---|
| A2-S1 | Spoofing | Credential stuffing | Se usan credenciales filtradas de otros sitios para iniciar sesión | Alto | MFA, bloqueo por intentos fallidos y CAPTCHA | S-02 |
| A2-S2 | Spoofing | Registro con identidad ajena | Alguien registra una cuenta con el correo de otra persona | Medio | Verificación de correo antes de activar la cuenta | S-04 |
| A2-T1 | Tampering | Modificación de datos de otro usuario | Se altera el ID en la petición para editar el perfil de otra persona (IDOR) | Alto | Verificar en el servidor que el ID pertenece al usuario autenticado | Sin equivalente en fase 2 |
| A2-T2 | Tampering | Inyección SQL en el registro | Payloads SQL en los campos del formulario de registro | Crítico | Consultas parametrizadas/ORM y validación de entradas | T-02, I-06 |
| A2-R1 | Repudiation | Cambio de datos sin trazabilidad | Un usuario niega haber cambiado su correo o contraseña | Medio | Auditoría de cambios en el perfil y notificación por correo | R-06, R-02 |
| A2-R2 | Repudiation | Administrador niega haber consultado datos | No queda registro de quién consultó información de usuarios | Medio | Logs de auditoría de accesos a datos personales | R-02 |
| A2-I1 | Information Disclosure | Enumeración de usuarios | Los mensajes de error revelan si un correo existe | Medio | Mensajes genéricos y respuestas con tiempo uniforme | I-03 |
| A2-I2 | Information Disclosure | Listado expone datos sensibles | "Listar usuarios" devuelve hashes de contraseña o datos personales | Alto | DTOs que filtren campos y paginación con control de acceso | I-02 |
| A2-D1 | Denial of Service | Registro masivo automatizado | Bots crean miles de cuentas falsas | Medio | CAPTCHA y rate limiting en el registro | S-04 (parcial) |
| A2-D2 | Denial of Service | Consulta de listado sin paginación | Se pide listar todos los usuarios y se satura la base de datos | Medio | Paginación obligatoria y límite máximo por página | D-01, D-06 |
| A2-E1 | Elevation of Privilege | Asignación masiva de rol (mass assignment) | El usuario envía "rol":"admin" en el JSON de registro | Crítico | Lista blanca de campos aceptados; el rol se asigna solo en el servidor | E-01 |
| A2-E2 | Elevation of Privilege | Acceso de usuario normal a "Listar usuarios" | Un endpoint administrativo carece de verificación de rol | Alto | Control de acceso basado en roles (RBAC) en cada endpoint | E-02, E-07 |

## Integrante 3 — Product Service y Order Service

| ID | Categoría | Amenaza | Escenario | Riesgo | Mitigación (fase 1) | ID canónico |
|---|---|---|---|---|---|---|
| A3-S1 | Spoofing | Servicio interno falso | Un servicio malicioso se hace pasar por Order Service ante Product Service | Alto | mTLS entre microservicios y service mesh | S-07 (control distinto: API key) |
| A3-S2 | Spoofing | Pedido a nombre de otro usuario | Se crea un pedido enviando el userId de otra persona | Alto | Tomar el userId del token, nunca del cuerpo de la petición | T-01, S-03 |
| A3-T1 | Tampering | Alteración del precio en el pedido | El cliente envía un precio modificado al crear el pedido | Crítico | Calcular el precio en el servidor consultando Product Service | T-01 |
| A3-T2 | Tampering | Actualización no autorizada de productos | Un usuario sin permisos modifica el precio o el stock | Alto | RBAC: solo administradores pueden actualizar productos | E-07 |
| A3-R1 | Repudiation | Cliente niega haber hecho un pedido | Disputa sobre un pedido sin evidencia | Medio | Registro firmado del pedido (usuario, fecha, IP) y confirmación por correo | R-01 |
| A3-R2 | Repudiation | Cambios de producto sin autor | No se sabe quién modificó un precio | Medio | Historial de versiones del producto con el usuario responsable | R-02 |
| A3-I1 | Information Disclosure | Consulta de pedidos ajenos (IDOR) | Se cambia el ID del pedido en la URL y se ven datos de otro cliente | Alto | Validar la propiedad del pedido e identificadores no secuenciales (UUID) | I-01 |
| A3-I2 | Information Disclosure | Exposición de datos internos del producto | La API devuelve el costo del proveedor o márgenes | Medio | Respuestas con DTOs públicos y filtrado de campos | Sin equivalente en fase 2 |
| A3-D1 | Denial of Service | Creación masiva de pedidos | Bots crean pedidos que bloquean el stock | Alto | Rate limiting por usuario y expiración de pedidos no pagados | D-03 |
| A3-D2 | Denial of Service | Fallo en cascada entre servicios | Order Service se cae al esperar a Product Service saturado | Alto | Circuit breaker, timeouts y reintentos con backoff | D-05 |
| A3-E1 | Elevation of Privilege | Cliente accede a "Registrar productos" | Endpoint de administración sin control de rol | Alto | Autorización por rol validada en el Gateway y en el servicio | E-07 |
| A3-E2 | Elevation of Privilege | Cambio de estado del pedido | El usuario marca su pedido como "pagado" o "enviado" | Crítico | Solo procesos internos o administradores pueden cambiar estados | T-04 |

## Trazabilidad hacia la fase 2

- 27 filas de la tabla consolidada tienen origen en estas 36 amenazas; algunas reciben varias (por ejemplo, R-02 recibe A2-R1, A2-R2 y A3-R2).
- 17 filas son **ampliación de fase 2**: S-06, S-08, S-09, T-06, T-07, T-08, R-04, R-05, I-04, I-05, I-07, D-04, D-07, E-03, E-04, E-05 y E-06.
- A2-T1 (IDOR de perfil) y A3-I2 (costo/márgenes del producto) no tienen fila propia en la fase 2; sus controles se documentan en el apéndice A del documento canónico y en el apéndice B como medida parcial / no implementada.

El detalle completo del puente, con el tipo de relación de cada una de las 36 amenazas, está en `02_tabla_stride.md`, apéndice C.
