"""Fake AI providers and document helpers for the index tests (no network)."""

import hashlib
from datetime import UTC, datetime

from workers.ai.base import AIError, RawSegment, TranscriptResult

NOW = datetime(2026, 12, 20, tzinfo=UTC)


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


def mmss(seconds: int) -> str:
    h, rest = divmod(seconds, 3600)
    m, sec = divmod(rest, 60)
    return f"{h}:{m:02d}:{sec:02d}" if h else f"{m:02d}:{sec:02d}"


def good_transcript(duration: int, *, text="word " * 30, step=30, tokens=1000) -> TranscriptResult:
    """Consecutive segments of `step` seconds covering the whole video, 30 words each."""
    segments = [
        RawSegment(mmss(start), mmss(min(start + step, duration)), f"{text.strip()} part {start}")
        for start in range(0, duration, step)
    ]
    return TranscriptResult(segments, "en", "fake-transcripts", tokens, tokens // 2)


class FakeTranscripts:
    """`behaviour` maps a video id to "429", "error", "bad" (covers 10 seconds only, so it fails
    validation), a TranscriptResult or a callable(duration) -> TranscriptResult. Default: good."""

    model = "fake-transcripts"

    def __init__(self, behaviour=None, **good_kwargs):
        self.calls = 0
        self.behaviour = behaviour or {}
        self.good_kwargs = good_kwargs
        self.requests: list[tuple[str, int, list | None]] = []

    def transcribe(self, video_url, duration_seconds, chapters=None):
        self.calls += 1
        self.requests.append((video_url, duration_seconds, chapters))
        what = self.behaviour.get(video_url.rsplit("/", 1)[-1])
        if what == "429":
            raise AIError("rate limited", rate_limited=True)
        if what == "error":
            raise AIError("boom")
        if what == "bad":
            return good_transcript(10, **self.good_kwargs)
        if isinstance(what, TranscriptResult):
            return what
        if callable(what):
            return what(duration_seconds)
        return good_transcript(duration_seconds, **self.good_kwargs)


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
