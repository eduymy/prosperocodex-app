# Tasks — SPEC023

Orden: BD e ingesta (T1–T3) → despliegue 1 (T4) → web y panel (T5–T7) → pruebas y diseño (T8–T9) → despliegue 2 (T10).

**Compatibilidad (RNF1).** La web publicada lee `firmware_detected`, `firmware_detected_radar`, `firmware_unranged_radar` y `firmware_radar`. Esos objetos no cambian. Lo nuevo va en objetos aparte, que usa la web nueva: vista `radar_detected` y funciones `radar_verified(numeric)`, `radar_detected_for(numeric)` y `radar_unranged()`.

## Paso 1: BD e ingesta
- [x] **T1 — Migración y pgTAP** (`backend`; RF1, RF2, RNF1; CA1, CA2):
  - `firmware_compat.kind` con FK a `repo_categories (slug)` en lugar del CHECK, y `firmware_min` opcional si hay `firmware_max`.
  - Vista `radar_detected`: todos los repos seguidos y no archivados, con su categoría, su última release (versión y fecha), el firmware con su fuente, y si esa fuente es la última release. Admite rangos con solo máximo.
  - Funciones `radar_verified`, `radar_detected_for` y `radar_unranged`, ordenadas por `repo_categories.sort_order`, con la etiqueta de la categoría y la última release.
  - `admin_dismiss_detected` acepta lo que muestra la vista antigua o la nueva.
  - Columna `documents.firmware_rules_version`, para T2.
- [x] **T2 — Extracción del firmware** (`backend`; RF4; CA4): negrita y código de Markdown, listas de versiones, y nuevo análisis, una sola vez, de los documentos de GitHub ya guardados.
- [x] **T3 — Todas las releases** (`backend`; RF3, RNF2; CA3): 100 por página con tope de páginas. Se guardan las 10 últimas y, si ninguna estable declara un rango, la más reciente de las anteriores que lo declare.
- [x] **T4 — Despliegue 1** (orquestador y usuario): verificación completa, `/code-review`, commit y push con permiso, CI, `migrate` (lo aprueba el usuario) e `ingest-github`.

## Paso 2: web y panel
- [x] **T5 — Radar público** (`frontend`; RF5, RNF3; CA5): `/firmware`, `/firmware/[version]` y portada, por categorías, con la última release y, aparte, el firmware con su fuente.
- [x] **T6 — Panel** (`frontend`; RF6; CA6): sin "Tipo de radar", categorías en las colas y en la matriz, mínimo opcional y última release en las colas. Al borrar una categoría que usa la matriz, se explica por qué no se puede.
- [x] **T7 — Skills y docs** (orquestador; RF7): `ps5-scene-domain` y nota en SPEC017.
- [x] **T8 — Pruebas** (`qa`; CA5, CA6, RNF3).
- [x] **T9 — Revisión de diseño** (`ux-design`; CA7).
- [x] **T10 — Despliegue 2 y cierre** (orquestador y usuario; CA7, CA8).
- [x] **T11 — Insignias de firmware** (orquestador; ampliación de RF4, 29-12-2026): leer el texto de las insignias de shields.io, con casos reales, y volver a analizar una vez lo guardado.
  - Comprobada el 30-12-2026: la ingesta de las 18:00 UTC del 29-12 volvió a analizar 620 documentos, sin fallos y sin cambiar ningún rango. Con los README actuales de los repos seguidos, las insignias se leen bien, y el texto del propio README ya daba el mismo rango.
