---
name: hybrid-rag
description: Índice y búsqueda híbrida de Prospero Codex (SPEC007 y transcripciones de SPEC008) — úsala antes de tocar el troceado, los embeddings, el job `index`, la estimación de firmware con LLM, la función `search_chunks`, `/api/search`, `/buscar` o los ajustes de `search_settings`, y cuando SPEC008 (segmentos de vídeo) o SPEC009 (chat) reutilicen la recuperación. Cubre la clave de troceado, el proveedor intercambiable y el reindexado, el RRF con time-decay, el filtro de firmware antes de puntuar, el modo degradado y cómo probarlo sin llamar a Gemini.
---

# RAG híbrido (SPEC007)

Manda `docs/SPEC007-rag-embeddings/spec.md` (decisiones D1–D8). El flujo es: `documents` → job `index` (trocear, embeber, estimar firmware) → `chunks` → `search_chunks` → `/api/search` y `/buscar`. Las piezas solo se comunican a través de la BD.

## 1. Troceado (`workers/src/workers/index/chunking.py`, puro)
- `chunk_document(source_kind, external_id, title, content, max_tokens, overlap_tokens)`.
  - README (`external_id` acabado en `readme`): se trocea por encabezados Markdown (sin contar los `#` de dentro de bloques de código) y se parte por párrafo, frase o palabra con solape.
  - Release y vídeo: un solo chunk, que se parte si se pasa de tamaño.
- **Prefijo de contexto** en cada chunk: el título (y en los README, la ruta de encabezados), seguido de una línea en blanco. El prefijo cuenta en el tamaño.
- Tokens ≈ `ceil(palabras × 1,3)`, en enteros. Ningún chunk pasa de `max_tokens`.
- Se aplica `strip_banned_urls` al trocear: por eso **la web no duplica la lista legal en TS** (CA12).
- **Transcripciones (SPEC008)**: tipo propio `youtube_transcript`, un documento por vídeo (mismo `source_url` que el vídeo) troceado con `chunk_transcript` por segmento validado: cada chunk agrupa segmentos consecutivos sin pasar de `max_tokens` y guarda `chunks.start_seconds` (el inicio de su primer segmento). Los timestamps nunca van en el texto ni en el prefijo. La vigencia y el estado se heredan del vídeo (trigger `documents_youtube_inherit`; el rango solo se copia cuando cambia el del vídeo, para no pisar un rango `llm` propio).

## 2. Job `index` (`workers/src/workers/index/`, `jobs/index.py`, `.github/workflows/index.yml`)
Tiene cuatro fases, cada una idempotente:
0. **Transcripción (SPEC008, `index/transcripts.py`).** Solo si `search_settings.transcripts_enabled`. Para los vídeos ya ingeridos (pasaron el filtro de solo PS5), no `live` y de como mucho `transcript_max_video_minutes`, pide a `TranscriptProvider` (Gemini con la URL pública del vídeo, `GEMINI_TRANSCRIPT_MODEL`, por defecto Flash-Lite, `MEDIA_RESOLUTION_LOW`, ~91 tokens/s) los segmentos `[{start, end, text}]` con tiempos `"MM:SS"` (con enteros, el modelo devolvía MMSS). Si la descripción trae capítulos, se usan como cortes. `validate_transcript` rechaza tiempos inválidos, desordenados o fuera de rango, cobertura < 90 % y < 40 palabras por minuto. Estado en `video_transcripts` (`pending | done | skipped | failed`, `reason`, `attempts` hasta `transcript_max_attempts`). Tope diario de minutos (`transcript_max_minutes_per_day`) contado en `ai_daily_usage` por día del Pacífico. El texto pasa por `strip_banned_urls` y `redact`.
1. **Troceado.** Procesa los documentos no `deprecated` cuyo `chunked_hash` no coincide con la **clave** `content_hash:chunk_max_tokens:chunk_overlap_tokens`. Así, cambiar el tamaño o el solape en el panel vuelve a trocearlo todo. Cada documento va en su transacción: borra sus chunks, inserta los nuevos y guarda la clave. **No rellenes la vigencia de los chunks**: la heredan del documento por trigger, y el trigger rechaza rangos fuera del rango del documento.
2. **Embeddings.** Primero los chunks que no son de transcripción y después los de transcripción, estos con su tope diario (`transcript_max_embeddings_per_day`, contado en `ai_daily_usage`; contador `embed_tr_capped`). Procesa los chunks sin vector o con `embedding_model` distinto de `embedding_index.model`, en lotes de como mucho 100 chunks y `BATCH_MAX_TOKENS` (8000) tokens, con una pausa entre lotes para no pasar de `TOKENS_PER_MINUTE` (25 000; el plan gratuito limita los tokens por minuto y un lote de 100 chunks ya lo superaba). En un 429 se espera el `retryDelay` del cuerpo y, si persiste, la fase se detiene (`AIError.rate_limited`): la siguiente ejecución sigue. La primera indexación completa (555 chunks, unos 150 000 tokens) tarda unos 10 minutos. Cada lote se guarda al terminar. Para al llegar a `index_max_calls_per_run`, contadas con `provider.calls` (reintentos incluidos). Si el proveedor no coincide con `embedding_index` (modelo o dimensión), falla sin embeber nada.
3. **Firmware con LLM** (D4, D8). Procesa los documentos de GitHub, YouTube o `youtube_transcript` con rango NULL/NULL, `firmware_source` nulo, `llm_checked_hash ≠ content_hash` y alguna pista de firmware (`has_firmware_hint`). La respuesta se valida con `workers/firmware.py` y se exige que la `evidence` aparezca literalmente en el texto. Se guarda como `firmware_source = 'llm'`.
   - Si la llamada falla, no se marca el hash, y se reintenta en la siguiente ejecución.
   - La heurística de las ingestas **gana** a `llm`. Si el texto cambia y la heurística no encuentra nada, el rango `llm` vuelve a NULL/NULL y se reevalúa. `manual` no se toca nunca.
   - Los rangos `llm` **no generan señales** (la vista `firmware_signals` los excluye).
- `ingestion_runs` solo tiene `items_seen` e `items_upserted`. El detalle (`docs_chunked`, `chunks_embedded`, `embed_failed`, `llm_calls`…) va a una línea de log.
- El workflow se dispara con `workflow_run` tras `ingest-github` e `ingest-alerts` (solo si terminaron en `success`), con un cron a las 03:43 y a mano. `workflow_run` solo funciona con el workflow en `main`.

## 3. Proveedores (intercambiables, D3)
- **Python** (`workers/src/workers/ai/`): los Protocols `EmbeddingProvider` y `LLMProvider`, y `GeminiEmbeddings` (`batchEmbedContents`, `RETRIEVAL_DOCUMENT`) y `GeminiLLM` (`generateContent` con `responseSchema`; el modelo sale de `GEMINI_LLM_MODEL`, por defecto `gemini-flash-lite-latest`).
- **TS** (`apps/web/src/lib/ai/embedding.ts`): `embedContent` con `RETRIEVAL_QUERY` y un timeout de 3 s.
- Comunes a los dos:
  - `outputDimensionality` 768 y los vectores **normalizados a norma 1**;
  - la clave va en la cabecera `x-goog-api-key`, nunca en la URL, y se oculta en los logs (`redact`).
- **Cambiar de modelo**: actualiza `embedding_index` (por migración) y la constante del proveedor en Python y en TS a la vez. El siguiente `index` lo vuelve a embeber todo, y mientras tanto la búsqueda ignora los vectores del modelo anterior. Si cambia la dimensión, hace falta además una migración de la columna `chunks.embedding` y de su índice HNSW.

## 4. `public.search_chunks(query_text, query_embedding, firmware, result_limit)`
- Es `security invoker` y la pueden ejecutar `anon` y `authenticated`. Solo puede leer las columnas que esos roles tienen concedidas, así que si añades una columna de `documents` a la salida, **revisa los grants**.
- **Filtro de firmware antes de puntuar**: `is_valid_for_firmware` o NULL/NULL. Si no queda nada, hace una segunda pasada sin filtro y devuelve los resultados con `firmware_match = false`. Sin firmware, `firmware_match` es `true`.
- Excluye `deprecated`. Los chunks en `warning` entran y llevan su estado. Con `transcripts_enabled = false` excluye `youtube_transcript`.
- Devuelve `start_seconds` como **última** columna (SPEC008): cambiar el tipo de retorno exige `drop` + `create` con la misma firma.
- Hay dos rankings, de 50 candidatos cada uno:
  - texto: `fts` (`to_tsvector('simple', …)`, GIN), `websearch_to_tsquery` y `ts_rank_cd`;
  - vector: `<=>` sobre HNSW, solo con el modelo vigente.
- **Puntuación** = `(w_text/(rrf_k + rank_text) + w_vector/(rrf_k + rank_vector)) × max(decay_floor, 0.5^(días/decay_half_life_days))`. Por defecto: 0,5/0,5, k = 60, vida media de 180 días y suelo de 0,3 (D6).
- Como mucho `max_chunks_per_doc` chunks por documento. `result_limit` va de 1 a 50.
- **Limitaciones conocidas:**
  - Con filtro de firmware, HNSW puede traer menos de 50 vecinos (`ef_search` por defecto es 40). Con el volumen actual no importa. Si crece, sube `hnsw.ef_search` en la función o usa `iterative_scan`.
  - Una consulta sin lexemas emite un NOTICE inofensivo.

## 5. Web
- `src/lib/get-search.ts`:
  - `getQueryEmbedding` usa `"use cache"` con el texto normalizado como clave. Guarda 1 día si funciona y unos segundos si falla.
  - `getSearchData` llama a la RPC y lee `stale_warning_days`, con `cacheTag(CACHE_TAGS.search)`, que el panel invalida al guardar.
- **Vídeo al minuto (SPEC008)**: el servidor añade `start_seconds` y `url_at` (`watch?v=…&t=…s`, construido a partir de `source_url`) al resultado; `/buscar` muestra la marca "Vídeo · mm:ss" con el enlace al minuto. La web solo enseña el fragmento del chunk, **nunca la transcripción completa** (D4).
- **Modo degradado**: sin clave o con el proveedor caído, `query_embedding` es NULL, la búsqueda es solo por texto, la respuesta lleva `degraded: true` y se muestra un aviso. Si falla la BD: 503 en la API y un mensaje en la página.
- Lógica pura con tests: `src/lib/search.ts` (validación de `q`, `fw` y `limit`, avisos `stale`, `other_firmware` y `degraded`, snippet) y `src/lib/search-response.ts` (contrato de `/api/search`: 400 con `{error}`).
- `/buscar` es un formulario GET nativo con la URL como estado y componentes de servidor. Desde SPEC013 lleva movimiento (`Stagger`) y `AppImage`, iconos y acento por fuente y agrupa los fragmentos por documento (`groupResults`); no se le añade más JS (150,8 KB de primera carga). Cada resultado cita la fuente con enlace y fechas, el rango de firmware ("estimado por IA" si es `llm`) y el badge de estado. **Nunca se genera texto**: eso es SPEC009, que reutilizará `getSearchData` como recuperador.
- Los ajustes de búsqueda se editan en `/admin/busqueda` (`parseSearchSettings` y `saveSearchSettings`), también el interruptor y los topes de transcripción, con el resumen de `video_transcripts` y el gasto del día.

## 6. Cómo se prueba (sin llamadas reales)
- **pgTAP** (`supabase/tests/database/09_search.test.sql`): vectores de 768 construidos con `array_fill`, filtro de firmware, fallback, `deprecated`, límite por documento, decay, modelo distinto y embedding NULL.
- **pytest**:
  - `tests/test_ai_gemini.py` con respx y fixtures en `tests/fixtures/gemini/`;
  - `tests/test_chunking.py`, unitario;
  - `tests/test_index_db.py` y `tests/test_firmware_llm_db.py`, de BD, con `tests/index_fakes.py` (`FakeEmbeddings` y `FakeLLM`, que pueden fallar en llamadas concretas).
- **vitest**: el proveedor con `fetch` mockeado, la validación, los avisos y el contrato.
- **A mano**:
  - sin `GEMINI_API_KEY` todo funciona en modo degradado;
  - con la clave, `uv run python -m workers index` en `workers/` llena los chunks de la BD local, y `/api/search` devuelve `degraded: false`;
  - para ver avisos concretos, inserta chunks de ejemplo sobre documentos reales y bórralos al acabar.
