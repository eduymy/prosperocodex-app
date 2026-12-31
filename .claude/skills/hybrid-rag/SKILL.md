---
name: hybrid-rag
description: Índice y buscador de Prospero Codex (SPEC007, transcripciones de SPEC008 y búsqueda por palabras sin IA de SPEC009) — úsala antes de tocar el troceado, el job `index`, las transcripciones, la estimación de firmware con LLM, la función `search_sources`, `/api/search`, `/buscar` (filtros, orden y agrupación de SPEC015) o los ajustes de `search_settings`. Cubre la clave de troceado, el proveedor de IA de la ingesta, el filtro de firmware y los de SPEC015, el time-decay, los embeddings retirados y cómo probarlo sin llamar a Gemini.
---

# Índice y buscador (SPEC007, SPEC008, SPEC009)

Manda `docs/SPEC009-preguntas-buscador/spec.md` para la búsqueda y `docs/SPEC007-rag-embeddings/spec.md` para el índice (en lo que SPEC009 no cambie). El flujo es: `documents` → job `index` (transcribir, trocear, estimar firmware) → `chunks` → `search_sources` → `/api/search` y `/buscar`. Las piezas solo se comunican a través de la BD.

**La búsqueda es solo por palabras** (SPEC009 / D5, D7): no hay RAG vectorial activo. Ni la web ni `index` calculan embeddings. Se conservan en la BD, sin uso, `chunks.embedding` y `embedding_model`, su índice HNSW, `embedding_index`, `search_chunks_filtered` y `search_chunks`, por si se quiere volver atrás. El nombre de la skill se mantiene.

## 1. Troceado (`workers/src/workers/index/chunking.py`, puro)
- `chunk_document(source_kind, external_id, title, content, max_tokens, overlap_tokens)`.
  - README (`external_id` acabado en `readme`): se trocea por encabezados Markdown (sin contar los `#` de dentro de bloques de código) y se parte por párrafo, frase o palabra con solape.
  - Release y vídeo: un solo chunk, que se parte si se pasa de tamaño.
- **Prefijo de contexto** en cada chunk: el título (y en los README, la ruta de encabezados), seguido de una línea en blanco. El prefijo cuenta en el tamaño.
- Tokens ≈ `ceil(palabras × 1,3)`, en enteros. Ningún chunk pasa de `max_tokens`.
- Se aplica `strip_banned_urls` al trocear: por eso **la web no duplica la lista legal en TS** (CA12).
- **Transcripciones (SPEC008)**: tipo propio `youtube_transcript`, un documento por vídeo (mismo `source_url` que el vídeo) troceado con `chunk_transcript` por segmento validado: cada chunk agrupa segmentos consecutivos sin pasar de `max_tokens` y guarda `chunks.start_seconds` (el inicio de su primer segmento). Los timestamps nunca van en el texto ni en el prefijo. La vigencia y el estado se heredan del vídeo (trigger `documents_youtube_inherit`; el rango solo se copia cuando cambia el del vídeo, para no pisar un rango `llm` propio).

## 2. Job `index` (`workers/src/workers/index/`, `jobs/index.py`, `.github/workflows/index.yml`)
Tiene cuatro fases, cada una idempotente. La última escribe la frase de cada alerta (SPEC035, `index/summaries.py`), con su propio tope diario y `PROMPT_VERSION` para rehacerlas todas. Usa Gemini en todas menos en el troceado (`GEMINI_API_KEY` sigue en el workflow):
0. **Transcripción (SPEC008, `index/transcripts.py`).** Solo si `search_settings.transcripts_enabled`. Para los vídeos ya ingeridos (pasaron el filtro de solo PS5), no `live` y de como mucho `transcript_max_video_minutes`, pide a `TranscriptProvider` (Gemini con la URL pública del vídeo, `GEMINI_TRANSCRIPT_MODEL`, por defecto Flash-Lite, `MEDIA_RESOLUTION_LOW`, ~91 tokens/s) los segmentos `[{start, end, text}]` con tiempos `"MM:SS"` (con enteros, el modelo devolvía MMSS). Si la descripción trae capítulos, se usan como cortes. `validate_transcript` rechaza tiempos inválidos, desordenados o fuera de rango, cobertura < 90 % y < 40 palabras por minuto. Estado en `video_transcripts` (`pending | done | skipped | failed`, `reason`, `attempts` hasta `transcript_max_attempts`, con al menos 6 h entre intentos sobre el mismo texto, `RETRY_WAIT`, porque `index` corre tras cada ingesta). Tope diario de minutos (`transcript_max_minutes_per_day`) contado en `ai_daily_usage` por día del Pacífico. El texto pasa por `strip_banned_urls` y `redact`.
1. **Troceado.** Procesa los documentos no `deprecated` cuyo `chunked_hash` no coincide con la **clave** `content_hash:chunk_max_tokens:chunk_overlap_tokens`. Así, cambiar el tamaño o el solape en el panel vuelve a trocearlo todo. Cada documento va en su transacción: borra sus chunks, inserta los nuevos (sin embedding) y guarda la clave. Un texto que cambia nunca conserva el vector antiguo, y nada queda pendiente por no tenerlo. **No rellenes la vigencia de los chunks**: la heredan del documento por trigger, y el trigger rechaza rangos fuera del rango del documento.
2. **Firmware con LLM** (D4, D8). Procesa los documentos de GitHub, YouTube o `youtube_transcript` con rango NULL/NULL, `firmware_source` nulo, `llm_checked_hash ≠ content_hash` y alguna pista de firmware (`has_firmware_hint`). La respuesta se valida con `workers/src/workers/firmware.py` y se exige que la `evidence` aparezca literalmente en el texto. Se guarda como `firmware_source = 'llm'`.
   - Si la llamada falla, no se marca el hash, y se reintenta en la siguiente ejecución.
   - La heurística de las ingestas **gana** a `llm`. Si el texto cambia y la heurística no encuentra nada, el rango `llm` vuelve a NULL/NULL y se reevalúa. `manual` no se toca nunca.
   - Los rangos `llm` **no generan señales** (la vista `firmware_signals` los excluye).
- `ingestion_runs` solo tiene `items_seen` e `items_upserted`. El detalle (`docs_chunked`, `chunks_created`, `llm_calls`…) va a una línea de log.
- El workflow se dispara con `workflow_run` tras `ingest-github` e `ingest-alerts` (solo si terminaron en `success`), con un cron a las 03:43 y a mano. `workflow_run` solo funciona con el workflow en `main`.

## 3. Proveedores de IA (solo la ingesta)
- `workers/src/workers/ai/`: los Protocols `LLMProvider` y `TranscriptProvider`, con `GeminiLLM` (`generateContent` con `responseSchema`; el modelo sale de `GEMINI_LLM_MODEL`, por defecto `gemini-flash-lite-latest`) y `GeminiTranscripts`.
- La clave va en la cabecera `x-goog-api-key`, nunca en la URL, y se oculta en los logs (`redact`).
- **Volver a los embeddings** exigiría recuperar del historial de git el proveedor y la fase de `index` (y su cliente en la web), y es una decisión de spec.

## 4. `public.search_sources(…)` (SPEC009)
- Firma: `(query_text, firmware, result_limit, source_kinds, published_after, statuses, repo, channel)`, migraciones `20261229000300` a `000600`. Sin embeddings: `vector_rank` es siempre NULL. Es `security invoker` y la ejecutan `anon` y `authenticated`: si añades una columna de `documents` a la salida, **revisa los grants**.
- Busca en `chunk_search` y `document_search` (tsvectors sin acentos, mantenidos por triggers), así que un chunk recién insertado sale sin más pasos.
- La consulta se convierte en conceptos (palabra, plural, equivalencias de `search_synonyms`, nombres con guion o separados); pesan por rareza, con extra en título o proyecto, por la parte de conceptos encontrados y por la antigüedad (`max(decay_floor, 0.5^(días/decay_half_life_days))`). Una palabra que no está en ninguna fuente se cambia por un nombre parecido (`search_correct`, columna `corrected_query`).
- `result_limit` cuenta **fuentes** (tarjetas), no fragmentos. Por relevancia, primero el proyecto nombrado y los repositorios que encajan y luego los vídeos (D10); los límites están en `search_settings`.
- **Filtros**, antes de puntuar; NULL o array vacío = sin filtro: `source_kinds` (`readme`, `release`, `video`, `transcripcion`, `manual`), `published_after`, `statuses` (por defecto `active` y `warning`; `deprecated` no entra nunca), `repo` (`owner/repo`) y `channel` (helper `security definer` `channel_document_ids`, porque `anon` no lee `documents.raw`). Con `transcripts_enabled = false` excluye `youtube_transcript`.
- **Firmware**: `is_valid_for_firmware` antes de puntuar. Si no queda nada, segunda pasada sin filtro con `firmware_match = false`.
- **Ajustes sin efecto en esta función** (columnas conservadas): `w_text`, `w_vector`, `rrf_k` (solo las usa `search_chunks_filtered`), `index_max_calls_per_run` y `transcript_max_embeddings_per_day` (embeddings). RF9 los retira del panel.
- **Estimación de firmware** (SPEC030): además del tope por ejecución, 100 llamadas al día (`MAX_CALLS_PER_DAY`, contadas en `ai_daily_usage`). Primero lo más reciente, y al final los documentos cuya petición falló (`documents.llm_failed_at`).

## 5. Web
- `src/lib/get-search.ts`: `getSearchData` llama a `search_sources` (y a `search_correct` si no hay filas) y lee `stale_warning_days`, con `cacheTag(CACHE_TAGS.search)`, que el panel invalida al guardar. Ninguna llamada externa. `degraded` se conserva en la API y es siempre `false`.
- **Vídeo al minuto (SPEC008)**: el servidor añade `start_seconds` y `url_at` (`watch?v=…&t=…s`). La web solo enseña el fragmento del chunk, **nunca la transcripción completa** (D4).
- **Filtros y orden (SPEC015)**, lógica pura en `src/lib/search.ts`: `parseSearchFilters` valida `orden`, `fuente`, `desde`, `estado`, `repo` y `canal`; un valor inválido **nunca** da 400 ni 500, se ignora y va a `warnings`. `orden=fecha` reordena **los mismos candidatos** por `published_at`.
- **Agrupación** (`src/lib/search-groups.ts`): una tarjeta por fuente; un vídeo y su transcripción van juntos (SPEC009 / D4) y las releases de un repo en una tarjeta, con las anteriores en `older_releases`. El README es su propia tarjeta.
- **Contrato de `/api/search`**: solo se añaden campos. Validación y errores en `src/lib/search.ts` y `src/lib/search-response.ts`.
- `/buscar` es un formulario GET nativo con la URL como estado. Cada resultado cita la fuente con enlace y fechas, el rango de firmware ("estimado por IA" si es `llm`) y el badge de estado. **Nunca se genera texto** (SPEC009 / D5).
- Los ajustes de búsqueda se editan en `/admin/ajustes/busqueda`. El resumen de `video_transcripts` y el gasto del día están en `/admin/actividad`.

## 6. Cómo se prueba (sin llamadas reales)
- **pgTAP**: `20_search_sources.test.sql` (la búsqueda en uso), `10_transcripts.test.sql`, y `09_search.test.sql` y `12_search_filters.test.sql` para las funciones antiguas que se conservan.
- **pytest**:
  - `tests/test_ai_gemini.py` con respx y fixtures en `tests/fixtures/gemini/`;
  - `tests/test_chunking.py`, unitario;
  - `tests/test_index_db.py`, `tests/test_transcripts_db.py` y `tests/test_firmware_llm_db.py`, de BD, con `tests/index_fakes.py` (`FakeLLM` y `FakeTranscripts`).
- **vitest**: la validación, los avisos, la agrupación y el contrato.
- **A mano**: `/buscar` y `/api/search` no necesitan clave. `uv run python -m workers index` en `workers/` sí la necesita (llama a Gemini y gasta cuota). Para ver avisos concretos, inserta chunks de ejemplo sobre documentos reales y bórralos al acabar.
