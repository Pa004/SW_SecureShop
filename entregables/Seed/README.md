# Seeds de demostración

Estos scripts preparan datos coherentes usando los seeds que forman parte de cada microservicio:

- Usuarios y roles: `ms-users-nestjs/src/database/seed.ts`.
- Productos, categorías y sus relaciones: `product-service/app/db/seed.py`.
- Órdenes: solicitud autenticada a `POST /api/v1/orders`; no se insertan órdenes directamente en SQL.

## Cantidad de datos de demostración

El seed carga al menos diez registros por servicio: 10 usuarios con roles de prueba, 10 productos y 10 órdenes. También carga 5 categorías y 15 relaciones producto-categoría. Las órdenes usan el cliente `dparedes` y los productos activos `PROD-001` a `PROD-010`; cada una tiene una observación única para evitar duplicados al repetir el script.

## Inicio desde bases vacías

Desde la raíz del repositorio, si se desea borrar intencionalmente los datos locales anteriores:

```powershell
docker compose down --volumes --remove-orphans
& ".\entregables\Seed\seed-completo.ps1"
```

`down --volumes` elimina las bases locales. Omite ese comando si quieres conservar datos. `seed-completo.ps1` levanta Compose y espera los healthchecks, vuelve a ejecutar los seeds idempotentes de usuarios/productos, espera la sincronización de referencias de Orders y crea las 10 órdenes de demostración del cliente `dparedes`.

El Compose de desarrollo predeterminado usa `MFA_METHOD=none`. El seed de órdenes vía API requiere ese modo local para iniciar sesión sin una intervención TOTP; no expongas ese modo.

## Ejecución por servicio

Con Docker Compose iniciado, ejecuta desde cualquier directorio:

```powershell
& ".\entregables\Seed\seed-usuarios.ps1"
& ".\entregables\Seed\seed-productos.ps1"
Start-Sleep -Seconds 35
& ".\entregables\Seed\seed-ordenes.ps1"
```

El periodo de espera permite que la tarea de sincronización de referencias de Orders registre usuarios y productos. El tiempo predeterminado de sincronización es 30 segundos y puede configurarse con `REFERENCE_SYNC_INTERVAL`.

Los seeds de usuarios y productos son idempotentes. El seed de órdenes revisa las diez observaciones `SEED-DEMO-ORDER-001` a `SEED-DEMO-ORDER-010` y solo crea las que falten.

## Credenciales de demostración

El usuario de ejemplo es `dparedes` (CLIENTE). La contraseña es la variable local `SEED_USERS_PASSWORD`; sin `.env`, Compose usa `replace_with_demo_password_2026`, una credencial exclusivamente de demostración. Si configuraste otra contraseña en `.env`, expórtala en la sesión antes de ejecutar el seed de órdenes:

```powershell
$env:SEED_USERS_PASSWORD = '<contraseña local de demostración>'
& ".\entregables\Seed\seed-ordenes.ps1"
```

No escribas contraseñas reales en estos scripts ni las publiques.
