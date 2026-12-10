# Probar SecureShop con Postman

## Importar y ejecutar

1. Inicia el proyecto desde la raíz del repositorio:

   ```powershell
   docker compose up --build -d --wait
   ```

2. En Postman, importa estos dos archivos:
   - `SecureShop.postman_collection.json`
   - `SecureShop.Local.postman_environment.json`
3. Selecciona el entorno **SecureShop - Local**.
4. Si cambiaste `SEED_USERS_PASSWORD` en `.env`, actualiza `seed_password` para que coincida.
5. Abre la colección, selecciona **Run** y ejecuta todos los requests en orden. Los scripts guardan automáticamente los JWT, UUID y versión de la orden.

El entorno apunta a `http://localhost:8080`, el puerto predeterminado del gateway en `compose.yaml`. Si definiste otro `GATEWAY_PORT`, cambia `base_url`.

## MFA

Con la configuración local predeterminada (`EMAIL_MFA_ENABLED=false`) no hace falta ningún código. Si habilitaste MFA para las cuentas del seed, define `mfa_code` en el entorno de Postman. Para el modo demo, usa el mismo valor de `DEMO_ACCESS_CODE` configurado en `.env`; la colección verifica el código automáticamente. Para MFA por correo, copia el código recibido en `mfa_code` antes de ejecutar el login.

## Qué ejecuta

- Comprueba el gateway y los servicios de usuarios y productos.
- Inicia sesión con `vrios` (ADMIN), `dparedes` (CLIENTE) y `sherrera` (OPERADOR), incluyendo el paso de MFA configurado.
- Comprueba consultas de usuarios, roles, menús y módulos; verifica que el catálogo rechaza una petición sin JWT.
- Crea un producto y una categoría con identificadores únicos por ejecución, los relaciona y comprueba la consulta.
- Crea una orden con el CLIENTE, la confirma con el OPERADOR y verifica el resultado.
- Cierra la sesión del OPERADOR al final.

Las órdenes y los registros de catálogo creados no se borran, para que puedas inspeccionarlos después. Cada ejecución usa un SKU y un código de categoría únicos. Los requests de OAuth de Google, recuperación de contraseña y registro con correo externo requieren pasos externos y no forman parte del recorrido automático.
