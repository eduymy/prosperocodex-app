# Tasks — SPEC003 Ranking de apps

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde.

## Base de datos
- [x] **T1 — `score_settings`.** Migración con la tabla de una sola fila, los CHECK de RF1, la fila inicial y la lectura para `anon` sin escritura. Tests pgTAP. *(RF1, CA1, CA7)*
- [x] **T2 — Vista `app_ranking`.** Fórmula de RF2 (normalización solo sobre no archivados, respaldo por commit, máximos a 0), rangos global y por categoría, `recency_source`, `stars_delta` con la ventana configurable, `security_invoker` y grant para `anon`. Tests pgTAP con fixture de repos y valores calculados a mano. *(RF2, RF3, CA2–CA7)*

## Web
- [x] **T3 — Capa de datos.** `src/lib/ranking.ts` (funciones puras) y `src/lib/get-ranking.ts` (lectura de la vista con `"use cache"` + `cacheLife("hours")`; los errores se cachean solo segundos), validación de `?categoria=`, etiquetas de categoría en español, fechas relativas y formato de la tendencia. Tests con vitest. *(RF6, RF7, CA8)*
- [x] **T4 — `/estado`.** Mover el health actual a `src/app/estado/page.tsx`, con enlace desde el pie. `/api/health` sin cambios. *(RF5)*
- [x] **T5 — Dashboard.** `src/app/page.tsx` y `src/components/ranking/`: cabecera con el último sync, pestañas de categoría, filas con barra y número, release, tendencia, sección de archivados, estados vacío y de error, tarjetas en móvil, accesibilidad. *(RF4, CA9)*
- [x] **T6 — `GET /api/ranking`.** Mismo contrato que la página; 400 con una categoría inválida. *(RF6, CA9)*

## Verificación
- [x] **T7 — Verificación local.** Con los datos reales de la BD local: orden igual que la vista, filtro por categoría, archivados, `/estado`, `/api/ranking`. Lint, typecheck, tests y build. *(CA9)*
- [ ] **T8 — Despliegue.** Push → CI → aprobar el job `migrate` → la portada en Vercel muestra el ranking real. *(CA10)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T1 |
| CA2 | T2 |
| CA3 | T2 |
| CA4 | T2 |
| CA5 | T2 |
| CA6 | T2 |
| CA7 | T1, T2 |
| CA8 | T3 |
| CA9 | T5, T6, T7 |
| CA10 | T8 |
