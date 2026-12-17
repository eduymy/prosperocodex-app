# SPEC007 — RAG y embeddings
Estado: approved   ·   Depende de: SPEC002, SPEC005 (y SPEC006 para el panel)

## Contexto
La BD ya guarda, con sus metadatos de vigencia, los documentos de la scene:

- `github-sync` (SPEC002) guarda el README y las releases de los repos seguidos en `public.documents`, con el rango de firmware que lee la heurística (`firmware_extract.py`, `firmware_source = 'heuristic'`). Al dejar de seguir un repo, sus documentos se borran del índice.
- `youtube-sync` (SPEC005) guarda los vídeos recientes de los canales curados (título y descripción).
- La tabla `public.chunks` existe desde SPEC001, con `embedding vector(768)` y triggers que heredan y propagan la vigencia del documento. **Está vacía**: nada trocea los documentos ni calcula embeddings.

Hoy solo se puede navegar por ranking, radar y alertas. No hay forma de preguntar "¿qué payload de kstuff funciona en 10.01?" y obtener las fuentes que lo dicen. Además, muchos documentos quedan con rango NULL/NULL porque la heurística es conservadora a propósito.

## Objetivo
Un **buscador de fuentes** que, para una consulta y opcionalmente un firmware, devuelva los fragmentos más relevantes de la base de conocimiento, ordenados por relevancia **y vigencia**, citando siempre fuente y fecha y avisando cuando lo mejor es antiguo o de otro firmware. Es la base de recuperación que reutilizarán SPEC008 (vídeos) y SPEC009 (chat).

## Decisiones tomadas
- **D1** — SPEC007 es la siguiente spec tras SPEC012.
- **D2** — La parte visible es un buscador de fuentes (`/buscar` y `/api/search`) con resultados citados. **Sin respuesta generada por un LLM**: eso es SPEC009.
- **D3** — Embeddings con **Gemini `gemini-embedding-001` a 768 dimensiones** (encaja con `chunks.embedding vector(768)` sin cambiar la columna), detrás de una interfaz en Python y en TS. Secreto nuevo `GEMINI_API_KEY` en `.env`, GitHub y Vercel.
- **D4** — **Extracción de firmware con LLM solo como respaldo**: cuando la heurística no da rango. Se guarda con `firmware_source = 'llm'` y nunca sobrescribe un rango `manual` ni `heuristic`.
- **D5** — Aviso de antigüedad: `stale_warning_days = 180`.
- **D6** — Time-decay: vida media de 180 días y suelo de 0,3 (una fuente de 6 meses pesa la mitad y ninguna baja del 30 %).
- **D7** — Navegación: enlace "Buscar" en la cabecera pública y una caja de búsqueda destacada en la portada que lleva a `/buscar`.
- **D8** — Rangos estimados por IA: se calculan para GitHub (README y releases) y YouTube con Gemini Flash-Lite (`gemini-flash-lite-latest`, configurable con `GEMINI_LLM_MODEL`: Flash tardaba 30 s o más por llamada); se muestran como "estimado por IA" y **solo alimentan la búsqueda**: no generan señales en `firmware_signals`.

## Alcance
**Dentro**
- Troceado (chunking) de los documentos de GitHub (README y releases) y de YouTube (título + descripción).
- Job de indexación en `workers/` (troceado + embeddings) con su workflow.
- Interfaz de proveedor de embeddings (Python y TS) con Gemini como implementación.
- Búsqueda híbrida en Postgres (texto completo + vector) con time-decay y filtro de firmware.
- `/api/search` y la página pública `/buscar`.
- Configuración de la búsqueda en la BD, editable en el panel.
- Extracción de firmware con LLM de respaldo.
- Skill `hybrid-rag` para los agentes.

**Fuera**
- Respuesta redactada por un LLM, conversación e historial: **SPEC009**.
- Transcripciones y segmentos con timestamp de los vídeos: **SPEC008** (el troceado se diseña para admitirlos).
- Extracción de firmware por chunk (los chunks heredan el rango del documento).
- Reranking con un modelo aparte (cross-encoder).
- Otras fuentes nuevas.

## Requisitos funcionales

**RF1 — Troceado.**
- README: por secciones de Markdown (encabezados), con las secciones largas partidas por tamaño y solape. Releases: un chunk por release salvo que supere el tamaño. YouTube: título + descripción, un chunk.
- Cada chunk lleva como prefijo de contexto el título del documento (repo o vídeo) y, si aplica, el encabezado de la sección, para que el fragmento se entienda solo.
- Tamaño máximo y solape (en tokens aproximados) en `search_settings` (RF5).
- **Idempotente**: el documento guarda la clave del troceado (`documents.chunked_hash` = `content_hash:tamaño:solape`). Solo se re-trocea si cambia el contenido o el tamaño o el solape configurados en el panel; al re-trocear se borran sus chunks y se crean los nuevos. Los chunks heredan la vigencia del documento (trigger existente).
- Los documentos `deprecated` no se trocean y sus chunks se conservan con el estado propagado (la búsqueda los excluye, RF4).

**RF2 — Job `index`.**
- Comando de la CLI `index` con dos fases: troceado de lo pendiente y embeddings de los chunks sin vector, por lotes (`batchEmbedContents`), con `task_type = RETRIEVAL_DOCUMENT`.
- Sigue los patrones de `ingestion-connectors`: reintentos con backoff (en un 429, la espera que indica Google), lotes limitados en tokens y a ritmo del límite de tokens por minuto del plan gratuito (la fase se detiene en el primer lote sin cuota y la siguiente ejecución continúa), tope de llamadas por ejecución configurable, fallos parciales sin perder lo ya guardado, y registro en `ingestion_runs` (troceados, embebidos, fallidos).
- Workflow `index.yml`: tras cada ejecución correcta de `ingest-github` e `ingest-alerts` (`workflow_run`) y una vez al día como red de seguridad, con concurrencia de una sola ejecución.
- El texto que se envía al proveedor pasa por `redact` y `strip_banned_urls` (regla 5).

**RF3 — Proveedor intercambiable.**
- Interfaz `EmbeddingProvider` en Python (`workers/`) y en TS (`apps/web`), con `embed_documents` / `embedQuery`, y la implementación Gemini (HTTP directo, sin SDK si no hace falta).
- Tabla `embedding_index` (fila única): `model`, `dimension` y `updated_at`. Cada chunk guarda `embedding_model`.
- Si el modelo configurado no coincide con el de un chunk, ese chunk cuenta como "sin vector" y el job lo vuelve a embeber (reindexado). La búsqueda solo usa vectores del modelo vigente.

**RF4 — Búsqueda híbrida (función SQL).**
- Función `public.search_chunks(query_text, query_embedding, firmware, limit)` ejecutable por `anon` (`security invoker`, respeta RLS).
- Dos rankings: texto completo (`tsvector` generado en `chunks`, configuración `simple` para no depender del idioma, índice GIN) y similitud de coseno (índice HNSW sobre `embedding`).
- Fusión por **RRF** con pesos `w_text` y `w_vector`, multiplicada por el **time-decay** `0.5^(días desde published_at / vida_media)` con un suelo (`decay_floor`) para que lo antiguo no desaparezca del todo.
- **Filtro de firmware antes de puntuar**: con firmware indicado, solo entran chunks cuyo rango lo contiene (`is_valid_for_firmware`) o que no dependen del firmware (NULL/NULL). Si no queda ninguno, la función devuelve los mejores de otros firmwares marcados con `firmware_match = false`.
- Excluye `status = 'deprecated'`; los `warning` entran y se marcan.
- Agrupa por documento: como mucho `max_chunks_per_doc` fragmentos del mismo documento.
- Devuelve por resultado: fragmento, título, `source_url`, `source_kind`, `published_at`, `last_verified_at`, rango de firmware, `firmware_source`, `status`, `firmware_match` y la puntuación con sus componentes.
- Si `query_embedding` es NULL (proveedor caído o sin cuota), funciona solo con texto completo.

**RF5 — Configuración en la BD.**
- Tabla `search_settings` (fila única, como `score_settings`), con valores por defecto `stale_warning_days = 180`, `decay_half_life_days = 180` y `decay_floor = 0.3` (D5, D6): `w_text`, `w_vector` (suman 1), `rrf_k`, `decay_half_life_days`, `decay_floor`, `stale_warning_days`, `max_chunks_per_doc`, `chunk_max_tokens`, `chunk_overlap_tokens`, `index_max_calls_per_run`, `llm_firmware_max_calls_per_run`.
- Lectura para `anon`; escritura para el admin con RLS y auditoría (`admin_audit_trigger`).
- Sección "Búsqueda" en el panel (`/admin/busqueda`) con los mismos patrones de formulario que `/admin/ranking`.

**RF6 — API `/api/search`.**
- `GET /api/search?q=…&fw=…&limit=…`. Valida la consulta (longitud mínima y máxima), el firmware (con `lib/firmware.ts`) y el límite. Errores de validación → 400 con mensaje.
- Calcula el embedding de la consulta (`task_type = RETRIEVAL_QUERY`) con caché por texto normalizado, llama a `search_chunks` y responde con los resultados y los avisos (RF7). Si el proveedor falla, responde con la búsqueda de texto y `degraded: true`.
- La clave de Gemini solo se usa en el servidor.

**RF7 — Página `/buscar`.**
- Formulario GET nativo (consulta + selector de firmware), con la URL como estado (`/buscar?q=…&fw=…`), para que se pueda compartir.
- Cada resultado muestra: fragmento (con la consulta resaltada si es posible), título, enlace a la fuente, fecha de publicación y de última verificación, rango de firmware (y "estimado por IA" cuando `firmware_source = 'llm'`) y badge de estado.
- **Avisos** (regla 2): si la mejor fuente supera `stale_warning_days`, o si los resultados son de otro firmware (`firmware_match = false`), un aviso visible encima de los resultados. Si la búsqueda está degradada, también se indica.
- Sin resultados: mensaje claro y sugerencias (quitar el firmware, otras palabras). Nunca se inventa contenido.
- Accesible desde un enlace "Buscar" en la cabecera pública y desde una caja de búsqueda destacada en la portada (formulario GET a `/buscar`) (D7).

**RF8 — Firmware con LLM de respaldo.**
- En el job `index`, para documentos de GitHub y YouTube (D8) con rango NULL/NULL y `firmware_source` nulo, y cuyo texto contiene alguna pista de firmware: se pide al LLM una salida estructurada `{firmware_min, firmware_max, evidence}`.
- La respuesta se valida con `workers/firmware.py` (dos decimales, rango plausible, `min ≤ max`) y se exige que `evidence` aparezca literalmente en el texto; si no, se descarta.
- Se guarda con `firmware_source = 'llm'` y se recuerda el hash consultado (`documents.llm_checked_hash`) para no volver a preguntar si el texto no cambia. Respeta `llm_firmware_max_calls_per_run`.
- Nunca sobrescribe `manual` ni `heuristic`. Si después la heurística encuentra rango, gana la heurística.
- El modelo (Gemini Flash-Lite, D8) va detrás de una interfaz `LLMProvider` (Python), como los embeddings.
- Los rangos `llm` no generan señales: la vista `firmware_signals` ignora `firmware_source = 'llm'` (D8).

**RF9 — Reglas de dominio.** Solo PS5 y contenido legal: el índice solo contiene documentos que ya pasaron los filtros de las ingestas, y los fragmentos que se muestran no contienen URLs de dominios prohibidos.

**RF10 — Skill `hybrid-rag`.** En `.claude/skills/hybrid-rag/`: troceado, proveedor, reindexado, función de búsqueda, decay, filtro de firmware y cómo probarlo. Se precarga en `backend` y `frontend`.

## Requisitos no funcionales
- **Coste 0 €**: dentro del plan gratuito de Gemini; los topes por ejecución evitan pasarse de cuota.
- **Latencia**: `/api/search` responde en menos de 1,5 s (p95 local con la BD local y el proveedor real) y la función SQL en menos de 200 ms con el volumen actual.
- **Presupuesto de JS** de `/buscar` según SPEC012 (medido como en SPEC012); la página funciona con formularios nativos.
- **Sin llamadas reales en CI**: el proveedor se prueba con fixtures grabadas (respx en Python, mocks de `fetch` en vitest).
- Migraciones compatibles hacia atrás (solo se añaden columnas, tablas, índices y funciones).

## Modelo de datos / contratos
Migración nueva (sin editar las aplicadas):
- `documents`: `chunked_hash text`, `llm_checked_hash text`.
- `chunks`: `embedding_model text`, `fts tsvector` generada (`to_tsvector('simple', content)`), índice GIN sobre `fts` e índice HNSW (`vector_cosine_ops`) sobre `embedding`.
- `embedding_index` (fila única) y `search_settings` (fila única) con RLS, auditoría y valores por defecto.
- Función `search_chunks(...)` (contrato en RF4) con `grant execute` a `anon`.

Contrato de `/api/search` (200):
```json
{
  "query": "kstuff 10.01",
  "firmware": "10.01",
  "degraded": false,
  "warnings": [{"kind": "stale" | "other_firmware" | "degraded", "message": "…"}],
  "results": [{
    "title": "…", "snippet": "…", "source_url": "https://…", "source_kind": "github",
    "published_at": "…", "last_verified_at": "…",
    "firmware_min": "4.03", "firmware_max": "10.01", "firmware_source": "heuristic",
    "status": "active", "firmware_match": true, "score": 0.0
  }]
}
```

## Criterios de aceptación
- **CA1** — Tras `index` sobre la BD local, cada documento no `deprecated` con contenido tiene chunks, con la vigencia heredada; volver a ejecutarlo sin cambios no crea, borra ni embebe nada (pytest de BD).
- **CA2** — Si cambia el contenido de un documento, solo se re-trocea y re-embebe ese documento (pytest de BD).
- **CA3** — El troceado respeta secciones, tamaño y solape configurados, y antepone el contexto del documento (pytest unitario).
- **CA4** — El job registra su ejecución en `ingestion_runs`, reintenta los 429/5xx y respeta `index_max_calls_per_run`; un fallo de lote no pierde los lotes anteriores (pytest con respx y fixtures).
- **CA5** — Cambiar `embedding_index.model` hace que la siguiente ejecución reindexe todos los chunks y que la búsqueda ignore los vectores del modelo anterior (pytest de BD + pgTAP).
- **CA6** — `search_chunks`: filtro de firmware antes de puntuar, NULL/NULL incluido, `deprecated` excluido, límite por documento, decay aplicado y fallback a otro firmware con `firmware_match = false` (pgTAP con datos sintéticos).
- **CA7** — `search_chunks` con `query_embedding` NULL devuelve resultados por texto (pgTAP).
- **CA8** — `search_settings`: `anon` solo lee, el admin edita desde `/admin/busqueda`, los cambios quedan en `admin_audit` y los CHECK impiden pesos que no sumen 1 (pgTAP + prueba manual).
- **CA9** — `/api/search` valida parámetros (400), responde con el contrato y, con el proveedor caído, responde 200 con `degraded: true` (vitest + `next build`/`next start`).
- **CA10** — La cabecera enlaza a `/buscar` y la caja de la portada lleva a `/buscar?q=…`; `/buscar` muestra fuente con enlace, fechas, rango de firmware y badge en cada resultado; los avisos de antigüedad, otro firmware y búsqueda degradada aparecen cuando toca; sin resultados no inventa nada (script de navegador sobre `next start` con datos reales locales).
- **CA11** — La extracción con LLM solo actúa sobre NULL/NULL sin `firmware_source` (GitHub y YouTube), no genera señales en `firmware_signals`, descarta respuestas sin evidencia literal o fuera de rango, guarda `firmware_source = 'llm'`, no repite consultas con el mismo hash y nunca pisa `manual`/`heuristic` (pytest con fixtures).
- **CA12** — Ningún fragmento devuelto contiene un dominio prohibido (pytest + pgTAP o vitest).
- **CA13** — `/buscar` cumple el presupuesto de JS de SPEC012 y la pasada de accesibilidad de `ux-design`.
- **CA14** — `.env.example` documenta `GEMINI_API_KEY`; la clave no aparece en logs (redact) ni en el cliente.
- **CA15** — Producción: migración aplicada (job `migrate`), `index` ejecutado con chunks y embeddings, y `/buscar` en Vercel devolviendo resultados citados con datos reales.
- **CA16** — Skill `hybrid-rag` creada y precargada en los agentes; `AGENTS.md` actualizado.

## Preguntas abiertas
Resueltas: el umbral de antigüedad (D5), el decay (D6), la navegación (D7), y el modelo, las señales y el alcance del LLM (D8). No quedan preguntas abiertas.
