"""Provider interfaces (SPEC007 / D3): the rest of the code never imports a vendor client."""

from typing import Protocol, runtime_checkable


class AIError(RuntimeError):
    """Any failure talking to an AI provider (message is already free of secrets).

    `rate_limited` is True when the provider kept answering 429 (quota per minute or per day):
    callers should stop for this run instead of sending more requests.
    """

    def __init__(self, message: str, *, rate_limited: bool = False) -> None:
        super().__init__(message)
        self.rate_limited = rate_limited


@runtime_checkable
class EmbeddingProvider(Protocol):
    model: str
    dimension: int
    calls: int  # HTTP calls made, so jobs can respect their per-run budget

    def embed_documents(self, texts: list[str]) -> list[list[float]]: ...

    def embed_query(self, text: str) -> list[float]: ...


@runtime_checkable
class LLMProvider(Protocol):
    model: str
    calls: int

    def generate_json(self, prompt: str, schema: dict) -> dict: ...
