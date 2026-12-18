"""Transcript provider and validation with recorded responses; no real calls (SPEC008 / CA3)."""

import json
from pathlib import Path

import httpx
import pytest
import respx

from workers.ai import AIError, GeminiTranscripts, RawSegment, TranscriptProvider, TranscriptResult
from workers.index.transcript_validate import REASONS, Segment, parse_timestamp, validate_transcript

KEY = "AIzaSy-gemini-secret-key"
MODEL = "gemini-flash-lite-latest"
URL = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent"
VIDEO = "https://www.youtube.com/watch?v=jCauSMKaDlY"
FIXTURES = Path(__file__).parent / "fixtures" / "gemini"


def fixture(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


@pytest.fixture
def sleeps():
    return []


@pytest.fixture
def tr(sleeps):
    with GeminiTranscripts(KEY, sleep=sleeps.append) as c:
        yield c


def result_of(segments: list[tuple]) -> TranscriptResult:
    return TranscriptResult(segments=[RawSegment(*s) for s in segments], language="en", model="m")


def test_protocol(tr):
    assert isinstance(tr, TranscriptProvider)
    assert tr.model == MODEL


@respx.mock
def test_request_body(tr):
    route = respx.post(URL).mock(
        return_value=httpx.Response(200, json=fixture("transcript_ok_468s.json"))
    )
    tr.transcribe(VIDEO, 468)
    request = route.calls.last.request
    assert request.headers["x-goog-api-key"] == KEY
    assert KEY not in str(request.url)
    body = json.loads(request.content)
    parts = body["contents"][0]["parts"]
    assert parts[0] == {"file_data": {"file_uri": VIDEO}}
    assert "MM:SS" in parts[1]["text"] and "chapters" not in parts[1]["text"]
    config = body["generationConfig"]
    assert config["mediaResolution"] == "MEDIA_RESOLUTION_LOW"
    assert config["temperature"] == 0
    assert config["responseMimeType"] == "application/json"
    item = config["responseSchema"]["properties"]["segments"]["items"]["properties"]
    assert item["start"]["type"] == "STRING" and item["end"]["type"] == "STRING"


@respx.mock
def test_chapters_go_in_the_prompt(tr):
    route = respx.post(URL).mock(
        return_value=httpx.Response(200, json=fixture("transcript_ok_468s.json"))
    )
    tr.transcribe(VIDEO, 468, [(0, "Intro"), (169, "Update Payload Manager"), (3725, "Fin")])
    text = json.loads(route.calls.last.request.content)["contents"][0]["parts"][1]["text"]
    assert "00:00 Intro\n02:49 Update Payload Manager\n1:02:05 Fin" in text


@respx.mock
@pytest.mark.parametrize(
    ("name", "duration"), [("transcript_ok_468s.json", 468), ("transcript_ok_501s.json", 501)]
)
def test_real_fixtures_parse_and_validate(tr, name, duration):
    respx.post(URL).mock(return_value=httpx.Response(200, json=fixture(name)))
    result = tr.transcribe(VIDEO, duration)
    assert result.language == "en" and result.model == MODEL
    assert result.input_tokens > 40000 and result.output_tokens > 1000
    segments = validate_transcript(result, duration)
    assert isinstance(segments, list) and segments[0].start_seconds == 0
    assert all(isinstance(s, Segment) for s in segments)


@respx.mock
def test_integer_mmss_fixture_is_rejected(tr):
    respx.post(URL).mock(
        return_value=httpx.Response(200, json=fixture("transcript_mmss_integers.json"))
    )
    result = tr.transcribe(VIDEO, 501)
    assert validate_transcript(result, 501) == "bad_timestamp"


@respx.mock
def test_retries_503_and_429(tr, sleeps):
    ok = httpx.Response(200, json=fixture("transcript_ok_468s.json"))
    respx.post(URL).mock(
        side_effect=[httpx.Response(503), httpx.Response(429, headers={"retry-after": "7"}), ok]
    )
    assert tr.transcribe(VIDEO, 468).segments
    assert sleeps == [1.0, 7.0]
    assert tr.calls == 3


@respx.mock
def test_persistent_429_is_rate_limited_without_the_key(tr):
    respx.post(URL).mock(return_value=httpx.Response(429, text=f"quota for {KEY}"))
    with pytest.raises(AIError) as err:
        tr.transcribe(VIDEO, 468)
    assert err.value.rate_limited
    assert KEY not in str(err.value)


@respx.mock
def test_persistent_503_is_not_rate_limited(tr):
    respx.post(URL).mock(return_value=httpx.Response(503))
    with pytest.raises(AIError) as err:
        tr.transcribe(VIDEO, 468)
    assert not err.value.rate_limited and KEY not in str(err.value)


@respx.mock
@pytest.mark.parametrize(
    "payload",
    [
        {"candidates": []},
        {"candidates": [{"content": {"parts": [{"text": "not json"}]}}]},
        {"candidates": [{"content": {"parts": [{"text": '{"language": "en"}'}]}}]},
    ],
)
def test_malformed_responses_raise(tr, payload):
    respx.post(URL).mock(return_value=httpx.Response(200, json=payload))
    with pytest.raises(AIError):
        tr.transcribe(VIDEO, 468)


@pytest.mark.parametrize(
    ("value", "seconds"),
    [("00:00", 0), ("08:21", 501), ("59:59", 3599), ("1:02:05", 3725), (" 02:49 ", 169)],
)
def test_parse_timestamp(value, seconds):
    assert parse_timestamp(value) == seconds


@pytest.mark.parametrize(
    "value", [820, 5.0, None, "820", "08:75", "1:75:00", "8:2", "a:bc", "", "1:2:3:4"]
)
def test_parse_timestamp_rejects(value):
    with pytest.raises(ValueError):
        parse_timestamp(value)


WORDS = " ".join(["word"] * 60)  # 60 words per segment
GOOD = [("00:00", "01:00", WORDS), ("01:00", "02:00", WORDS)]


def test_valid_transcript():
    segments = validate_transcript(result_of(GOOD), 120)
    assert segments == [Segment(0, 60, WORDS), Segment(60, 120, WORDS)]


def test_small_overlap_and_margin_are_tolerated():
    rows = [("00:00", "01:02", WORDS), ("01:00", "02:03", WORDS)]
    assert isinstance(validate_transcript(result_of(rows), 120), list)


@pytest.mark.parametrize(
    ("rows", "reason"),
    [
        ([("0", "60", WORDS)], "bad_timestamp"),
        ([("00:00", None, WORDS)], "bad_timestamp"),
        ([], "empty"),
        ([("01:00", "02:00", WORDS), ("00:00", "01:00", WORDS)], "unordered"),
        ([("00:00", "01:10", WORDS), ("01:00", "02:00", WORDS)], "unordered"),
        ([("01:00", "01:00", WORDS)], "unordered"),
        ([("00:00", "01:00", WORDS), ("01:00", "02:30", WORDS)], "out_of_range"),
        ([("00:00", "01:00", WORDS), ("01:00", "02:00", "  ")], "empty"),
        ([("00:00", "01:00", WORDS), ("01:00", "02:00", None)], "empty"),
        ([("00:00", "01:00", WORDS)], "low_coverage"),
        ([("00:00", "01:00", "pocas palabras"), ("01:00", "02:00", "solo")], "too_few_words"),
    ],
)
def test_rejections(rows, reason):
    assert validate_transcript(result_of(rows), 120) == reason
    assert reason in REASONS
