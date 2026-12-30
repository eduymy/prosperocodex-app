# SPEC016 — Categorías editables y categoría Store
Estado: done   ·   Depende de: SPEC002, SPEC003, SPEC006, SPEC012, SPEC013

## Contexto
SPEC002 (D1) fijó 8 categorías de repos: `hen`, `exploit`, `payload`, `game-manager`, `emulator`, `themes`, `network` y `tools`. Añadir una nueva exige una migración y un cambio de código, porque la lista está repetida en varios sitios:
- el CHECK de `github_repos.category`;
- `apps/web/src/lib/admin/validation.ts` (`CATEGORIES`), que usan los formularios de candidatos, repos y alertas;
- `apps/web/src/lib/ranking.ts` (`CATEGORY_LABELS`), con las etiquetas públicas y las pestañas del ranking;
- `apps/web/src/lib/app-image.ts` (`COVER_HUE`) y `apps/web/src/components/app-cover.tsx` (`ICONS`), con el color y el icono de la portada generada de SPEC013;
- `workers/src/workers/github/config.py` (`CATEGORIES`).

El usuario (28-12-2026) quiere una categoría **Store** para las tiendas y catálogos de homebrew, y poder crear categorías él mismo sin depender de un despliegue. También quiere que los candidatos y los repos que ya tienen la palabra "store" entren en ella.

## Objetivo
Que las categorías vivan en la BD y se editen desde el panel, que "Store" exista desde el primer día y que la categoría se sugiera sola a partir de palabras clave.

## Alcance
**Dentro**
- Tabla de categorías en la BD, con las 8 actuales más `store`.
- CRUD de categorías en el panel, con auditoría.
- La web y los workers leen las categorías de la BD. Desaparecen las listas fijas del código.
- Categoría sugerida en los candidatos según las palabras clave de cada categoría.
- Reclasificación de los repos seguidos que coinciden, que el admin aplica desde el panel.
- Una consulta de descubrimiento "ps5 store".

**Fuera**
- Que un candidato se apruebe sin revisión: la sugerencia solo preselecciona.
- Subcategorías o varias categorías por repo.
- Que el radar use las categorías (lo hace SPEC017).

## Decisiones (del usuario, 28-12-2026)
- **D1 — Categorías editables en el panel**, en lugar de solo ampliar el CHECK. "Store" es la primera categoría nueva.
- **D2 — Sugerir y reclasificar.**
  - Los candidatos con alguna palabra clave de una categoría en el nombre, la descripción o los topics salen con esa categoría preseleccionada al aprobarlos. "Store" tiene la palabra clave `store`.
  - Los repos seguidos que coinciden pasan a "Store" una sola vez y queda en el historial.
- **D3 — Descubrimiento.** Se añade la consulta de texto `ps5 store in:name,description` a `github_text_queries`.
- **D4 — La reclasificación la aplica el admin desde el panel.** Propuesta del orquestador:
  - en `/admin/repos`, un aviso del tipo "N repos coinciden con otra categoría" y un botón "Aplicar sugerencias", con confirmación;
  - así queda auditada (los triggers solo auditan cambios con sesión) y ocurre **después** del despliegue de la web, de modo que la web desplegada nunca ve una categoría que no conoce.
- **D5 — Icono y color de una lista cerrada.**
  - La categoría guarda una clave de icono, de una lista de iconos de lucide definida en la web, y un tono (0–359) para la portada generada.
  - Una clave desconocida cae en un icono genérico. No se suben imágenes.
- **D7 — Etiqueta "Store"** (usuario, 28-12-2026, antes P1): el slug es `store` y la etiqueta pública "Store", el término que usa la scene.
- **D8 — Palabras clave iniciales** (usuario, 28-12-2026, antes P2). Todas las categorías arrancan con palabras clave, que luego se ajustan en `/admin/categorias`:
  - `hen`: `hen`, `goldhen`, `etahen`;
  - `exploit`: `exploit`, `jailbreak`, `kernel`;
  - `payload`: `payload`, `elfldr`;
  - `game-manager`: `launcher`, `game manager`;
  - `emulator`: `emulator`, `emu`, `retroarch`;
  - `themes`: `theme`;
  - `network`: `ftp`, `network`, `dns`;
  - `tools`: ninguna (es la categoría genérica);
  - `store`: `store`.

  Se comparan como palabras completas, sin distinguir mayúsculas, para que `emu` no coincida con "emulsion".
- **D9 — Reclasificar con vista previa** (orquestador, por D8). Con palabras clave en todas las categorías, aplicar todas las sugerencias de golpe cambiaría repos que hoy están bien clasificados (por ejemplo, un exploit que menciona "payload"). Por eso:
  - `/admin/repos` lista los cambios propuestos (repo, categoría actual y sugerida, y la palabra que coincide), con una casilla por fila marcada solo en los que pasan a `store`;
  - "Aplicar sugerencias" cambia solo los marcados, con confirmación.
- **D6 — Borrar exige que no haya repos.** Una categoría con repos no se puede borrar (FK `restrict`), pero se puede desactivar: sale del selector y sigue mostrándose en los repos que ya la tienen.

## Requisitos funcionales
- **RF1 — Tabla `repo_categories`.**
  - Columnas:
    - `slug` (pk, kebab-case);
    - `label`;
    - `icon`;
    - `hue` (0–359);
    - `keywords text[]`;
    - `sort_order` (las pestañas del ranking van por número de repos y solo lo usan para desempatar, 30-12-2026);
    - `enabled`;
    - `updated_at`.
  - Semilla con las 8 actuales (con las etiquetas, iconos y tonos de hoy) y `store` ("Store"), con las palabras clave de D8.
  - Lectura pública (`anon`) y escritura solo del admin, con auditoría.
- **RF2 — FK.**
  - `github_repos.category` y los valores de `alert_settings.release_alert_categories` se validan contra `repo_categories`: una FK en la primera y una validación (trigger o función) en el array.
  - El CHECK fijo se retira en la misma migración, que es compatible hacia atrás porque las 8 categorías siguen existiendo.
- **RF3 — Sugerencia.**
  - Una función SQL `suggest_category(full_name, description, topics)` devuelve la categoría activa con alguna palabra clave coincidente, o `null`. La comparación es por palabra completa y sin distinguir mayúsculas. Si coinciden varias, gana la que coincide en el nombre o los topics frente a la que solo coincide en la descripción; si siguen empatadas, la de menor `sort_order`.
  - La usan la cola de candidatos (preselección) y el aviso de reclasificación.
- **RF4 — Panel.**
  - `/admin/categorias`, en el menú lateral: lista, alta, edición (etiqueta, icono, tono, palabras clave, orden y activa) y borrado según D6.
  - Formularios con `SubmitButton` y `ConfirmDialog` (SPEC012).
- **RF5 — Reclasificación** según D4. Una función de admin `admin_apply_category_suggestions(repo_ids uuid[])` cambia a su categoría sugerida los repos seguidos indicados cuya sugerencia difiere de la actual, y devuelve cuántos ha cambiado. Queda auditada. La vista previa de D9 la da una vista o función de solo lectura con la sugerencia y la palabra que coincide.
- **RF6 — La web sin listas fijas.**
  - Los formularios del panel, el ranking (etiquetas y pestañas) y la portada generada (icono y tono) leen las categorías de la BD, con caché e invalidación al editarlas.
  - La validación del panel comprueba contra la BD.
- **RF7 — Workers.** `github/config.py` valida contra la BD, o deja de validar la lista si la FK ya lo garantiza.
- **RF8 — Descubrimiento** según D3, en la semilla de la migración (`on conflict do nothing`).
- **RF9 — Skills y docs.** Actualizar `ps5-scene-domain` (reference: categorías en la BD) y `ui-design-system`, si cambia algún componente. Anotar en SPEC002 (D1) que la lista pasó a la BD en SPEC016.

## Requisitos no funcionales
- Compatible hacia atrás, con despliegue en dos pasos: migración (tabla, semilla, FK, función y consulta) → `migrate` → web y workers.
- JS: las públicas no crecen de forma apreciable, porque las categorías se resuelven en el servidor.
- Accesibilidad del panel según `ui-design-system`.

## Modelo de datos / contratos
- `repo_categories` según RF1. FK `github_repos.category → repo_categories.slug` (`on update cascade`, `on delete restrict`).
- `suggest_category(text, text, text[]) returns text`, y `admin_apply_category_suggestions(uuid[]) returns int` (solo admin) y la vista previa de D9.

## Criterios de aceptación
- **CA1** — La migración crea las 9 categorías, sustituye el CHECK por la FK y añade la consulta "ps5 store". pgTAP: RLS, FK, auditoría y `suggest_category` (un repo con "store" sugiere `store`).
- **CA2** — Desde `/admin/categorias` se crea una categoría nueva y aparece en el selector de candidatos, de repos y de alertas sin desplegar nada. Una categoría con repos no se puede borrar (navegador + pgTAP).
- **CA3** — Un candidato con "store" en el nombre, la descripción o los topics sale con "Store" preseleccionada (navegador).
- **CA4** — `/admin/repos` muestra la vista previa de D9 y "Aplicar sugerencias" pasa a "Store" solo los repos marcados (por defecto, los que tienen "store"). El cambio queda en el historial (navegador + pgTAP). Los repos sin marcar no cambian.
- **CA5** — El ranking y la portada generada muestran la etiqueta, el icono y el tono de una categoría creada en el panel. No queda ninguna lista fija de categorías en el código (grep).
- **CA6** — `pnpm lint`, `typecheck`, `test` y `build`, y `ruff` y `pytest`, en verde. Pasa la revisión de `ux-design`.
- **CA7** — Producción: migración aplicada (`migrate`), web desplegada, "Aplicar sugerencias" ejecutado y "Store" visible en el ranking si hay repos.

## Preguntas abiertas
Ninguna (P1 y P2 resueltas en D7 y D8).
