"""Fake AI providers and document helpers for the index tests (no network)."""

import hashlib
from datetime import UTC, datetime

from workers.ai.base import AIError

NOW = datetime(2026, 12, 20, tzinfo=UTC)


def vector(seed: int) -> list[float]:
    v = [0.0] * 768
    v[seed % 768] = 1.0
    return v


class FakeEmbeddings:
    def __init__(self, model="gemini-embedding-001", dimension=768, fail_calls=()):
        self.model = model
        self.dimension = dimension
        self.calls = 0
        self.fail_calls = set(fail_calls)  # 1-based call numbers that raise AIError
        self.embedded: list[str] = []

    def embed_documents(self, texts):
        self.calls += 1
        if self.calls in self.fail_calls:
            raise AIError("boom")
        self.embedded.extend(texts)
        return [vector(len(self.embedded) + i) for i in range(len(texts))]

    def embed_query(self, text):
        return vector(0)


class FakeLLM:
    model = "fake-llm"

    def __init__(self, answers=None, fail=False):
        self.calls = 0
        self.prompts: list[str] = []
        self.answers = answers if answers is not None else {}
        self.default = {"firmware_min": None, "firmware_max": None, "evidence": ""}
        self.fail = fail

    def generate_json(self, prompt, schema):
        self.calls += 1
        self.prompts.append(prompt)
        if self.fail:
            raise AIError("boom")
        for needle, answer in self.answers.items():
            if needle in prompt:
                return answer
        return self.default


def insert_doc(conn, external_id, content, *, kind="youtube", status="active", fw=None, src=None):
    digest = hashlib.sha256(content.encode()).hexdigest()
    fmin, fmax = fw if fw else (None, None)
    return conn.execute(
        "insert into public.documents (source_kind, external_id, source_url, title, content, "
        "content_hash, published_at, last_verified_at, status, firmware_min, firmware_max, "
        "firmware_source) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) returning id",
        (
            kind,
            external_id,
            f"https://example.com/{external_id}",
            f"Title {external_id}",
            content,
            digest,
            NOW,
            NOW,
            status,
            fmin,
            fmax,
            src,
        ),
    ).fetchone()[0]
