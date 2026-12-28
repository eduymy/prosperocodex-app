# Tasks — SPEC020 Panel guiado y simplificado

Una sola entrega de la web (D6), con la migración antes:
1. T1 va en su propio commit y se aplica en producción con `migrate`.
2. T2–T11 van juntas en el commit de la web.

**Qué se puede hacer a la vez**
- T1 (`backend`) y T2 (`frontend`) son independientes.
- T2 va antes que el resto de la web: separa `actions.ts` y crea las rutas, para que las demás no toquen los mismos ficheros.
- Después de T2: T3, T7, T8 y T9 a la vez. Con T3 hecha, T4, T5 y T6 a la vez: cada cola está en su fichero.
- `qa` prueba T2–T9 juntas cuando están todas, y es el único que compila.

## BD (`backend`)
- [x] **T1 — Reabrir un candidato.** Función `admin_reopen_candidate(candidate_id uuid)`, con el patrón de `admin_unapprove_candidate`:
  - pasa a `pending` un candidato `approved` o `ignored`, y borra `ignored_reason`, `reviewed_at` y `reviewed_by`;
  - si estaba aprobado, su repo pasa a `tracked = false` en la misma transacción;
  - errores: `42501` sin admin, `P0002` si no existe y `55000` si ya estaba pendiente. Sin permiso para `anon`;
  - pgTAP de los dos casos, los errores, los permisos y la auditoría.

  *(RF3, CA3, RNF1, RNF5)*

## Web (`frontend`)
- [x] **T2 — Estructura, menú y rutas.**
  - Separar `src/app/admin/actions.ts` por áreas (sesión, repos y candidatos, firmware, ajustes), con las ayudas comunes en un módulo de servidor que no exporte acciones. Sin cambiar comportamiento.
  - Menú de cinco entradas, en escritorio y en el cajón móvil, y las rutas nuevas: `/admin/repos`, `/admin/firmware`, `/admin/ajustes/*` y `/admin/actividad`.
  - Redirecciones de las rutas antiguas en `next.config.ts`, según la tabla de abajo.

  *(RF1, RF8, CA7)*
- [x] **T3 — Pantalla de revisión.** `/admin/revisar/[cola]`, común a todas las colas:
  - un elemento, "Quedan N", "Saltar" con la posición en la URL, y resumen al acabar con enlace a la siguiente tarea;
  - aviso de lo hecho con "Deshacer", y aviso si otro cambio ya resolvió el elemento;
  - foco en el título del elemento nuevo y anuncio para lectores de pantalla;
  - la lógica (orden, siguiente, enlaces) en funciones puras de `src/lib/admin/`, con vitest. Una cola desconocida da 404.

  *(RF3, RNF2, RNF3)*
- [x] **T4 — Candidatos.**
  - Cola con la información de RF4, los sensibles primero y su advertencia.
  - Aprobar con la categoría sugerida marcada, e ignorar con motivos frecuentes u "Otro".
  - "Deshacer" con T1.
  - En Repos, pestañas de seguidos, pendientes, aprobados e ignorados. Se conservan la búsqueda, ignorar en lote y la reclasificación por sugerencias.

  *(RF1, RF4, CA2, CA3)*
- [x] **T5 — Firmware: las cuatro colas.**
  - Detectado, señales, sin rango y desfasadas, según RF5.
  - Confirmar y aplicar guardan directamente (D5). El servidor vuelve a leer lo detectado o la señal de la BD: no se fía de los valores del formulario, y si han cambiado desde que se pintó la pantalla, avisa y no guarda.
  - "Editar antes" abre el formulario con lo principal arriba y el resto en "Más campos".
  - "Deshacer" tras confirmar y tras descartar.

  *(RF3, RF5, CA4, CA5)*
- [x] **T6 — Bandeja.** `/admin` con las tareas en el orden de RF2, los avisos de error con su enlace y el estado del sistema en una línea. Las cantidades salen de las mismas consultas que las colas. *(RF2, CA1)*
- [x] **T7 — Firmware: matriz y descartes.** `/admin/firmware` queda con la matriz, su formulario y la lista de descartes (señales y detectado) con "Restaurar". *(RF1, RF6, CA5)*
- [x] **T8 — Ajustes.** `/admin/ajustes` con sus siete apartados, una frase por ajuste y lo técnico en "Avanzado". Un error en un campo plegado abre su bloque y conserva lo escrito. Se comprueba con el inventario de abajo. *(RF7, D3, CA6)*
- [x] **T9 — Actividad.** `/admin/actividad` con el estado del sistema, las últimas ingestas, el resumen de transcripciones (hoy en Búsqueda) y el historial con su filtro y su paginación. *(RF1)*

## Cierre
- [x] **T10 — Skills y docs** *(orquestador)*: `ui-design-system`, `ps5-scene-domain` y `testing-conventions` si citan rutas antiguas, y notas en SPEC006, SPEC011, SPEC014 y SPEC017. *(RF9)*
- [x] **T11 — Revisión de diseño** *(ux-design)*: bandeja, colas, Repos, Firmware, Ajustes y Actividad, a 375 y 1280 px, en claro y oscuro, con teclado. *(RNF3, CA8)*
- [ ] **T12 — Verificación y producción** *(orquestador)*:
  - verificación completa, medición de JS (máximo 157,6 KB en el panel) y `/code-review` del diff de `apps/web`;
  - despliegue y revisión real del usuario.

  *(RNF2, CA1–CA10)*

## Redirecciones (T2)
Se conservan los parámetros que siguen teniendo sentido. Son temporales (307), porque los navegadores guardan las permanentes y el panel puede volver a cambiar.

| Antes | Ahora |
|---|---|
| `/admin/candidatos?estado=…&q=…&pagina=…` | `/admin/repos`, pestaña de ese estado (sin estado, pendientes) |
| `/admin/categorias` | `/admin/ajustes/categorias` |
| `/admin/descubrimiento` | `/admin/ajustes/descubrimiento` |
| `/admin/alertas` | `/admin/ajustes/alertas` |
| `/admin/ranking` | `/admin/ajustes/ranking` |
| `/admin/busqueda` | `/admin/ajustes/busqueda` |
| `/admin/historial?tabla=…&pagina=…` | `/admin/actividad` |

`/admin/repos` y `/admin/firmware` no cambian de ruta. `/estado` sigue yendo a `/admin`.

## Inventario de ajustes (T8, CA6)
Se marca cada línea al comprobar que el campo está, se guarda y enseña su error.

- [x] **Categorías** — alta, edición y borrado: `slug`, `label`, `icon`, `radar_kind`, `keywords`, `enabled`. Avanzado: `hue`, `sort_order`.
- [x] **Descubrimiento**
  - grupos de topics: `name`, `topics`, `sensitive`, `enabled`, y borrado;
  - búsquedas de texto: `query`, `enabled`, y borrado;
  - avanzado: `max_age_days`, `max_results_per_query`, `min_stars`, `summary_limit`.
- [x] **Alertas**
  - tipos: `label`, `enabled`, `keywords`. Avanzado: `weight`;
  - ajustes: `alert_ttl_days`, `release_alert_categories`, `ps5_terms`, `other_platform_terms`. Avanzado: `half_life_hours`, `first_run_days`, `youtube_max_results`;
  - alertas activas: ocultar y volver a mostrar.
- [x] **Fuentes**
  - canales: añadir (`handle`, `name`, `review_note`), activar o desactivar, quitar y cancelar una petición;
  - catálogos: `id`, `kind`, `name`, `repo`, `path`, `enabled`, `review_note`, y quitar.
- [x] **Ranking** — `w_stars`, `w_commits`, `w_recency` (a la vista aunque sean pesos: son el contenido del apartado). Avanzado: `recency_half_life_days`, `fallback_factor`, `trend_window_days`.
- [x] **Búsqueda**
  - `stale_warning_days`, `max_chunks_per_doc`, `transcripts_enabled`;
  - avanzado: `w_text`, `w_vector`, `rrf_k`, `decay_half_life_days`, `decay_floor`, `chunk_max_tokens`, `chunk_overlap_tokens`, `index_max_calls_per_run`, `llm_firmware_max_calls_per_run`, `transcript_max_minutes_per_day`, `transcript_max_embeddings_per_day`, `transcript_max_video_minutes`, `transcript_max_attempts`.
- [x] **Firmware** — `latest_firmware`, `latest_source_url`, `latest_verified_at`, `stale_after_days`.
