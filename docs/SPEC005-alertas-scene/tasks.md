# Tasks — SPEC005 Alertas de la scene

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde.

## Fuentes
- [ ] **T1 — Verificación de fuentes.** Workflow manual temporal (`.github/workflows/alerts-probe.yml`, solo `workflow_dispatch`) que lee cada candidato con el User-Agent y el espaciado de RF5 y escribe en `$GITHUB_STEP_SUMMARY` el código HTTP, el tipo de contenido, las cabeceras de límite, el número de entradas, la fecha más reciente y una muestra de títulos.
  - Para lanzarlo hay que hacer push a `main` de ese workflow (con permiso previo).
  - Con el resultado: lista inicial de feeds con su `review_note` (criterio de RF2), keywords por tipo y títulos reales guardados como fixtures. Todo se anota como decisión en la spec.
  - Después, el workflow temporal se borra. *(RF1, RF2, CA1)*

## Base de datos
- [ ] **T2 — Valor `news` en `source_kind`.** Migración propia con `alter type … add value if not exists 'news'`. Test pgTAP del enum. *(RF6)*
- [ ] **T3 — Tablas de configuración y de entradas.**
  - Migración con `alert_settings` (fila única y CHECK de valores positivos), `alert_feeds` (CHECK de `kind` con `x` incluido y de `url` https), `alert_types` (CHECK de `type` y de `weight > 0`) y `feed_entries` (FK con cascada, `hidden`, índice);
  - triggers `updated_at`, RLS, grants (sin `last_error`, `etag` ni `last_modified` para `anon`) y policies de lectura;
  - tests pgTAP. *(RF3, CA9)*
- [ ] **T4 — Vista `active_alerts`.** `security_invoker`, filtros de RF10 y `alert_score` con time-decay. Tests pgTAP con fixture: alertas caducadas, ocultas, inactivas, con feed o tipo deshabilitado y con documento no `active`; fórmula; y cambiar un `weight` cambia el orden. *(RF10, CA6, CA9)*

## Workers
- [ ] **T5 — Módulo legal compartido.** `src/workers/legal.py` con `BANNED_DOMAINS` y `banned_domain()`, movidos desde `firmware_matrix/config.py`, que pasa a importarlos. Los tests existentes siguen en verde y se añaden tests propios del módulo. *(RF9, CA7)*
- [ ] **T6 — Configuración y validación.** `src/workers/alerts/config.py`: carga de `alert_feeds.yaml` y validación de RF4, con mensajes que nombran el elemento culpable. Tests con fixtures válidas e inválidas. *(RF4, CA2)*
- [ ] **T7 — Config inicial y `alerts-config-sync`.**
  - `workers/config/alert_feeds.yaml` con la lista y las keywords de T1;
  - `config_sync.py`: upsert idempotente, borrado de los feeds y tipos quitados (con sus documentos) y sin tocar el estado interno de los feeds;
  - job `alerts-config-sync` con `--check` en `cli.py`;
  - tests contra la BD con rollback. *(RF4, CA2, CA3)*
- [ ] **T8 — Conector RSS.** Dependencia `feedparser`. `source.py` con la interfaz `FeedSource` y `RssFeedSource`: GET condicional, espaciado por host, reintentos con `Retry-After`, HTML a texto y extracción de enlaces. Tests con feeds grabados (RSS y Atom) y `respx`: 200, 304, 429, 403 persistente y 5xx. *(RF5, CA8)*
- [ ] **T9 — Detección.** `detect.py` (puro): keywords sin distinguir mayúsculas ni tildes y por palabra o frase completa, prioridad por peso, `matched_rules`, tipos deshabilitados y marcadores de resuelto. Tests con la tabla de fixtures de T1. *(RF7, RF8, CA5)*
- [ ] **T10 — Sync y CLI.**
  - `sync.py`: lee la config de la BD (ignora los feeds `x`) y hace el upsert en `documents` (`source_kind` según el feed, `content_hash`, firmware heurístico, `first_run_days`) y en `feed_entries`;
  - vigencia de RF7, filtro legal de RF9, estado HTTP y `last_error` por feed;
  - `tracked_run` y resumen con las entradas descartadas;
  - job `alerts-sync` en `cli.py`;
  - tests contra la BD con rollback: idempotencia, 304, entrada prohibida que se borra, feed quitado y fallo de un feed que no detiene al resto. *(RF6, RF7, RF9, CA4, CA7, CA8)*
- [ ] **T11 — Workflows.**
  - paso `alerts-config-sync --check` en `ci.yml`;
  - `.github/workflows/alerts-config-sync.yml`, tras la CI en verde en `main`, con cron diario y lanzamiento manual;
  - `.github/workflows/ingest-alerts.yml`, con cron `17 * * * *`, lanzamiento manual, `concurrency` y `timeout-minutes` holgado. *(RF4, RF11, CA2)*

## Web
- [ ] **T12 — Capa de datos.** `src/lib/alerts.ts` (tipos, "hace X horas", validación de `type`/`tipo`, aviso de datos atrasados) y `src/lib/get-alerts.ts` (`active_alerts`, labels de `alert_types` y última ingesta correcta; `"use cache"` + `cacheLife("minutes")`). Tests con vitest. *(RF12, RF13, CA10)*
- [ ] **T13 — Bloque "Alertas activas" en `/`.** Encima del radar, con 5 alertas como máximo, tipo en texto, fuente, fecha, rango de firmware enlazado, mensaje vacío, aviso de datos atrasados y "Ver todas". *(RF12, CA11)*
- [ ] **T14 — Página `/alertas`.** Listado completo con filtro `?tipo=` que funciona sin JS, y aviso si el tipo es desconocido. *(RF12, CA11)*
- [ ] **T15 — `GET /api/alerts`.** Contrato de RF13; 400 si el tipo es desconocido y 503 si no hay datos. Tests del contrato. *(RF13, CA11)*

## Verificación
- [ ] **T16 — Verificación local.** Migraciones aplicadas, `alerts-config-sync` y `alerts-sync` sobre la BD local con los feeds reales, comprobaciones de CA11 con `next build` + `next start`, y en verde ruff, pytest, pgTAP, lint, typecheck, vitest y build. *(CA11)*
- [ ] **T17 — Despliegue en dos pasos.**
  1. Push de las migraciones, los workers y los workflows → CI → aprobar `migrate` → `alerts-config-sync` → lanzar `ingest-alerts`.
  2. Push de la web → comprobar las alertas en Vercel. *(CA12)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T1 |
| CA2 | T6, T7, T11 |
| CA3 | T7 |
| CA4 | T10 |
| CA5 | T9 |
| CA6 | T4 |
| CA7 | T5, T10 |
| CA8 | T8, T10 |
| CA9 | T3, T4 |
| CA10 | T12 |
| CA11 | T13, T14, T15, T16 |
| CA12 | T17 |
