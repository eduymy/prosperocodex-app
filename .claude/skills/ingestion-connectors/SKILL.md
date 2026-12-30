---
name: ingestion-connectors
description: Patrones obligatorios para escribir o cambiar un conector o job de ingesta en workers/ de Prospero Codex (GitHub, YouTube, catálogos homebrew o una fuente nueva, como las transcripciones de SPEC008) — clientes HTTP con reintentos, rate limit y cuota, paginación y caché incremental, idempotencia, fallos parciales sin perder datos buenos, registro en ingestion_runs y alta del job en la CLI y en GitHub Actions.
---

# Conectores de ingesta

Un conector nuevo **copia los patrones de los existentes**; no inventa otros. Lee el más parecido antes de escribir.

## 1. Cliente HTTP
Modelos:
- `workers/src/workers/github/client.py` (`GitHubClient`): `httpx` con timeout, reintentos con espera exponencial ante 5xx o errores de red, y rate limit con `retry-after` y `x-ratelimit-reset`. Si la espera supera el máximo, lanza `RateLimitExhaustedError` (no se queda bloqueado). La búsqueda va con throttle (`_throttle_search`). Usa GraphQL para lotes y REST para lo puntual. `NotFoundError` es para el 404.
- `workers/src/workers/youtube/client.py` (`YouTubeClient`): la cuota agotada (`quotaExceeded`, `dailyLimitExceeded`) lanza `QuotaExceededError` y corta el job. Un 404 de un recurso concreto se anota en esa fuente y no rompe las demás.

- `workers/src/workers/ai/gemini.py` (`GeminiTranscripts`, SPEC008): implementa el Protocol `TranscriptProvider` de `ai/base.py`. Manda la URL pública del vídeo en `file_data.file_uri` (no se descarga nada), con `responseSchema` (`TRANSCRIPT_SCHEMA`) y timeout de 300 s. Los tiempos van como cadenas `"MM:SS"`: con enteros el modelo devolvía MMSS (820 = 8:20). Los 503 se cuentan como fallo del proveedor (`tr_provider_errors`) y se reintentan en la siguiente ejecución.

Reglas:
- **Gasto de IA con tope diario** (SPEC008): lo que consume cuota gratuita (hoy, los minutos de vídeo transcritos; el tipo `transcript_embeddings` de `ai_daily_usage` es histórico desde SPEC009 / D7) se suma en `ai_daily_usage(day, kind, amount)` con `add_usage`, donde `day` es el **día del Pacífico** (la cuota de Gemini se reinicia a medianoche del Pacífico, las 09:00 en Madrid), y se compara con el tope de `search_settings` antes de cada llamada. Los topes y el interruptor viven en la BD y se editan en el panel.
- **Secretos**: el token o la key van en una cabecera o parámetro, nunca en logs ni en mensajes de error. Los clientes limpian los textos (`_clean`), y `workers/src/workers/redact.py` redacta lo que acaba en `ingestion_runs.error`.
- Los clientes son context managers (`with GitHubClient(...) as gh:`) y aceptan `transport`, `sleep` y `clock` inyectables, para que los tests no esperen ni llamen a la red.

## 2. Paginación y caché incremental
- Pagina hasta el límite configurado (por ejemplo, `max_results_per_query` en `github_discovery_settings`), nunca sin tope.
- Si la fuente tiene una versión (commit o ETag), guárdala y no reproceses lo que no ha cambiado. Ejemplo: `catalog_sources.last_sha` en `workers/src/workers/catalogs/sync.py`, donde si el commit es el mismo no se hace nada.

## 3. Job: idempotente, registrado y resistente
- El punto de entrada está en `workers/src/workers/jobs/<fuente>.py`, con la firma `(conn, stats, settings)`. Lo ejecuta `cli.py` dentro de `db.tracked_run`, que crea la fila en `ingestion_runs` y la cierra con `items_seen`, `items_upserted`, el estado y el error redactado.
- **Idempotencia**: upsert con `on conflict (...) do update set ... where (cols) is distinct from (excluded cols)`. Una segunda ejecución no cambia nada y cuenta 0 escritos.
- **Fallo parcial**: cada fuente o elemento va en su `try`. Un fallo se cuenta (`failed`), se anota en la fuente (`last_error`) y se sigue. El job solo falla si fallan **todas** las fuentes (ver `catalogs/sync.py`, `run_catalog_sync`).
- **Leer solo lo que cambia** (SPEC030): `github-sync` pide las métricas de todos en lote y relee README y releases solo si cambia `content_signature` o toca repaso (de 3 a 7 días), con un tope de 480 s y 700 llamadas por ejecución. Lo que no cabe sigue en la siguiente.
- **Nunca se sobrescriben datos buenos con vacíos ni con datos rotos**:
  - un formato inesperado lanza un error de formato (`CatalogFormatError` en `catalogs/parsers.py`); ese elemento se cuenta como `invalid` y se salta;
  - una respuesta vacía o incompleta de la API no borra lo que ya hay;
  - solo se borra lo que la fuente confirma que ya no existe, con una lista completa y válida.
- **Antes de guardar**: aplica la regla de solo PS5 (`platform.is_out_of_scope`), quita las URLs prohibidas (`legal.strip_banned_urls`) y extrae el firmware (`firmware_extract`). Rellena los metadatos de vigencia (ver la skill `ps5-scene-domain`).
- **Configuración**: la fuente lee su configuración de la BD (tablas editables en el panel). Nada de YAML ni de listas en el código.

## 4. Alta de un job nuevo
1. `workers/src/workers/cli.py`: añádelo a `JOBS`, y a `NEEDS_GITHUB` / `NEEDS_YOUTUBE` si necesita secretos.
2. Workflow en `.github/workflows/`, copiando `ingest-github.yml` o `ingest-alerts.yml`: `schedule` y `workflow_dispatch`, `concurrency` sin cancelar, `timeout-minutes`, secretos (`DATABASE_URL` y el de la fuente), `uv sync --locked --no-dev` y `uv run python -m workers <job>`.
3. Si necesita tablas nuevas: primero la migración (compatible hacia atrás) y el despliegue en dos pasos (ver `AGENTS.md`).
4. Un secreto nuevo va en `.env.example` (sin valor) y lo configura el humano en GitHub.

## 5. Tests
Ver la skill `testing-conventions`. Mínimo para un conector:
- respuestas grabadas (respx);
- un caso por cada fallo: 404, rate limit o cuota, formato cambiado y datos incompletos;
- un test de BD que demuestre que una ejecución fallida no borra ni vacía datos existentes;
- una segunda ejecución que no escribe nada.
