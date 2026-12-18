# SPEC008 — YouTube en la búsqueda
Estado: approved   ·   Depende de: SPEC005, SPEC007

## Contexto
`youtube-sync` (SPEC005) guarda los vídeos recientes de los canales curados en `public.documents`, solo con el título y la descripción. Sin transcripciones (D5 de SPEC005): la API oficial solo da los subtítulos al dueño del canal, y las vías no oficiales van contra los términos de YouTube y están bloqueadas desde las IPs de Actions. El índice de SPEC007 trocea cada vídeo en un solo chunk (título + descripción). Por eso la búsqueda no encuentra lo que se **dice** en el vídeo y no puede llevar al minuto en que se dice.

Volumen y cuota medidos el 18-12-2026:
- YouTube: 3 canales y 31 vídeos en la ventana de `first_run_days` (14 días), unos 22 de PS5, que salen a ~1,5 vídeos nuevos al día.
- Un día normal del job `index` gasta ~10–20 embeddings y ~5–10 llamadas a Flash-Lite. El plan gratuito da unas 1000 peticiones diarias de embeddings, que se reinician a medianoche del Pacífico.
- Esa misma cuota de embeddings la gasta `/buscar`: un `embed_query` por consulta distinta, con caché de un día. Si el job la agota, la búsqueda pasa a modo degradado (solo texto) durante el resto del día.
- La API de Gemini acepta la URL de un vídeo **público** de YouTube como entrada (*video understanding*, en Preview). En el plan gratuito, como mucho 8 h de vídeo al día.
- Los 25 vídeos que ya están en el índice suman 187 min, con una media de ~7,5 min. Muchos son shorts de 1 min, y ninguno pasa de 20 min. Con los topes de D3, el arranque se completa en 2 días.

Prueba de concepto (18-12-2026; script `poc008/poc.py` en el scratchpad, con 2 vídeos de 7:48 y 8:21 con capítulos):

| Medida | Flash-Lite (`gemini-flash-lite-latest`) | Flash (`gemini-flash-latest`) |
|---|---|---|
| Latencia | 6–12 s | 202 s (y algún 503 por demanda) |
| Tokens de entrada (resolución baja) | ~91 por segundo de vídeo (8 min ≈ 45 000) | igual |
| Tokens de salida | ~2000 por vídeo | igual |
| Cobertura (último `end` / duración) | 0,96–1,00 | 1,00 |
| Palabras | ~1200 por cada 8 min (~140–160 por min) | igual |

- Con timestamps en **segundos enteros**, Flash-Lite escribe `MMSS` (820 en lugar de 500 s). Con cadenas **`"MM:SS"`**, los cortes son correctos.
- Los dos modelos coinciden en los cortes con unos 5 s de diferencia, y el tema de cada capítulo de la descripción cae dentro del segmento que lo contiene. Por ejemplo, el capítulo "Update Payload Manager" (02:49) cae en el segmento 02:27–03:07.
- La precisión es la del segmento (30–60 s), no la de la frase. El enlace lleva al **inicio** del segmento, es decir, poco antes de lo que se cita.
- Un vídeo de 8 min da ~1600 tokens de texto, unos 4–5 chunks con `chunk_max_tokens = 400`. El arranque completo serían ~110 chunks, mucho menos de lo que se estimó al principio.

## Objetivo
Que `/buscar` encuentre lo que se dice en los vídeos de los canales curados y lleve **al minuto exacto**, con las mismas garantías de SPEC007: fuente y fecha citadas, vigencia, filtro de firmware, contenido legal y coste 0 €.

## Decisiones tomadas
- **D1 — Fuente de la transcripción.** Gemini con la URL del vídeo público (API oficial) devuelve la transcripción en segmentos con timestamp, en salida estructurada. Si la descripción trae capítulos (`0:00 Título`), se usan como cortes de los segmentos. Descartadas: la Data API (solo da los subtítulos al dueño) y las librerías no oficiales como youtube-transcript-api (términos de YouTube y bloqueo en Actions).
- **D2 — Qué vídeos.** Solo los vídeos de PS5 que ya están en `documents` (`source_kind = 'youtube'`, no `deprecated`) y los que entren a partir de ahora. Nada de backfill de vídeos antiguos.
- **D3 — Cuota.** Topes diarios configurables en `search_settings` y editables en `/admin/busqueda`:
  - `transcript_max_minutes_per_day`, 120 por defecto;
  - `transcript_max_embeddings_per_day`, 400 por defecto;
  - `transcript_max_video_minutes`, 90 por defecto: los vídeos más largos se saltan y quedan marcados como `skipped`.
  Los topes dejan margen para `/buscar` y para los documentos nuevos del día.
- **D4 — Contenido.** Se guardan los segmentos literales, que se usan para buscar. `/buscar` muestra solo un fragmento y el enlace al minuto (`https://www.youtube.com/watch?v=…&t=…s`). Nunca se publica la transcripción completa.

De la prueba de concepto (confirmadas al aprobar la spec el 18-12-2026):
- **D5 — Modelo.** Flash-Lite, a través del `GEMINI_LLM_MODEL` actual o de un `GEMINI_TRANSCRIPT_MODEL` propio, con el mismo valor por defecto. Da la misma calidad que Flash y es 20 veces más rápido (resuelve P1).
- **D6 — Timestamps.** Segmentos de 30–60 s con `start` y `end` como cadenas `"MM:SS"` (o `"H:MM:SS"`), que el worker convierte a segundos. El enlace apunta al inicio del segmento (resuelve P2).
- **D7 — Ritmo.** ~91 tokens por segundo de vídeo con resolución baja. Se procesa un vídeo cada vez, con una pausa entre vídeos proporcional a sus tokens, como en los embeddings (resuelve P3).
- **D8 — Cobertura mínima.** El último `end` debe llegar al 90 % de la duración, y debe haber al menos 40 palabras por minuto de vídeo. Por debajo, `failed` con el motivo `low_coverage`. Los vídeos sin voz, que la cumplen poco, se reintentan hasta `transcript_max_attempts` y después se quedan en `failed` (resuelve P4).

- **D9 — Marco legal (P5).** Se acepta con salvaguardas. Revisado el 18-12-2026:
  - los términos adicionales de la API de Gemini (en vigor desde el 23-03-2026) no tratan las URLs de YouTube ni impiden guardar lo que genera el modelo; Google no reclama su propiedad y el desarrollador responde de su uso;
  - la entrada por URL está en Preview;
  - en el plan gratuito, Google puede usar entradas y salidas, y aquí solo se envían URLs públicas.

  Salvaguardas:
  - D4: solo fragmentos y el enlace al minuto, con el canal citado;
  - un interruptor `transcripts_enabled` en `search_settings`, editable en el panel; apagado, no se transcribe nada y los chunks de transcripción salen de la búsqueda;
  - las transcripciones se borran del índice cuando se borra o desactiva su canal y cuando el vídeo desaparece;
  - si cambian los términos o termina la Preview, se apaga el interruptor y se revisa esta decisión.

## Alcance
**Dentro**
- Duración de los vídeos en `youtube-sync` (`videos?part=snippet,contentDetails`, sin coste extra de unidades).
- Fase o job de transcripción con Gemini detrás de una interfaz (`TranscriptProvider`), con los topes diarios y de forma idempotente.
- Un documento de tipo transcripción por vídeo, con su troceado por segmento y `start_seconds` en cada chunk.
- `search_chunks` devuelve `start_seconds`, y `/api/search` y `/buscar` lo usan para el enlace y la marca "mm:ss".
- Topes en `search_settings` y en el panel, y estado de las transcripciones visible en el panel (cuántas hechas, pendientes, saltadas o fallidas).
- Actualización de las skills `hybrid-rag` e `ingestion-connectors`.

**Fuera**
- Respuesta generada y vídeos relacionados en columna: **SPEC009**.
- Backfill de vídeos anteriores a la ventana de ingesta (D2).
- Canales nuevos o cambios en la curación de canales (ya está en el panel, SPEC006).
- Traducción de las transcripciones. Se guardan en el idioma del vídeo; la búsqueda vectorial es multilingüe.
- Descargar audio o vídeo, y cualquier vía no oficial (D1).

## Requisitos funcionales

**RF1 — Duración del vídeo.** `youtube-sync` pide también `contentDetails` y guarda la duración en segundos (ISO 8601 → segundos) en `raw.durationSeconds` del documento del vídeo. No gasta unidades extra de la Data API.

**RF2 — Transcripción.**
- Candidatos: documentos `youtube` no `deprecated`, con duración conocida, sin transcripción hecha o con una transcripción de otro `content_hash` de la fuente (por ejemplo, si cambian los capítulos de la descripción).
- Se omiten, con estado `skipped` y el motivo:
  - los que superan `transcript_max_video_minutes`;
  - los directos en curso o programados.
- Petición a Gemini con `file_data.file_uri` = URL del vídeo, resolución de medios baja y salida estructurada `{segments: [{start, end, text}], language}`, con `start` y `end` en `"MM:SS"` (D6). Los enteros se descartan. Si hay capítulos en la descripción, se pasan en el prompt como cortes preferidos.
- Validación:
  - los segmentos van ordenados, no se solapan y caen dentro de la duración;
  - el texto no está vacío;
  - la respuesta debe tener texto que cubra una parte razonable del vídeo (umbral en la PoC).
  Si no se cumple, se descarta, queda en `failed` con el motivo y se reintenta otro día (como mucho `transcript_max_attempts` veces).
- Topes:
  - antes de cada vídeo se comprueba que su duración cabe en lo que queda de `transcript_max_minutes_per_day`; si no, la fase para y sigue al día siguiente;
  - el gasto diario se cuenta en la BD (RF5), en días del Pacífico, como la cuota de Google;
  - en un 429 la fase se detiene sin marcar el vídeo como fallido.
- El texto pasa por `strip_banned_urls` y `redact` antes de guardarse (regla 5).

**RF3 — Documento y troceado.**
- Por cada vídeo transcrito, un documento con `source_kind = 'youtube_transcript'` (valor nuevo del enum), `external_id` = id del vídeo, `source_url` = URL del vídeo y `published_at`, `author` y `status` del vídeo. Las vistas y consultas de alertas y de `youtube-sync`, que filtran por `'youtube'`, no lo ven.
- Vigencia (regla 1):
  - `last_verified_at` = fecha de la transcripción;
  - el rango de firmware se hereda del documento del vídeo (`heuristic`, `llm` o `manual`) y se mantiene sincronizado con él; si el vídeo no tiene rango, la fase de firmware con LLM de SPEC007 (RF8) también evalúa la transcripción;
  - si el vídeo pasa a `deprecated` (borrado o privado), la transcripción también;
  - borrar un canal (trigger `youtube_channels_cleanup`) o desactivarlo (`enabled = false`) borra sus transcripciones y sus chunks (D9). `raw.channelId` también se guarda en la transcripción.
- Troceado propio (skill `hybrid-rag`: tipo nuevo con su troceado):
  - se agrupan segmentos consecutivos hasta `chunk_max_tokens`, sin cruzar un capítulo;
  - cada chunk guarda `start_seconds` (el del primer segmento);
  - prefijo de contexto: título del vídeo y, si hay, nombre del capítulo.
  - El chunk del vídeo de SPEC007 (título + descripción) no cambia.
- Los chunks de transcripción entran en la fase de embeddings, pero solo hasta `transcript_max_embeddings_per_day`. Los demás documentos no se ven afectados por ese tope.

**RF4 — Búsqueda.**
- `search_chunks` añade `start_seconds int` a la salida (drop + create con la misma firma) y se trata igual que cualquier otro chunk.
- `max_chunks_per_doc` también se aplica a la transcripción.
- `/api/search` añade `start_seconds` y `url_at` (el enlace con `&t=`) a cada resultado. El contrato existente no cambia: solo se añaden campos.

**RF5 — Configuración y gasto en la BD.**
- `search_settings` suma `transcripts_enabled` (`true` por defecto, D9), `transcript_max_minutes_per_day`, `transcript_max_embeddings_per_day`, `transcript_max_video_minutes` y `transcript_max_attempts`, con CHECK, auditoría y edición en `/admin/busqueda`. Con `transcripts_enabled = false`, la fase no se ejecuta y `search_chunks` excluye `youtube_transcript`.
- Tabla `video_transcripts` (solo la escriben los workers; el admin la lee):
  - `video_id`, `document_id`, `status` (`pending | done | skipped | failed`) y `reason`;
  - `duration_seconds`, `model`, `language`, `segments`, `attempts`, `source_hash` y `transcribed_at`.
- Tabla `ai_daily_usage` (`day`, `kind`, `amount`) con el gasto diario de vídeo (minutos) y de embeddings de transcripción.

**RF6 — Web.**
- En `/buscar`, un resultado de transcripción:
  - se distingue del vídeo (por ejemplo, "Vídeo · 12:34");
  - enlaza al minuto;
  - lleva fechas, rango de firmware y badge, como el resto.
- En el panel (`/admin/busqueda` o `/admin/ingestas`): los topes (RF5) y un resumen de `video_transcripts` (hechas, pendientes, saltadas y fallidas, con el motivo).
- Presupuesto de JS: `/buscar` no añade JS sobre lo que dejó SPEC013 (150,8 KB de primera carga; techo de las públicas 177,6 KB, D8 de SPEC013). Actualizado el 18-12-2026: SPEC013 se implementó antes (su D5) y dejó en `/buscar` el movimiento y `AppImage`.

**RF7 — Reglas de dominio.** Solo PS5: solo se transcriben los vídeos que ya pasaron el filtro de `youtube-sync`. Contenido legal: solo vídeos públicos, sin descargar nada, sin URLs prohibidas en el texto y sin publicar la transcripción completa (D4). Toda cita lleva fuente y fecha.

**RF8 — Skills.** `hybrid-rag` (troceado por segmento, `start_seconds` y topes) e `ingestion-connectors` (proveedor de transcripción y gasto diario).

## Requisitos no funcionales
- **Coste 0 €**: dentro del plan gratuito de Gemini, con los topes de D3. El job no gasta la cuota de embeddings que necesita `/buscar`.
- **Sin llamadas reales en CI**: el proveedor se prueba con fixtures grabadas (respx).
- **Migraciones compatibles hacia atrás**: solo se añaden valores de enum, columnas, tablas y columnas de salida de la función. El `ALTER TYPE … ADD VALUE` va en su propia migración, porque el valor nuevo no se puede usar en la misma transacción.
- Latencia de `/api/search` y de `search_chunks` como en SPEC007, con el volumen nuevo (~400 chunks más de arranque).

## Modelo de datos / contratos
Migraciones nuevas:
1. `alter type public.source_kind add value 'youtube_transcript'`.
2. `chunks.start_seconds int` (nullable, `>= 0`), las columnas nuevas de `search_settings`, las tablas `video_transcripts` y `ai_daily_usage` con RLS, y `search_chunks` con `start_seconds` en la salida.

Salida estructurada del proveedor:
```json
{"language": "es", "segments": [{"start": "00:00", "end": "00:42", "text": "…"}]}
```

`/api/search` (solo se añaden campos):
```json
{"source_kind": "youtube_transcript", "start_seconds": 754,
 "url_at": "https://www.youtube.com/watch?v=abc123&t=754s"}
```

## Criterios de aceptación
- **CA1** — `youtube-sync` guarda `raw.durationSeconds` sin gastar unidades extra (pytest con respx).
- **CA2** — La transcripción respeta los cuatro topes de D3 y RF5, cuenta el gasto en `ai_daily_usage`, para en un 429 sin marcar el vídeo como fallido, salta los vídeos largos con motivo y no vuelve a transcribir un vídeo ya hecho con el mismo `source_hash` (pytest de BD con un `FakeTranscripts`).
- **CA3** — Una respuesta inválida (segmentos desordenados o fuera de la duración, texto vacío, cobertura insuficiente) se descarta y queda en `failed` con el motivo; tras `transcript_max_attempts` intentos no se reintenta (pytest).
- **CA4** — El documento de transcripción hereda el estado y el rango de firmware del vídeo y los sigue cuando cambian. Si el vídeo pasa a `deprecated`, la transcripción también. Las alertas y `youtube-sync` lo ignoran (pytest de BD + pgTAP).
- **CA5** — El troceado agrupa segmentos sin cruzar capítulos ni pasar de `chunk_max_tokens`, guarda `start_seconds` y antepone título y capítulo (pytest unitario).
- **CA6** — Los embeddings de transcripción no pasan de `transcript_max_embeddings_per_day` y los demás documentos se siguen embebiendo (pytest de BD).
- **CA7** — `search_chunks` devuelve `start_seconds` con el resto del contrato intacto (filtro de firmware, decay, `deprecated`, límite por documento) (pgTAP).
- **CA8** — `/api/search` añade `start_seconds` y `url_at` y valida como antes. `/buscar` muestra "Vídeo · mm:ss" con el enlace al minuto y sigue en 0 KB de JS propio (vitest + `next build`/`next start` + script de navegador).
- **CA9** — Los topes se editan en `/admin/busqueda` con auditoría, y el panel muestra el resumen de `video_transcripts` (pgTAP + prueba manual).
- **CA10** — Ningún fragmento de transcripción contiene un dominio prohibido, y la web nunca muestra la transcripción completa (pytest + vitest).
- **CA11** — Producción: migraciones aplicadas (`migrate`), transcripciones de los vídeos de la ventana hechas dentro de los topes y `/buscar` en Vercel con un resultado de vídeo que enlaza al minuto correcto. Durante el arranque, `/buscar` no queda en modo degradado por cuota.
- **CA12** — Skills `hybrid-rag` e `ingestion-connectors` actualizadas.
- **CA13** — Con `transcripts_enabled = false`, el job no llama al proveedor y `search_chunks` no devuelve chunks de transcripción. Borrar o desactivar un canal borra sus transcripciones y sus chunks (pytest de BD + pgTAP).

## Preguntas abiertas
Resueltas:
- P1–P4, con la prueba de concepto (D5–D8);
- P5 (términos), aceptada con salvaguardas (D9).

No quedan preguntas abiertas.
