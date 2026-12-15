# Tasks — SPEC001 Fundación del proyecto

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde.

## Repo y base de datos
- [x] **T1 — Esqueleto del monorepo.** `git init`, `.gitignore` (Node, Python, `.env`, `supabase/.temp`), `README.md` con los pasos de arranque en local, `.env.example` con todas las variables, carpetas `apps/web`, `workers/`, `supabase/`, `.github/workflows/`. *(RF1)*
- [x] **T2 — Supabase base.** `supabase init` y primera migración: extensión `vector`, enums `content_status` y `source_kind`, función genérica `set_updated_at()`. *(CA2)*
- [x] **T3 — Tabla `documents`.** Columnas de RF4, `UNIQUE (source_kind, external_id)`, `CHECK` de rango de firmware, trigger `updated_at`. *(RF4, CA3, CA4)*
- [x] **T4 — Tabla `chunks`.** Columnas de RF5, `vector(768)`, `UNIQUE (document_id, ordinal)`, `CHECK` de que el rango del chunk queda dentro del de su documento, trigger que propaga `status`, `last_verified_at` y el rango de firmware desde `documents`. *(RF5, CA5)*
- [x] **T5 — Función `is_valid_for_firmware`.** Función SQL `immutable` con la semántica de RF2/RF6. *(RF6)*
- [x] **T6 — Tabla `ingestion_runs`.** Columnas de RF7 e índices por `started_at`. *(RF7)*
- [x] **T7 — Seguridad.** RLS en todas las tablas. Rol `anon`: `SELECT` por columnas (`documents` sin `raw`, `ingestion_runs` sin `error`, `chunks` completa), sin permisos de escritura. Funciones trigger no ejecutables vía API. *(RF11, CA7)*
- [x] **T8 — Casos de firmware compartidos.** `shared/firmware_cases.json` (parseo, formato, rangos y entradas no válidas) + test SQL de `is_valid_for_firmware`, el CHECK, el upsert y la propagación a chunks. *(CA2, CA3, CA4, CA5, CA6)*

## Workers (Python)
- [x] **T9 — Proyecto `workers/`.** `uv init`, `ruff`, `pytest`. Módulo `firmware` (`parse`, `format`, `in_range`) probado con `firmware_cases.json`. *(RF2, CA6)*
- [x] **T10 — Comando `healthcheck`.** Configuración desde el entorno, cliente de BD, `python -m workers healthcheck` que registra el run en `ingestion_runs`, comprueba pgvector y sale con código ≠ 0 si falla. Los logs no muestran la cadena de conexión. Tests con BD local. *(RF8, CA8)*

## Web (Next.js)
- [x] **T11 — Proyecto `apps/web`.** Next.js (App Router) + TS + Tailwind con `pnpm`, `eslint`, `vitest`. Módulo `firmware.ts` probado con `firmware_cases.json`. *(RF2, CA6)*
- [x] **T12 — Health.** Cliente Supabase de servidor (clave `anon`), `GET /api/health` y página `/` con el estado. *(RF10)*

## CI y despliegue
- [ ] **T13 — CI.** `.github/workflows/ci.yml`: `ruff` + `pytest` en `workers/` y `eslint` + `vitest` + `next build` en `apps/web`, sin llamadas a servicios reales. Job `db` aparte: `supabase db start` en el runner + `supabase test db` + `pytest -m db`. *(RF12, CA11)* — ⏳ código listo, falta ejecutar en GitHub (T15)
- [ ] **T14 — Workflow de ingesta.** `.github/workflows/ingest-healthcheck.yml` con `workflow_dispatch`, `schedule` comentado como plantilla, secretos de GitHub. *(RF9)* — ⏳ código listo, falta ejecutar en GitHub (T15)
- [ ] **T15 — Despliegue y verificación final.** ⚠️ Requiere acciones manuales del usuario: crear el repo público en GitHub, el proyecto Supabase y el proyecto Vercel; aplicar las migraciones al remoto; configurar los secretos. Después: lanzar el workflow `ingest-healthcheck` y comprobar `/api/health` en Vercel. *(CA1, CA9, CA10)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T1, T15 |
| CA2 | T2, T8 |
| CA3 | T3, T8 |
| CA4 | T3, T8 |
| CA5 | T4, T8 |
| CA6 | T8, T9, T11 |
| CA7 | T7 |
| CA8 | T10 |
| CA9 | T14, T15 |
| CA10 | T12, T15 |
| CA11 | T13 |
