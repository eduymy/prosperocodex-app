"""Gemini over plain HTTP (SPEC007 / RF3, D3, D8). The API key goes in a header, not in the URL."""

import contextlib
import json
import logging
import math
import time
from collections.abc import Callable
from typing import Any

import httpx

from workers.ai.base import AIError, RawSegment, TranscriptResult
from workers.redact import redact

log = logging.getLogger("workers.ai")

API_URL = "https://generativelanguage.googleapis.com/v1beta"
RETRYABLE_STATUS = {429, 500, 502, 503, 504}
MAX_RETRY_WAIT = 65.0  # seconds; the free tier quotas are per minute
EMBEDDING_MODEL = "gemini-embedding-001"
EMBEDDING_DIMENSION = 768
BATCH_SIZE = 100
DEFAULT_LLM_MODEL = "gemini-flash-lite-latest"
DEFAULT_TRANSCRIPT_MODEL = "gemini-flash-lite-latest"
TRANSCRIPT_TIMEOUT = 300.0  # a video takes much longer than an embedding
TRANSCRIPT_PROMPT = (
    "Transcribe the spoken audio of this video verbatim, in its original language. "
    "Split it into consecutive segments of about 30-60 seconds, each with start and end as "
    "MM:SS timestamps measured from the start of the video. Cover the whole video from 00:00. "
    "Do not summarize or translate."
)
TRANSCRIPT_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "language": {"type": "STRING"},
        "segments": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "start": {"type": "STRING"},
                    "end": {"type": "STRING"},
                    "text": {"type": "STRING"},
                },
                "required": ["start", "end", "text"],
            },
        },
    },
    "required": ["language", "segments"],
}


class _GeminiHttp:
    def __init__(
        self,
        api_key: str,
        *,
        base_url: str,
        max_retries: int,
        sleep: Callable[[float], None],
        transport: httpx.BaseTransport | None,
        timeout: float = 60,
    ) -> None:
        self._key = api_key
        self._max_retries = max_retries
        self._sleep = sleep
        self.calls = 0
        self._http = httpx.Client(
            base_url=base_url,
            headers={"User-Agent": "prosperocodex-workers", "x-goog-api-key": api_key},
            timeout=timeout,
            transport=transport,
        )

    def close(self) -> None:
        self._http.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    def _clean(self, text: str) -> str:
        return redact(text, self._key)

    def _post(self, path: str, body: dict) -> dict:
        for attempt in range(self._max_retries + 1):
            self.calls += 1
            try:
                response = self._http.post(path, json=body)
            except httpx.TransportError as exc:
                if attempt == self._max_retries:
                    raise AIError(self._clean(f"POST {path}: {exc}")) from None
                self._sleep(float(2**attempt))
                continue
            if response.is_success:
                try:
                    return response.json()
                except ValueError:
                    raise AIError(f"POST {path}: response is not JSON") from None
            if response.status_code in RETRYABLE_STATUS and attempt < self._max_retries:
                wait = _retry_wait(response, attempt)
                log.warning("POST %s: HTTP %s, retrying in %.1fs", path, response.status_code, wait)
                self._sleep(wait)
                continue
            raise AIError(
                self._clean(f"POST {path}: HTTP {response.status_code}"),
                rate_limited=response.status_code == 429,
            )
        raise AssertionError("unreachable")


def _retry_wait(response: httpx.Response, attempt: int) -> float:
    """`Retry-After`, else the `RetryInfo.retryDelay` Google puts in a 429 body ("37s"), else
    exponential backoff. Capped at MAX_RETRY_WAIT."""
    wait = float(2**attempt)
    header = response.headers.get("retry-after")
    if header:
        with contextlib.suppress(ValueError):
            wait = float(header)
    else:
        try:
            details = response.json().get("error", {}).get("details", [])
        except (ValueError, AttributeError):
            details = []
        for item in details if isinstance(details, list) else []:
            delay = item.get("retryDelay") if isinstance(item, dict) else None
            if isinstance(delay, str) and delay.endswith("s"):
                with contextlib.suppress(ValueError):
                    wait = float(delay[:-1]) + 1.0
                break
    return min(max(wait, 0.0), MAX_RETRY_WAIT)


def _normalize(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vector))
    if norm == 0:
        raise AIError("embedding with zero norm")
    return [v / norm for v in vector]


class GeminiEmbeddings(_GeminiHttp):
    model = EMBEDDING_MODEL
    dimension = EMBEDDING_DIMENSION

    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = API_URL,
        max_retries: int = 3,
        sleep: Callable[[float], None] = time.sleep,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        super().__init__(
            api_key, base_url=base_url, max_retries=max_retries, sleep=sleep, transport=transport
        )

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        result: list[list[float]] = []
        for start in range(0, len(texts), BATCH_SIZE):
            result.extend(self._batch(texts[start : start + BATCH_SIZE], "RETRIEVAL_DOCUMENT"))
        return result

    def embed_query(self, text: str) -> list[float]:
        return self._batch([text], "RETRIEVAL_QUERY")[0]

    def _batch(self, texts: list[str], task_type: str) -> list[list[float]]:
        body = {
            "requests": [
                {
                    "model": f"models/{self.model}",
                    "content": {"parts": [{"text": t}]},
                    "taskType": task_type,
                    "outputDimensionality": self.dimension,
                }
                for t in texts
            ]
        }
        data = self._post(f"/models/{self.model}:batchEmbedContents", body)
        embeddings: Any = data.get("embeddings")
        if not isinstance(embeddings, list) or len(embeddings) != len(texts):
            raise AIError("embeddings response does not match the request")
        vectors: list[list[float]] = []
        for item in embeddings:
            values = item.get("values") if isinstance(item, dict) else None
            if not isinstance(values, list) or len(values) != self.dimension:
                raise AIError(f"embedding must have {self.dimension} values")
            vectors.append(_normalize([float(v) for v in values]))
        return vectors


class GeminiLLM(_GeminiHttp):
    def __init__(
        self,
        api_key: str,
        *,
        model: str = DEFAULT_LLM_MODEL,
        base_url: str = API_URL,
        max_retries: int = 3,
        sleep: Callable[[float], None] = time.sleep,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        super().__init__(
            api_key, base_url=base_url, max_retries=max_retries, sleep=sleep, transport=transport
        )
        self.model = model

    def generate_json(self, prompt: str, schema: dict) -> dict:
        body = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0,
                "responseMimeType": "application/json",
                "responseSchema": schema,
            },
        }
        data = self._post(f"/models/{self.model}:generateContent", body)
        try:
            text = data["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError, TypeError):
            raise AIError("LLM response has no text candidate") from None
        try:
            parsed = json.loads(text)
        except (TypeError, ValueError):
            raise AIError("LLM response is not valid JSON") from None
        if not isinstance(parsed, dict):
            raise AIError("LLM response is not a JSON object")
        return parsed


def _timestamp(seconds: int) -> str:
    hours, rest = divmod(max(seconds, 0), 3600)
    minutes, secs = divmod(rest, 60)
    return f"{hours}:{minutes:02d}:{secs:02d}" if hours else f"{minutes:02d}:{secs:02d}"


def transcript_prompt(chapters: list[tuple[int, str]] | None) -> str:
    if not chapters:
        return TRANSCRIPT_PROMPT
    lines = "\n".join(f"{_timestamp(sec)} {title}" for sec, title in chapters)
    return (
        f"{TRANSCRIPT_PROMPT}\nThe video has these chapters; prefer to cut segments at their "
        f"start times:\n{lines}"
    )


def _count(usage: Any, key: str) -> int:
    value = usage.get(key) if isinstance(usage, dict) else None
    return value if isinstance(value, int) and not isinstance(value, bool) else 0


class GeminiTranscripts(_GeminiHttp):
    """Transcription of a public YouTube video through `file_data.file_uri` (SPEC008 / D5)."""

    def __init__(
        self,
        api_key: str,
        *,
        model: str = DEFAULT_TRANSCRIPT_MODEL,
        base_url: str = API_URL,
        max_retries: int = 3,
        sleep: Callable[[float], None] = time.sleep,
        transport: httpx.BaseTransport | None = None,
        timeout: float = TRANSCRIPT_TIMEOUT,
    ) -> None:
        super().__init__(
            api_key,
            base_url=base_url,
            max_retries=max_retries,
            sleep=sleep,
            transport=transport,
            timeout=timeout,
        )
        self.model = model

    def transcribe(
        self,
        video_url: str,
        duration_seconds: int,
        chapters: list[tuple[int, str]] | None = None,
    ) -> TranscriptResult:
        body = {
            "contents": [
                {
                    "parts": [
                        {"file_data": {"file_uri": video_url}},
                        {"text": transcript_prompt(chapters)},
                    ]
                }
            ],
            "generationConfig": {
                "temperature": 0,
                "mediaResolution": "MEDIA_RESOLUTION_LOW",
                "responseMimeType": "application/json",
                "responseSchema": TRANSCRIPT_SCHEMA,
            },
        }
        data = self._post(f"/models/{self.model}:generateContent", body)
        try:
            text = data["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError, TypeError):
            raise AIError("transcript response has no text candidate") from None
        try:
            parsed = json.loads(text)
        except (TypeError, ValueError):
            raise AIError("transcript response is not valid JSON") from None
        items = parsed.get("segments") if isinstance(parsed, dict) else None
        if not isinstance(items, list):
            raise AIError("transcript response has no segments list")
        segments = [
            RawSegment(start=i.get("start"), end=i.get("end"), text=i.get("text"))
            if isinstance(i, dict)
            else RawSegment(None, None, None)
            for i in items
        ]
        language = parsed.get("language")
        usage = data.get("usageMetadata")
        return TranscriptResult(
            segments=segments,
            language=language if isinstance(language, str) else "",
            model=self.model,
            input_tokens=_count(usage, "promptTokenCount"),
            output_tokens=_count(usage, "candidatesTokenCount"),
        )
