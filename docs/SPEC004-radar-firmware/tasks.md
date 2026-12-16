# Tasks — SPEC004 Radar de firmware

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde.

## Base de datos
- [x] **T1 — Tablas.** Migración con `firmware_compat` y `firmware_info` (CHECK de `kind`, `state`, `min ≤ max` y fila única), RLS, grants y policies de lectura para `anon`. Tests pgTAP. *(RF4, CA6)*
- [x] **T2 — Función `firmware_radar` y vista `firmware_signals`.** Filtro con `is_valid_for_firmware`, `stale` según `stale_after_days`, `kind_order`, 0 filas si `fw > latest_firmware`. La vista de señales cruza documentos de releases con la entrada del mismo repo. Tests pgTAP con fixture (rangos cerrados, abiertos y límites; señales posteriores o anteriores y con rango igual o distinto). *(RF4, RF5, CA3–CA6)*

## Workers
- [x] **T3 — Configuración y validación.** `src/workers/firmware_matrix/config.py`: carga del YAML, validación de RF2 (incluye la lista de dominios prohibidos y el cruce con `github_repos.yaml`) y mensajes que nombran la entrada culpable. Tests con fixtures válidas e inválidas. *(RF1, RF2, CA1)*
- [x] **T4 — Matriz inicial.** `workers/config/firmware_matrix.yaml` con `latest_firmware` (nota oficial de Sony, citada) y las entradas del ejemplo, después de re-verificar cada fuente. Debe pasar `--check`. *(RF1)*
- [x] **T5 — Sync y CLI.** `sync.py` (upsert por `id`, borrado de las entradas eliminadas, fila de `firmware_info`, `tracked_run`); job `firmware-sync` con `--check` en `cli.py`. Tests contra la BD con rollback. *(RF3, CA2)*
- [x] **T6 — Workflows.** Paso `firmware-sync --check` en `ci.yml`; `.github/workflows/firmware-sync.yml` después de la CI en verde en `main`, con cron diario y lanzamiento manual. *(RF3, CA9)*

## Web
- [x] **T7 — Capa de datos.** `src/lib/radar.ts` (normalización y URL canónica con `lib/firmware.ts`, agrupación por tipo, textos de los casos especiales, aviso de antigüedad) y `src/lib/get-radar.ts` (`"use cache"` + `cacheLife("hours")` con la versión como argumento; los errores se cachean solo segundos). Tests con vitest. *(RF6, RF7, CA7)*
- [x] **T8 — Página `/firmware/[version]`.** Tarjetas por tipo, aviso de antigüedad, secciones "Parcheado" y "Pendiente de revisar", redirección a la versión canónica, 404 si la versión es inválida, mensajes de versión inexistente o sin resultados. *(RF6, CA8)*
- [x] **T9 — Bloque en el dashboard.** Formulario GET `?fw=`, chips de versiones habituales, resultado compacto y enlace al detalle. *(RF6, CA8)*
- [x] **T10 — `GET /api/firmware`.** Contrato de RF7; 400 si la versión es inválida y 503 si no hay datos. Tests del contrato. *(RF7, CA8)*

## Verificación
- [x] **T11 — Verificación local.** Migración aplicada, `firmware-sync` sobre la BD local, comprobaciones de CA8, y en verde lint, typecheck, vitest, pytest, pgTAP y build. *(CA8)*
- [x] **T12 — Despliegue en dos pasos.**
  1. Push de la migración, los workers y los workflows → CI → aprobar `migrate` → lanzar `firmware-sync`.
  2. Push de la web → comprobar el radar en Vercel. *(CA9, CA10)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T3 |
| CA2 | T5 |
| CA3 | T2 |
| CA4 | T2 |
| CA5 | T2 |
| CA6 | T1, T2 |
| CA7 | T7 |
| CA8 | T8, T9, T10, T11 |
| CA9 | T6, T12 |
| CA10 | T12 |
