# SPEC005 — Alertas de la scene
Estado: done   ·   Depende de: SPEC002, SPEC004

## Contexto
La portada ("Pulso de la Scene") necesita un feed de **alertas**: firmware nuevo de Sony, un exploit o HEN publicado, una herramienta parcheada o archivada, una release con avisos de riesgo, una app homebrew nueva o un vídeo que cuenta un cambio importante. Los datos que ya hay (releases de GitHub de SPEC002, matriz de firmware de SPEC004) responden en parte, pero nadie los convierte en avisos.

Esta spec se redactó primero sobre Reddit y después sobre feeds RSS. Las dos vías se descartaron con datos (D1):
- **16-12-2026, desde el equipo local:** `…/about.json` de Reddit → 403 HTML; `…/new/.rss` → 429 tras pocas peticiones.
- **16-12-2026, desde GitHub Actions (sondeo T1, run 49774431383):** el RSS de r/PS5_Jailbreak, r/ps4homebrew, r/PS4_Jailbreak y r/consolehacking → **404 en Atom para todos**. En local, también r/PS5. Reddit ha cerrado su RSS.
- Wololo y el PlayStation Blog sí responden, pero casi no publican nada útil para la scene de PS5 (la última noticia de PS5 en Wololo es de mayo de 2025).

Se pasa a **fuentes estructuradas, sin scraping y con coste 0**:
1. **Releases de GitHub** (ya ingeridas por SPEC002), que es donde los desarrolladores publican binarios y changelogs. Gitea/Forgejo se aplaza porque no se encontró ningún proyecto de la scene fuera de GitHub (D13).
2. **Catálogos JSON**: el catálogo de ProsperoStore (`darkxex/ps5-homebrew-catalog`, solo apps nativas, sin binarios, cada ficha apunta al repo del desarrollador) y los `repository.json` de PS5 Payload Manager (por ejemplo, `Blaze414/ps5-theme/pldmgr/repository.json`).
3. **YouTube**: vídeos nuevos de canales curados con la YouTube Data API v3 (título, descripción y enlaces). Sin transcripciones (D5).
4. **Radar**: cambios del firmware más reciente y entradas que pasan a `patched` en la matriz de SPEC004.

La configuración (fuentes, canales, tipos, keywords, pesos) se editará más adelante desde el **panel de administración** (SPEC006). Por eso vive en tablas de la BD, que es de donde leen los workers. Hasta que exista el panel se carga desde un YAML revisado por PR (D8).

## Objetivo
- Generar alertas a partir de eventos de GitHub, catálogos, YouTube y el radar, con tipo, puntuación con time-decay y caducidad.
- Mostrarlas en `/`, `/alertas` y `GET /api/alerts`, siempre con fuente enlazada y fecha.
- Ingerir en `documents`, con metadatos de vigencia, los vídeos, para el RAG de SPEC007.
- Alimentar la cola de candidatos de SPEC002 con los repos que aparecen en catálogos y en descripciones de vídeos.
- No admitir ninguna fuente ni mostrar ningún enlace relacionados con la piratería (regla legal 5).

## Alcance

**Dentro**
- Sondeo de fuentes desde Actions (T1): catálogos, canales de YouTube y repos en Gitea/Forgejo. Hecho: ver D14.
- Configuración en BD: `alert_settings`, `alert_types`, `youtube_channels` y `catalog_sources`. YAML transitorio `workers/config/alerts.yaml` con el job `alerts-config-sync`.
- Conector de catálogos (ProsperoStore y `repository.json`) → `catalog_apps`.
- Conector de YouTube Data API v3 → `documents`.
- Motor de alertas: tabla `alerts` con productores por origen y vista `active_alerts`.
- Descubrimiento: repos de catálogos y de descripciones de vídeos → `github_candidates` (SPEC002).
- Módulo legal compartido (`legal.py`) y filtro de plataforma: solo PS5 (D15).
- Workflow `ingest-alerts.yml` (cada hora).
- Web: bloque "Alertas activas" en `/`, página `/alertas` y `GET /api/alerts`.

**Fuera**
- Reddit y feeds RSS en general (D1).
- Gitea/Forgejo (D13).
- Transcripciones de YouTube y segmentos para la búsqueda: SPEC008 (D5).
- Discord (D9): solo sería viable con un bot invitado por los administradores de cada servidor.
- X: SPEC010 (de pago).
- Panel de administración, login y policies de escritura: SPEC006.
- Clasificación con LLM y embeddings: SPEC007.
- Notificaciones push o email.
- Agrupar en una alerta varias sobre el mismo suceso (D6).

## Requisitos funcionales

**RF1 — Sondeo de fuentes (T1).** El workflow temporal `alerts-probe.yml` se reescribe para comprobar desde Actions:
- **YouTube**: con `YOUTUBE_API_KEY`, resuelve los canales candidatos por handle (`channels?forHandle=`): MODDED WARFARE, Console Hacks & Homebrew (Michael Crump) y Mod My PS. Anota el `channel_id`, la playlist de subidas, los últimos 10 títulos con fecha, cuántas descripciones enlazan a GitHub y la cuota consumida.
- **Catálogos**: lee `darkxex/ps5-homebrew-catalog/apps/*.json` y `Blaze414/ps5-theme/pldmgr/repository.json` con la API de GitHub. Anota el formato (campos), el número de apps y cuántas tienen repo de código.
- **Gitea/Forgejo**: busca proyectos de la scene en Codeberg (`/api/v1/repos/search?q=ps5`) y anota los candidatos con actividad.

Resultado: listas iniciales de canales, catálogos y repos de forja, cada una con su `review_note` (criterio de RF2), keywords por tipo ajustadas con títulos reales y fixtures. Todo se anota como decisión en esta spec. Si no aparece ningún repo de la scene en Gitea/Forgejo, el conector se construye igual (para el panel), pero la lista inicial queda vacía y se anota. Después, el workflow temporal se borra.

**RF2 — Criterio de admisión de fuentes (D10).** Un canal, catálogo, repo de forja o, en SPEC010, cuenta de X, solo entra si:
- no pertenece a un sitio de descarga de juegos, PKGs o firmwares, ni a su equipo o marca;
- no enlaza habitualmente a descargas de ese tipo ni a sitios de `BANNED_DOMAINS`;
- su contenido principal son noticias, homebrew, exploits públicos o documentación.

Cada fuente lleva un `review_note` obligatorio con el motivo de admisión y la fecha de revisión. Fuentes descartadas y documentadas:
- **@DLPSTeam** (X): pertenece a DLPSGame, que distribuye juegos pirateados (`dlpsgame.com` ya está en `BANNED_DOMAINS`).

**RF3 — Configuración en la BD.** Todas las tablas tienen `updated_at`, y `enabled` y `review_note` cuando son fuentes:
- **`alert_settings`** (una sola fila): `alert_ttl_days` (7, D4), `half_life_hours` (D7), `first_run_days` (no se ingieren vídeos más antiguos, para no inundar la primera ejecución de un canal; se aplica en todas las ejecuciones para que el resultado no dependa de cuántas van), `youtube_max_results`, `release_alert_categories text[]` (categorías de `github_repos` cuyas releases generan alerta; por defecto `exploit`, `hen` y `payload`) y `ps5_terms`/`other_platform_terms text[]` (RF14, D15).
- **`alert_types`**: `type text pk` con CHECK sobre `firmware`, `exploit`, `patch`, `warning`, `dns`, `release`, `new_app` y `video`. Columnas `label` (español), `weight` (> 0), `keywords text[]` y `enabled`. Una keyword puede contener `{fw}`, que equivale a una versión de firmware (`14.42`). Por ejemplo, `{fw} released` coincide con "14.42 & PS4 14.05 Released".
- **`youtube_channels`**: `channel_id pk`, `handle`, `name`, `uploads_playlist_id`, y como estado interno `last_video_at`, `last_error`.
- **`catalog_sources`**: `id text pk` (kebab-case), `kind` (`prosperostore` | `payload_manager`), `name`, `repo` (repo de GitHub del catálogo), `path` (fichero o carpeta), y como estado interno `last_sha`, `last_error`.

**RF4 — YAML transitorio y `alerts-config-sync`.** Hasta SPEC006, `workers/config/alerts.yaml` es la fuente de verdad y se cambia por PR:
```yaml
settings:
  alert_ttl_days: 7
  half_life_hours: 48
  first_run_days: 14
  youtube_max_results: 10
  release_alert_categories: [exploit, hen, payload]
  ps5_terms: [ps5, "playstation 5", prospero]
  other_platform_terms: [ps4, ps3, "ps vita", vita, psp, switch, xbox]
alert_types:
  - { type: firmware, label: Firmware nuevo, weight: 1.5, keywords: ["new firmware", "system update"] }
  - { type: exploit, label: Exploit o HEN, weight: 1.4, keywords: ["exploit", "jailbreak", "hen"] }
  - { type: warning, label: Aviso de riesgo, weight: 1.4, keywords: ["brick", "don't update", "do not update"] }
  # patch, dns, release, new_app, video…
youtube_channels:
  - { handle: "@example", name: Ejemplo, review_note: "…; revisado 2026-12-XX" }
catalog_sources:
  - { id: prosperostore, kind: prosperostore, name: ProsperoStore, repo: darkxex/ps5-homebrew-catalog, path: apps, review_note: "…" }
```
- `alerts-config-sync --check` valida sin tocar la BD y se ejecuta en la CI. Falla, con un mensaje que nombra el elemento culpable, si:
  - hay un `id`/handle repetido o un `id` que no es kebab-case;
  - `type` o `kind` son desconocidos;
  - falta `review_note`;
  - un peso no es positivo;
  - una URL es de un dominio prohibido;
  - algún valor de `settings` no es válido.
- `alerts-config-sync` hace un upsert idempotente. Lo que desaparece del YAML se borra junto con sus datos derivados (documentos, apps y alertas), sin tocar el estado interno. Resuelve con la API de YouTube el `channel_id` y la playlist de subidas de los handles nuevos. Registra el run con `tracked_run` y se ejecuta tras la CI en verde de `main`, a diario y a mano, como `firmware-sync.yml`.
- **Transición al panel**: SPEC006 retira el YAML y este job, y las tablas pasan a ser la fuente de verdad.

**RF5 — (Retirado.)** El conector de Gitea/Forgejo se aplaza (D13). La numeración se mantiene.

**RF6 — Catálogos.** Lectura con la API de GitHub (el `GITHUB_TOKEN` de Actions):
- Solo se relee si cambia el sha del árbol o del fichero (`last_sha`). En ProsperoStore se lee el árbol con una sola llamada a la API (`git/trees`) y solo se descargan desde `raw.githubusercontent.com` las fichas cuyo blob ha cambiado, para no gastar ~300 llamadas por ejecución.
- **ProsperoStore**: cada `apps/<TITLEID>.json` es una app (campos `titleid`, `name`, `kind`, `category`, `description`, `license`, `author`, `version`, `source_repo`; se descartan `artifact_url`, `sha256` e `icon_url`). **`payload_manager`**: cada elemento de `payloads[]` (`id`, `name`, `version`, `last_update`, `author`, `description`, `source`; se descartan `url`, `filename` y `checksum`). Formatos medidos en T1 (D14).
- Upsert en **`catalog_apps`**: `source_id`, `app_key` (title ID o id de la entrada), `name`, `author`, `version`, `description`, `source_repo` (URL del código, si la hay), `blob_sha` (para releer solo los ficheros cambiados), `initial` (vista en la primera lectura del catálogo: no genera alerta), `first_seen_at`, `version_changed_at`, `raw`.
- **Nunca se guardan ni se muestran enlaces de descarga** (D11): `raw` se guarda sin los campos de descarga, y `source_repo` solo se acepta si apunta a GitHub y no está en `BANNED_DOMAINS`.
- Filtro de plataforma de RF14 por el nombre de la app.
- Un `source_repo` de GitHub que no está en `tracked` ni en `ignored` se propone en `github_candidates` con `matched_by = 'catalog:<id>'`.

**RF7 — YouTube.** Cliente `YouTubeClient` con `YOUTUBE_API_KEY` (secreto nuevo):
- `playlistItems.list` sobre la playlist de subidas (1 unidad) y `videos.list` en lote para los detalles (1 unidad). Con 3–5 canales y ejecuciones horarias, unas 240 unidades al día de las 10.000 gratuitas.
- Upsert en `documents` con `source_kind = 'youtube'`, `external_id = <videoId>`, `source_url = https://www.youtube.com/watch?v=<id>`, título, descripción, `published_at` y firmware heurístico.
- **Enlaces de la descripción**:
  - los de dominios prohibidos se eliminan del contenido guardado;
  - los repos de GitHub que no están en `tracked` ni en `ignored` van a `github_candidates` con `matched_by = 'youtube:<handle>'`;
  - la descripción nunca se muestra en la UI.
- Un vídeo eliminado o privado (ya no aparece en `videos.list`) pasa a `deprecated`.
- Filtro de plataforma de RF14 por el título del vídeo.

**RF8 — Motor de alertas.** Tabla `alerts` con una clave de idempotencia `dedupe_key` única. Productores, que se ejecutan después de las ingestas:

| Origen | Evento | Tipo | `dedupe_key` |
|---|---|---|---|
| GitHub | Release nueva de un repo de `release_alert_categories` | `exploit` (categoría `exploit`/`hen`) o `release` | `release:<external_id>` |
| GitHub | Prerelease o notas con keywords de `warning` | `warning` | `release:<external_id>` |
| GitHub | Repo seguido que pasa a archivado | `warning` | `archived:<repo>` |
| Catálogo | App nueva | `new_app` | `app:<source>:<app_key>` |
| YouTube | Vídeo nuevo cuyo título coincide con keywords de un tipo | ese tipo (`video` si solo coincide la de `video`) | `video:<videoId>` |
| Radar | Cambia `firmware_info.latest_firmware` | `firmware` | `firmware:<version>` |
| Radar | Una entrada de la matriz pasa a `patched` | `patch` | `patched:<entry_id>` |

- Las keywords de `alert_types` también reclasifican el texto de releases y vídeos: si coinciden varios tipos, gana el de mayor peso. La comparación no distingue mayúsculas ni tildes y va por palabra o frase completa.
- Columnas de `alerts`: `id`, `dedupe_key`, `type`, `origin` (`github`, `catalog`, `youtube`, `radar`), `title`, `source_name` (repo, catálogo o canal), `source_url`, `published_at`, `expires_at = published_at + alert_ttl_days`, `document_id` (nullable, FK con cascada), `catalog_app_id` (nullable, FK con cascada a `catalog_apps`), `firmware_min`, `firmware_max`, `active`, `hidden` (para el panel; en esta spec siempre `false`), `created_at` y `updated_at`.
- **`source_url` de cada origen**: la release, el repo, el vídeo, la nota oficial de Sony o la fuente de la entrada de la matriz. **En las apps del catálogo, el repo de código (`source_repo`)**; si no hay, la ficha JSON del catálogo en GitHub. Nunca una descarga ni la página de la tienda (D11).
- Solo se crean alertas de eventos dentro de la ventana `alert_ttl_days`: una alerta que ya habría caducado no se crea, tampoco en la primera ejecución. Las apps leídas en la primera lectura de un catálogo se marcan `initial` y no generan alerta.
- Si el documento de origen pasa a `deprecated` o se borra, la alerta se desactiva o desaparece.

**RF9 — Filtro legal (D3).**
- `BANNED_DOMAINS` y `banned_domain()` pasan de `firmware_matrix/config.py` a `workers/src/workers/legal.py`. `firmware_matrix` lo importa sin cambiar su comportamiento.
- Ninguna alerta tiene un `source_url` de un dominio prohibido, y la UI solo enlaza a ese `source_url`.
- Los enlaces prohibidos de descripciones y notas se eliminan del contenido guardado (RF7). Las apps cuyo `source_repo` es prohibido se guardan sin él.

**RF10 — Vista `active_alerts`.** Con `security_invoker`, une `alerts`, `alert_types` y `alert_settings`, y devuelve las alertas `active`, no `hidden`, con `expires_at > now()` y tipo `enabled`. Calcula `alert_score = weight × 0.5 ^ (edad_en_horas / half_life_hours)` (time-decay, regla 2), así que un cambio de peso se aplica sin reprocesar nada.

**RF11 — Workflow `ingest-alerts.yml`.**
- Cron `17 * * * *` y `workflow_dispatch`.
- En orden: `catalog-sync`, `youtube-sync` y `alerts-build`. Cada paso registra su run con `tracked_run`, y el fallo de uno no impide los siguientes (`if: !cancelled()`).
- Secretos `DATABASE_URL` y `YOUTUBE_API_KEY`. Token `GITHUB_TOKEN` integrado (`contents: read`).
- Las releases de GitHub siguen llegando con `ingest-github.yml` cada 6 h: `alerts-build` las convierte en alertas en su siguiente ejecución.

**RF12 — Web.**
- **Bloque "Alertas activas" en `/`**, encima del radar:
  - las 5 primeras por `alert_score` y "Ver todas" → `/alertas`;
  - cada alerta muestra la etiqueta del tipo **en texto**, el título, la fuente (repo, catálogo o canal), "hace X horas" con `<time datetime>`, el enlace a `source_url` (`rel="noopener noreferrer"`) y el rango de firmware con enlace a `/firmware/<version>` si lo tiene;
  - sin alertas: "Sin alertas en los últimos N días" y la hora de la última ejecución correcta de `alerts-build`;
  - ~~si esa ejecución tiene más de 3 h, el aviso "Las alertas pueden no estar al día"~~ (cambiado el 29-12-2026 por una línea que dice que se revisan varias veces al día y cuándo fue la última revisión; ver `docs/README.md`).
- **`/alertas`**: todas, filtrables por `?tipo=` (sin JS). Un tipo desconocido muestra el listado completo con un aviso.
- Lectura con `"use cache"` + `cacheLife("minutes")`.

**RF13 — `GET /api/alerts`.** Devuelve `{ generatedAt, lastBuildAt, items: [{ type, label, origin, title, source, url, publishedAt, expiresAt, alertScore, firmwareMin, firmwareMax }] }`. Admite `?type=`. Un tipo desconocido devuelve 400.

**RF14 — Filtro de plataforma (D15).** `alert_settings` incluye `ps5_terms text[]` (`ps5`, `playstation 5`, `prospero`) y `other_platform_terms text[]` (`ps4`, `ps3`, `ps vita`, `vita`, `psp`, `switch`, `xbox`):
- Un vídeo (por su título) o una app de catálogo (por su nombre) que nombra algún término de `other_platform_terms` y ninguno de `ps5_terms` **no se ingiere** ni genera alerta. El run cuenta cuántos se han descartado.
- Si nombra un término de PS5 (aunque también nombre otra plataforma) o no nombra ninguna plataforma, entra.
- La comparación no distingue mayúsculas, va por palabra completa y acepta separadores (`PS4/PS5`, `PS4-PS5`).
- **Firmware**: `workers/firmware_extract.py` (SPEC002) descarta las versiones precedidas a menos de 20 caracteres por un término de `other_platform_terms` ("PS4 firmware 14.05"). El comodín `{fw}` de las keywords no se ve afectado: el título ya ha superado el filtro de plataforma, y así "PS5 14.42 & PS4 14.05 Released" sigue clasificándose como `firmware`. Se aplica a todos los documentos, también a los de GitHub, y los tests existentes deben seguir en verde.

## Requisitos no funcionales
- **Coste 0**: APIs gratuitas (GitHub con el token de Actions y la cuota gratuita de la YouTube Data API) y Actions en un repo público.
- **Cuotas**:
  - YouTube: < 500 unidades al día (medido en T1: unas 3 unidades por ejecución con 3 canales, sin búsquedas). Si la API devuelve `quotaExceeded`, el paso termina limpio y lo anota en `last_error`.
  - GitHub: los catálogos solo se releen si cambia el sha.
- **Resiliencia**: el fallo de una fuente no detiene el resto. Un paso acaba en `success` si se procesó la mayoría de sus fuentes. Los errores se redactan con `workers.redact`; la API key de YouTube nunca aparece en logs ni en columnas.
- **Idempotencia**: repetir una ejecución sin cambios no crea documentos, apps ni alertas (por `dedupe_key`) ni cambia ningún `content_hash`.
- **Tests sin red**: respuestas grabadas (`httpx` + `respx`) de la API de GitHub, de `raw.githubusercontent.com` y de YouTube, incluidos 404, 429, 5xx y `quotaExceeded`. Los tests de BD siguen el patrón de SPEC001.
- **Legal**: RF2, RF9 y D11. La lista de dominios prohibidos sigue en el código, con tests.
- **Accesibilidad y responsive**: mismo criterio que SPEC003/004. El tipo nunca se indica solo con color.
- **Seguridad**: `anon` solo lee (patrón de `20261216000100_github.sql`). No lee `last_error`, `last_sha`, ni el `raw` de `catalog_apps`. Escritura de administración en SPEC006.

## Modelo de datos / contratos
- **Migración `2026XXXX_alerts.sql`**:
  - tablas de RF3, `catalog_apps` (único `(source_id, app_key)`) y `alerts` (`dedupe_key` único, índice `(active, expires_at desc)`);
  - vista `active_alerts`;
  - triggers `updated_at`, RLS, grants y policies de lectura para `anon`.
- **Workers:**
  - `workers/config/alerts.yaml`;
  - `src/workers/legal.py`;
  - `src/workers/alerts/`: `config.py` (YAML y validación), `config_sync.py`, `classify.py` (keywords, puro), `build.py` (productores);
  - `src/workers/catalogs/` (parsers por `kind` y sync), `src/workers/youtube/` (cliente y sync);
  - jobs en `cli.py`: `alerts-config-sync` (con `--check`), `catalog-sync`, `youtube-sync` y `alerts-build`;
  - workflows `ingest-alerts.yml` y `alerts-config-sync.yml`, y paso `--check` en `ci.yml`;
  - `YOUTUBE_API_KEY` en `.env.example` y en los secretos de GitHub.
- **Web:**
  - `src/lib/alerts.ts`, `src/lib/get-alerts.ts`;
  - `src/components/alerts/`;
  - `src/app/alertas/page.tsx`, `src/app/api/alerts/route.ts`;
  - bloque en `src/app/page.tsx`.

## Criterios de aceptación
- **CA1** El sondeo (RF1) se ejecuta en Actions. Las listas iniciales de canales, catálogos y repos de forja, con su `review_note`, y las keywords quedan anotadas en "Decisiones" con los datos medidos.
- **CA2** `alerts-config-sync --check` acepta el YAML del repo y rechaza, con un mensaje que nombra el elemento culpable, cada caso de RF4 (tests con fixtures). La CI lo ejecuta.
- **CA3** `alerts-config-sync` es idempotente, resuelve los handles de YouTube y borra los datos derivados de una fuente quitada sin pisar el estado interno.
- **CA4** (Retirado con RF5, D13.)
- **CA5** Catálogos: con ficheros grabados de ProsperoStore y de `repository.json`, se crean las `catalog_apps` sin enlaces de descarga, y una app que solo nombra otra plataforma no entra. Un sha sin cambios no relee nada. Un `source_repo` nuevo aparece en `github_candidates`.
- **CA6** YouTube: con respuestas grabadas, se crean los documentos de vídeo, se eliminan los enlaces prohibidos de la descripción, un vídeo que solo nombra PS4 no entra, los repos nuevos van a `github_candidates` y `quotaExceeded` termina limpio. La API key no aparece en ningún log.
- **CA7** `alerts-build` genera cada fila de la tabla de RF8 a partir de fixtures en la BD, no duplica en una segunda ejecución (`dedupe_key`), respeta `first_run_days` y desactiva la alerta de un documento `deprecated`.
- **CA8** La clasificación pasa la tabla de fixtures (títulos reales de T1): keywords sin distinguir mayúsculas ni tildes, por palabra completa, `{fw}` como versión de firmware, gana el tipo de mayor peso y los tipos deshabilitados no cuentan.
- **CA9** pgTAP: `active_alerts` excluye las alertas caducadas, ocultas, inactivas o de tipos deshabilitados. `alert_score` sigue la fórmula y cambiar un `weight` cambia el orden. `anon` lee las tablas públicas sin `last_error`, `last_sha` ni `raw`, y no puede escribir.
- **CA10** Legal: ninguna alerta generada con fixtures tiene un `source_url` prohibido ni de descarga. Las apps del catálogo enlazan a su repo de código. `firmware_matrix` sigue en verde con `legal.py`.
- **CA11** Tests de vitest: "hace X horas", orden por `alertScore`, aviso de datos atrasados, mensaje vacío y validación de `?type=` / `?tipo=`.
- **CA12** En local con `next build` + `next start` y datos reales: el bloque aparece encima del radar, `/alertas?tipo=new_app` filtra y `/api/alerts?type=foo` devuelve 400.
- **CA13** Tras desplegar en dos pasos (migraciones aprobadas en `migrate`, `alerts-config-sync` e `ingest-alerts` en verde en GitHub), la portada de Vercel muestra alertas reales.
- **CA14** Filtro de plataforma (tabla de fixtures con títulos reales de T1): "PS4 6.xx Exploit Progress" y "Nintendo Switch 2 Homebrew Guide" no entran; "PS4/PS5 Jailbreak News…", "nexHEN 1.10: PS5 Folders" y "Retro Emulators Inside GTA VI" sí. En "PS5 firmware 14.42 & PS4 firmware 14.05" el firmware extraído es 14.42 y no 14.05. Los tests de `firmware_extract` de SPEC002 siguen en verde.

## Decisiones
- **D1 — Sin Reddit ni RSS.** Reddit bloquea el `.json` sin autenticar (403) y su RSS devuelve 404 desde Actions y desde local (mediciones del Contexto). Las webs con RSS útiles apenas cubren PS5. El usuario decide dejar el RSS y usar fuentes estructuradas. Referencias: [DEV Community](https://dev.to/tonywangca/why-reddit-blocked-unauthenticated-json-in-2026-and-how-to-still-get-reddit-data-58b9), [FetchLayer](https://fetchlayer.dev/blog/reddit-api-closed-2026).
- **D2 — Alertas por eventos y reglas configurables.** Cada origen produce eventos concretos (RF8), y las keywords configurables reclasifican el texto. Es determinista y se prueba con fixtures. El LLM llega en SPEC007.
- **D3 — Publicación automática con filtro legal.** Sin cola de revisión. Las fuentes se revisan al admitirlas (D10).
- **D4 — Cada hora y 7 días.**
- **D5 — YouTube sin transcripciones.** La API oficial solo da subtítulos al dueño del canal, y las vías no oficiales se bloquean desde las IPs de Actions y rozan los términos de YouTube. Se usan título, descripción y enlaces. Las transcripciones se estudian en SPEC008.
- **D6 — Sin agrupar duplicados.** Se revisa con datos reales. La agrupación semántica encaja con SPEC007.
- **D7 — Orden por time-decay.** `alert_score = weight × 0.5^(edad_h / half_life_hours)`. La regla 4 (score de actividad) no aplica.
- **D8 — Configuración en BD con YAML transitorio** hasta SPEC006.
- **D9 — Discord fuera.** Leer servidores sin un bot invitado por sus administradores incumple los términos de Discord. Se anota como idea en el índice.
- **D10 — Admisión de fuentes con criterio legal.** Ver RF2. @DLPSTeam queda excluida.
- **D11 — ProsperoStore y catálogos solo como información.** Se guardan nombre, autor, versión, descripción y repo de código. Nunca se guardan ni se muestran enlaces de descarga ni la página de la tienda. El enlace de la alerta es el repo de código del desarrollador (regla 3: toda alerta cita su fuente), igual que ya se enlazan los repos seguidos. El catálogo de ProsperoStore solo lista apps nativas, no aloja binarios y tiene un proceso de retirada por copyright, lo que lo hace compatible con la regla 5.
- **D12 — X preparado, conector en SPEC010** (de pago por uso). Referencia: [docs.x.com — Pricing](https://docs.x.com/x-api/getting-started/pricing).

- **D13 — Gitea/Forgejo aplazado.** El sondeo de T1 no encontró proyectos: la búsqueda de Codeberg devolvió 429 ("high influx of requests") en las cuatro consultas, y todas las fuentes que sí funcionan apuntan a repos de GitHub. Sin repos que leer, no se construye el conector ni se añade `forge` al enum. Queda en "Ideas sin spec" del índice.
- **D14 — Resultado del sondeo de T1** (run 49781811364, 16-12-2026):
  - **YouTube**, con 317 unidades en el sondeo, casi todas de las 3 búsquedas, que no se repiten en producción:
    - MODDED WARFARE: `@moddedwarfare`, `UCm9COMxXKm05BQWNv-IpyPg`, 611.000 suscriptores;
    - Console Hacks & Homebrew (Michael Crump): `@mbcrump`, `UCCjHMUEzoCauYet8NG4sCog`, 36.900;
    - Mod My PS: `@modmyps-l6v`, `UCDo_B4YcC7Q8THJaRcERIow`, 2.360.

    Los tres publican casi a diario y enlazan repos de GitHub en la mayoría de las descripciones. Primera revisión con RF2, hecha con los títulos del sondeo: noticias y tutoriales de homebrew. Algunos títulos tocan FPKG (D16) y otros son solo de PS4 (D15).
  - **ProsperoStore**: 297 apps; las 40 primeras tienen `source_repo`. **Payload Manager** (`Blaze414/ps5-theme`): 1 entrada. Los formatos están en RF6.
  - **Keywords iniciales**, ajustadas con los títulos reales:

| Tipo | Peso | Keywords |
|---|---|---|
| `warning` | 1.6 | should you update, don't update, do not update, brick, bricked |
| `firmware` | 1.5 | `{fw}` released, `{fw}` out, firmware update, system software |
| `patch` | 1.4 | patched, patched by sony |
| `exploit` | 1.3 | jailbreak, exploit, hen, kernel exploit, kstuff |
| `dns` | 1.3 | dns |
| `new_app` | 1.0 | (sin keywords: lo produce el catálogo) |
| `release` | 1.0 | release, released |
| `video` | 0.8 | jailbreak news, homebrew news |

  Con esa tabla, por ejemplo: "PS4/PS5 Jailbreak News: PS5 14.42 & PS4 14.05 Released" → `firmware`, "nexHEN Released for the PS4 & PS5" → `exploit`, "PS5 14.42 & PS4 14.05 Out: …, Should You Update?" → `warning`, y "Run Windows 11 on a Jailbroken PS5" → sin alerta.
- **D15 — Solo PS5.** El alcance es PS5: la información de PS4 (u otras plataformas) puede ser errónea o incompatible con PS5, así que no entra (RF14). Un título que nombra PS5 junto a otra plataforma ("PS4/PS5 Jailbreak News…") sí entra, y uno que no nombra ninguna también, porque las fuentes ya son de la scene de PlayStation. Las versiones de firmware precedidas por otra plataforma ("PS4 14.05") no cuentan como firmware de PS5. Los términos de plataforma son configurables.
- **D16 — Sin filtro de palabras en el contenido.** Como las alertas son informativas y solo enlazan al vídeo, al repo o a la fuente oficial, no se bloquea ningún tema (por ejemplo, FPKG). Se cuenta con todo el contenido de las fuentes admitidas. La regla legal 5 se cumple con RF2 (admisión de fuentes), RF9 (dominios prohibidos) y D11 (sin enlaces de descarga).

## Preguntas abiertas
- Ninguna. T1 ya fijó las fuentes, los formatos y las keywords (D14).
