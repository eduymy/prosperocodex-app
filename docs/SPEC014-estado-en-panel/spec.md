# SPEC014 — Estado del sistema en el panel
Estado: done   ·   Depende de: SPEC001, SPEC003, SPEC006, SPEC013

> **Actualizado por SPEC020** (28-12-2026): el inicio del panel resume el estado en una línea, y el detalle está en `/admin/actividad`.

## Contexto
SPEC001 (RF10) creó `/api/health` y una página de estado mínima. SPEC003 (RF5) la sacó de la portada a la página pública `/estado`, y SPEC013 la dejó enlazada en la cabecera ("Estado") y en el pie de la portada.

Hoy `/estado` muestra a cualquier visitante si la base de datos responde y cuál fue la última ingesta: el job, su estado y cuándo terminó. `/api/health` devuelve el mismo detalle en JSON: `{ db, lastRun: { job, status, finished_at } }`. El inicio del panel (`/admin`) ya tiene un bloque "Últimas ingestas".

El usuario (18-12-2026) no quiere que un visitante cualquiera vea el estado interno. Ese estado es información de operación y su sitio es el panel.

Los avisos públicos de datos desfasados no cambian. Por ejemplo, "Las alertas pueden no estar al día" en `/alertas`: es información para el lector, no estado interno. (Ese aviso se retiró el 29-12-2026; ver `docs/README.md`.)

## Objetivo
Que el estado del sistema solo lo vea el administrador, dentro del inicio del panel. La web pública no lo enlaza ni lo muestra, y `/api/health` solo dice si el servicio funciona.

## Alcance
**Dentro**
- El contenido de `/estado` (componentes y última ingesta) pasa al inicio del panel (`/admin`), junto a "Últimas ingestas", sin duplicar información.
- `/estado` redirige a `/admin`. Sin sesión, el panel ya manda al login.
- Se quitan los enlaces públicos a `/estado`: el de la cabecera ("Estado") y el del pie de la portada.
- `/api/health` mínima: sigue pública para monitores externos, pero solo responde el estado global con su código HTTP.

**Fuera**
- Cambios en los workers, en `ingestion_runs` o en la BD.
- Los avisos públicos de antigüedad o desfase de alertas, búsqueda y radar.
- Monitorización externa (alertas por correo y similares).

## Decisiones
- **D1 — Fundir en el inicio del panel.** Decisión del usuario. No se crea una página `/admin/estado` aparte: `/admin` muestra el estado de los componentes (base de datos y última ingesta) junto a "Últimas ingestas".
- **D2 — `/estado` redirige a `/admin`.** Así no se rompen los enlaces que ya existan. Es una redirección permanente (308) en `next.config` o en la ruta, y se comprueba con `next build` + `next start`.
- **D3 — `/api/health` mínima.** Decisión del usuario.
  - Respuesta: `{ "status": "ok" | "degraded" | "error" }`, sin nombres de job, mensajes ni fechas.
  - Códigos HTTP: 200 con `ok` o `degraded`, y 503 con `error`.
  - `degraded` significa que la base de datos responde pero la última ingesta falló, o que no hay ninguna ingesta en las últimas 48 h (D5).
  - Cambia el contrato de RF10 de SPEC001: se quitan campos. Ningún código del repo los consume salvo la propia página de estado (comprobado con grep el 18-12-2026).
- **D4 — Orden.** Se implementa al cerrar SPEC008 y después de SPEC015 (decisión del usuario, 28-12-2026), sobre el diseño de SPEC013.
- **D5 — Umbral de `degraded`** (usuario, 28-12-2026, antes P1). La base de datos responde, pero la última ingesta falló o no hay ninguna ingesta terminada en las últimas 48 h. Los crons corren varias veces al día, así que 48 h sin ingestas ya indica un problema.

## Requisitos funcionales
- **RF1 — Estado en `/admin`.**
  - El inicio del panel muestra el estado de la base de datos y de la última ingesta (job, estado, cuándo terminó, en hora de Madrid) junto al bloque "Últimas ingestas".
  - Se reutiliza `getHealth` o un cargador del panel, con lectura en el servidor y la sesión de admin.
- **RF2 — Sin estado público.**
  - Se borra la página `src/app/(public)/estado/`.
  - La cabecera pública queda con 5 enlaces: Inicio, Buscar, Alertas, Ranking y Radar.
  - El pie de la portada no enlaza al estado.
  - `SiteSection` y los tests se actualizan.
- **RF3 — Redirección.** `GET /estado` responde con una redirección permanente a `/admin`.
- **RF4 — `/api/health` mínima** según D3, con tests de vitest de la lógica que calcula `status`.
- **RF5 — Skills y docs.** Se actualiza en `ui-design-system` lo que mencione `/estado` en la cabecera o en las rutas medidas. Se anota en SPEC001 y SPEC003 que este contrato cambió en SPEC014.

## Requisitos no funcionales
- JS de primera carga: las públicas no crecen (la cabecera pierde un enlace) y `/admin` sigue dentro de su presupuesto de SPEC012.
- Accesibilidad del panel según `ui-design-system`.

## Modelo de datos / contratos
- Sin cambios en la BD.
- `/api/health`: `{ status: "ok" | "degraded" | "error" }`. 200 / 200 / 503.

## Criterios de aceptación
- **CA1** — `/admin` (con sesión) muestra el estado de la base de datos y de la última ingesta. Sin sesión, `/admin` lleva al login (navegador + `next start`).
- **CA2** — `GET /estado` devuelve 308 a `/admin`, comprobado con `next build` + `next start` y en producción con `curl`.
- **CA3** — Ninguna página pública enlaza a `/estado`, y la cabecera tiene 5 enlaces (navegador y grep).
- **CA4** — `/api/health` solo devuelve `status`, con 200 si la BD responde y 503 si no (vitest + `curl`).
- **CA5** — `pnpm lint`, `typecheck`, `test` y `build` en verde. Las públicas no suben de JS.
- **CA6** — Producción: desplegado en Vercel, con CA2 y CA4 comprobados.

## Preguntas abiertas
- Ninguna. P1 resuelta en D5.
