# Probar SecureShop con Postman

## Importar

Para el inicio rápido, importa la colección y el entorno **Sin MFA**. Importa también el recorrido TOTP si quieres probar el segundo factor:

- `SecureShop.NoMFA.postman_collection.json` con `SecureShop.Local.NoMFA.postman_environment.json`.
- `SecureShop.postman_collection.json` con `SecureShop.Local.postman_environment.json`.

Si cambiaste `SEED_USERS_PASSWORD` en `.env`, actualiza `seed_password` en ambos entornos. Ambos apuntan a `http://localhost:8080`; cambia `base_url` si configuraste otro `GATEWAY_PORT`.

## Error «Request could not be sent»

Este error ocurre antes de recibir una respuesta HTTP. Si usas Postman Web, selecciona **Desktop Agent** (no Cloud Agent) o abre la colección en Postman Desktop: el Gateway se publica solo en `localhost` y el Cloud Agent no puede acceder a tu equipo. Confirma también que esté seleccionado el environment correcto y que `base_url` sea `http://localhost:8080`.

Desde PowerShell, comprueba el Gateway:

```powershell
curl.exe -i http://localhost:8080/ping
```

La respuesta esperada es `200 OK` con el cuerpo `OK`. Si no responde, verifica `docker compose ps` y levanta el stack con `docker compose up -d --wait`. No hace falta compartir `.env` para diagnosticar este error.

## Elegir el modo del backend

El Compose local usa `MFA_METHOD=none` por defecto y coincide con el entorno **Sin MFA**. No necesitas cambiar configuración para el inicio rápido. Para pasar al recorrido TOTP, configura el servidor y el entorno Postman con el mismo modo. En PowerShell:

```powershell
# Para exigir TOTP
$env:MFA_METHOD = 'totp'
docker compose up -d --build --force-recreate users-seed users gateway
```

Compose usa `NODE_ENV=development` por defecto. El backend rechaza `MFA_METHOD=none` fuera de desarrollo. No uses el modo sin MFA con cuentas reales ni ambientes expuestos. Para volver al modo predeterminado local, usa `$env:MFA_METHOD = 'none'` y recrea los mismos servicios.

Si el stack ya está iniciado con otra configuración, aplica el modo local sin MFA así:

```powershell
$env:MFA_METHOD = 'none'
docker compose up -d --build --force-recreate users-seed users gateway
docker compose exec -T users sh -c 'printf "MFA_METHOD=%s\n" "$MFA_METHOD"'
```

El environment de Postman solo selecciona las expectativas de la colección; no cambia el MFA del backend. Antes de ejecutar **Sin MFA**, confirma que el último comando muestre `MFA_METHOD=none`. Si recibes `requiresTotp` o `requiresTotpEnrollment`, el servicio todavía está en TOTP: la colección se detiene en el login y no intenta los endpoints protegidos sin token.

## Colección sin MFA

Selecciona **SecureShop - Local - Sin MFA** y ejecuta la colección completa. Con el Compose predeterminado en localhost no hace falta configuración adicional. Los logins deben entregar directamente el token; si el servidor exige TOTP o email, las pruebas fallan en vez de aceptar el desafío como una sesión.

Si el Runner recibe `429`, espera al menos 60 segundos antes de reintentar; el login está limitado a cinco intentos por minuto. Si una ejecución se interrumpe por un token vencido, cambia `postman_reset` a `true` para reiniciar el checkpoint y los tokens. Los requests posteriores pueden crear nuevos datos de demostración.

## Colección con TOTP y Collection Runner

Configura `MFA_METHOD=totp`, selecciona **SecureShop - Local - TOTP** y usa el Runner:

1. Deja `postman_reset=true` para iniciar un recorrido nuevo y ejecuta la colección completa.
2. El Runner se detiene después del login ADMIN. En el primer inicio, escanea el QR que aparece en **Visualize** con Google Authenticator, Microsoft Authenticator u otra app TOTP.
3. Copia el código actual de seis dígitos en `mfa_code` y envía manualmente `Auth - verificar TOTP ADMIN`.
4. Vuelve a ejecutar la colección completa. Los requests ya terminados se omiten y el flujo continúa; se detendrá de nuevo cuando necesite el TOTP de OPERADOR y luego de CLIENTE. Repite la verificación y la continuación.

Postman no puede abrir un diálogo para pedir datos ni reanudar literalmente el mismo run. Este checkpoint detiene el Runner, permite ingresar el código y continuar al volver a ejecutarlo; los requests terminados se guardan automáticamente. Al completar la verificación, el script borra `mfa_code`. Para empezar un recorrido nuevo, vuelve a poner `postman_reset=true`.

Cada cuenta tiene su propio QR/secreto. La colección guarda el `challengeId` y el token del rol; no compartas QR, secreto, códigos ni JWT.

Si el login de la colección TOTP devuelve `accessToken` directamente, el script falla y no guarda la sesión. Confirma que elegiste el entorno TOTP y que el backend está en `MFA_METHOD=totp`. Los modos de email, recuperación de contraseña y registro con correo externo requieren configuración externa y no forman parte de estas dos colecciones.

## Qué ejecuta

- Comprueba el gateway y los servicios de usuarios y productos.
- Inicia sesión con `vrios` (ADMIN), `dparedes` (CLIENTE) y `sherrera` (OPERADOR), según el modo seleccionado.
- Comprueba consultas de usuarios, roles, menús y módulos; verifica que el alta de usuarios requiere ADMIN y que el catálogo rechaza una petición sin JWT.
- Comprueba que ADMIN no puede escribir en el catálogo; OPERADOR registra, lista, consulta y actualiza productos, crea una categoría y la relaciona.
- Crea una orden con el CLIENTE, la confirma con el OPERADOR y verifica el resultado.
- Cierra la sesión del OPERADOR al final.

Las órdenes y los registros de catálogo creados no se borran, para que puedas inspeccionarlos después.
