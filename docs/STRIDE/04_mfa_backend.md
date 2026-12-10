# MFA de SecureShop: modelado STRIDE y controles backend

## Alcance

Este documento describe el segundo factor en el servicio de usuarios. La verificación, los desafíos y la emisión de tokens se realizan en el backend; no requiere una interfaz web. El factor configurado es un código de un solo uso enviado al correo asociado a la cuenta; introducirlo demuestra que el usuario puede acceder a ese buzón.

En producción, `EMAIL_MFA_ENABLED=true` es obligatorio y también se requieren `GMAIL_SENDER_EMAIL`, `GMAIL_REFRESH_TOKEN`, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. Si falta el MFA o alguna credencial, la validación de configuración impide que el servicio de usuarios inicie. En desarrollo el MFA permanece optativo para conservar el arranque local sin Gmail; actívalo expresamente para probar el envío real.

## Amenazas, CWE y controles

| STRIDE | Amenaza | CWE | Control y prevención | Implementación |
|---|---|---|---|---|
| Spoofing | Acceso con una contraseña robada, reutilizada o capturada en una página falsa | CWE-308 (autenticación de un solo factor) | Exigir prueba de posesión del buzón además de la contraseña. No entregar access ni refresh tokens hasta verificar el código | `AuthService.afterPrimary`, `verifyEmail` e `issueSession` |
| Spoofing | Adivinar códigos de verificación para completar un inicio ajeno | CWE-307 (limitación insuficiente de intentos) | Código aleatorio de seis dígitos, expiración de cinco minutos, cinco intentos, throttling de endpoint y comparación en tiempo constante | `AuthService.afterPrimary` y `verifyEmail`; `AuthController` |
| Tampering | Alterar el identificador de desafío, reutilizar un código o confirmar un desafío de otra cuenta | CWE-345 (validación insuficiente de autenticidad de datos) | UUID de desafío ligado al usuario, correo y versión del token; desafío de un solo uso; los fallos consumen intentos y el desafío expirado se rechaza | `auth_challenges`; transacción con bloqueo pesimista en `AuthService.verifyEmail` |
| Elevation of Privilege | Saltarse la segunda etapa obteniendo o renovando sesión antes de completar MFA | CWE-841 (aplicación incorrecta del flujo de estados) | La contraseña solo crea un desafío; la sesión se emite tras verificar el código. La cookie de refresh guarda `mfaVerifiedAt` y se rechaza si MFA está activo pero no se verificó | `AuthService.completeLogin`, `issueSession` y `refresh` |
| Repudiation | Negar intentos de validación o abuso del flujo MFA | CWE-778 (registro insuficiente de eventos) | Registrar éxitos y fallos de verificación sin guardar el código ni el token | `AuditLogger`, acciones `auth.mfa.verify` y `auth.refresh` |
| Information Disclosure | Exponer códigos en logs, respuestas o hashes fáciles de adivinar | CWE-532 (inserción de información sensible en logs) | No registrar el valor del código; guardar solo un HMAC con sal y clave de servidor. Respuesta genérica ante código inválido o expirado | `AuthService.codeDigest` y `verifyEmail`; `GmailSender` |

Los CWE identifican clases de debilidad que la mitigación busca prevenir; no implican por sí mismos que la aplicación tenga una vulnerabilidad confirmada. La tabla canónica STRIDE contiene la evidencia adicional para el ecosistema en [02_tabla_stride.md](02_tabla_stride.md).

## Flujo de autenticación

1. El cliente backend envía `POST /api/v1/auth/login` con `identifier` y `password`.
2. Si la contraseña no es válida, el servicio devuelve error genérico. Si es válida y MFA está activo, crea un desafío temporal y envía el código al correo registrado.
3. La respuesta indica `requiresEmailCode: true` y contiene `challengeId`; todavía no incluye access token ni cookie de refresh.
4. El cliente envía `POST /api/v1/auth/email-code/verify` con `challengeId` y el código de seis dígitos.
5. Si el desafío es válido, el servicio lo consume y devuelve la sesión. El access token va en la respuesta y el refresh token se entrega en cookie HttpOnly.
6. Desafíos vencidos, agotados, usados o que no corresponden a la versión vigente de la cuenta se rechazan.

El inicio con Google también pasa por el mismo segundo paso cuando MFA está activado. El cambio obligatorio de contraseña de una cuenta nueva conserva el estado de verificación MFA y no emite sesión antes de completar el flujo.

Al emitir un nuevo código, el servicio elimina los desafíos anteriores para ese usuario. La base actual no tiene una restricción única que impida que dos inicios concurrentes creen desafíos válidos simultáneamente; por ello, el control evita la reutilización secuencial, pero no garantiza exclusividad frente a esa carrera.

## Configuración

### Gmail de desarrollo

1. En `.env`, configura `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` y `AUTH_FRONTEND_URL`. Registra el URI de retorno en las credenciales OAuth de Google.
2. Ejecuta `node ms-users-nestjs/scripts/authorize-gmail.mjs` y autoriza la cuenta remitente. El script guarda el remitente, el refresh token y `EMAIL_MFA_ENABLED=true` en `.env`.
3. Reinicia `users` para cargar la configuración: `docker compose up -d --force-recreate users`.
4. Inicia sesión con una cuenta cuyo correo pueda recibir el mensaje, verifica el código y comprueba que la respuesta solo entregue tokens tras la verificación.

El PIN `DEMO_ACCESS_CODE` es una ayuda local únicamente para cuentas sembradas cuyo correo termina en `@example.com`, con `NODE_ENV=development`. Nunca lo uses con cuentas reales. La configuración de producción lo prohíbe.

### Despliegue de producción

Configura las cuatro variables Gmail/OAuth como secretos del entorno y define `EMAIL_MFA_ENABLED=true`. No uses `DEMO_ACCESS_CODE`. La validación del esquema rechaza el arranque con MFA desactivado o con configuración de envío incompleta.

## Comprobaciones recomendadas

- Inicio con credenciales correctas devuelve el desafío y no devuelve tokens antes de confirmar el código.
- Código incorrecto decrementa el contador; tras cinco intentos el desafío deja de ser aceptado.
- Código vencido, reutilizado o vinculado a una versión anterior de cuenta no crea sesión.
- Código correcto entrega tokens y marca el refresh token como verificado para MFA.
- Con MFA activo, refresh de una sesión sin segundo factor se rechaza.
- Configuración de producción sin MFA o sin credenciales de Gmail falla en la validación del entorno.

El canal email es una protección de segundo paso basada en el control del buzón, no una garantía contra el compromiso simultáneo del correo ni contra phishing en tiempo real que capture también el código. Para mayor resistencia a phishing, conviene considerar posteriormente WebAuthn/passkeys o TOTP, además de proteger el correo y la sesión.
