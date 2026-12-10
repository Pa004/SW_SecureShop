# Probar SecureShop con Postman

## Importar

Importa las dos colecciones y los dos entornos:

- `SecureShop.NoMFA.postman_collection.json` con `SecureShop.Local.NoMFA.postman_environment.json`.
- `SecureShop.postman_collection.json` con `SecureShop.Local.postman_environment.json`.

Si cambiaste `SEED_USERS_PASSWORD` en `.env`, actualiza `seed_password` en ambos entornos. Ambos apuntan a `http://localhost:8080`; cambia `base_url` si configuraste otro `GATEWAY_PORT`.

## Elegir el modo del backend

La variable del servidor y `mfa_method` del entorno Postman deben coincidir. En PowerShell, selecciona el modo y recrea los servicios de autenticación:

```powershell
# Colección totalmente automática, sin MFA (solo desarrollo local)
$env:MFA_METHOD = 'none'
docker compose up -d --build --force-recreate users-seed users gateway

# Para volver a exigir TOTP
$env:MFA_METHOD = 'totp'
docker compose up -d --build --force-recreate users-seed users gateway
```

Compose usa `NODE_ENV=development` por defecto. El backend rechaza `MFA_METHOD=none` fuera de desarrollo. No uses ese modo con cuentas reales ni ambientes expuestos. El modo predeterminado es TOTP.

## Colección sin MFA

Selecciona **SecureShop - Local - Sin MFA** y ejecuta la colección completa. Los logins deben entregar directamente el token; si el servidor aún exige TOTP o email, las pruebas fallan en vez de aceptar el desafío como una sesión.

Para repetir una ejecución desde cero, cambia `postman_reset` a `true`; la colección limpia tokens e IDs generados anteriormente.

## Colección con TOTP y Collection Runner

Configura `MFA_METHOD=totp`, selecciona **SecureShop - Local - TOTP** y usa el Runner:

1. Deja `postman_reset=true` para iniciar un recorrido nuevo y ejecuta la colección completa.
2. El Runner se detiene después del login ADMIN. En el primer inicio, escanea el QR que aparece en **Visualize** con Google Authenticator, Microsoft Authenticator u otra app TOTP.
3. Copia el código actual de seis dígitos en `mfa_code` y envía manualmente `Auth - verificar TOTP ADMIN`.
4. Vuelve a ejecutar la colección completa. Los requests ya terminados se omiten y el flujo continúa; se detendrá de nuevo cuando necesite el TOTP de CLIENTE y luego OPERADOR. Repite la verificación y la continuación.

Postman no puede abrir un diálogo para pedir datos ni reanudar literalmente el mismo run. Este checkpoint detiene el Runner, permite ingresar el código y continuar al volver a ejecutarlo; los requests terminados se guardan automáticamente. Al completar la verificación, el script borra `mfa_code`. Para empezar un recorrido nuevo, vuelve a poner `postman_reset=true`.

Cada cuenta tiene su propio QR/secreto. La colección guarda el `challengeId` y el token del rol; no compartas QR, secreto, códigos ni JWT.

Si el login de la colección TOTP devuelve `accessToken` directamente, el script falla y no guarda la sesión. Confirma que elegiste el entorno TOTP y que el backend está en `MFA_METHOD=totp`. Los modos de email, recuperación de contraseña y registro con correo externo requieren configuración externa y no forman parte de estas dos colecciones.

## Qué ejecuta

- Comprueba el gateway y los servicios de usuarios y productos.
- Inicia sesión con `vrios` (ADMIN), `dparedes` (CLIENTE) y `sherrera` (OPERADOR), según el modo seleccionado.
- Comprueba consultas de usuarios, roles, menús y módulos; verifica que el catálogo rechaza una petición sin JWT.
- Crea un producto y una categoría con identificadores únicos por ejecución, los relaciona y comprueba la consulta.
- Crea una orden con el CLIENTE, la confirma con el OPERADOR y verifica el resultado.
- Cierra la sesión del OPERADOR al final.

Las órdenes y los registros de catálogo creados no se borran, para que puedas inspeccionarlos después.
