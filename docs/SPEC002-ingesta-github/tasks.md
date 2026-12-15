# Tasks — SPEC002 Ingesta de GitHub

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde.

## Base
- [x] **T1 — Migración GitHub.** `github_repos` (categoría `text` con CHECK de las 8), `github_repo_snapshots`, `github_candidates`, columna `documents.firmware_source` con CHECK, triggers `updated_at`, RLS y grants (anon: `github_repos` sin `sync_error`, snapshots completos y nada de `github_candidates`) + tests pgTAP. *(RF3, RF4, RF9, RF10, CA9)*
- [x] **T2 — Configuración YAML.** `workers/config/github_repos.yaml` con la semilla de RF2 y los grupos de discovery de RF11. `github/config.py` carga y valida el fichero (categorías, duplicados entre `tracked` e `ignored`, formato `owner/repo`) y falla antes de tocar la BD. Tests. *(RF1, RF2, CA6)*
- [x] **T3 — Cliente de GitHub.** `github/client.py` sobre `httpx`: GraphQL y REST, reintentos con backoff ante 403/429/5xx respetando `Retry-After` / `X-RateLimit-Reset`, espaciado de búsquedas ≥ 2,1 s, token redactado con `workers.redact`. Tests con `respx`. *(CA10)*
- [x] **T4 — Extracción heurística de firmware.** `firmware_extract.py` con los patrones de RF9, validados con `workers.firmware.parse` y descartando valores fuera de `1.00`–`30.00`. Fixtures en `workers/tests/fixtures/firmware_extraction.json`. *(RF9, CA7)*

## github-sync
- [x] **T5 — Sincronización YAML → BD.** Upsert de los repos de `tracked`; los que salen pasan a `tracked = false` y se borran sus documentos, conservando los snapshots. *(RF5, CA5)*
- [x] **T6 — Métricas y snapshots.** Consulta GraphQL en lotes de ≤ 20 repos (métricas de RF6, incluido `history(since:)` de 30 días), actualización de `github_repos` y un snapshot por repo. *(RF6, CA1)*
- [x] **T7 — Documentos.** README (`published_at` = último commit que lo tocó) y releases (10 en la primera ingesta, después solo nuevas o editadas). Upsert por `content_hash`, reglas de vigencia de RF8 (archivado, prerelease, 404) y firmware heurístico sin pisar `manual` ni `llm`. *(RF7, RF8, CA2, CA3, CA4, CA8)*
- [x] **T8 — Comando `github-sync`.** `python -m workers github-sync`: un repo que falla no detiene al resto y queda en `sync_error`; estado del run según RNF; `items_seen` / `items_upserted`. Tests de BD de extremo a extremo con respuestas grabadas: primera ejecución, repetición idempotente, repo archivado, prerelease, repo quitado. *(CA1, CA2, CA3, CA4, CA5)*

## github-discover
- [x] **T9 — Descubrimiento.** `github/discover.py` + `python -m workers github-discover`: búsquedas por topic (los genéricos combinados con `topic:ps5`) y por texto (máximo 100 resultados), filtros comunes, `sensitive`, estados según el YAML, sin ingerir documentos. Resumen en `$GITHUB_STEP_SUMMARY` con los sensibles primero. Tests con `respx` y de BD. *(RF11, CA9)*

## Workflow y verificación
- [ ] **T10 — Workflow `ingest-github.yml`.** Cron `0 */6 * * *` + `workflow_dispatch` con input `discover`. `github-discover` solo en el run de las 00:00 UTC o con el input. Usa `GITHUB_TOKEN` (`contents: read`) y `DATABASE_URL`. Añadir `GITHUB_TOKEN` a `.env.example` y al README (en local: `gh auth token`). *(RF12)* — ⏳ código listo, falta ejecutarlo en GitHub (T11)
- [ ] **T11 — Verificación remota.** Aplicar la migración al Supabase remoto (`db push --remote=<url>`, lo lanza el usuario), lanzar el workflow a mano con `discover: true` y comprobar los datos de repos, snapshots, documentos y candidatos. *(CA11)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T6, T8 |
| CA2 | T7, T8 |
| CA3 | T7, T8 |
| CA4 | T7, T8 |
| CA5 | T5, T8 |
| CA6 | T2 |
| CA7 | T4 |
| CA8 | T7 |
| CA9 | T1, T9 |
| CA10 | T3 |
| CA11 | T11 |
