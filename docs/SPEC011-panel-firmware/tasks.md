# Tasks — SPEC011 Panel de la matriz de firmware

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde. Entre paréntesis, el agente que la implementa; el orquestador revisa el diff y repite la verificación antes de marcarla.

## Base de datos (`backend`)
- [ ] **T1 — Escritura del admin y auditoría.** Migración nueva con grants y policies `is_admin()` en `firmware_compat` (insert, update y delete) y `firmware_info` (update), y trigger `admin_audit_trigger` con clave `id` en las dos (patrón de `20261220000100_admin.sql`). Tests pgTAP: `anon` y un autenticado que no es admin no escriben; el admin sí, y queda auditado. *(RF1, RF2, CA1)*
- [ ] **T2 — Reglas en la BD.**
  - CHECK de la lista legal en `firmware_compat.source_url` y `firmware_info.latest_source_url`;
  - trigger de fecha de verificación no futura;
  - trigger de repo seguido;
  - antes de escribir la migración, comprobar que los datos actuales lo cumplen.

  Tests pgTAP. *(RF3, CA2)*
- [ ] **T3 — Descartes de señales.**
  - Tabla `firmware_signal_dismissals` con RLS de admin y auditoría;
  - `create or replace view firmware_signals` que excluye los descartes (mismas columnas y en el mismo orden);
  - carga de los datos actuales del YAML con `on conflict do nothing`.

  Tests pgTAP: el descarte oculta la señal a `anon` y al admin, se borra en cascada con la entrada, y una reverificación posterior a la release también la quita. *(RF4, RF5, RF6, CA3)*

## Workers (`backend`)
- [ ] **T4 — Retirada del YAML.**
  - Se borran `firmware_matrix.yaml`, `workers/src/workers/firmware_matrix/`, `jobs/firmware.py`, el job en `cli.py` (y `--check` si queda vacío), `.github/workflows/firmware-sync.yml`, el paso de la CI y los tests afectados (`test_admin_db.py`, `test_cli.py`);
  - la lista legal se importa directamente de `workers.legal`;
  - un test comprueba que `alerts-build` sigue generando las alertas de radar a partir de las tablas;
  - un grep confirma que no quedan referencias. *(RF6, CA4)*

## Web (`frontend`)
- [ ] **T5 — Validación.** `parseFirmwareEntry` y `parseFirmwareInfo` en `src/lib/admin/validation.ts`, reutilizando `parse`/`format` de `src/lib/firmware.ts`, más el motivo del descarte. Tests con vitest. *(RF8, CA5)*
- [ ] **T6 — Server actions.** Guardar y borrar entrada, reverificar hoy, guardar último firmware, y descartar y restaurar señal. Siguen el patrón de `actions.ts` (acceso primero, cliente del usuario, errores de la BD traducidos y `updateTag(CACHE_TAGS.radar)`). *(RF8)*
- [ ] **T7 — Sección `/admin/firmware`.** Último firmware, matriz (tabla, formulario de alta y edición, borrar con confirmación, desfasadas) y señales pendientes con "Aplicar" (formulario relleno, RF5) y "Descartar". Enlace en la navegación y contadores en el Resumen. *(RF7)*

## Verificación y despliegue
- [ ] **T8 — Verificación local** (orquestador). En verde: pgTAP, ruff, pytest, lint, typecheck, vitest y build. Las comprobaciones de CA6 se hacen con `next build` + `next start` y la BD local con datos reales. *(CA6)*
- [ ] **T9 — Despliegue en dos pasos** (orquestador y usuario):
  1. Migración y workers → CI → `migrate` (lo aprueba el usuario) → `alerts-build` en verde.
  2. Web → Vercel → un cambio de prueba en el panel se ve en el radar y después se deshace.

  Se actualiza la sección de la matriz en el README. *(CA7)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T1 |
| CA2 | T2 |
| CA3 | T3 |
| CA4 | T4 |
| CA5 | T5 |
| CA6 | T6, T7, T8 |
| CA7 | T9 |
