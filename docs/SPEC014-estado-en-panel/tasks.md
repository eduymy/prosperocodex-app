# Tasks — SPEC014 Estado del sistema en el panel

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde. Entre paréntesis va el agente que la implementa; el orquestador revisa el diff y repite la verificación antes de marcarla. Sin cambios en la BD: un solo despliegue de la web. El comportamiento HTTP (308, 503) se comprueba con `next build` + `next start`.

## Web (`frontend`)
- [ ] **T1 — `/api/health` mínima.**
  - Función pura que calcula `status` a partir de la respuesta de la BD y de la última ingesta:
    - `error` si la BD no responde;
    - `degraded` si la última ingesta falló o si no hay ninguna terminada en las últimas 48 h (D5);
    - `ok` en el resto de casos.
  - La ruta responde `{ status }`, sin más campos, con 200 / 200 / 503.
  - Tests vitest de los tres casos y del límite de 48 h.

  *(RF4, D3, D5, CA4)*
- [ ] **T2 — Estado en `/admin`.**
  - El inicio del panel muestra el estado de la base de datos y de la última ingesta (job, estado y cuándo terminó, en hora de Madrid) junto a "Últimas ingestas", sin duplicar información.
  - Se lee en el servidor con la sesión de admin, reutilizando `getHealth` o un cargador del panel.

  *(RF1, D1, CA1)*
- [ ] **T3 — Sin estado público.**
  - Se borra `src/app/(public)/estado/`.
  - `GET /estado` responde con un 308 a `/admin`.
  - La cabecera queda con 5 enlaces (Inicio, Buscar, Alertas, Ranking y Radar) y el pie de la portada no enlaza al estado.
  - `SiteSection` y los tests se actualizan.

  *(RF2, RF3, D2, CA2, CA3)*

## Cierre
- [ ] **T4 — Skills y docs** *(orquestador)*. `ui-design-system` (cabecera y rutas medidas), con una nota en SPEC001 (RF10) y en SPEC003 (RF5) de que el contrato cambió en SPEC014. *(RF5)*
- [ ] **T5 — Revisión de diseño** *(ux-design)*.
  - Pasada con `scripts/browser.mjs` sobre `/admin` (con y sin sesión) y la cabecera pública.
  - Las públicas no suben de JS y `/admin` sigue dentro de su presupuesto.

  *(RNF, CA1, CA3, CA5)*
- [ ] **T6 — Producción.** Desplegado en Vercel, con `curl --ssl-no-revoke` a `/estado` (308) y a `/api/health` (solo `status`). *(CA6)*
