# MFA de SecureShop: TOTP, correo y controles backend

## Alcance y selección de método

La API implementa dos métodos MFA y un modo local de pruebas, seleccionados con `MFA_METHOD`:

- `totp`: segundo factor con una app autenticadora compatible con RFC 6238. Es el método predeterminado en Docker Compose. Las cuentas sin factor reciben un QR al primer login válido y no obtienen sesión hasta confirmar el código.
- `email`: modo alternativo anterior. Envía un código al correo y requiere `EMAIL_MFA_ENABLED=true` y la configuración Gmail/OAuth.
- `none`: desactiva MFA únicamente con `NODE_ENV=development`, para recorridos automatizados locales con Postman. Producción y test rechazan esta opción; nunca la uses con datos reales ni en un ambiente expuesto.

La verificación, los desafíos y la emisión de tokens ocurren en el backend. `TOTP_ENCRYPTION_KEY` cifra los secretos TOTP almacenados; debe ser un secreto de alta entropía, estable entre reinicios y diferente por entorno. En producción, no se permiten claves de ejemplo. Proteger y respaldar esta clave es necesario para conservar los factores ya enrolados.

## Amenazas, CWE y controles

| STRIDE | Amenaza | CWE | Control y prevención | Implementación |
|---|---|---|---|---|
| Spoofing | Acceso con una contraseña robada | CWE-308 | Exigir TOTP (o email en el modo alternativo) antes de emitir access/refresh tokens. La excepción `none` solo existe en desarrollo local para pruebas y se rechaza en producción/test | `AuthService.afterPrimary`, `startTotpChallenge`, `verifyTotp` e `issueSession`; `envSchema` |
| Spoofing | Adivinar un código TOTP | CWE-307 | Códigos de seis dígitos, ventana temporal de ±1 período, cinco intentos por desafío, límite de 10 verificaciones/minuto y límite general de autenticación en gateway | `AuthService.verifyTotp`, `AuthController`, `api-gateway/routes.yml` |
| Tampering | Alterar el desafío, usarlo para otra cuenta o repetir un código | CWE-345 | Desafío UUID vinculado a `userId` y `tokenVersion`, caducidad de cinco minutos, consumo de un solo uso, bloqueo de fila y contador TOTP monotónico para rechazar códigos reutilizados | `auth_challenges`, `users.totp_last_counter`, transacción de `AuthService.verifyTotp` |
| Information Disclosure | Exponer el secreto de enrolamiento o el QR | CWE-532 | Secreto cifrado con AES-256-GCM en base de datos; `select: false`; la respuesta de login que contiene QR/secreto incluye `Cache-Control: no-store`; no registrar código ni secreto | `totp.ts`, `User`, `AuthController` |
| Elevation of Privilege | Saltar MFA mediante refresh o cambio de contraseña inicial | CWE-841 | No se emiten tokens hasta verificar el desafío. Los refresh tokens solo continúan sesiones que superaron MFA. El estado MFA se conserva si luego se exige cambiar contraseña | `completeLogin`, `completePasswordChange`, `refresh` |
| Repudiation | Negar intentos o abuso de MFA | CWE-778 | Registrar el resultado del segundo factor y el método sin registrar los códigos | `AuditLogger`, acción `auth.mfa.verify` |

Estos controles reducen riesgos, pero TOTP no es resistente a phishing en tiempo real: un atacante puede retransmitir un código capturado antes de que expire. Para resistencia a phishing, considerar WebAuthn/passkeys.

## Flujo TOTP

1. El cliente envía `POST /api/v1/auth/login` con `identifier` y `password`.
2. Si las credenciales son correctas y la cuenta aún no tiene TOTP, la respuesta devuelve `requiresTotpEnrollment: true`, `challengeId`, `secret`, `otpauthUrl` y `qrCode` (data URL PNG). No incluye tokens. El secreto se entrega solo para ese enrolamiento y se conserva cifrado en el desafío.
3. Escanea el QR con una aplicación autenticadora. Como alternativa, introduce `secret` manualmente en la app.
4. Envía `POST /api/v1/auth/totp/verify` con `challengeId` y el código vigente de seis dígitos. El backend verifica el código y activa el factor; solo entonces emite la sesión.
5. Los siguientes logins responden `requiresTotp: true` y `challengeId`. Confirma ese desafío en el mismo endpoint con el código actual de la app.
6. El desafío se invalida al verificarse, expirar, agotar intentos, cambiar la versión de la cuenta o iniciar otro flujo. Un mismo período TOTP no se acepta más de una vez por cuenta.

Ejemplo de verificación:

```json
{
  "challengeId": "UUID-devuelto-por-login",
  "code": "123456"
}
```

En Postman, conserva el `challengeId` devuelto por login, escanea `qrCode` desde **Visualize** o introduce el secreto manualmente, y copia el código actual de la app en `mfa_code` antes de enviar `POST /api/v1/auth/totp/verify`. La guía de la colección está en [../../postman/README.md](../../postman/README.md).

## Método alternativo por email

Configura `MFA_METHOD=email`, `EMAIL_MFA_ENABLED=true` y `GMAIL_SENDER_EMAIL`, `GMAIL_REFRESH_TOKEN`, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. El código enviado vence en cinco minutos, permite hasta cinco intentos, se guarda como HMAC con sal y se compara en tiempo constante. `POST /api/v1/auth/email-code/verify` consume el desafío al verificarlo.

Para desarrollo con email puede usarse `DEMO_ACCESS_CODE` solo con usuarios del seed `@example.com` y `NODE_ENV=development`; nunca lo uses con cuentas reales. El modo TOTP no requiere Gmail ni usa `DEMO_ACCESS_CODE`.

## Configuración

### Docker Compose (TOTP)

Configura TOTP y una clave local persistente de al menos 32 caracteres aleatorios en `.env`:

```env
MFA_METHOD=totp
TOTP_ENCRYPTION_KEY=coloca_aqui_un_secreto_aleatorio_de_alta_entropia
```

Recrea los servicios para aplicar la configuración y sincronizar las nuevas columnas:

```powershell
docker compose up --build -d --wait
```

El seed ejecuta TypeORM con sincronización de esquema antes de iniciar la API. Cambiar o perder `TOTP_ENCRYPTION_KEY` después de enrolar cuentas impide descifrar sus factores; no cambies la clave sin un procedimiento de rotación.

Para ejecutar la colección de Postman sin MFA, usa `MFA_METHOD=none` solo con `USERS_NODE_ENV=development`. Este modo entrega sesión directamente y se rechaza en `test` y `production`. Al volver a `totp`, selecciona también el entorno TOTP de Postman y recrea los servicios.

No hay un endpoint público para desactivar o reiniciar TOTP: evita que un atacante con solo la contraseña quite el segundo factor. La recuperación de un dispositivo perdido requiere un procedimiento de soporte verificado fuera de banda, auditoría e invalidación de sesiones; no borres el factor directamente sin verificar la identidad del titular.

### Despliegue

Define `MFA_METHOD=totp` y una clave `TOTP_ENCRYPTION_KEY` generada como secreto del entorno. Para Render, conserva `MFA_METHOD=email` si se mantiene la configuración Gmail existente; para cambiar el despliegue a TOTP, genera y guarda la clave de cifrado en sus variables secretas.

## Comprobaciones recomendadas

- Primer login correcto sin factor devuelve QR/desafío y ningún token.
- Código incorrecto consume un intento; tras cinco intentos el desafío deja de aceptarse.
- Código expirado, usado, repetido en el mismo período o asociado a una versión anterior no crea sesión.
- Código correcto enrola TOTP (solo primer acceso) o verifica el login y emite tokens.
- Un refresh sin marca de MFA no se acepta.
- La configuración TOTP sin clave de cifrado falla al iniciar; producción rechaza claves de ejemplo.
- Las respuestas de login/MFA no se almacenan en caché y los logs de auditoría no contienen secretos ni códigos.
