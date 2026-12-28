# Tasks — SPEC015 Búsqueda: orden, filtros y releases agrupadas

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde. Entre paréntesis va el agente que la implementa; el orquestador revisa el diff y repite la verificación antes de marcarla. Despliegue en dos pasos: T1 (migración) va en su propio commit y se aplica a producción (`migrate`) antes de desplegar la web (T2–T8).

## Base de datos (`backend`)
- [x] **T1 — `search_chunks` con filtros.** Hecho como función nueva `search_chunks_filtered` (no sobrecarga, para no hacer ambigua la llamada de 4 argumentos), con el helper `channel_document_ids` y `search_chunks` delegando en ella. `catalogo` queda fuera porque los catálogos no están en el índice (D2). Migración nueva, compatible hacia atrás:
  - una **sobrecarga** de `public.search_chunks`, con los parámetros actuales más `source_kinds text[]`, `published_after timestamptz`, `statuses public.content_status[]`, `repo text` y `channel text`, todos con valores por defecto que equivalen a "sin filtro";
  - la firma actual `(text, vector, numeric, int)` sigue existiendo y se comporta igual, porque la usa la web desplegada. Puede delegar en la nueva;
  - los filtros se aplican **antes** de puntuar, en las dos ramas (texto y vector), como ya ocurre con el firmware. Se mantienen `max_chunks_per_doc`, el time-decay, el interruptor `transcripts_enabled` y la misma salida;
  - `source_kinds` usa los valores de `/buscar`:
    - `readme` y `release`: `github` + `external_id` `owner/repo:readme` / `owner/repo:release:<id>`;
    - `video`: `youtube`;
    - `transcripcion`: `youtube_transcript`;
    - `catalogo` y `manual`.

    Antes de escribir, el agente comprueba en la BD local cómo se guardan los documentos de catálogo. Si no hay ninguno en el índice, lo dice y el orquestador decide si se quita `catalogo` de la spec;
  - `statuses`: por defecto `{active,warning}`. `deprecated` nunca entra;
  - `repo`: prefijo `lower(owner/repo):` de `external_id`, que incluye README y releases;
  - `channel`: vídeos y transcripciones del canal de `youtube_channels`;
  - mismos grants que la función actual (`anon`, `authenticated`).

  Tests pgTAP:
  - cada filtro por separado;
  - un filtro estricto que devuelve coincidencias que sin filtrar quedaban fuera de los 50 primeros;
  - la firma antigua intacta (los tests de `09_search` siguen en verde).

  *(RF4, D4, CA2)*

## Web (`frontend`)
- [x] **T1b — `channel_id` en la salida** *(backend; decisión del usuario, 28-12-2026)*. Los resultados no traían el canal, y sin él no hay enlace "Solo este canal" (D6). Migración nueva: `search_chunks_filtered` devuelve además `channel_id` (última columna; `NULL` salvo en `youtube` y `youtube_transcript`), sin exponer `documents.raw`. `search_chunks` mantiene su salida. Se despliega con su propio `migrate` antes de la web. *(CA2)*
- [x] **T2 — Parámetros validados.** En `apps/web/src/lib/search.ts`, el parseo de `orden` (`relevancia|fecha`), `fuente` (varios), `desde` (`semana|mes|año`), `estado` (`activo`, `ocultar-alerta`, o el que ya existe por defecto), `repo` (`owner/repo`) y `canal`.
  - Un valor desconocido se ignora y se devuelve un aviso. Nunca da error.
  - Lista de filtros aplicados para los chips y la API.
  - Tests vitest.

  *(RF2, D2, D5, CA4, CA5)*
- [x] **T3 — Cargador con filtros y orden.**
  - El cargador de la búsqueda llama a la sobrecarga nueva con los filtros de T2.
  - `orden=fecha` ordena los mismos candidatos por `published_at` descendente.
  - Tests vitest de la ordenación.

  *(RF1, D1, CA1)*
- [x] **T4 — Releases agrupadas por repo.** Función pura `groupResults`:
  - una tarjeta por repo con la release más reciente que coincide (con `fw`, la más reciente válida para ese firmware);
  - `older_releases: [{ title, url, published_at, firmware_min, firmware_max }]`;
  - el README sigue siendo su propia tarjeta;
  - se combina con la agrupación por documento y la separación de las transcripciones (SPEC008 T11).

  Tests vitest con el caso "kstuff". *(RF3, D3, CA3)*
- [x] **T5 — `/buscar`.**
  - Selector "Ordenar por" y filtros en el formulario GET nativo (funciona sin JS).
  - Chips de los filtros activos, con un enlace para quitar cada uno y otro para "Quitar todos".
  - Enlace "Solo este repo" o "Solo este canal" en cada tarjeta (sin desplegable, D6).
  - "N releases anteriores" en un `<details>` nativo, cada una con su enlace, fecha y rango.
  - El aviso de valor inválido no rompe la página.

  *(RF2, RF5, D2, D6, CA3, CA4)*
- [x] **T6 — `/api/search`.**
  - Acepta los parámetros nuevos.
  - Devuelve los resultados agrupados con `older_releases` y la lista de filtros aplicados.
  - Sin parámetros, el contrato anterior sigue igual.
  - Tests vitest.

  *(RF1–RF3, CA5)*

## Cierre
- [x] **T7 — Skills** *(orquestador)*. `hybrid-rag`: filtros, orden y agrupación. `ps5-scene-domain`, si cambia cómo se representan las releases. *(RF6)*
- [x] **T8 — Revisión de diseño** *(ux-design)*.
  - Pasada final con `scripts/browser.mjs` sobre `/buscar?q=kstuff`, con filtros, `orden=fecha`, valores inválidos y sin JS.
  - Accesibilidad.
  - JS de `/buscar` por debajo de 177,6 KB.
  - Hecho: filtros plegados en un `<details>` "Filtros y orden" (abierto si hay alguno activo), JS sin cambios (150,8 KB) y contraste AA en los dos temas. Sin JS, `/buscar` solo enseña el fallback del `Suspense`. Ya pasaba antes de esta spec, porque es como Cache Components entrega el contenido dinámico. Se ha añadido un `<noscript>` que lo explica, y el arreglo queda en "Pendientes" de `docs/README.md`.

  *(RF5, CA6)*
- [x] **T9 — Producción.** Migración aplicada (`migrate`) y web desplegada. "kstuff" sale agrupado y los filtros funcionan en producción. *(CA7)*
