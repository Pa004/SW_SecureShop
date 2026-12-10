# Guía para clonar y levantar el proyecto

## 1. Clonar el repositorio

```bash
git clone https://github.com/agcudco/secure-shop.git
cd secure-shop/product-service
```

## 2. Verificar Python

El proyecto puede ejecutarse con Python 3.12:

```bash
python --version
```

Resultado esperado:

```text
Python 3.12.x
```

## 3. Crear entorno virtual

En PowerShell:

```powershell
python -m venv .venv
```

Activarlo:

```powershell
.venv\Scripts\Activate.ps1
```

Deberías observar:

```text
(.venv) PS ...\product-service>
```

Salir del entorno virtual:

```
deactivate
```
## 4. Instalar dependencias

Si el proyecto contiene:

```text
requirements.txt
```

ejecuta:

```bash
pip install -r requirements.txt
```

Las dependencias principales son:

- FastAPI
- Uvicorn
- SQLAlchemy
- psycopg
- pydantic-settings
- python-dotenv

Si necesitas regenerar el archivo:

```bash
pip freeze > requirements.txt
```

## 5. Configurar variables de entorno

Crea:

```text
.env
```

Puedes utilizar:

```env
APP_NAME=product-service
APP_VERSION=1.0.0
API_V1_STR=/api/v1

ENABLE_SEED=true

# Desarrollo local con un solo rol dueño: crea las tablas al iniciar.
# En Docker/producción va en false (ver sección 9.1).
DB_INIT_SCHEMA=true

DB_HOST=127.0.0.1
DB_PORT=5433
DB_NAME=product_db
DB_USER=product_user
DB_PASSWORD=replace_with_random_product_password
```

Si reutilizas PostgreSQL en el puerto estándar:

```env
DB_PORT=5432
```

## 6. Levantar PostgreSQL

Si tienes un `docker-compose.yml` propio del product-service:

```bash
docker compose up -d
```

Verifica:

```bash
docker compose ps
```

El estado debería indicar algo similar a:

```text
product-postgres    Up    healthy
```

### Si ya tienes PostgreSQL del User Service

Si el otro PostgreSQL utiliza:

```yaml
5432:5432
```

no levantes otro contenedor también con:

```yaml
5432:5432
```

porque obtendrás un error de puerto ocupado.

Para Product Service puedes utilizar:

```yaml
ports:
  - "5433:5432"
```

Entonces en `.env`:

```env
DB_PORT=5433
```

La lógica es:

```text
Windows             Docker
localhost:5433 ───► PostgreSQL:5432
```

## 7. Verificar la base de datos

Por ejemplo:

```bash
docker exec -it product-postgres psql -U product_user -d product_db
```

Dentro de PostgreSQL:

```sql
\dt
```

Una vez levantada la aplicación deberían aparecer:

```text
products
categories
product_categories
```

Salir:

```sql
\q
```

## 8. Levantar FastAPI

Con el entorno virtual activado:

```bash
uvicorn app.main:app --reload
```

Resultado esperado:

```text
INFO: Uvicorn running on http://127.0.0.1:8000
INFO: Application startup complete.
```

## 9. Seed automático

Como tenemos:

```env
ENABLE_SEED=true
DB_INIT_SCHEMA=true
```

al iniciar el proyecto se ejecutará (con `DB_INIT_SCHEMA=false` la API no
crea tablas, ver sección 9.1):

```text
init_db()
      │
      ▼
crear tablas
      │
      ▼
seed_database()
      │
      ├── categorías
      ├── productos
      └── producto-categoría
```

Por ejemplo:

```text
🌱 Iniciando siembra de Product Service

📂 Registrando categorías...
📦 Registrando productos...
🔗 Registrando relaciones producto-categoría...

✅ Siembra completada correctamente
```

El seed es idempotente, por lo que reiniciar la aplicación no debería duplicar los registros.

También se puede ejecutar manualmente:

```bash
python -m app.db.seed
```

## 9.1. Migración separada y rol solo DML (CWE-250)

En Docker/producción la API **no** crea tablas: corre con un rol PostgreSQL
que solo tiene `SELECT, INSERT, UPDATE, DELETE` (sin `CREATE`). El esquema y la
siembra se ejecutan una sola vez en un contenedor one-shot con el rol dueño.

1. Migración (rol dueño, sale con código 0 si todo fue bien):

```bash
# DB_USER / DB_PASSWORD = rol dueño del esquema
DB_USER=product_owner DB_PASSWORD=... ENABLE_SEED=true \
python -m app.db.migrate
```

No necesita `USER_SERVICE_URL` ni `INTERNAL_API_KEY`: si no existen se
asignan valores ficticios solo para este comando.

2. API (rol solo DML, sin DDL):

```bash
# DB_USER / DB_PASSWORD = rol de la aplicación
DB_USER=product_app DB_PASSWORD=... DB_INIT_SCHEMA=false ENABLE_SEED=false \
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Con `DB_INIT_SCHEMA=false`, al iniciar la API solo consulta
`information_schema.tables`. Si falta alguna tabla (migración no ejecutada o
GRANT ausente) registra el error `Esquema incompleto, faltan tablas: ...` y
**aborta el arranque**; con `restart` en Docker se reintenta hasta que la
migración termine (en compose: `depends_on` con
`condition: service_completed_successfully`).

Las tablas usan UUID (sin secuencias); el bloqueo de stock usa
`pg_advisory_xact_lock`, disponible para cualquier rol, así que ninguna
petición necesita DDL.

## 10. Comprobar que funciona

Abre:

```text
http://127.0.0.1:8000/health
```

Respuesta:

```json
{
  "status": "ok",
  "service": "product-service"
}
```

Después:

```text
http://127.0.0.1:8000/docs
```

Swagger permitirá ejecutar directamente:

- Products
- Categories
- Product Categories

sin necesidad de Postman.

## 11. Secuencia recomendada después de clonar

En Windows/PowerShell, el proceso completo puede resumirse así:

```powershell
git clone https://github.com/agcudco/secure-shop.git

cd secure-shop/product-service

python -m venv .venv

.venv\Scripts\Activate.ps1

pip install -r requirements.txt

docker compose up -d

uvicorn app.main:app --reload
```

Después accede a:

Swagger:

```text
http://127.0.0.1:8000/docs
```

Health:

```text
http://127.0.0.1:8000/health
```

Si `ENABLE_SEED=true`, no necesitas registrar manualmente datos iniciales: al levantar el servicio se crearán automáticamente categorías, productos y sus relaciones producto-categoría.