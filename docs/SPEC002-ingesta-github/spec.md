# SPEC002 — Ingesta de GitHub
Estado: done   ·   Depende de: SPEC001

## Contexto
La mayoría de herramientas de la scene de PS5 (HEN, payloads, gestores de juegos, emuladores, temas) se publican en GitHub, y sus métricas (estrellas, commits, releases) indican qué está vivo. SPEC003 (ranking) necesita esas métricas como serie temporal y SPEC007 (RAG) necesita el contenido (READMEs y notas de versión) con metadatos de vigencia. Esta spec trae ambas cosas a la BD de forma automática, y además descubre repos nuevos sin que entren solos: un humano los revisa antes, porque parte del ecosistema roza contenido pirata (regla legal de `AGENTS.md`).

## Objetivo
- Seguir una lista curada de repos (YAML en el repo) y actualizar cada 6 h sus métricas, su README y sus releases.
- Guardar un histórico de métricas por ejecución.
- Asignar a cada documento estado y rango de firmware (heurístico) según las reglas de vigencia.
- Proponer repos nuevos en una cola de revisión, sin ingerirlos.

## Alcance

**Dentro**
- Fichero `workers/config/github_repos.yaml` (seguidos, ignorados y configuración de descubrimiento).
- Migración con `github_repos`, `github_repo_snapshots`, `github_candidates` y la columna `documents.firmware_source`.
- Cliente de GitHub (GraphQL + REST) con reintentos y control de cuota.
- Job `github-sync`: métricas, snapshots, README y releases → `documents`.
- Extracción heurística del rango de firmware.
- Job `github-discover`: búsqueda por topics y por texto → `github_candidates` + resumen en el run de Actions.
- Workflow `ingest-github.yml` (cada 6 h).

**Fuera**
- Score de actividad y ranking: SPEC003.
- Chunking y embeddings de los documentos: SPEC007.
- Extracción de firmware con LLM: SPEC007.
- Catálogos dinámicos (catálogo de payloads de ps5upload, ProsperoStore): spec posterior.
- Cualquier UI (también la de revisión de candidatos).

## Requisitos funcionales

**RF1 — Fichero de configuración.** `workers/config/github_repos.yaml` es la fuente de verdad de qué se sigue:
```yaml
tracked:
  - repo: aydencharles/onionHEN
    category: hen
ignored:
  - repo: someone/unwanted
    reason: "enlaza PKGs"
discovery:
  max_age_days: 180
  max_results_per_query: 100
  min_stars: 10
  summary_limit: 50
  topic_groups:
    - name: hen-kernel-exploits
      sensitive: false
      topics: [etahen, kstuff, ...]
  text_queries: [...]
```
- Categorías válidas: `hen`, `exploit`, `payload`, `game-manager`, `emulator`, `themes`, `network`, `tools`.
- El job valida el fichero al arrancar: si un repo está repetido o una categoría no existe, falla sin tocar la BD.

**RF2 — Lista semilla.**

| Repo | Categoría |
|---|---|
| phantomptr/ps5upload | game-manager |
| aydencharles/onionHEN | hen |
| mihawk-99/PS5_RetroArch | emulator |
| itsRealZhi/ZhiThemes | themes |
| Blaze414/ps5-theme | themes |
| Swordpdf/PS5SX2 | emulator |
| Press5elect/Crux2 | emulator |
| ntfargo/Relapse-Exploit | exploit (archivado) |
| EchoStretch/kstuff-ng | payload |
| drakmor/ShadowMountPlus | game-manager |

**RF3 — Tabla `github_repos`.** Una fila por repo seguido o que se siguió alguna vez.
- `id` uuid PK
- `full_name` text UNIQUE (sin distinguir mayúsculas)
- `category`, `description`, `html_url`, `license`, `topics` text[]
- `stars`, `forks`, `open_issues`
- `archived`, `pushed_at`, `last_commit_at`, `commits_30d`
- `releases_count`, `latest_release_tag`, `latest_release_at`
- `tracked` boolean
- `last_synced_at`, `sync_error` text
- `created_at`, `updated_at`

Lectura pública para `anon` (todas las columnas menos `sync_error`).

**RF4 — Tabla `github_repo_snapshots`.** Una fila por repo y ejecución de `github-sync`: `repo_id` FK, `captured_at`, `stars`, `forks`, `commits_30d`, `releases_count` y `latest_release_at`. Índice `(repo_id, captured_at desc)`. Lectura pública. SPEC003 calculará con ella tendencias y el Score.

**RF5 — Sincronización YAML → BD.** En cada `github-sync`:
- los repos de `tracked` quedan con `tracked = true` y su categoría actualizada;
- los que ya no están en `tracked` pasan a `tracked = false` y **se borran sus documentos**, para que nunca aparezcan en búsquedas;
- los snapshots se conservan.

**RF6 — Métricas.** Una consulta GraphQL por lote de repos (≤ 20 por consulta) obtiene:
- estrellas, forks, issues abiertas y si está archivado;
- `pushed_at` y la fecha del último commit de la rama por defecto;
- número de commits de los últimos 30 días (`history(since:)`);
- número de releases y la última release (tag y fecha).

Se actualiza `github_repos` y se inserta un snapshot por repo.

**RF7 — Documentos.** Upsert en `documents` (`source_kind = 'github'`):
- **README**: `external_id = '<owner>/<repo>:readme'`. `published_at` es la fecha del último commit que modificó el README.
- **Releases**: `external_id = '<owner>/<repo>:release:<id>'`, con título = nombre o tag y contenido = notas de la versión. `published_at` es la fecha de publicación de la release. En la primera ingesta se traen las **10 últimas**; después, solo las nuevas o editadas.
- `content_hash` (sha256 del contenido normalizado): si no cambia, no se reescribe el contenido ni se recalcula el firmware. Solo se actualiza `last_verified_at`.
- `raw` guarda la respuesta de la API, sin tokens ni cabeceras.

**RF8 — Reglas de vigencia.**
| Situación | Efecto en los documentos del repo |
|---|---|
| Sync correcto | `last_verified_at = now()` |
| Repo archivado | `status = deprecated` |
| Release marcada como prerelease | `status = warning` (solo esa release) |
| Repo devuelve 404 o deja de ser accesible | `status = deprecated` y `github_repos.sync_error` con el motivo. No se borra nada. |
| Repo quitado del YAML | documentos borrados (RF5) |

**RF9 — Firmware heurístico.**
- Se extrae un rango de firmware del texto de cada documento nuevo o modificado. Patrones mínimos:
  - rango explícito: `4.03-5.50`, `4.03 ~ 5.50`, `4.03 to 10.01`;
  - cota superior: `up to 10.01`, `<= 10.01`, `10.01 and below`, `10.01 or lower`;
  - cota inferior abierta: `13.00+`, `13.00 and above`, `>= 13.00`;
  - versión suelta junto a la palabra firmware: `FW 13.60`, `firmware 13.60`.
- Cada versión se valida con `workers.firmware.parse` y se descarta si está fuera del rango plausible (`1.00`–`30.00`).
- Si hay varias señales se combinan: el mínimo de las cotas inferiores y el máximo de las superiores. Si se contradicen (mínimo > máximo) o no hay ninguna señal fiable, el rango queda `NULL/NULL`.
- Columna nueva `documents.firmware_source` (`heuristic`, `manual`, `llm` o NULL). La heurística solo escribe cuando el valor es NULL o `heuristic`: **nunca sobrescribe `manual` ni `llm`**.

**RF10 — Tabla `github_candidates`.**
- `full_name` UNIQUE, `description`, `html_url`, `stars`, `pushed_at`, `topics`
- `matched_by` text[] (topics o consultas que lo encontraron)
- `sensitive` boolean
- `state` (`pending`, `approved`, `ignored`)
- `first_seen_at`, `last_seen_at`

**Sin acceso de `anon`.**

**RF11 — Descubrimiento (`github-discover`).**
- **Por topic**: una búsqueda por topic, porque la API no admite `OR` entre qualifiers (devuelve error 422). Grupos iniciales:
  - *general*: ps5, playstation5, ps5-jailbreak, ps5-homebrew, ps5homebrew, prospero, ps5-payload, ps5-payload-sdk, elfldr
  - *hen-kernel-exploits*: hen, henenabler, etahen, onionhen, aniketoshen, hyperhen, nexthen, kstuff, kstuff-lite, kstuff-ng, bd-jb, umtx2, ps5-payload-manager, ps5-webkit-autoloader
  - *juegos-dumpers-formatos* (**sensible**): itemzflow, ps5upload, shadowmountplus, kraken-mount, ps5-dump-forge, ps5-app-dumper, ps5-self-pager, fpkg, ffpkg, ffpfsc, mkpfs, ampr-emu, ampr-emu-ng, prosperostore, pkg-zone, ps5-ezremote-dpi
  - *temas*: ps5-theme, zhithemes, psgfx, shellui
  - *emulacion-red*: ps5sx2, crux2, nanodns, ftpsrv, ps5debug-ng, garlic-savemgr, elf-arsenal, tom-ps5-usbnet
  - *trucos* (**sensible**): ps5_cheats, ps-game-patch, ps-patch-system
- Los topics genéricos solo se buscan **combinados** con `topic:ps5`: `homebrew`, `webkit` y `pcsx2`. `topic:homebrew` a solas es el gestor de paquetes de macOS.
- **Por texto**, para encontrar repos sin topics: `ps5 in:name,description` + cada término (`homebrew`, `jailbreak`, `payload`, `etahen`, `kstuff`), con `fork:false`, ordenado por `updated`.
- **Filtros comunes**: `pushed` en los últimos `max_age_days` (180), al menos `min_stars` (10) estrellas, ni fork ni archivado, y que no esté ya en `tracked` ni en `ignored`. Cada consulta devuelve como máximo `max_results_per_query` (100) resultados.
- Un candidato encontrado por un grupo `sensitive` queda marcado con `sensitive = true`.
- **Estado de los candidatos**: los que aparecen en `tracked` pasan a `approved` y los que aparecen en `ignored`, a `ignored`.
- **Resumen**: el job escribe en `$GITHUB_STEP_SUMMARY` una tabla con los candidatos `pending` nuevos, como máximo `summary_limit` (50) y con un recuento del resto (los sensibles primero y destacados; después, por estrellas), cada uno con estrellas, actividad y enlace, junto con las instrucciones para aprobarlo o ignorarlo editando el YAML.
- **Nunca** se ingieren documentos de un candidato.

**RF12 — Workflow `ingest-github.yml`.**
- Cron `0 */6 * * *` + `workflow_dispatch`.
- Cada ejecución lanza `github-sync`. `github-discover` solo se lanza en la ejecución de las 00:00 UTC o cuando se lanza a mano con el input `discover: true`.
- Usa el `GITHUB_TOKEN` integrado de Actions (permiso `contents: read`) y el secreto `DATABASE_URL`.
- En local, `GITHUB_TOKEN` se obtiene con `gh auth token`.
- Cada job registra su run en `ingestion_runs` con `items_seen` / `items_upserted`.

## Requisitos no funcionales
- **Cuota**: una ejecución de `github-sync` con 10 repos usa < 100 llamadas REST/GraphQL (medido: 31). Con cientos de repos, sigue muy por debajo de 1.000/h. Las búsquedas se espacian ≥ 2,1 s (límite: 30/min). Si se agota la cuota, el job termina limpio y lo pendiente se completa en la siguiente ejecución.
- **Resiliencia**:
  - Ante 403/429 o errores 5xx, reintentos con backoff exponencial respetando `Retry-After` / `X-RateLimit-Reset`.
  - El fallo de un repo no detiene el resto: se registra en `sync_error` y el run acaba en `success` si al menos se procesó la mayoría, o en `error` si fallaron todos.
- **Idempotencia**: repetir una ejecución sin cambios en GitHub no modifica contenidos ni crea documentos (solo `last_verified_at` y un snapshot nuevo).
- **Tests sin red**: los clientes HTTP se prueban con respuestas grabadas (`httpx` + `respx`). Los tests de BD siguen el patrón de SPEC001 (marca `db`).
- **Seguridad y legalidad**:
  - El token nunca aparece en logs, en `raw` ni en `sync_error` (se reutiliza `workers.redact`).
  - Ningún repo entra en la app sin aprobación humana.

## Modelo de datos / contratos
- Migración `supabase/migrations/2026XXXX_github.sql`: tablas de RF3, RF4 y RF10, la columna `documents.firmware_source` con su CHECK, triggers `updated_at`, RLS y grants (patrón de `20261215000600_security.sql`).
- Módulos nuevos en `workers/src/workers/`: `github/client.py`, `github/config.py` (carga y validación del YAML), `github/sync.py`, `github/discover.py`, `firmware_extract.py`.
- Comandos: `python -m workers github-sync` y `python -m workers github-discover`.

## Criterios de aceptación
- **CA1** Con el YAML semilla, `github-sync` deja 10 filas `tracked` en `github_repos` con métricas no nulas y 10 snapshots.
- **CA2** Se crean los documentos README de cada repo y hasta 10 releases por repo, todos con `published_at`, `last_verified_at` y `status`.
- **CA3** Una segunda ejecución sin cambios no crea documentos ni cambia ningún `content_hash`, actualiza `last_verified_at` y añade un snapshot más por repo.
- **CA4** Los documentos de `ntfargo/Relapse-Exploit` (archivado) quedan `deprecated`. Una prerelease queda `warning`.
- **CA5** Al quitar un repo del YAML y volver a sincronizar, el repo pasa a `tracked = false`, sus documentos desaparecen y sus snapshots se conservan.
- **CA6** Un YAML con una categoría inválida o un repo duplicado hace fallar el job sin escribir nada en la BD.
- **CA7** La extracción de firmware pasa la tabla de fixtures (rangos, cotas, versión suelta, contradicciones → NULL, valores implausibles descartados, texto sin señales → NULL).
- **CA8** Un documento con `firmware_source = 'manual'` no cambia su rango aunque su contenido cambie.
- **CA9** `github-discover` crea candidatos `pending`, marca `sensitive` los encontrados por grupos sensibles, no crea documentos y escribe el resumen. El rol `anon` no puede leer `github_candidates` ni `github_repos.sync_error`.
- **CA10** Con respuestas simuladas de 429 (con `Retry-After`) y de 404, el cliente reintenta y continúa. El token no aparece en ningún log ni columna.
- **CA11** El workflow `ingest-github` lanzado a mano termina en verde en GitHub y los datos son visibles en Supabase remoto.

## Decisiones
- **D1 — Categorías**: las 8 de RF1 (`hen`, `exploit`, `payload`, `game-manager`, `emulator`, `themes`, `network`, `tools`), con la semilla asignada como en RF2. En la BD la categoría es `text` con un CHECK sobre esas 8: añadir una nueva es una migración de una línea más actualizar la validación del YAML.
> Cambiado en SPEC016: las categorías viven en `repo_categories`, editables en `/admin/categorias`. Una FK sustituye al CHECK y se añadió `store`.
- **D2 — Releases iniciales**: las 10 últimas por repo. Después solo se traen las nuevas o editadas.
- **D3 — Frecuencia de `github-discover`**: una vez al día, en el run de las 00:00 UTC, y cuando se lanza a mano con `discover: true`.
- **D5 — Filtro de estrellas y límite del resumen** (decidido al implementar): sin filtro, la primera ejecución real propuso 663 candidatos (487 con < 10 estrellas) y un resumen de 94 KB. Con `min_stars: 10` y `summary_limit: 50` quedan 314 candidatos y un resumen de unos 8 KB. Ambos son configurables en el YAML.
- **D6 — Pista de firmware obligatoria** (decidido al implementar): las notas de versión están llenas de versiones de la propia herramienta con dos decimales ("PS5SX2 2.10", "until 2.50", "(2.01 to 2.03)"). Toda señal de RF9 exige una pista (fw, firmware, PS5, console) en la coincidencia o en los 40 caracteres anteriores, y un rango explícito prevalece sobre las demás señales. Validado con los 84 documentos reales de la semilla.
- **D4 — Grupos sensibles**: *juegos-dumpers-formatos* y *trucos*. Sus candidatos salen destacados y, antes de aprobarlos, hay que comprobar que el repo no enlaza juegos ni PKGs.
