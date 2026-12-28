# Prospero Codex

Base de conocimiento viva de la scene de PS5: ingesta continua desde GitHub, catálogos homebrew y YouTube, más un buscador RAG con control de vigencia por firmware y fecha.

- Metodología, arquitectura y reglas: [`AGENTS.md`](AGENTS.md)
- Specs y hoja de ruta: [`docs/README.md`](docs/README.md)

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
GITHUB_TOKEN=$(gh auth token) uv run python -m workers github-sync       # SPEC002
GITHUB_TOKEN=$(gh auth token) uv run python -m workers github-discover   # ~2 min

# 4. Web
cd ../apps/web
pnpm install
cp ../../.env .env.local           # Next.js lee .env.local
pnpm dev                           # http://localhost:3000 (radar y ranking), /firmware/13.60, /estado y /api/*
```

Otros comandos: `pnpm db:reset` (recrea la BD aplicando todas las migraciones) y `pnpm db:stop`.

> En Windows, si `uv run pytest` falla con "Acceso denegado", usa `uv run python -m pytest`.

## Panel de administración (SPEC006)

La configuración vive en la BD y se edita en `/admin`: candidatos y repos de GitHub, descubrimiento, alertas (ajustes, tipos, canales de YouTube y catálogos) y pesos del ranking. Cada cambio queda en el historial (`admin_audit`). El workflow `ingest-github` sincroniza los repos seguidos cada 6 h y busca candidatos una vez al día; `ingest-alerts` corre cada hora.

- **Aprobar** un candidato: elegir su categoría. **Rechazar**: ignorarlo con un motivo.
- Los marcados como **sensibles** (dumpers, formatos de paquetes, trucos) requieren comprobar antes que no enlazan juegos ni PKGs.
- Un canal de YouTube nuevo se da de alta por su handle (`@canal`); `youtube-sync` lo resuelve en su siguiente ejecución.

**Alta del administrador** (una vez por entorno):

1. En Supabase → Authentication → Sign In / Providers, desactiva **Allow new users to sign up** (en local ya lo hace `supabase/config.jsonc`).
2. En Authentication → Users → Add user, crea tu usuario con email y una contraseña de al menos 12 caracteres (marca *Auto Confirm User*).
3. En el SQL editor, dale el rol de admin:

   ```sql
   insert into public.admin_users (user_id)
   select id from auth.users where email = 'tu-email@ejemplo.com';
   ```

Para quitar el acceso, borra su fila de `admin_users`: tiene efecto inmediato. La contraseña se cambia desde el dashboard de Supabase (no hay recuperación por email).

## Matriz de firmware (SPEC004, SPEC011)

La matriz vive en la BD y se edita en `/admin/firmware`: las entradas de compatibilidad (exploits, homebrew y payloads con su rango de firmware y estado) y los descartes. Lo pendiente (firmware detectado, señales, repos sin rango y entradas desfasadas) se revisa de uno en uno desde el inicio del panel, y el último firmware publicado está en `/admin/ajustes/firmware`. Cada cambio queda en el historial (`admin_audit`).

- Comprueba el rango en la fuente (README, notas de release u otra fuente reconocida). `verified_at` es el día en que una persona lo comprobó, no la fecha de la release, y no puede ser futura.
- Contenido legal: solo homebrew, exploits públicos y documentación. Las fuentes no pueden apuntar a dominios prohibidos (juegos, PKGs, firmwares pirateados ni material con copyright).
- Actualiza el último firmware cuando Sony publique uno nuevo.

Los datos con más de `stale_after_days` días se marcan como posiblemente desfasados. Las releases que declaran otro rango aparecen como "Pendiente de revisar".

## Migraciones en producción

Cuando un push a `main` cambia `supabase/migrations/`, el workflow **CI** añade el job `migrate`:

1. Espera a que pasen `workers`, `web` y `db`. El job `db` aplica todas las migraciones en un Postgres limpio y ejecuta los tests pgTAP.
2. Se detiene hasta que lo apruebes: Actions → el run de CI → **Review deployments** → `production` → *Approve*.
3. Muestra las migraciones pendientes (`--dry-run`) y las aplica al Supabase remoto con el secreto `DATABASE_URL`.

Para relanzarlo sin cambios en las migraciones: Actions → CI → **Run workflow** en `main`.

> No hay rollback automático: las migraciones deben ser **compatibles hacia atrás** (añadir, no borrar ni renombrar lo que usa el código desplegado). Vercel puede desplegar el código antes de que termine la migración.

## Despliegue (SPEC001 / T15)

1. **GitHub**: crea un repositorio **público** y sube el código. La CI (`ci.yml`) se ejecuta en cada push y PR.
2. **Supabase**: crea un proyecto (plan Free) con Postgres 17, que es la versión de `supabase/config.jsonc`.
   - Copia la cadena de conexión del **Session pooler** (Connect → Session pooler). GitHub Actions no tiene IPv6, así que la conexión directa no funciona.
   - Las migraciones **se aplican solas desde GitHub Actions** (ver "Migraciones en producción" más abajo). Solo la primera vez, o si Actions no está disponible, aplícalas desde **tu terminal** (la contraseña no debe quedar en logs ni en chats):
     ```bash
     pnpm supabase db push --remote="<cadena del Session pooler>" --dry-run   # revisa qué se aplicará
     pnpm supabase db push --remote="<cadena del Session pooler>"
     ```
     En la CLI v3, `db push` sin `--remote` va contra la BD **local**. Pasarle la URL directamente evita `supabase login`/`link`.

   > **Redes con inspección TLS** (p. ej. Cloudflare Zero Trust en equipos corporativos): `supabase login`, `link` y cualquier comando que use `api.supabase.com` fallan con `Transport error`, porque la CLI no confía en la CA del gateway. `db push --remote=<url>` funciona porque usa el protocolo de Postgres. GitHub Actions y Vercel no se ven afectados.
3. **Secretos de GitHub** (Settings → Secrets and variables → Actions): `DATABASE_URL` = cadena del Session pooler.
4. **Vercel**: importa el repo con *Root Directory* = `apps/web` y define `SUPABASE_URL` y `SUPABASE_ANON_KEY` (Project Settings → API en Supabase). **Nunca** pongas la `service_role` key en Vercel.
5. **Verificación**: lanza a mano el workflow *ingest-healthcheck* (Actions → Run workflow) y abre `https://<tu-app>.vercel.app/api/health`. Debe devolver `db: "ok"` con ese run.
