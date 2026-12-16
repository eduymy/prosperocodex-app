# Referencia del dominio

## Tipos de alerta (valores iniciales; los vigentes están en `alert_types`)
| type | Etiqueta | Peso | Origen habitual |
|---|---|---|---|
| warning | Aviso de riesgo | 1.6 | vídeos y releases ("don't update", "brick") |
| firmware | Firmware nuevo | 1.5 | radar (`firmware_info`) y textos con `{fw} released` |
| patch | Parche de Sony | 1.4 | radar (entradas `patched` de la matriz) |
| exploit | Exploit o HEN | 1.3 | releases y vídeos |
| dns | Caída de DNS | 1.3 | textos |
| new_app | App homebrew nueva | 1.0 | catálogos (ProsperoStore, `repository.json`) |
| release | Nueva versión | 1.0 | releases de repos seguidos (categorías de `release_alert_categories`) |
| video | Vídeo destacado | 0.8 | YouTube |

Las alertas caducan a los `alert_ttl_days` y se ordenan con la vida media `half_life_hours`. El admin puede ocultarlas (`alerts.hidden`).

## Categorías de repos (`github_repos.category`)
`hen`, `exploit`, `payload`, `game-manager`, `emulator`, `themes`, `network`, `tools`. Las etiquetas de la UI están en `apps/web/src/lib/ranking.ts` (`CATEGORY_LABELS`).

## Matriz de firmware (`firmware_compat`)
- `kind`: `exploit`, `hen` o `payload`. `state`: `works`, `partial` o `patched`.
- `repo_full_name` debe ser un repo seguido (trigger, errcode `FW002`).
- `verified_at` no puede ser futura en el día de Europe/Madrid (trigger, errcode `FW001`).
- `firmware_radar(fw)` devuelve las entradas válidas para un firmware, con `stale` y el orden por tipo.

## Fuentes de datos (specs)
- **SPEC002**: GitHub (repos seguidos, métricas, README y releases cada 6 h; descubrimiento de candidatos).
- **SPEC005**: releases, catálogos homebrew (informativos), YouTube Data API (canales curados con `review_note` legal) y radar.
- **Previstas**: SPEC007 (RAG, embeddings y time-decay), SPEC008 (transcripciones de YouTube) y SPEC010 (X, de pago).

## Specs como fuente de verdad
`docs/README.md` es el índice. Ante una duda de comportamiento, manda la spec (`docs/SPEC00X-*/spec.md`), no esta skill.
