# Tasks — SPEC016 Categorías editables y Store

Orden: de arriba abajo. Despliegue en dos pasos:
1. T1–T2 (migración y workers) van en un commit y se aplican en producción con `migrate`.
2. T3–T9 (web) van después, cuando la BD de producción ya tenga `repo_categories`.

Después del despliegue de la web, el admin aplica las sugerencias desde el panel (D4, D9).

## BD y workers (`backend`)
- [x] **T1 — Migración de categorías.**
  - `repo_categories` según RF1, con la semilla de las 8 categorías de hoy (etiqueta, icono y tono actuales, y el orden de hoy) más `store` ("Store"), con las palabras clave de D8.
  - RLS: lectura `anon`; escritura solo admin, con trigger de `admin_audit`.
  - La FK de `github_repos.category` sustituye al CHECK (`on update cascade`, `on delete restrict`).
  - Validación de `alert_settings.release_alert_categories` contra la tabla.
  - `suggest_category(full_name, description, topics)` según RF3, con palabra completa y prioridad para el nombre y los topics.
  - Vista previa de D9 (sugerencia y palabra que coincide) y `admin_apply_category_suggestions(repo_ids uuid[])`.
  - Consulta `ps5 store in:name,description` en `github_text_queries` (`on conflict do nothing`).
  - pgTAP de todo: RLS, FK, borrado con repos, array de alertas, sugerencia (`emu` no coincide con "emulsion"; el nombre gana a la descripción), vista previa, `apply` solo con los ids pedidos y auditoría.

  *(RF1–RF3, RF5, RF8, D5–D9, CA1, CA2, CA4)*
- [x] **T2 — Workers sin lista fija.**
  - `workers/src/workers/github/config.py` deja de usar `CATEGORIES`: valida contra la BD o confía en la FK.
  - Tests de pytest.

  *(RF7)*

## Web (`frontend`)
- [x] **T3 — Cargador de categorías y validación.**
  - Un cargador con `"use cache"` y su `cacheTag`, invalidado al editar.
  - `src/lib/admin/validation.ts` valida contra la BD en lugar de `CATEGORIES`.
  - Los selectores de candidatos, repos y alertas salen de la BD; las desactivadas no aparecen en el selector, pero se siguen mostrando donde ya se usan (D6).

  *(RF6, CA2)*
- [x] **T4 — Ranking y portada desde la BD.**
  - Las etiquetas y pestañas del ranking (`src/lib/ranking.ts`) y el icono y el tono de la portada generada (`app-image.ts`, `app-cover.tsx`) se leen de la BD.
  - La lista cerrada de iconos de D5 vive en la web, con un icono genérico de respaldo.
  - Las públicas no suben de JS.

  *(RF6, D5, CA5)*
- [x] **T5 — `/admin/categorias`.**
  - CRUD con `SubmitButton` y `ConfirmDialog`.
  - Selector de icono de la lista cerrada, tono, palabras clave, orden y activa.
  - Borrado bloqueado con mensaje claro si la categoría tiene repos.
  - Entrada en el menú lateral.

  *(RF4, D6, CA2)*
- [x] **T6 — Preselección en candidatos.** La cola de candidatos preselecciona la categoría de `suggest_category`; el admin puede cambiarla antes de aprobar. *(RF3, CA3)*
- [x] **T7 — Vista previa y "Aplicar sugerencias" en `/admin/repos`.**
  - Muestra el aviso y la lista de D9, con las casillas marcadas solo en los que pasan a `store`.
  - "Aplicar sugerencias" va con confirmación y llama a `admin_apply_category_suggestions` con los marcados.

  *(RF5, D4, D9, CA4)*

## Cierre
- [x] **T8 — Skills y docs** *(orquestador)*:
  - `ps5-scene-domain` (categorías en la BD);
  - `ui-design-system` (selector de iconos);
  - `ingestion-connectors`, si cambia `config.py`;
  - nota en SPEC002 (D1).

  *(RF9)*
- [x] **T9 — Revisión de diseño** *(ux-design)*: `/admin/categorias`, la vista previa de `/admin/repos`, los candidatos y el ranking, en móvil y escritorio, con tema claro y oscuro. *(CA6)*
- [ ] **T10 — Producción**: `migrate` aplicado, web desplegada, sugerencias aplicadas desde el panel y "Store" en el ranking si hay repos. *(CA7)*
