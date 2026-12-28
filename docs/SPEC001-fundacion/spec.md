# SPEC001 — Fundación del proyecto
Estado: done   ·   Depende de: —

## Contexto
Prospero Codex aún no tiene código. Todas las specs posteriores (ingesta, ranking, radar de firmware, RAG, vídeos y chat) necesitan cuatro cosas comunes: un monorepo organizado, una base de datos con migraciones, un modelo de **metadatos de vigencia** compartido y un pipeline de CI. Esta spec las define una sola vez para no reinventarlas en cada spec.

## Objetivo
Dejar un esqueleto funcional de extremo a extremo, sin funcionalidad de negocio:
- Un worker de Python ejecutado en GitHub Actions escribe en Supabase.
- La web Next.js lee de Supabase y muestra que todo está conectado.
- El esquema base de documentos y chunks ya aplica las reglas de vigencia.

## Alcance

**Dentro**
- Estructura del monorepo (`apps/web`, `workers/`, `supabase/`, `.github/workflows/`, `docs/`).
- Proyecto Supabase con pgvector y migraciones versionadas.
- Esquema base: `documents`, `chunks` e `ingestion_runs`, más los tipos y funciones de vigencia y firmware.
- Utilidades de firmware (parseo, formateo y comparación) en Python y en TS.
- Job de prueba (`healthcheck`) en los workers y su workflow de Actions (solo ejecución manual).
- Ruta `/api/health` y una página de estado mínima en la web.
- CI: lint y tests de las dos partes en cada push o PR.
- `.env.example`, `README.md` con los pasos de arranque en local.

**Fuera**
- Conectores reales (GitHub, Reddit, YouTube): SPEC002, SPEC005 y SPEC008.
- Tablas de dominio (`apps`, `videos`, `firmware_matrix`, `alerts`): se crean en su propia spec.
- Generación de embeddings y búsqueda: SPEC007.
- Diseño visual de la UI, autenticación de usuarios.

## Requisitos funcionales

**RF1 — Monorepo.** Las carpetas siguen la estructura de `AGENTS.md`. Cada parte (`apps/web`, `workers/`) se instala y se ejecuta de forma independiente con su gestor (`pnpm` / `uv`).

**RF2 — Representación de firmware.** Una versión de firmware se guarda como `numeric(5,2)` (`13.60`, `4.03`, `10.01`). Un rango se compone de `firmware_min` y `firmware_max`, donde `firmware_max = NULL` significa "en adelante" y los dos a `NULL` significan "no aplica o es independiente del firmware". Las utilidades de Python y de TS deben:
- parsear `"13.60"`, `"13.6"` y `"v13.60"` y obtener siempre `13.60`;
- formatear siempre con dos decimales;
- rechazar entradas no válidas con un error explícito;
- responder a `in_range(fw, min, max)`.

**RF3 — Tipo de estado.** Enum `content_status` con los valores `active`, `deprecated` y `warning`.

**RF4 — Tabla `documents`.** Una fila por pieza de contenido de origen (README, release, post o vídeo).
| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `source_kind` | enum `source_kind` (`github`, `reddit`, `youtube`, `manual`) | |
| `external_id` | text | ID estable en la fuente |
| `source_url` | text NOT NULL | |
| `title` | text | |
| `author` | text | |
| `content` | text | texto normalizado |
| `content_hash` | text NOT NULL | sha256 de `content`: si no cambia, no se re-procesa |
| `published_at` | timestamptz NOT NULL | |
| `last_verified_at` | timestamptz NOT NULL | |
| `firmware_min` / `firmware_max` | numeric(5,2) NULL | `CHECK (firmware_max IS NULL OR firmware_min IS NULL OR firmware_min <= firmware_max)` |
| `status` | content_status NOT NULL default `active` | |
| `raw` | jsonb | respuesta original de la fuente, para depurar |
| `created_at` / `updated_at` | timestamptz | `updated_at` se mantiene con un trigger |

Restricción `UNIQUE (source_kind, external_id)` para que la ingesta sea idempotente (upsert).

**RF5 — Tabla `chunks`.** Fragmentos indexables de un documento.
| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `document_id` | uuid FK → documents ON DELETE CASCADE | |
| `ordinal` | int | orden dentro del documento; `UNIQUE (document_id, ordinal)` |
| `content` | text NOT NULL | |
| `token_count` | int | |
| `embedding` | vector(768) NULL | se rellena en SPEC007 |
| `published_at`, `last_verified_at`, `firmware_min`, `firmware_max`, `status` | igual que en documents | copia desnormalizada para filtrar rápido en la búsqueda |

Un trigger propaga a los chunks los cambios de `status`, `last_verified_at` y del rango de firmware del documento. Un chunk puede llevar un rango de firmware más estrecho que el de su documento, pero nunca uno fuera de él.

**RF6 — Función de vigencia.** Función SQL `is_valid_for_firmware(fw numeric, fmin numeric, fmax numeric) returns boolean`, con la misma semántica que `in_range` de RF2 (NULL/NULL devuelve true).

**RF7 — Tabla `ingestion_runs`.** Registro de cada ejecución de un worker: `id`, `job` (text), `started_at`, `finished_at`, `status` (`running`, `success`, `error`), `items_seen`, `items_upserted`, `error` (text). Sirve para ver en la UI cuándo se actualizó cada fuente por última vez.

**RF8 — Worker `healthcheck`.** `uv run python -m workers healthcheck` crea una fila en `ingestion_runs`, comprueba la conexión y que pgvector está disponible, y cierra la fila con `success`, o con `error` y el mensaje. Si falla, el código de salida es distinto de 0.

**RF9 — Workflow de ingesta.** `.github/workflows/ingest-healthcheck.yml` se lanza con `workflow_dispatch` (y con un `schedule` comentado como plantilla para las specs siguientes) y usa los secretos del repositorio.

**RF10 — Health en la web.** `GET /api/health` devuelve `{ db: "ok" | "error", lastRun: { job, status, finished_at } | null }`. La página `/` muestra ese estado en texto plano.
> Cambiado en SPEC014: `/api/health` solo devuelve `{ status: "ok" | "degraded" | "error" }` (200/200/503), y el detalle se ve en el inicio de `/admin`.

**RF11 — Seguridad de acceso.** RLS activado en todas las tablas. El rol `anon` solo tiene `SELECT`, concedido por columnas: en `documents`, todas menos `raw`; en `ingestion_runs`, todas menos `error`; y `chunks` completa. Solo la `service_role` / `postgres` (workers) puede escribir. La `service_role` key nunca llega al navegador.

**RF12 — CI.** `.github/workflows/ci.yml` lanza en cada push y PR: `ruff` + `pytest` en `workers/` y `eslint` + `vitest` + `next build` en `apps/web`. No hace llamadas de red a servicios reales.

## Requisitos no funcionales
- **Coste 0 €**: solo planes gratuitos (Supabase Free, Vercel Hobby, GitHub Actions).
- **Reproducible en local**: `supabase start` (Docker) + `pnpm dev` + `uv run`, siguiendo el README.
- **Migraciones con rollback** documentado, o al menos idempotentes. No se edita a mano el esquema en el panel de Supabase.
- **Secretos**: solo en `.env` / GitHub Secrets / Vercel env. `.env.example` lista todas las variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`.
- **Repo público**: ni el código ni los logs de Actions muestran secretos, cadenas de conexión ni la respuesta `raw` completa de las fuentes.

## Criterios de aceptación
- **CA1** Con un clon limpio y siguiendo el README, el entorno local arranca y `supabase db reset` aplica todas las migraciones sin errores.
- **CA2** La extensión `vector` está activa y existen `documents`, `chunks`, `ingestion_runs`, los enums y `is_valid_for_firmware`.
- **CA3** Insertar dos veces un documento con el mismo `(source_kind, external_id)` mediante upsert deja una sola fila.
- **CA4** Un `CHECK` impide insertar `firmware_min > firmware_max`.
- **CA5** Cambiar `status` en un documento se refleja automáticamente en todos sus chunks.
- **CA6** `is_valid_for_firmware` y las utilidades de firmware de Python y TS pasan la misma tabla de casos de prueba compartida (`13.60` dentro de `13.00–13.60`, `14.00` dentro de `14.00–NULL`, `12.00` fuera de `13.00–13.60`, cualquier versión dentro de `NULL–NULL`, entradas no válidas rechazadas).
- **CA7** Con la clave `anon` no se puede insertar ni actualizar ninguna tabla, y sí se puede leer `documents` (sin `raw`).
- **CA8** `uv run python -m workers healthcheck` deja una fila `success` en `ingestion_runs`. Si un chequeo falla tras conectar, la fila queda en `error` y sale con código ≠ 0. Si no puede conectar (URL errónea), sale con código ≠ 0 sin mostrar la URL en los logs.
- **CA9** El workflow `ingest-healthcheck`, lanzado a mano en GitHub, termina en verde contra el Supabase remoto.
- **CA10** `/api/health` en el despliegue de Vercel devuelve `db: "ok"` y el último run de CA9.
- **CA11** La CI pasa en verde en el primer PR.

## Decisiones
- **D1 — Embeddings de 768 dimensiones.** La columna es `vector(768)`. SPEC007 debe configurar el modelo de embeddings con salida de 768 dimensiones. Cambiarla después exige una migración y reindexar todo.
- **D2 — Repositorio público.** GitHub Actions no tiene límite de minutos. A cambio, ningún secreto ni dato sensible puede aparecer en el código ni en los logs (ver requisitos no funcionales).
- **D3 — Firmware sin especificar → `NULL/NULL`.** Los documentos que no indican firmware quedan con el rango vacío ("no aplica"). La extracción automática del rango (heurísticas o LLM) se especifica en SPEC002.
