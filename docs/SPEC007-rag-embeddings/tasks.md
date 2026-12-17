# Tasks — SPEC007 RAG y embeddings

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde. Entre paréntesis, el agente que la implementa; el orquestador revisa el diff y repite la verificación antes de marcarla. Ninguna tarea hace llamadas reales a Gemini en los tests (fixtures con respx en Python, mocks de `fetch` en vitest).

## Base de datos (`backend`)
- [x] **T1 — Esquema del índice.** Migración nueva (compatible hacia atrás):
  - `documents.chunked_hash` y `documents.llm_checked_hash`;
  - `chunks.embedding_model` y `chunks.fts` generada (`to_tsvector('simple', content)`), índice GIN sobre `fts` y HNSW (`vector_cosine_ops`) sobre `embedding`;
  - `embedding_index` (fila única: `model = 'gemini-embedding-001'`, `dimension = 768`);
  - `search_settings` (fila única) con los valores por defecto de D5 y D6, CHECK de pesos que suman 1 y de rangos válidos;
  - RLS: `anon` lee `search_settings` y `embedding_index`; el admin edita `search_settings` (policies `is_admin()`) con `admin_audit_trigger`.

  Tests pgTAP: lectura de `anon`, escritura solo del admin, auditoría y CHECK. *(RF3, RF5, CA8)*
- [x] **T2 — Función `search_chunks`.** `search_chunks(query_text, query_embedding, firmware, limit)`, `security invoker`, `grant execute` a `anon`:
  - filtro de firmware antes de puntuar (`is_valid_for_firmware` o NULL/NULL) y fallback a otro firmware con `firmware_match = false`;
  - excluye `deprecated` y vectores de otro modelo (`embedding_index.model`);
  - RRF de texto y vector con `w_text`, `w_vector` y `rrf_k`, por time-decay con suelo;
  - como mucho `max_chunks_per_doc` por documento;
  - con `query_embedding` NULL, solo texto.

  Tests pgTAP con datos sintéticos (vectores pequeños construidos a mano rellenando 768 dimensiones). Medir con `explain analyze` que tarda menos de 200 ms con el volumen local. *(RF4, CA5 parte SQL, CA6, CA7)*
- [x] **T3 — Rangos LLM fuera de las señales.** `create or replace view firmware_signals` (mismas columnas y orden) que ignora `firmware_source = 'llm'`. Test pgTAP. *(RF8, D8, CA11 parte SQL)*

## Workers (`backend`)
- [x] **T4 — Proveedores.** `workers/src/workers/ai/`: interfaz `EmbeddingProvider` (`embed_documents`, `embed_query`) y `LLMProvider` (salida estructurada), implementaciones Gemini por HTTP (`batchEmbedContents` con `outputDimensionality = 768` y `task_type`; Gemini Flash con esquema JSON), reintentos de 429/5xx, `GEMINI_API_KEY` redactada en logs. `.env.example` actualizado. Tests con respx y fixtures grabadas. *(RF3, CA4 parte cliente, CA14)*
- [x] **T5 — Troceado.** Módulo puro de chunking: README por encabezados de Markdown con partición por tamaño y solape, release como un chunk salvo que supere el tamaño, YouTube título + descripción; prefijo de contexto (título y sección); `strip_banned_urls` aplicado. Tests unitarios. *(RF1, CA3, CA12 parte workers)*
- [x] **T6 — Job `index`.** Comando `index` en la CLI:
  - fase de troceado: documentos no `deprecated` con `chunked_hash` distinto de `content_hash` (borra y recrea sus chunks en una transacción);
  - fase de embeddings: chunks sin vector o de otro modelo, por lotes, respetando `index_max_calls_per_run`; cada lote se guarda al terminar;
  - registro en `ingestion_runs`.

  Tests de BD: idempotencia, re-troceado solo del documento cambiado, reindexado al cambiar de modelo y fallo de un lote sin perder los anteriores. *(RF1, RF2, RF3, CA1, CA2, CA4, CA5)*
- [x] **T7 — Firmware con LLM.** Fase del job `index`: documentos de GitHub y YouTube NULL/NULL con `firmware_source` nulo, pista de firmware en el texto y `llm_checked_hash` distinto de `content_hash`; validación con `workers/firmware.py` y evidencia literal; guarda `firmware_source = 'llm'`; respeta `llm_firmware_max_calls_per_run`. Comprobar que `github-sync` deja ganar a la heurística si luego encuentra rango y nunca pisa `manual`. Tests con fixtures. *(RF8, CA11)*
- [x] **T8 — Workflow `index.yml`.** `workflow_run` tras `ingest-github` e `ingest-alerts` correctos, cron diario, `concurrency` de una ejecución, secretos `DATABASE_URL` y `GEMINI_API_KEY`; alta en `ingest-healthcheck.yml` si aplica. *(RF2, CA15 parte CI)*

## Web (`frontend`)
- [x] **T9 — Proveedor y cargador.** `src/lib/ai/embedding.ts` (interfaz y Gemini con `RETRIEVAL_QUERY`, solo servidor, caché por texto normalizado), `src/lib/search.ts` (validación de `q`, `fw` con `lib/firmware.ts` y `limit`; cálculo de avisos `stale`, `other_firmware` y `degraded`) y `get-search.ts` (RPC `search_chunks`, degradado si el proveedor falla). Tests vitest. La lista de dominios prohibidos no se duplica en TS: los fragmentos ya se limpian al trocear (T5, T6). *(RF6, CA9, CA12)*
- [x] **T10 — `/api/search`.** Route handler con el contrato de la spec: 400 con mensaje en errores de validación, 200 con `degraded: true` si el proveedor falla. Tests vitest. *(RF6, CA9)*
- [x] **T11 — Página `/buscar` y navegación.** Formulario GET nativo (consulta y selector de firmware), resultados con fuente enlazada, fechas, rango de firmware ("estimado por IA" si es `llm`) y badge de estado; avisos encima de los resultados; estado vacío sin inventar nada. Enlace "Buscar" en la cabecera y caja de búsqueda en la portada (D7). *(RF7, CA10)*
- [x] **T12 — Panel `/admin/busqueda`.** Validación en `src/lib/admin/validation.ts`, server action con el patrón de `actions.ts` y formulario como `/admin/ranking`; enlace en el menú lateral. *(RF5, CA8)*
- [x] **T13 — Pasada de diseño** (`ux-design`). Revisión con `scripts/browser.mjs` de `/buscar`, la caja de la portada y `/admin/busqueda`: usabilidad, accesibilidad y presupuesto de JS de SPEC012. *(CA13)*

## Cierre
- [x] **T14 — Skill `hybrid-rag`** (orquestador). `.claude/skills/hybrid-rag/` (troceado, proveedores, reindexado, `search_chunks`, decay, filtro de firmware y pruebas), precargada en `backend` y `frontend`; `AGENTS.md` actualizado. *(RF10, CA16)*
- [x] **T15 — Verificación local** (orquestador). En verde: pgTAP, ruff, pytest, lint, typecheck, vitest y build. Con `next build` + `next start` y la BD local con datos reales e `index` ejecutado con la clave real: comportamiento HTTP de `/api/search` y `/buscar`, latencia p95 < 1,5 s y avisos. *(CA9, CA10, RNF)*
- [x] **T16 — Despliegue en dos pasos** (orquestador y usuario):
  1. Migración, workers y workflow → CI → `migrate` (lo aprueba el usuario) → `index` en producción con chunks y embeddings.
  2. Web → Vercel → `/buscar` devuelve resultados citados con datos reales.

  Requiere `GEMINI_API_KEY` en GitHub y en Vercel antes del paso 1. *(CA15)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T6 |
| CA2 | T6 |
| CA3 | T5 |
| CA4 | T4, T6 |
| CA5 | T2, T6 |
| CA6 | T2 |
| CA7 | T2 |
| CA8 | T1, T12 |
| CA9 | T9, T10, T15 |
| CA10 | T11, T15 |
| CA11 | T3, T7 |
| CA12 | T5, T9 |
| CA13 | T13 |
| CA14 | T4 |
| CA15 | T8, T16 |
| CA16 | T14 |
