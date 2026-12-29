# SPEC017 — Radar alimentado por los repos seguidos
Estado: done   ·   Depende de: SPEC002, SPEC004, SPEC007, SPEC011, SPEC016

> **Actualizado por SPEC020** (28-12-2026): lo detectado y los repos sin rango se revisan en sus colas (`/admin/revisar/*`). "Confirmar" guarda directamente lo que enseña la pantalla, y los descartes se pueden restaurar.

> **Ampliado por SPEC023** (29-12-2026): entran todas las categorías y `radar_kind` deja de usarse (D4), cuentan también los rangos con solo máximo y las releases anteriores a las 10 últimas (D5), y la web lee `radar_detected`.

## Contexto
El radar de firmware (SPEC004, con edición desde el panel en SPEC011) solo muestra `firmware_compat`, que es la matriz verificada que el admin rellena a mano.

Las releases de GitHub ya traen un rango de firmware en `documents.firmware_min/max`. Lo pone la heurística de SPEC002 o el LLM de respaldo de SPEC007, con `firmware_source`. Pero solo se aprovechan como **señales** (`firmware_signals`) de las entradas que ya existen en la matriz: un repo aprobado desde los candidatos nunca llega al radar si nadie crea su entrada.

El usuario (28-12-2026) pensaba que el radar se nutría de los repos que aprueba, y no puede añadirlos todos a mano.

La regla de dominio 3 (`ps5-scene-domain`) dice que solo cuenta como compatible lo que ha verificado una persona. Esta spec la mantiene: lo detectado se muestra aparte y marcado como sin verificar.

## Objetivo
Que cada repo seguido de exploit, HEN o payload aparezca en el radar en cuanto alguna de sus releases declare un rango de firmware, marcado como "Detectado automáticamente, sin verificar", y que el admin lo convierta en verificado con un clic.

## Alcance
**Dentro**
- Detección automática a partir de las releases de los repos seguidos cuya categoría tiene un tipo de radar. Incluye los que ya se siguen hoy.
- Un bloque público en el radar con lo detectado, separado de lo verificado.
- En el panel, confirmar (pasa a `firmware_compat`) o descartar con motivo.

**Fuera**
- Contar lo detectado como compatibilidad confirmada.
- Detectar desde vídeos o catálogos.
- Detectar la última versión de firmware de Sony (sigue como idea).

## Decisiones (del usuario, 28-12-2026)
- **D1 — Automático, marcado sin verificar.**
  - Lo detectado se ve en `/firmware` y en el selector de la portada como "Detectado automáticamente, sin verificar", en un bloque aparte con su advertencia y con la fuente (la release, con enlace y fecha).
  - El admin lo confirma con un clic y pasa a la matriz verificada.
- **D2 — Incluye los repos que ya se siguen**, no solo los que se aprueben a partir de ahora.
- **D3 — Una vista, no un job.** Propuesta del orquestador:
  - lo detectado se calcula con una vista SQL sobre `github_repos`, `documents` y `repo_categories`, sin tabla ni worker nuevo;
  - así siempre está al día tras cada `ingest-github` o `index`, es idempotente por construcción y cubre D2 sin ningún relleno inicial.
- **D4 — Qué categoría va al radar.**
  - `repo_categories` (SPEC016) gana `radar_kind`, que puede ser `null`, `exploit`, `hen` o `payload`.
  - La semilla lo pone en `exploit`, `hen` y `payload`. Una categoría nueva entra en el radar si el admin le asigna un tipo.
- **D5 — Qué release cuenta.**
  - La release más reciente del repo, `active`, con rango de firmware (`firmware_min` no nulo).
  - Un repo que ya tiene entrada en `firmware_compat` (mismo `repo_full_name`) no sale como detectado: para eso están las señales.
  - Un descarte se guarda por repo y por release, de modo que una release posterior con rango vuelve a proponerlo.

- **D6 — Releases y, si no hay, el README** (usuario, 28-12-2026, antes P1). Manda la release más reciente con rango (D5). Si el repo no tiene ninguna release `active` con rango, se usa el rango del documento README del repo (`active`, `firmware_min` no nulo) como último recurso. En la web y en el panel se marca "según el README", porque el README suele mezclar versiones.
- **D7 — Repos sin rango, muy visibles** (usuario, 28-12-2026, antes P2). Los repos de radar seguidos sin rango en ninguna release ni en el README, y sin entrada en `firmware_compat`:
  - se muestran en `/firmware` (y en `/firmware/[version]`) en un bloque propio al final, con un aviso destacado de que el firmware no está confirmado ("Firmware sin confirmar: no sabemos en qué versiones funciona"), con icono, texto y estilo de advertencia (nunca solo color);
  - se listan en `/admin/firmware` para añadirlos a mano a la matriz o descartarlos.

  Un descarte de un repo sin rango se guarda con `document_id` nulo. Si más adelante aparece un rango, es otra clave y se vuelve a proponer.

## Requisitos funcionales
- **RF1 — `radar_kind`** en `repo_categories`, con CHECK y semilla según D4, editable en `/admin/categorias`.
- **RF2 — Vista `firmware_detected`** (security invoker), según D3 y D5. Columnas:
  - `repo_full_name`, `name` y `kind`;
  - `firmware_min` y `firmware_max`;
  - `source_url` y `published_at` de la release;
  - `firmware_source`;
  - `origin`: `release`, `readme` o `none` (sin rango: rango, URL y fecha nulos), según D6 y D7.

  Excluye los repos con entrada verificada, los no seguidos, los archivados y los descartes (`firmware_detected_dismissals`: repo, `document_id`, motivo, quién y cuándo).
- **RF3 — Radar público.**
  - Una función `firmware_detected_radar(fw)`, o una columna `verified boolean` en una variante de `firmware_radar`, devuelve lo detectado válido para `fw` con el mismo filtro `is_valid_for_firmware`.
  - La firma actual de `firmware_radar` no cambia.
  - `/firmware`, `/firmware/[version]` y el selector de la portada muestran el bloque "Detectado automáticamente, sin verificar", después de lo verificado, con badge de texto (no solo color) y la fuente con fecha. Lo que viene del README lleva "según el README".
  - Una función `firmware_unranged_radar()` (`anon`) devuelve los repos sin rango (D7). `/firmware` y `/firmware/[version]` los muestran en el bloque de advertencia del final, sea cual sea el firmware elegido.
- **RF4 — Panel.**
  - `/admin/firmware` lista lo detectado.
  - **Confirmar** abre el formulario de entrada de la matriz precargado: id derivado del repo, nombre, tipo, rango, `source_url` de la release, `state = works` y `verified_at = hoy`. El admin lo revisa y guarda (RF5 de SPEC011: nunca se guarda sin revisión).
  - Los repos sin rango (D7) se listan aparte, con "Añadir a la matriz" (formulario precargado sin rango, que el admin completa) y "Descartar".
  - **Descartar** pide motivo.
  - Todo queda auditado.
- **RF5 — Skills y docs.**
  - `ps5-scene-domain`, regla 3: lo detectado es una pista, nunca compatibilidad, y se confirma en el panel.
  - Anotar en SPEC004 (D3) y en SPEC011 que existe este origen.

## Requisitos no funcionales
- Compatible hacia atrás, con despliegue en dos pasos: migración (columna, vista, tabla de descartes y función) → `migrate` → web.
- La vista usa los índices que ya existen sobre `documents (source_kind, external_id)`. Sin regresión de `/firmware`.
- Contenido legal: la vista solo expone URLs de GitHub de repos seguidos (pasan por `banned_domain`).

## Modelo de datos / contratos
- `repo_categories.radar_kind text null check (radar_kind in ('exploit','hen','payload'))`.
- Vista `firmware_detected` (con `origin`), tabla `firmware_detected_dismissals` (`document_id` nulo para los sin rango), y funciones `firmware_detected_radar(numeric)` y `firmware_unranged_radar()` (`anon`).

## Criterios de aceptación
- **CA1** — pgTAP: un repo seguido de categoría `hen` con una release `active` que declara 9.00–10.01 aparece en `firmware_detected`. Deja de aparecer al crear su entrada en `firmware_compat` o al descartarlo, y vuelve a aparecer con una release nueva tras el descarte.
- **CA2** — pgTAP: los repos no seguidos, archivados o sin `radar_kind` no aparecen. `firmware_radar` no cambia.
- **CA2b** — pgTAP: un repo sin releases con rango pero con README con rango sale con `origin = 'readme'`. Si tiene release con rango, manda la release. Un repo sin rango en ningún sitio sale con `origin = 'none'` en `firmware_unranged_radar()`, y su descarte lo quita hasta que aparezca un rango.
- **CA3** — `/firmware/9.00` muestra el bloque "Detectado automáticamente, sin verificar" con la fuente y la fecha, separado de lo verificado, y al final el bloque de advertencia "Firmware sin confirmar" con los repos sin rango (navegador + `next start`).
- **CA4** — En `/admin/firmware`, "Confirmar" precarga el formulario, guardar mueve la entrada a lo verificado y "Descartar" exige motivo. Todo queda en el historial (navegador).
- **CA5** — Verificación completa en verde y revisión de `ux-design`.
- **CA6** — Producción: migración aplicada (`migrate`), web desplegada y los repos de exploit, HEN y payload ya seguidos visibles como detectados (salvo los que estén en la matriz).

## Preguntas abiertas
Ninguna (P1 y P2 resueltas en D6 y D7).
