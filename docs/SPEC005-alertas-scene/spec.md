# SPEC005 — Alertas de la scene
Estado: approved   ·   Depende de: SPEC001

## Contexto
En la scene de PS5, lo urgente se cuenta primero en foros y webs de noticias: que se cae un servidor DNS de bloqueo de actualizaciones, que Sony publica un firmware que parchea un exploit, que sale un exploit o un HEN nuevo, o que una herramienta tiene un fallo que brickea o borra datos. GitHub (SPEC002) refleja estos cambios horas o días después, y la matriz verificada (SPEC004) más tarde todavía, porque la revisa una persona.

La idea inicial era leer Reddit con sus endpoints públicos `.json`. Al preparar esta spec (16-12-2026) se comprobó que ya no es viable (D1):
- `https://www.reddit.com/r/<sub>/about.json` devuelve **403 con una página HTML** para todos los subreddits probados;
- el feed `…/new/.rss` responde en Atom, pero da **429** en cuanto se hacen unas pocas peticiones seguidas;
- fuentes de terceros cuentan que Reddit cerró el `.json` sin autenticar hacia el 30-05-2026 y que las apps OAuth nuevas requieren aprobación previa.

Por eso esta spec ingiere **feeds RSS/Atom curados**: Reddit por RSS como un feed más (best-effort) y webs de noticias de homebrew legales. Detecta cuáles son **alertas** con reglas configurables y las muestra en la portada ("Pulso de la Scene") con fuente, fecha y caducidad. Las entradas se quedan en `documents` con sus metadatos de vigencia para que SPEC007 las indexe en el RAG.

La configuración (fuentes, tipos de alerta, keywords y pesos) se editará más adelante desde un **panel de administración** (SPEC006). Por eso vive en tablas de la BD, que es de donde lee el worker. Hasta que exista el panel se carga desde un YAML revisado por PR (D8).

## Objetivo
- Ingerir cada hora las entradas nuevas de los feeds curados en `documents`, con metadatos de vigencia.
- Clasificar como alerta, con reglas configurables, las entradas que avisan de algo urgente, y darles un tipo, una puntuación con time-decay y una fecha de caducidad.
- Mostrar las alertas activas en `/`, en `/alertas` y en `GET /api/alerts`, siempre con enlace a la fuente y su fecha.
- No admitir nunca una fuente ni publicar una entrada relacionadas con la piratería (regla legal 5).
- Dejar la configuración lista para que SPEC006 la edite desde el panel, y la interfaz de fuentes lista para añadir X en SPEC010.

## Alcance

**Dentro**
- Verificación de las fuentes candidatas desde GitHub Actions (T1).
- Tablas de configuración `alert_settings`, `alert_feeds` y `alert_types`, más la tabla `feed_entries` y la vista `active_alerts`.
- Valor `news` en el enum `source_kind`.
- YAML transitorio `workers/config/alert_feeds.yaml` y job `alerts-config-sync` (YAML → BD) con `--check` en la CI.
- Interfaz de fuentes `FeedSource` con la implementación `RssFeedSource`.
- Job `alerts-sync`: entradas → `documents`, detección → `feed_entries`.
- Módulo legal compartido con la lista de dominios prohibidos (se mueve desde `firmware_matrix/config.py`).
- Workflows `ingest-alerts.yml` (cada hora) y `alerts-config-sync` (tras la CI y a diario).
- Bloque "Alertas activas" en `/`, página `/alertas` y ruta `GET /api/alerts`.

**Fuera**
- Panel de administración, login y policies de escritura: SPEC006.
- Conector de X (Twitter): SPEC010 (D9).
- API de Reddit con OAuth (D1).
- Comentarios de los posts (D5).
- Clasificación con LLM, chunking y embeddings: SPEC007.
- Notificaciones push, email o RSS propio.
- Agrupar en una sola alerta varias entradas sobre el mismo suceso (D6).
- Descubrimiento automático de fuentes nuevas.

## Requisitos funcionales

**RF1 — Verificación de fuentes (T1).** Antes de escribir el conector, un workflow manual temporal lee desde GitHub Actions cada feed candidato, con el User-Agent y el espaciado de RF5, y anota en el resumen del run:
- código HTTP, tipo de contenido y cabeceras de límite (`Retry-After`, `x-ratelimit-*`);
- número de entradas y fecha de la más reciente;
- una muestra de títulos para ajustar las keywords.

Candidatos iniciales: `r/PS5_Jailbreak`, `r/ps4homebrew`, `r/PS4_Jailbreak` y `r/consolehacking` (RSS de Reddit), Wololo (`https://wololo.net/feed/`) y el PlayStation Blog (firmware oficial). Cada candidato se revisa además con el criterio de RF2.

Resultado: la lista inicial de feeds y keywords se fija en el YAML y se anota como decisión en esta spec, con los títulos reales como fixtures de detección. Si el RSS de Reddit no responde de forma estable desde Actions, los feeds de Reddit no entran y se anota. **No bloquea la spec**, porque quedan las webs. Después, el workflow temporal se borra.

**RF2 — Criterio de admisión de fuentes (D10).** Una fuente (subreddit, web o, en SPEC010, cuenta de X) solo entra si:
- no pertenece a un sitio de descarga de juegos, PKGs o firmwares, ni a su equipo o marca;
- no enlaza habitualmente a descargas de ese tipo ni a sitios de `BANNED_DOMAINS`;
- su contenido principal son noticias, homebrew, exploits públicos o documentación.

Cada feed lleva un `review_note` obligatorio con el motivo de admisión y la fecha de revisión. Fuentes descartadas y documentadas:
- **@DLPSTeam** (X): pertenece a DLPSGame, que distribuye juegos pirateados (`dlpsgame.com` ya está en `BANNED_DOMAINS`).

**RF3 — Configuración en la BD.** Es lo que lee el worker. Todas las tablas tienen `updated_at`:
- **`alert_settings`** (una sola fila):
  - `user_agent`;
  - `alert_ttl_days` (7, D4);
  - `half_life_hours` (D7);
  - `first_run_days`: en la primera ingesta de un feed, solo entradas de los últimos N días;
  - `resolved_markers text[]` (`[solved]`, `[resuelto]`, `[fixed]`, `[outdated]`…);
  - `host_min_interval jsonb`: espaciado mínimo por host en segundos (por ejemplo `{"www.reddit.com": 60, "default": 2}`).
- **`alert_feeds`**:
  - `id text pk` (kebab-case);
  - `kind`: CHECK con `reddit`, `news` o `x`. `x` se acepta para que el panel y SPEC010 no necesiten migración, pero el worker de esta spec lo ignora;
  - `name` (visible: "r/PS5_Jailbreak", "Wololo"), `url` (https; para `x`, la URL del perfil), `enabled`, `review_note`;
  - estado interno: `etag`, `last_modified`, `last_fetched_at`, `last_error`.
- **`alert_types`**:
  - `type text pk`: CHECK con `dns`, `firmware`, `patch`, `exploit`, `warning`;
  - `label` (texto en español para la UI), `weight` (> 0), `keywords text[]` (al menos una si `enabled`), `enabled`.

La web toma el `label` de `alert_types`, sin duplicarlo en el código.

**RF4 — YAML transitorio y `alerts-config-sync`.** Hasta SPEC006, `workers/config/alert_feeds.yaml` es la fuente de verdad y se cambia por PR:
```yaml
settings:
  user_agent: "prosperocodex-ingest/1.0 (+https://github.com/eduymy/prosperocodex-app)"
  alert_ttl_days: 7
  half_life_hours: 48
  first_run_days: 14
  resolved_markers: ["[solved]", "[resuelto]", "[fixed]", "[outdated]"]
  host_min_interval: { www.reddit.com: 60, default: 2 }
feeds:
  - id: wololo
    kind: news
    name: Wololo
    url: https://wololo.net/feed/
    review_note: "Noticias de homebrew y exploits; revisado 2026-12-XX."
alert_types:
  - type: dns
    label: Caída de DNS
    weight: 1.5
    keywords: ["dns down", "dns not working", "update blocker"]
  # firmware, patch, exploit, warning…
```
- `alerts-config-sync --check` valida sin tocar la BD y se ejecuta en la CI. Falla, con un mensaje que nombra el elemento culpable, si:
  - un `id` está repetido o no es kebab-case;
  - `kind` o `type` son desconocidos, o un tipo está repetido;
  - una URL no es https o es de un dominio prohibido;
  - falta `review_note`;
  - un peso no es positivo, o un tipo activo no tiene keywords;
  - algún valor de `settings` no es válido.
- `alerts-config-sync` hace un upsert idempotente en las tres tablas. Los feeds y tipos que desaparecen del YAML se borran, y con los feeds, sus documentos (RF7). Nunca toca el estado interno de `alert_feeds` (`etag`, `last_*`). Registra el run con `tracked_run`.
- Se ejecuta tras cada CI en verde de un push a `main`, en un cron diario y a mano, igual que `firmware-sync.yml`.
- **Transición al panel**: SPEC006 retira el YAML y este job, y las tablas pasan a ser la fuente de verdad, editadas desde el panel. Ni el worker de alertas ni la web cambian.

**RF5 — Conector.** Interfaz `FeedSource` con `fetch(feed, state) -> FetchResult` (entradas normalizadas + estado HTTP nuevo). Está pensada para que `XSource` se añada en SPEC010 sin tocar la sincronización. Implementación `RssFeedSource` (httpx + `feedparser`):
- GET condicional con `If-None-Match` / `If-Modified-Since`. Un 304 cuenta como lectura correcta sin cambios.
- Espaciado mínimo por host según `host_min_interval`.
- Reintentos con backoff exponencial ante 429 y 5xx, respetando `Retry-After`. Un 403/429 que persiste tras los reintentos se guarda en `alert_feeds.last_error` y el feed se salta hasta la siguiente ejecución.
- Entrada normalizada: `guid`, `title`, `link`, `content` (HTML pasado a texto), `links` (todas las URL del HTML), `author`, `published_at` y `updated_at`.

**RF6 — Documentos.** Upsert en `documents`:
- `source_kind`: `reddit` para los feeds `reddit` y `news` para los feeds `news` (valor nuevo del enum, añadido con `ALTER TYPE … ADD VALUE IF NOT EXISTS`);
- `external_id`: el guid de la entrada (en Reddit, `t3_<id>`). `source_url`: el enlace de la entrada. `published_at`: la fecha de publicación;
- `content_hash` (sha256 del contenido normalizado): si no cambia, solo se actualiza `last_verified_at`;
- rango de firmware con `workers/firmware_extract.py` (SPEC002) y `firmware_source = 'heuristic'`, que nunca sobrescribe `manual` ni `llm`;
- `raw`: la entrada tal como la devuelve el feed;
- una fila en `feed_entries` por documento, con su `feed_id`.

**RF7 — Reglas de vigencia.**

| Situación | Efecto |
|---|---|
| La entrada vuelve a aparecer en el feed | `last_verified_at = now()` |
| El título contiene un `resolved_marker` | `status = warning` y la alerta se desactiva |
| Feed deshabilitado o quitado de la config | se borran sus documentos y, en cascada, sus `feed_entries` |
| La entrada desaparece del feed | nada: el RSS solo muestra las últimas N entradas, así que no indica que se haya borrado (limitación conocida) |

**RF8 — Detección de alertas.** Para cada entrada nueva o modificada:
- Coincidencia: alguna keyword de un tipo activo en el título o el contenido, sin distinguir mayúsculas ni tildes y por palabra o frase completa. Si coinciden varios tipos, gana el de mayor `weight` y todas las coincidencias se guardan en `matched_rules`.
- `feed_entries.alert_type`, `active = true` y `expires_at = published_at + alert_ttl_days`. El reloj cuenta desde la publicación.
- Si la entrada se modifica y deja de coincidir, `active = false`.
- La puntuación **no se guarda**: la calcula `active_alerts` (RF10) con la config del momento, así que un cambio de pesos se aplica sin reingestar.

**RF9 — Filtro legal (D3).**
- `BANNED_DOMAINS` y `banned_domain()` pasan de `firmware_matrix/config.py` a `workers/src/workers/legal.py`. `firmware_matrix` lo importa sin cambiar su comportamiento.
- Una entrada cuyo enlace o cualquier URL de su contenido pertenezca a un dominio prohibido **no se ingiere** y, si ya existía, se borra. El run lo cuenta en el resumen.
- La UI solo enlaza a la entrada original (el post de Reddit o el artículo), nunca a otros enlaces que contenga.

**RF10 — Vista `active_alerts`.** Con `security_invoker`, une `feed_entries`, `documents`, `alert_feeds`, `alert_types` y `alert_settings`. Solo devuelve las alertas que cumplen todo esto:
- `active` y no `hidden`;
- `expires_at > now()` y `status = 'active'`;
- feed y tipo con `enabled`.

Columnas: `type`, `label`, `title`, `source_url`, `feed_name`, `feed_kind`, `published_at`, `expires_at`, `firmware_min`, `firmware_max` y `alert_score = weight × 0.5 ^ (edad_en_horas / half_life_hours)` (time-decay, regla 2).

`feed_entries.hidden` existe para que el panel (SPEC006) oculte una alerta concreta. En esta spec siempre es `false`.

**RF11 — Workflow `ingest-alerts.yml`.**
- Cron `17 * * * *` (minuto alejado de la hora en punto, cuando Actions va más saturado) y `workflow_dispatch`.
- Usa el secreto `DATABASE_URL`, sin secretos nuevos.
- `concurrency` sin cancelar y un `timeout-minutes` que cubra el espaciado de Reddit.
- Registra el run con `tracked_run` (`items_seen` = entradas leídas, `items_upserted` = documentos creados o modificados).

**RF12 — Web.**
- **Bloque "Alertas activas" en `/`**, encima del radar porque es lo más urgente:
  - las 5 primeras de `active_alerts` por `alert_score` y un enlace "Ver todas" a `/alertas`;
  - cada alerta muestra la etiqueta del tipo **en texto** (además de color), el título, el nombre de la fuente, "hace X horas" con `<time datetime>` y el enlace a la fuente (`rel="noopener noreferrer"`);
  - si tiene rango de firmware, "FW 13.00–13.60" con enlace a `/firmware/<version>`;
  - sin alertas: "Sin alertas en los últimos N días" y la hora de la última ingesta correcta (`ingestion_runs`);
  - si la última ingesta correcta tiene más de 3 h, el aviso "Las alertas pueden no estar al día".
- **`/alertas`**: todas las alertas activas, filtrables con `?tipo=` (funciona sin JS). Un tipo desconocido muestra el listado completo con un aviso.
- Lectura con `"use cache"` + `cacheLife("minutes")`.

**RF13 — `GET /api/alerts`.** Devuelve `{ generatedAt, lastIngestAt, items: [{ type, label, title, source, sourceKind, url, publishedAt, expiresAt, alertScore, firmwareMin, firmwareMax }] }`. Admite `?type=`. Un tipo desconocido devuelve 400. Comparte la función de datos con las páginas.

## Requisitos no funcionales
- **Coste 0**: feeds públicos y Actions en un repo público. Unas 24 ejecuciones al día de pocos minutos.
- **Respeto a las fuentes**: User-Agent descriptivo y sin datos personales, GET condicional, espaciado por host (60 s en Reddit) y nunca más de una lectura por feed y ejecución.
- **Resiliencia**: el fallo de un feed no detiene el resto. El run acaba en `success` si se procesó la mayoría de feeds y en `error` si fallaron todos. Los errores se redactan con `workers.redact`.
- **Idempotencia**: repetir una ejecución sin cambios no crea documentos ni cambia ningún `content_hash`. `alerts-config-sync` repetido deja la BD igual.
- **Tests sin red**: el conector se prueba con feeds grabados (RSS y Atom) con `httpx` + `respx`, incluidos 304, 429 con `Retry-After`, 403 y 5xx. Los tests de BD siguen el patrón de SPEC001 (marca `db`).
- **Privacidad**: del autor solo se guarda el nombre público que trae el feed (`documents.author`).
- **Legal**: RF2 y RF9. La lista de dominios prohibidos sigue en el código, con tests.
- **Accesibilidad y responsive**: mismo criterio que SPEC003/004. El tipo de alerta nunca se indica solo con color.
- **Seguridad**: `anon` solo lee (RLS y grants según el patrón de `20261216000100_github.sql`). No lee `alert_feeds.last_error`, `etag` ni `last_modified`. Las policies de escritura para el rol de administración llegan en SPEC006.

## Modelo de datos / contratos
- **Migración `supabase/migrations/2026XXXX_alerts.sql`:**
  - `alter type public.source_kind add value if not exists 'news'`. Va en una migración propia, porque un valor nuevo de un enum no se puede usar en la misma transacción en que se añade;
  - tablas `alert_settings` (una fila, con CHECK de valores positivos), `alert_feeds` y `alert_types` (RF3);
  - `feed_entries`: `document_id uuid pk references documents on delete cascade`, `feed_id text references alert_feeds on delete cascade`, `alert_type text references alert_types`, `matched_rules text[]`, `active boolean`, `hidden boolean default false`, `expires_at timestamptz`, `updated_at`. Índice `(active, expires_at desc)`;
  - vista `active_alerts` (RF10);
  - triggers `updated_at`, RLS, grants y policies de lectura para `anon`.
- **Workers:**
  - `workers/config/alert_feeds.yaml`;
  - `src/workers/legal.py`;
  - `src/workers/alerts/`: `config.py` (YAML y validación), `config_sync.py`, `source.py` (`FeedSource`, `RssFeedSource`), `detect.py` (detección pura), `sync.py`;
  - jobs `alerts-config-sync` (con `--check`) y `alerts-sync` en `cli.py`;
  - dependencia `feedparser`;
  - workflows `.github/workflows/ingest-alerts.yml` y `alerts-config-sync.yml`, y paso `--check` en `ci.yml`.
- **Web:**
  - `src/lib/alerts.ts` (tipos y funciones puras), `src/lib/get-alerts.ts` (lectura con caché);
  - `src/components/alerts/`;
  - `src/app/alertas/page.tsx`, `src/app/api/alerts/route.ts`;
  - bloque en `src/app/page.tsx`.

## Criterios de aceptación
- **CA1** La verificación de fuentes (RF1) se ejecuta en GitHub Actions. La lista inicial de feeds y keywords queda anotada en "Decisiones" con los códigos HTTP medidos, y cada feed tiene su `review_note`.
- **CA2** `alerts-config-sync --check` acepta el YAML del repo y rechaza, con un mensaje que nombra el elemento culpable: un `id` duplicado o que no es kebab-case, un `kind` o `type` desconocido, una URL sin https o de un dominio prohibido, la falta de `review_note`, un peso no positivo y un tipo activo sin keywords (tests con fixtures). La CI ejecuta `--check`.
- **CA3** `alerts-config-sync` es idempotente. Un feed quitado del YAML desaparece con sus documentos y sus `feed_entries`. El estado interno de los feeds (`etag`, `last_*`) no se pisa.
- **CA4** Con feeds grabados, `alerts-sync` crea un documento por entrada (sin las anteriores a `first_run_days`) con `published_at`, `last_verified_at`, `status` y `source_url`, y `source_kind` `reddit` o `news` según el feed. Una segunda ejecución con 304 o con el mismo contenido no crea nada ni cambia ningún `content_hash`.
- **CA5** La detección pasa la tabla de fixtures (con títulos reales de T1): keyword sin distinguir mayúsculas ni tildes y por palabra completa, varios tipos (gana el de mayor peso), tipo deshabilitado (no cuenta) y marcador de resuelto (`warning` y sin alerta).
- **CA6** pgTAP: `active_alerts` excluye las alertas caducadas, ocultas, inactivas, de feeds o tipos deshabilitados y de documentos que no están `active`. `alert_score` sigue la fórmula de time-decay, y **cambiar un `weight` en `alert_types` cambia el orden sin reingestar**.
- **CA7** Una entrada con un enlace a un dominio prohibido no crea documento ni alerta, y una ya existente se borra al volver a verla así. `firmware_matrix` sigue pasando sus tests con `legal.py`.
- **CA8** Conector: con 429 (`Retry-After`) y 5xx simulados reintenta y continúa. Un 403 persistente se guarda en `last_error` sin detener los demás feeds. Se respeta el espaciado por host.
- **CA9** pgTAP: `anon` puede leer `alert_settings`, `alert_types`, `alert_feeds` (sin `last_error`, `etag` ni `last_modified`), `feed_entries` y `active_alerts`, pero no puede escribir.
- **CA10** Tests de vitest: "hace X horas", orden por `alertScore`, aviso de datos atrasados, mensaje vacío y validación de `?type=` / `?tipo=`.
- **CA11** En local con `next build` + `next start` y datos reales de la BD local: el bloque aparece encima del radar, `/alertas?tipo=dns` filtra y `/api/alerts?type=foo` devuelve 400.
- **CA12** Tras desplegar en dos pasos (migración aprobada en `migrate`, `alerts-config-sync` e `ingest-alerts` en verde en GitHub), la portada de Vercel muestra alertas reales o el mensaje vacío con la hora de la última ingesta.

## Decisiones
- **D1 — Feeds RSS curados en lugar de la API de Reddit.** Comprobado el 16-12-2026: el `.json` público devuelve 403 y el RSS da 429 con pocas peticiones. Fuentes de terceros sitúan el cierre del `.json` sin autenticar hacia el 30-05-2026, y las apps OAuth nuevas necesitan aprobación previa, que puede no llegar. Reddit queda como feed RSS best-effort, junto a webs de noticias. Referencias: [DEV Community](https://dev.to/tonywangca/why-reddit-blocked-unauthenticated-json-in-2026-and-how-to-still-get-reddit-data-58b9), [FetchLayer](https://fetchlayer.dev/blog/reddit-api-closed-2026).
- **D2 — Detección con reglas configurables.** Keywords y peso por tipo en la config. Es determinista y se prueba con fixtures. La clasificación con LLM llega en SPEC007.
- **D3 — Publicación automática con filtro legal.** Sin cola de revisión, para que una caída de DNS se vea a tiempo. Las fuentes se revisan al admitirlas (D10) y las entradas con enlaces prohibidos se descartan.
- **D4 — Cada hora y 7 días.** Cron horario. Una alerta se ve 7 días desde su publicación (`alert_ttl_days`) y la entrada se queda en `documents` para el RAG.
- **D5 — Sin comentarios.** Solo se ingieren las entradas de los feeds.
- **D6 — Sin agrupar duplicados.** Cada entrada es una alerta. Se revisa con datos reales tras unas semanas. La agrupación semántica encaja mejor con los embeddings de SPEC007.
- **D7 — Orden por time-decay.** Sin métricas de interacción en RSS, `alert_score = weight × 0.5^(edad_h / half_life_hours)`. La regla 4 (score de actividad normalizado) no aplica a esta spec.
- **D8 — Configuración en BD con YAML transitorio.** El worker y la web leen la config de la BD. Hasta SPEC006 (panel de administración), un YAML validado y revisado por PR se vuelca a esas tablas. SPEC006 retirará el YAML.
- **D9 — X preparado, conector en SPEC010.** La API de X es de pago por uso (unos 1–3 $/mes con pocas cuentas) y rompe el objetivo de coste 0. `alert_feeds.kind` ya admite `x` y `FeedSource` está pensada para `XSource`. Referencia: [docs.x.com — Pricing](https://docs.x.com/x-api/getting-started/pricing).
- **D10 — Admisión de fuentes con criterio legal.** Ver RF2. @DLPSTeam queda excluida.

## Preguntas abiertas
- Ninguna. La lista inicial de feeds y keywords se fija en T1 y se anota aquí como decisión (RF1).
