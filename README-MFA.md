# Probar MFA TOTP con Postman

Esta guía activa el código de una app autenticadora para las pruebas locales de SecureShop. No uses las credenciales de demostración ni este modo fuera de desarrollo.

## Configurar TOTP en `.env`

Si todavía no tienes `.env`, crea uno desde la plantilla normal:

```powershell
Copy-Item .env.example .env
```

En `.env`, cambia `MFA_METHOD=none` por:

```dotenv
MFA_METHOD=totp
```

Si `.env` ya existe, no lo sobrescribas: conserva las credenciales que ya usas y cambia solo esa variable. Asegúrate de que `TOTP_ENCRYPTION_KEY` tenga al menos 32 caracteres.

Se recomienda generar una clave propia:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Copia el resultado en `TOTP_ENCRYPTION_KEY` dentro de `.env`. Mantén esa clave estable: cambiarla después de enrolar cuentas impide descifrar sus secretos TOTP almacenados.

## Iniciar el backend

Desde la raíz del repositorio:

```powershell
Remove-Item Env:MFA_METHOD -ErrorAction SilentlyContinue
docker compose up --build -d --wait
```

Si Docker Compose ya está activo, recrea los servicios que cargan esta configuración:

```powershell
Remove-Item Env:MFA_METHOD -ErrorAction SilentlyContinue
docker compose up -d --build --force-recreate users-seed users gateway
```

Comprueba que los servicios estén activos con `docker compose ps`.

## Ejecutar el recorrido TOTP

En Postman, importa:

- La colección `postman/SecureShop.postman_collection.json`.
- El environment `postman/SecureShop.Local.postman_environment.json`, que ya tiene `mfa_method=totp`.

El environment y Compose usan la misma contraseña demo por defecto. Si cambiaste `SEED_USERS_PASSWORD`, actualiza también `seed_password` en el environment.

1. Selecciona **SecureShop - Local - TOTP** y deja `postman_reset=true`.
2. Ejecuta la colección completa. En el primer acceso de cada cuenta, abre **Visualize** y escanea su QR con una app autenticadora.
3. Copia el código vigente de seis dígitos en `mfa_code` y envía el request `Auth - verificar TOTP ADMIN`.
4. Vuelve a ejecutar la colección completa para continuar. Repite el paso cuando el recorrido se detenga para CLIENTE y OPERADOR; cada cuenta tiene su propio enrolamiento.

Postman no reanuda el mismo run después de una pausa manual. Al volver a ejecutar la colección, los requests ya completados se omiten y el recorrido continúa. Para iniciar desde cero, vuelve a activar `postman_reset=true`.

## Volver al modo local sin MFA

```powershell
Remove-Item Env:MFA_METHOD -ErrorAction SilentlyContinue
# Cambia MFA_METHOD=none en .env antes de recrear los servicios.
docker compose up -d --build --force-recreate users-seed users gateway
```

El modo sin MFA solo está permitido en desarrollo. No compartas `.env`, códigos TOTP, QR, secretos de enrolamiento ni tokens.
