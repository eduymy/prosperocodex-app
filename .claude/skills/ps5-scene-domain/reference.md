# Referencia del dominio

## Tipos de alerta (valores iniciales; los vigentes están en `alert_types`)
| Prioridad | type | Etiqueta | Peso | Origen habitual |
|---|---|---|---|---|
| 1 | warning | Aviso de riesgo | 1.6 | vídeos y releases ("don't update", "brick") |
| 2 | firmware | Firmware nuevo | 1.5 | radar (`firmware_info`) y textos con `{fw} released` |
| 3 | patch | Parche de Sony | 1.4 | radar (entradas `patched` de la matriz) |
| 4 | guide | Guías y tutoriales | 0.9 | vídeos ("guide", "how to") |
| 5 | games | Emuladores y juegos | 1.0 | vídeos y releases ("emulator", "native port") |
| 6 | hen | HEN y kstuff | 1.1 | releases de repos de la categoría `hen` y textos |
| 7 | dns | Caída de DNS | 1.3 | textos |
| 8 | exploit | Jailbreak y exploits | 1.3 | releases y vídeos; tiene frases que mandan |
| 9 | new_app | App homebrew nueva | 1.0 | catálogos (ProsperoStore, `repository.json`) |
| 10 | release | Nueva versión | 1.0 | releases de repos seguidos (categorías de `release_alert_categories`) |
| 11 | video | Vídeo destacado | 0.8 | YouTube |

`guide`, `games` y `hen` no son fijos: nacen desactivados (D6 de SPEC033) y se pueden borrar.

Las alertas caducan a los `alert_ttl_days` y se ordenan con la vida media `half_life_hours`. El admin puede ocultarlas (`alerts.hidden`).

## Categorías de repos (`github_repos.category`)
Desde SPEC016 viven en la tabla `repo_categories` (`slug`, `label`, `icon`, `hue`, `keywords`, `sort_order`, `enabled`) y se editan en `/admin/ajustes/categorias`. No hay listas fijas en el código:
- la web las lee con `getCategories()` (`apps/web/src/lib/get-categories.ts`, tag `categories`);
- `github_repos.category` las valida con una FK, y los workers confían en ella.

Semilla: `hen`, `exploit`, `payload`, `game-manager`, `emulator`, `themes`, `network`, `tools` y `store`.
- **Sugerencia**: `suggest_category` / `category_match` buscan palabras completas de `keywords`, y gana la coincidencia en el nombre o los topics frente a la de la descripción. Solo preselecciona en los candidatos; nunca aprueba ni reclasifica sola.
- **Reclasificación**: siempre con vista previa y selección del admin (`admin_category_suggestions`, `admin_apply_category_suggestions(ids)`).
- **Borrado**: una categoría con repos o en `release_alert_categories` no se borra (`23503`); se desactiva.
- **Nombres compartidos**: `exploit` es a la vez categoría y tipo de alerta. Las portadas de alertas van con `alert`, para no mezclarlos.

## Matriz de firmware (`firmware_compat`)
- `kind`: `exploit`, `hen` o `payload`. `state`: `works` ("Funciona") o `partial` ("Por confirmar"). La BD y la API admiten `patched`, pero el panel no lo guarda y la web solo lo enseña en "Sin soporte" (D10 de SPEC028).
- `repo_full_name` debe ser un repo seguido (trigger, errcode `FW002`).
- `verified_at` no puede ser futura en el día de Europe/Madrid (trigger, errcode `FW001`).
- `firmware_radar(fw)` devuelve las entradas válidas para un firmware, con `stale` y el orden por tipo.

## Fuentes de datos (specs)
- **SPEC002**: GitHub (repos seguidos, métricas, README y releases cada 6 h; descubrimiento de candidatos).
- **SPEC005**: releases, catálogos homebrew (informativos), YouTube Data API (canales curados con `review_note` legal) y radar.
- **SPEC007, SPEC008 y SPEC009**: índice y time-decay, transcripciones de YouTube y buscador por palabras sin IA. Los embeddings de SPEC007 están retirados (SPEC009 / D7): la columna y sus datos se conservan, sin uso. SPEC010 (X, de pago) está descartada.

## Specs como fuente de verdad
`docs/README.md` es el índice. Ante una duda de comportamiento, manda la spec (`docs/SPEC00X-*/spec.md`), no esta skill.
