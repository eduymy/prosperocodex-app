# SPEC015 — Búsqueda: orden, filtros y releases agrupadas
Estado: approved   ·   Depende de: SPEC007, SPEC008, SPEC013

## Contexto
`/buscar` (SPEC007, con el rediseño de SPEC013 y los vídeos al minuto de SPEC008) ordena por relevancia híbrida, que combina texto y vector con RRF y ya penaliza la antigüedad (time-decay). Solo se puede filtrar por firmware.

Al probarla en producción, el usuario (18-12-2026) vio dos problemas:
- **Orden.** Con consultas de nombre propio, como "kstuff", quiere ver lo más reciente arriba.
- **Releases.** Cada release es un documento propio (`external_id` `owner/repo:release:<id>`), así que una búsqueda devuelve muchas releases del mismo repo.

En la scene una release antigua puede ser justo la que sirve para un firmware antiguo, así que no basta con borrar las anteriores de la búsqueda.

## Objetivo
Que el usuario elija el orden (relevancia o más recientes), filtre los resultados y vea **una tarjeta por repo** en las releases, sin perder el acceso a las anteriores.

## Alcance
**Dentro**
- Selector de orden: relevancia, que es el valor por defecto, o más recientes.
- Filtros por:
  - tipo de fuente;
  - fecha de publicación;
  - estado de vigencia;
  - repositorio o canal.
- El filtro de firmware que ya existe se mantiene.
- Agrupación de las releases por repo.
- Lo mismo en `/api/search` con parámetros nuevos, solo añadidos.

**Fuera**
- Cambios en el troceado, en los embeddings o en la fórmula RRF/time-decay.
- Búsqueda facetada con recuentos por filtro (se puede valorar más adelante).
- El chat (SPEC009).

## Decisiones (del usuario, 18-12-2026)
- **D1 — Orden.**
  - El valor por defecto es la relevancia, que es lo mejor para preguntas como "exploit para 10.01".
  - Un selector "Ordenar por: relevancia · más recientes" guarda la elección en la URL (`?orden=fecha`) y funciona sin JS.
  - Con "más recientes" se toman los resultados relevantes, los mismos candidatos que con relevancia, y se ordenan por `published_at` descendente.
- **D2 — Filtros.** Van en la URL y en un formulario GET nativo:
  - **tipo de fuente** (`?fuente=`): README, release, vídeo, transcripción y manual. Se puede elegir más de uno. Sin "catálogo": las apps de catálogo viven en `catalog_apps` y no están en el índice (comprobado en T1, 28-12-2026);
  - **fecha de publicación** (`?desde=semana|mes|año`): última semana, último mes, último año o cualquiera (D5);
  - **estado de vigencia** (`?estado=`): por defecto entran `active` y `warning`, como ahora. Se puede dejar solo `active` u ocultar `warning`. `deprecated` sigue fuera;
  - **repositorio o canal** (`?repo=owner/repo` o `?canal=<id>`): se activa desde un enlace "Solo este repo" o "Solo este canal" en cada tarjeta, y se muestra como un chip que se puede quitar. Sin desplegable (D6).
- **D3 — Releases agrupadas por repo.**
  - Una sola tarjeta por repo con la release más reciente que coincide con la búsqueda. Si se filtra por firmware, es la más reciente válida para ese firmware.
  - Las anteriores que también coinciden van plegadas ("N releases anteriores"), cada una con su enlace, fecha y rango, en un `<details>` nativo.
  - El README del repo sigue siendo su propia tarjeta.
- **D4 — Los filtros se aplican en la BD, antes de puntuar.**
  - Si se filtrara en la web sobre los 50 candidatos, un filtro estricto podría dejar la página vacía aunque haya coincidencias.
  - Por eso `search_chunks` recibe los filtros, con una función nueva y compatible hacia atrás: la firma actual se mantiene mientras el código desplegado la use.

- **D5 — "Última semana" en la fecha** (usuario, 28-12-2026, antes P1). En la scene las novedades caducan rápido.
- **D6 — Solo el enlace en la tarjeta** (usuario, 28-12-2026, antes P2). No hay desplegable con todos los repos y canales: sería un `<select>` largo o más JS.
- **D7 — Orden de las specs** (usuario, 28-12-2026, antes P3). SPEC015 → SPEC014 → SPEC016 → SPEC017.

## Requisitos funcionales
- **RF1 — Orden** según D1, en `/buscar` y en `/api/search` (`orden=relevancia|fecha`).
- **RF2 — Filtros** según D2, validados en `src/lib/search.ts`.
  - Un valor desconocido se ignora y se avisa, nunca da error 500.
  - Los filtros activos se ven como chips con un enlace para quitar cada uno y otro para quitarlos todos.
- **RF3 — Agrupación** de releases según D3. Es lógica pura con tests de vitest (`groupResults`), y se combina con la agrupación por documento y la separación de las transcripciones (SPEC008 T11).
- **RF4 — BD**:
  - Migración con una variante de `search_chunks` que acepta `source_kinds`, `published_after`, `statuses`, `repo` y `channel`, con valores por defecto que equivalen a "sin filtro".
  - Mantiene el filtro de firmware antes de puntuar y `max_chunks_per_doc`.
  - Los tests pgTAP cubren cada filtro.
  - El repo se deduce del prefijo de `external_id` (`owner/repo:`), y el canal de `youtube_channels`.
- **RF5 — Accesibilidad y JS**:
  - Formulario GET nativo, chips con texto (no solo color) y `<details>` para las releases anteriores.
  - `/buscar` no supera el techo de las páginas públicas de SPEC013 (177,6 KB) y, en la medida de lo posible, no añade JS.
- **RF6 — Skills**: hay que actualizar `hybrid-rag` (filtros y orden) y `ps5-scene-domain`, si cambia la regla de cómo se representan las releases.

## Requisitos no funcionales
- Sin regresión de rendimiento en `search_chunks`: cada filtro tiene que poder usar índices o un recorte barato sobre los candidatos.
- Compatible hacia atrás y con despliegue en dos pasos (primero la migración y después la web).

## Modelo de datos / contratos
- `search_chunks` gana parámetros opcionales, mediante una función nueva o una sobrecarga. La salida no cambia.
- En `/api/search` se añaden los parámetros `orden`, `fuente`, `desde`, `estado`, `repo` y `canal`. La respuesta incluye, en los resultados agrupados, `older_releases: [{ title, url, published_at, firmware_min, firmware_max }]`, y la lista de filtros aplicados.

## Criterios de aceptación
- **CA1** — Con `?orden=fecha`, los resultados salen del más reciente al más antiguo. Sin el parámetro, por relevancia. Se comprueba con vitest y en el navegador.
- **CA2** — Cada filtro reduce los resultados en la BD antes de puntuar. Una consulta con un filtro estricto devuelve coincidencias aunque no estuvieran entre los 50 primeros sin filtrar. Se comprueba con pgTAP.
- **CA3** — "kstuff" muestra una sola tarjeta de releases por repo, con la más reciente arriba y "N releases anteriores" plegadas. Con `fw` se elige la más reciente válida para ese firmware. Se comprueba con vitest y en el navegador.
- **CA4** — Los filtros activos se ven como chips que se pueden quitar, todo funciona sin JS (formulario GET) y un valor inválido no rompe la página. Se comprueba en el navegador y con vitest.
- **CA5** — `/api/search` acepta los parámetros nuevos, y el contrato anterior sigue funcionando sin ellos. Se comprueba con vitest.
- **CA6** — El JS de `/buscar` queda dentro del techo, sin errores de accesibilidad, y pasa la revisión de `ux-design`.
- **CA7** — Producción: migración aplicada (`migrate`) y web desplegada, con "kstuff" agrupado y los filtros funcionando.

## Preguntas abiertas
- Ninguna. P1–P3 resueltas en D5–D7.
