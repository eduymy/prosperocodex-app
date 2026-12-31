---
name: ps5-scene-domain
description: Reglas de dominio de Prospero Codex (scene de PS5) — úsala antes de tocar datos, consultas, ranking, alertas, firmware o textos de la UI que muestren fuentes. Cubre metadatos de vigencia, representación del firmware, matriz verificada frente a señales, regla de solo PS5, contenido legal, fórmula del score de actividad y dónde vive la configuración (en la BD, editable en el panel).
---

# Dominio de Prospero Codex

La regla central: **un dato sin fecha ni rango de firmware no vale nada**. Todo lo que se guarda o se muestra lleva fuente, fecha y vigencia. Detalle y tablas en [reference.md](reference.md).

## 1. Metadatos de vigencia (obligatorios)
Cada documento y chunk (`public.documents`, `public.chunks`) tiene:
- `source_url`, `published_at` y `last_verified_at` (no nulos);
- `firmware_min` y `firmware_max`, de tipo `numeric(5,2)`. `firmware_max = null` significa "en adelante", y los dos nulos significan "no depende del firmware";
- `status`: `active`, `deprecated` o `warning` (enum `content_status`).

La UI cita siempre la fuente con enlace y fecha, y avisa cuando la fuente es antigua o de otro firmware. Sin fuente no hay respuesta.

## 2. Firmware
- Se escribe con dos decimales: "13.60". "13.6" se normaliza a "13.60". En los datos se guarda numérico para poder filtrar.
- Parseo y formato:
  - `workers/src/workers/firmware.py` (`parse`, `format`, `in_range`);
  - `apps/web/src/lib/firmware.ts` (`parse`, `format`, `inRange`).

  Los dos lados comparten los casos de prueba de `shared/firmware_cases.json`: si cambias la lógica, cambia los dos.
- En SQL, el filtro es `public.is_valid_for_firmware(fw, fmin, fmax)`.
- La extracción de rangos desde texto libre es heurística (`workers/src/workers/firmware_extract.py`): exige una pista de firmware cerca e ignora las versiones de herramientas y de otras plataformas. Si cambias sus reglas, sube `FIRMWARE_RULES_VERSION`: `github-sync` vuelve a analizar una vez lo ya guardado.
- Un rango puede tener solo máximo ("hasta 13.60"): vale para todos los firmwares iguales o inferiores, también en la matriz (SPEC023 / D5).

## 3. Matriz verificada frente a señales (SPEC004, SPEC011, SPEC023)
- **Solo cuenta como compatible lo que ha verificado una persona**: `firmware_compat`, con `source_url` y `verified_at`. Se edita en `/admin/firmware`. Su `kind` es una categoría de `repo_categories`.
- Las **señales** (`firmware_signals`) son releases posteriores a la verificación que declaran algún firmware que la matriz no cubre (SPEC032). Son pistas "sin verificar" que se muestran aparte y nunca suman compatibilidad. El admin las aplica (tras revisar) o las descarta con motivo. Aplicar **amplía** el rango y nunca quita firmwares; si entre los dos rangos cabe alguna versión, solo se puede editar a mano o descartar.
- **Lo detectado** (SPEC017, ampliado en SPEC023) es una pista y nunca cuenta como compatible.
  - Qué es: la vista `radar_detected` y las funciones `radar_detected_for(fw)` y `radar_unranged()`; lo verificado sale de `radar_verified(fw)`. Recogen los repos seguidos de **todas** las categorías que aún no están en la matriz. `firmware_detected*`, `firmware_unranged_radar`, `firmware_radar` y `radar_kind` son anteriores a SPEC023: no los uses en código nuevo.
  - El rango sale de la release más reciente con rango o, si no hay, del README, marcado "según el README". `github-sync` guarda las 10 últimas releases y, si ninguna estable declara un rango, la más reciente de las anteriores que lo declare.
  - La web enseña siempre la última release (versión, fecha y enlace) y, aparte, el firmware con su fuente. Si no sale de la última, dice "según una release anterior".
  - En la web se muestra aparte, como "Detectado automáticamente, sin verificar".
  - Los repos sin rango van en un aviso muy visible: "Firmware sin confirmar".
  - El admin lo revisa en `/admin/revisar/detectado` (o `sin-rango`), de uno en uno: "Confirmar" guarda lo que enseña la pantalla, "Editar antes" abre el formulario precargado y descartar pide un motivo (SPEC020). El servidor vuelve a leer la BD y no guarda si algo ha cambiado desde que se mostró. Los descartes se restauran en `/admin/firmware`. El descarte va por repo y release, así que una release nueva vuelve a proponerlo.
- `firmware_info` guarda la última versión publicada y `stale_after_days`: pasado ese plazo, una verificación se marca como desfasada.

## 4. Solo PS5 (D15 de SPEC005)
Lo que nombra otra plataforma (PS4, PS3, Vita, PSP, Switch, Xbox) y no nombra PS5 queda fuera. Ver `workers/src/workers/platform.py` (`is_out_of_scope`). Los términos están en `alert_settings.ps5_terms` y `other_platform_terms`.

## 5. Contenido legal (regla 5, no negociable)
Solo homebrew, exploits públicos y documentación. Nunca se enlazan juegos, PKGs, firmwares ni material con copyright.
- La lista de dominios prohibidos está en dos sitios que **deben coincidir** (hay un test de paridad):
  - `workers/src/workers/legal.py` (`BANNED_DOMAINS`, `banned_domain`, `strip_banned_urls`);
  - la función SQL `public.banned_domains()` / `banned_domain(url)`.
- Las URLs que se muestran tienen además CHECK en la BD (`alerts`, `catalog_apps`, `firmware_compat` y `firmware_info`).
- Los catálogos homebrew son informativos: nunca se guardan ni se muestran enlaces de descarga.

## 6. Score de actividad (no se ordena por estrellas históricas)
Vista `app_ranking` (`supabase/migrations/20261217000100_ranking.sql`):
- estrellas y commits de 30 días normalizados con `ln(1+x) / max(ln(1+x))`, con tope 1;
- recencia `0.5^(días desde la última release / vida_media)`. Si no hay releases, `fallback_factor × 0.5^(días desde el último commit / vida_media)`;
- `score = 100 × (w_stars·estrellas + w_commits·commits + w_recency·recencia)`.

Los pesos, la vida media, el factor y la ventana de tendencia están en `score_settings` (los pesos suman 1, con CHECK) y se editan en `/admin/ajustes/ranking`. Nunca van en el código.

## 7. La configuración vive en la BD (desde SPEC006 y SPEC011)
No hay YAML de configuración ni listas hardcodeadas. Si necesitas repos, topics, canales o la matriz, **léelos de la BD**:

| Qué | Tabla | Panel |
|---|---|---|
| Repos seguidos | `github_repos` (`tracked`, `category`) | `/admin/repos` |
| Categorías de repos | `repo_categories` (SPEC016) | `/admin/ajustes/categorias` |
| Cola de candidatos | `github_candidates` (`state`: `pending`, `held` (en espera, con `held_reason`), `approved` o `ignored`; SPEC030: los repos de ProsperoStore se siguen solos con `follow_catalog_apps()`, salvo tiendas y descargas, y el resto entra en la cola desde `queue_min_stars`, 50, con `recompute_candidate_queue()`; un aprobado por error se ignora con `admin_unapprove_candidate`, que también deja de seguir el repo, SPEC019; "Deshacer" usa `admin_reopen_candidate`, SPEC020) | `/admin/revisar/candidatos`, y la lista completa en `/admin/repos` |
| Qué revisar con un firmware nuevo | vista `firmware_review_queue` (máximo menor que `latest_firmware`) y decisiones en `firmware_reviews` (SPEC029): "Sigue sin soporte" vale para ese firmware y ese máximo, y no toca la matriz ni la fecha de verificación. | `/admin/revisar/sin-soporte` |
| Descubrimiento | `github_discovery_settings`, `github_topic_groups`, `github_text_queries` | `/admin/ajustes/descubrimiento` |
| Alertas | `alert_settings`, `alert_types` | `/admin/ajustes/alertas` |
| Fuentes de alertas | `youtube_channels`, `youtube_channel_requests`, `catalog_sources` | `/admin/ajustes/fuentes` |
| Matriz de firmware | `firmware_compat`, `firmware_signal_dismissals`, `firmware_detected_dismissals` | `/admin/firmware` y las colas de `/admin/revisar/*` |
| Último firmware y caducidad | `firmware_info` | `/admin/ajustes/firmware` |
| Pesos del ranking | `score_settings` | `/admin/ajustes/ranking` |

Cada cambio hecho desde el panel queda en `admin_audit`. Lo que escriben los workers no se audita.

## 8. Alertas
Los tipos están en `alert_types` y se crean, editan, desactivan y borran en `/admin/ajustes/alertas` (SPEC033). La web no tiene ninguna lista fija de tipos. La clasificación está en `workers/src/workers/alerts/classify.py`:
- Si coincide "Aviso de riesgo" (`warning`), gana siempre.
- Si no, compiten los tipos con una frase que manda (`phrases`) y, si no hay ninguno, todos los que coinciden por `keywords`. Gana el de menor `priority`; si empatan, el de mayor `weight` y después el identificador.
- El **peso** solo decide lo arriba que sale la alerta, nunca su tipo.
- `{fw}` en una palabra clave o en una frase equivale a una versión de firmware.
- Los 8 tipos fijos (`builtin`) no se borran (error `AL001`), solo se desactivan. `anon` lee también los desactivados: hay que filtrar `enabled`.
- Iconos y tonos: listas cerradas en `apps/web/src/lib/alert-type-icons.ts`; una clave desconocida cae en la genérica.

Ver la lista y los orígenes en [reference.md](reference.md).
