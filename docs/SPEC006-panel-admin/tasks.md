# Tasks — SPEC006 Panel de administración

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde.

## Base de datos
- [x] **T1 — Admin y auditoría.** Migración con:
  - `admin_users`, `is_admin()` y `admin_audit` con su trigger genérico (solo audita si hay `auth.uid()`; ignora los `update` sin cambios);
  - `enable_signup: false` y `minimum_password_length: 12` en `supabase/config.jsonc`.

  Tests pgTAP: lo audita un admin, no un worker, no un `update` sin cambios, y la tabla es inmutable desde la API. *(RF1, RF2, RF4, CA2)*
- [x] **T2 — Descubrimiento y candidatos.**
  - `github_discovery_settings`, `github_topic_groups` y `github_text_queries`, cargadas con los valores actuales de `github_repos.yaml` (`on conflict do nothing`);
  - columnas `ignored_reason`, `reviewed_at` y `reviewed_by` en `github_candidates`;
  - funciones `admin_approve_candidate` y `admin_ignore_candidates`.

  Tests pgTAP. *(RF5, RF6, CA3)*
- [x] **T3 — Canales pendientes, triggers y lista legal.**
  - `youtube_channel_requests`;
  - trigger que reinicia un catálogo cuando cambia su origen, y trigger que borra los documentos de un canal eliminado;
  - `banned_domain(url)` con `CHECK` en `alerts.source_url` y `catalog_apps.source_repo`, y `CHECK` de formato en `catalog_sources.repo` y `path`;
  - la migración carga también la configuración de alertas, los repos seguidos, los canales y los catálogos de los YAML (RF10).

  Tests pgTAP. *(RF7, RF8, RF9, CA3)*
- [x] **T4 — RLS de escritura del admin.**
  - Policies `is_admin()` y grants (por columna donde haga falta) en todas las tablas de RF3, incluida `alerts.hidden`;
  - columnas de error y `ingestion_runs.error`, legibles solo por el admin;
  - auditoría activada en todas ellas.

  Tests pgTAP con `set local role` y `request.jwt.claims` para `anon`, un autenticado sin admin y un admin. *(RF3, CA1)*

## Workers
- [x] **T5 — Configuración de GitHub desde la BD.** Un cargador en BD sustituye a `github/config.py::load_config()`: seguidos, ignorados y búsquedas. Lo usan `github-sync`, `github-discover` y `_known_repos` (`jobs/alerts.py`). Tests contra la BD, adaptando los actuales. *(RF10, CA4)*
- [x] **T6 — Resolución de canales pendientes.** `youtube-sync` resuelve `youtube_channel_requests` antes de leer los canales. Tests con respx y contra la BD. *(RF7, CA5)*
- [x] **T7 — Paridad de la lista legal.** Un test de pytest compara `legal.BANNED_DOMAINS` con la lista que devuelve la función SQL. *(RF9, CA4)*
- [x] **T8 — Retirada de los YAML.**
  - Se borran `github_repos.yaml`, `alerts.yaml`, `alerts/config.py` (dejando lo que se siga usando) y `alerts/config_sync.py`, junto con el job `alerts-config-sync`, su workflow, el `--check` de la CI y sus tests;
  - la validación del repo de `firmware_matrix.yaml` pasa a la sincronización, contra la BD;
  - `cli.py` y `.github/workflows/` quedan limpios.

  Un grep confirma que no quedan referencias. *(RF10, CA6)*

## Web
- [x] **T9 — Sesión y protección de `/admin`.**
  - Leer las guías de Next 16 (auth, proxy, server actions, `cacheTag`);
  - `@supabase/ssr`, cliente de servidor con cookies y refresco de la sesión en `src/proxy.ts`;
  - decisión de acceso (sin sesión → 307 a login; no admin → sin acceso);
  - saneado de `next`;
  - `/admin/login` y cerrar sesión.

  Tests con vitest. *(RF1, RF2, RF11, CA7)*
- [x] **T10 — Validación de formularios.** `src/lib/admin/validation.ts` (puro) para cada formulario, con errores en español que nombran el campo y la suma de pesos = 1. Tests con vitest. *(RF11, RF17, CA7)*
- [x] **T11 — Layout y Resumen.** Navegación, email del admin, mensajes de confirmación o error, y la sección Resumen: última ejecución de cada job con enlace a Actions, y lo pendiente. *(RF11, RF12)*
- [x] **T12 — Candidatos y Repos seguidos.** Filtros, búsqueda, orden, paginación, aprobar con categoría, ignorar con motivo (también en lote), aviso de los sensibles, cambiar la categoría y dejar de seguir con confirmación. *(RF13, RF14)*
- [x] **T13 — Descubrimiento.** Ajustes, grupos de topics y búsquedas de texto. *(RF15)*
- [x] **T14 — Alertas.** Ajustes, tipos, canales (con peticiones pendientes), catálogos, y ocultar o mostrar alertas. *(RF16)*
- [x] **T15 — Ranking e Historial.** Formulario de `score_settings` e Historial paginado con la diferencia entre antes y después. *(RF17, RF18)*
- [x] **T16 — Caché pública.** `cacheTag` en `get-ranking.ts`, `get-alerts.ts` y `get-radar.ts`, e invalidación desde los server actions. *(RF19, CA8)*

## Verificación
- [x] **T17 — Verificación local.**
  - Migraciones aplicadas;
  - admin y usuario no admin creados en local;
  - comprobaciones de CA8 con `next build` + `next start`;
  - en verde: ruff, pytest, pgTAP, lint, typecheck, vitest y build. *(CA8)*
- [ ] **T18 — Despliegue en dos pasos.**
  1. Push de la migración y los workers → CI → aprobar `migrate` → `ingest-github` e `ingest-alerts` en verde leyendo de la BD.
  2. El usuario deshabilita el registro en Supabase, crea su usuario y se da de alta en `admin_users`.
  3. Push de la web → entrar en el panel de Vercel y revisar candidatos.

  Documentar el alta del admin en el README. *(CA9)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T4 |
| CA2 | T1 |
| CA3 | T2, T3 |
| CA4 | T5, T7 |
| CA5 | T6 |
| CA6 | T8 |
| CA7 | T9, T10 |
| CA8 | T16, T17 |
| CA9 | T18 |
