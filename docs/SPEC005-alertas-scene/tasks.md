# Tasks — SPEC005 Alertas de la scene

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde.

## Fuentes
- [x] **T1 — Sondeo de fuentes.** Hecho (run 49781811364): resultados en D13–D14. Workflow borrado. Reescribir `.github/workflows/alerts-probe.yml` (solo `workflow_dispatch`, secreto `YOUTUBE_API_KEY`, `GITHUB_TOKEN`) para que anote en `$GITHUB_STEP_SUMMARY`:
  - YouTube: canales candidatos resueltos por handle, con `channel_id`, playlist de subidas, últimos 10 títulos, enlaces a GitHub en las descripciones y unidades consumidas;
  - catálogos: formato y número de apps de `darkxex/ps5-homebrew-catalog/apps` y de `Blaze414/ps5-theme/pldmgr/repository.json`;
  - Codeberg: proyectos de la scene con actividad.

  Push a `main` (con permiso) y ejecución. Con el resultado se fijan las listas iniciales con su `review_note`, las keywords y los fixtures, y se anotan como decisión en la spec. Al final, el workflow se borra. *(RF1, RF2, CA1)*

## Base de datos
- ~~T2 — Valor `forge` en `source_kind`.~~ Retirada (D13).
- [x] **T3 — Tablas de configuración y de datos.**
  - Migración con `alert_settings` (fila única, con `ps5_terms` y `other_platform_terms`), `alert_types`, `youtube_channels`, `catalog_sources`, `catalog_apps` y `alerts` (`dedupe_key` único, `hidden`, índices);
  - CHECK de tipos, `kind` y pesos;
  - triggers `updated_at`, RLS, grants (sin `last_error`, `last_sha` ni el `raw` de `catalog_apps`) y policies de lectura;
  - tests pgTAP. *(RF3, RF6, RF8, CA9)*
- [x] **T4 — Vista `active_alerts`.** Filtros de RF10 y `alert_score` con time-decay. Tests pgTAP: alertas caducadas, ocultas, inactivas y de tipo deshabilitado; fórmula; y cambiar un `weight` cambia el orden. *(RF10, CA9)*

## Workers — base
- [x] **T5 — Módulo legal compartido.** `src/workers/legal.py` (movido desde `firmware_matrix/config.py`) más una función para quitar URL prohibidas de un texto. Los tests de `firmware_matrix` siguen en verde y se añaden tests propios. *(RF9, CA10)*
- [x] **T6 — Configuración y validación.** `src/workers/alerts/config.py`: carga de `alerts.yaml` y validación de RF4 con mensajes que nombran el elemento culpable. Tests con fixtures válidas e inválidas. *(RF4, CA2)*
- [x] **T7 — Cliente de YouTube.** `src/workers/youtube/client.py`: `channels?forHandle=`, `playlistItems.list` y `videos.list` en lote; reintentos; `quotaExceeded`; la clave redactada en errores. Tests con `respx`. *(RF7, CA6)*
- [x] **T8 — Config inicial y `alerts-config-sync`.** `workers/config/alerts.yaml` con las listas de T1; `config_sync.py` (upsert idempotente, resolución de handles con T7, borrado de lo que se quita junto con sus datos derivados, sin pisar el estado interno); job con `--check` en `cli.py`. Tests contra la BD con rollback. *(RF4, CA2, CA3)*
- [x] **T9 — Clasificación.** `src/workers/alerts/classify.py` (puro): keywords sin distinguir mayúsculas ni tildes y por palabra o frase completa, comodín `{fw}`, prioridad por peso, tipos deshabilitados. Tests con la tabla de fixtures de T1. *(RF8, CA8)*

- [x] **T9b — Filtro de plataforma.** `src/workers/platform.py` (puro): `is_out_of_scope(text, ps5_terms, other_terms)` con separadores (`PS4/PS5`). En `firmware_extract.py`, descarte de las versiones precedidas por otra plataforma. Tests con la tabla de CA14; los de SPEC002 siguen en verde. *(RF14, CA14)*

## Workers — ingestas
- ~~T10 — Gitea/Forgejo.~~ Retirada (D13).
- [x] **T11 — Catálogos.** `src/workers/catalogs/`: árbol con `git/trees` (una llamada) y fichas cambiadas desde `raw.githubusercontent.com`, parsers `prosperostore` y `payload_manager` (formato de T1), upsert en `catalog_apps` sin enlaces de descarga, filtro de plataforma (RF14), validación de `source_repo` y candidatos a `github_candidates`; job `catalog-sync`. Tests con ficheros grabados y contra la BD. *(RF6, RF14, CA5, CA10)*
- [x] **T12 — YouTube sync.** `src/workers/youtube/sync.py`: vídeos nuevos a `documents` (`youtube`), limpieza de enlaces prohibidos, filtro de plataforma (RF14), repos de GitHub a `github_candidates`, vídeos eliminados → `deprecated`, `last_error` y cuota; job `youtube-sync`. Tests contra la BD. *(RF7, RF14, CA6)*

## Workers — alertas
- [x] **T13 — Motor `alerts-build`.** `src/workers/alerts/build.py`: un productor por cada fila de la tabla de RF8, `dedupe_key`, `first_run_days`, `expires_at`, `source_url` según RF8/D11, y desactivación cuando el documento pasa a `deprecated`; job `alerts-build`. Tests contra la BD con fixtures de cada origen. *(RF8, RF9, CA7, CA10)*
- [x] **T14 — Workflows.**
  - paso `alerts-config-sync --check` en `ci.yml`;
  - `alerts-config-sync.yml`, tras la CI en verde en `main`, con cron diario y lanzamiento manual;
  - `ingest-alerts.yml`, con cron `17 * * * *` y los tres pasos en orden con `if: !cancelled()`, secretos y `concurrency`;
  - `YOUTUBE_API_KEY` en `.env.example`. *(RF4, RF11, CA2)*

## Web
- [x] **T15 — Capa de datos.** `src/lib/alerts.ts` (tipos, "hace X horas", validación de `type`/`tipo`, aviso de datos atrasados) y `src/lib/get-alerts.ts` (`active_alerts` y última ejecución de `alerts-build`; `"use cache"` + `cacheLife("minutes")`). Tests con vitest. *(RF12, RF13, CA11)*
- [x] **T16 — Bloque "Alertas activas" en `/`.** Encima del radar, con 5 alertas como máximo, tipo en texto, fuente, fecha, rango de firmware enlazado, mensaje vacío, aviso de datos atrasados y "Ver todas". *(RF12, CA12)*
- [x] **T17 — Página `/alertas`.** Listado completo con filtro `?tipo=` que funciona sin JS, y aviso si el tipo es desconocido. *(RF12, CA12)*
- [x] **T18 — `GET /api/alerts`.** Contrato de RF13; 400 si el tipo es desconocido y 503 si no hay datos. Tests del contrato. *(RF13, CA12)*

## Verificación
- [x] **T19 — Verificación local.** Migraciones aplicadas, los cuatro jobs sobre la BD local con las fuentes reales, comprobaciones de CA12 con `next build` + `next start`, y en verde ruff, pytest, pgTAP, lint, typecheck, vitest y build. *(CA12)*
- [x] **T20 — Despliegue en dos pasos.** Hecho el 16-12-2026: `migrate`, `alerts-config-sync` e `ingest-alerts` en verde (16 alertas); la portada de Vercel muestra las alertas reales.
  1. Push de las migraciones, los workers y los workflows → CI → aprobar `migrate` → `alerts-config-sync` → lanzar `ingest-alerts`.
  2. Push de la web → comprobar las alertas en Vercel. *(CA13)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T1 |
| CA2 | T6, T8, T14 |
| CA3 | T8 |
| CA4 | (retirado) |
| CA5 | T11 |
| CA6 | T7, T12 |
| CA7 | T13 |
| CA8 | T9 |
| CA9 | T3, T4 |
| CA10 | T5, T11, T13 |
| CA11 | T15 |
| CA12 | T16, T17, T18, T19 |
| CA13 | T20 |
| CA14 | T9b, T11, T12 |
