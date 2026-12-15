# Prospero Codex

Base de conocimiento viva de la scene de PS5: ingesta continua desde GitHub, Reddit y YouTube, más un buscador RAG con control de vigencia por firmware y fecha.

- Metodología, arquitectura y reglas: [`AGENTS.md`](AGENTS.md)
- Specs: [`docs/`](docs/)

## Estructura

| Carpeta | Qué es |
|---|---|
| `apps/web` | Next.js (UI + route handlers de API). Se despliega en Vercel. |
| `workers/` | Workers de ingesta en Python. Se ejecutan en GitHub Actions. |
| `supabase/` | Configuración, migraciones SQL y tests pgTAP. |
| `shared/` | Datos compartidos entre lenguajes (casos de prueba de firmware). |
| `.github/workflows/` | CI y workflows de ingesta. |

## Requisitos

- Node 20+ (22 recomendado) y pnpm 10
- Python 3.12+ y [uv](https://docs.astral.sh/uv/)
- Docker Desktop (para Supabase local)

## Arranque en local

```bash
# 1. Supabase CLI (devDependency en la raíz) + base de datos local
pnpm install
pnpm db:start          # levanta Supabase en Docker y aplica las migraciones
pnpm db:test           # tests pgTAP (esquema, triggers, RLS)

# 2. Variables de entorno
cp .env.example .env   # rellena SUPABASE_ANON_KEY con la salida de `pnpm supabase status`

# 3. Workers
cd workers
uv sync
uv run python -m pytest            # incluye los tests de BD si DATABASE_URL está definida
uv run python -m workers healthcheck

# 4. Web
cd ../apps/web
pnpm install
cp ../../.env .env.local           # Next.js lee .env.local
pnpm dev                           # http://localhost:3000 y /api/health
```

Otros comandos: `pnpm db:reset` (recrea la BD aplicando todas las migraciones) y `pnpm db:stop`.

> En Windows, si `uv run pytest` falla con "Acceso denegado", usa `uv run python -m pytest`.

## Despliegue (SPEC001 / T15)

1. **GitHub**: crea un repositorio **público** y sube el código. La CI (`ci.yml`) se ejecuta en cada push y PR.
2. **Supabase**: crea un proyecto (plan Free) con Postgres 17, que es la versión de `supabase/config.jsonc`.
   - `pnpm supabase login` → `pnpm supabase link --project-ref <ref>` → `pnpm supabase db push` para aplicar las migraciones.
   - Copia la cadena de conexión del **Session pooler** (Connect → Session pooler). GitHub Actions no tiene IPv6, así que la conexión directa no funciona.
3. **Secretos de GitHub** (Settings → Secrets and variables → Actions): `DATABASE_URL` = cadena del Session pooler.
4. **Vercel**: importa el repo con *Root Directory* = `apps/web` y define `SUPABASE_URL` y `SUPABASE_ANON_KEY` (Project Settings → API en Supabase). **Nunca** pongas la `service_role` key en Vercel.
5. **Verificación**: lanza a mano el workflow *ingest-healthcheck* (Actions → Run workflow) y abre `https://<tu-app>.vercel.app/api/health`. Debe devolver `db: "ok"` con ese run.
