# Tasks — SPEC008 YouTube en la búsqueda

Orden recomendado: de arriba abajo. Cada tarea termina con sus tests en verde. Entre paréntesis va el agente que la implementa; el orquestador revisa el diff y repite la verificación antes de marcarla. Ningún test hace llamadas reales a Gemini ni a YouTube: se usan fixtures con respx en Python y mocks de `fetch` en vitest. Las fixtures de transcripción se graban a partir de las respuestas de la prueba de concepto, que dan `start`/`end` en `"MM:SS"`.

## Base de datos (`backend`)
- [x] **T1 — Valor nuevo del enum.** Migración propia: `alter type public.source_kind add value if not exists 'youtube_transcript'`. Va sola porque el valor no se puede usar en la misma transacción. *(RF3, RNF)*
- [x] **T2 — Esquema de transcripciones.** Migración nueva, compatible hacia atrás:
  - `chunks.start_seconds int` (nullable, `>= 0`);
  - en `search_settings`:
    - `transcripts_enabled` (true);
    - `transcript_max_minutes_per_day` (120);
    - `transcript_max_embeddings_per_day` (400);
    - `transcript_max_video_minutes` (90);
    - `transcript_max_attempts` (3).

    Con CHECK, `grant update` al admin y la auditoría que ya existe;
  - tabla `video_transcripts` (RF5): solo la escriben los workers y la lee el admin;
  - tabla `ai_daily_usage` (`day date`, `kind text`, `amount int`, PK `(day, kind)`): solo la escriben los workers y la lee el admin;
  - triggers:
    - el documento `youtube_transcript` hereda el `status` y el rango de firmware (con `firmware_source`) del vídeo cuando cambian;
    - `youtube_channels_cleanup` también borra las transcripciones del canal;
    - pasar un canal a `enabled = false` borra sus transcripciones.

  Tests pgTAP: RLS, CHECK, auditoría, herencia de estado y firmware, y el borrado al borrar o desactivar un canal. *(RF3, RF5, D9, CA4, CA9, CA13)*
- [x] **T3 — `search_chunks` con `start_seconds`.** Drop y create con la misma firma y la misma salida, más `start_seconds`. Con `transcripts_enabled = false`, excluye `youtube_transcript`. Los grants se mantienen. Tests pgTAP: el contrato anterior intacto (los de `09_search`), `start_seconds` en la salida y la exclusión con el interruptor apagado. *(RF4, CA7, CA13)*

## Workers (`backend`)
- [x] **T4 — Duración en `youtube-sync`.** `videos?part=snippet,contentDetails` (sin unidades extra), conversión de ISO 8601 a segundos y `raw.durationSeconds` en el documento del vídeo. También se marcan los directos en curso o programados (`liveBroadcastContent`). Tests con respx. *(RF1, CA1)*
- [x] **T5 — Proveedor de transcripción.** En `workers/src/workers/ai/`, interfaz `TranscriptProvider` e implementación Gemini:
  - `generateContent` con `file_data.file_uri`, `mediaResolution` baja y `responseSchema` con `start`/`end` en `"MM:SS"`;
  - si la descripción trae capítulos, se pasan como cortes;
  - modelo `GEMINI_TRANSCRIPT_MODEL`, por defecto `gemini-flash-lite-latest` (D5);
  - reintentos de 429/5xx como en `_GeminiHttp`;
  - devuelve los tokens usados (`usageMetadata`).

  Validación pura (D6, D8): conversión de `MM:SS`/`H:MM:SS` a segundos, orden, sin solapes, dentro de la duración, texto no vacío y cobertura ≥ 90 % con ≥ 40 palabras por minuto. Los enteros se rechazan.

  `.env.example` actualizado. Tests con respx y fixtures, incluida una respuesta con enteros MMSS que debe rechazarse. *(RF2, D5, D6, D8, CA3)*
- [x] **T6 — Troceado de transcripción.** Función pura en `index/chunking.py`:
  - agrupa segmentos consecutivos hasta `chunk_max_tokens` sin cruzar capítulos;
  - `start_seconds` del primer segmento;
  - prefijo con el título del vídeo y el capítulo;
  - `strip_banned_urls` aplicado.

  La fase de troceado de `index` usa esta función para `youtube_transcript` y guarda `start_seconds`. Tests unitarios. *(RF3, CA5, CA10)*
- [x] **T7 — Fase de transcripción en `index`.** Antes del troceado y solo si `transcripts_enabled`:
  - candidatos según RF2;
  - salta, con estado `skipped` y el motivo, los vídeos demasiado largos y los directos;
  - comprueba el tope diario de minutos, con el día del Pacífico;
  - ritmo por tokens (D7);
  - en un 429 para sin marcar el vídeo como fallido;
  - `failed` con el motivo y `attempts` hasta `transcript_max_attempts`;
  - crea o actualiza el documento `youtube_transcript` (vigencia de RF3, `raw.channelId`), con `redact` y `strip_banned_urls`;
  - suma los minutos a `ai_daily_usage`;
  - idempotente por `source_hash`.

  Los contadores van a la línea de log `index:` (`tr_pending`, `tr_done`, `tr_skipped`, `tr_failed`, `tr_minutes`). Tests de BD con `FakeTranscripts`. *(RF2, RF3, RF5, CA2, CA3, CA4, CA13)*
- [x] **T8 — Tope de embeddings y firmware.**
  - La fase de embeddings no embebe más chunks de `youtube_transcript` al día que `transcript_max_embeddings_per_day` (contados en `ai_daily_usage`). Los demás chunks se embeben antes y sin ese tope.
  - La fase de firmware con LLM también considera `youtube_transcript` cuando el vídeo no tiene rango.

  Tests de BD. *(RF3, CA6)*
- [x] **T9 — Workflow y healthcheck.** Revisar el `timeout-minutes` de `index.yml` con el ritmo de D7 (2 h de vídeo al día repartidas entre ejecuciones) y `GEMINI_TRANSCRIPT_MODEL` opcional. Sin secretos nuevos. *(RF2, CA11 parte CI)*

## Web (`frontend`)
- [x] **T10 — Contrato de búsqueda.** `get-search.ts` y `/api/search` añaden `start_seconds` y `url_at` (`watch?v=…&t=…s`, construido en el servidor a partir de `source_url`); el resto del contrato no cambia. La web nunca lee la transcripción completa. Tests vitest. *(RF4, CA8, CA10)*
- [x] **T11 — Resultado de vídeo en `/buscar`.** Los resultados `youtube_transcript` muestran "Vídeo · mm:ss" con el enlace al minuto, fechas, rango y badge, y se distinguen del chunk del vídeo. Va sobre el diseño de SPEC013 (iconos y acento por fuente, miniatura, agrupación por documento) y no añade JS a `/buscar` (150,8 KB). *(RF6, CA8)*
- [x] **T12 — Panel.** En `/admin/busqueda`, el interruptor `transcripts_enabled` y los cuatro topes (validación en `validation.ts` y la server action actual). Resumen de `video_transcripts` (hechas, pendientes, saltadas y fallidas, con el motivo) y gasto del día de `ai_daily_usage`, en `/admin/busqueda` o `/admin/ingestas`. *(RF5, RF6, CA9)*
- [x] **T13 — Pasada de diseño** (`ux-design`). Revisión con `scripts/browser.mjs` del resultado de vídeo en `/buscar` y de los añadidos del panel: usabilidad, accesibilidad y presupuesto de JS de SPEC012. *(CA8, CA9)*

## Cierre
- [x] **T14 — Skills** (orquestador). `hybrid-rag` (tipo `youtube_transcript`, troceado por segmento, `start_seconds`, topes e interruptor) e `ingestion-connectors` (`TranscriptProvider`, `"MM:SS"`, gasto diario en `ai_daily_usage`). *(RF8, CA12)*
- [x] **T15 — Verificación local** (orquestador). En verde: pgTAP, ruff, pytest, lint, typecheck, vitest y build.
  - Con la BD local y la clave real: `index` transcribe 2–3 vídeos cortos dentro de los topes.
  - `/buscar` con `next build` + `next start` enlaza al minuto correcto.
  - Con el interruptor apagado no salen transcripciones. *(CA8, CA10, CA13, RNF)*
- [x] **T16 — Despliegue en dos pasos** (orquestador y usuario):
  1. Migraciones, workers y workflow → CI → `migrate` (lo aprueba el usuario) → `index` en producción. Las transcripciones de la ventana (~187 min) se completan en unos 2 días dentro de los topes, sin dejar `/buscar` degradado.
  2. Web → Vercel → `/buscar` muestra un resultado de vídeo que enlaza al minuto correcto. *(CA11)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T4 |
| CA2 | T7 |
| CA3 | T5, T7 |
| CA4 | T2, T7 |
| CA5 | T6 |
| CA6 | T8 |
| CA7 | T3 |
| CA8 | T10, T11, T13, T15 |
| CA9 | T2, T12, T13 |
| CA10 | T6, T10 |
| CA11 | T9, T16 |
| CA12 | T14 |
| CA13 | T2, T3, T7, T15 |

- Desplegada el 18-12-2026: d7bacaa (migraciones y workers, `migrate` aprobado) y 170b6de (web). En producción, `/api/search?q=jailbreak` devuelve 11 fragmentos de transcripción con `start_seconds` y `url_at` (`&t=318s`…), y `/buscar` muestra "Vídeo · 5:18" enlazado al minuto. Los minutos de vídeo que faltan se transcriben en los días siguientes dentro de los topes.
