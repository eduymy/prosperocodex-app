"""Gemini clients with recorded responses; no real calls (SPEC007 / CA14, CA4)."""

import json
from pathlib import Path

import httpx
import pytest
import respx

from workers.ai import AIError, GeminiLLM, LLMProvider
from workers.redact import redact

KEY = "AIzaSy-gemini-secret-key"
API = "https://generativelanguage.googleapis.com/v1beta"
LLM_URL = f"{API}/models/gemini-flash-lite-latest:generateContent"
FIXTURES = Path(__file__).parent / "fixtures" / "gemini"


def fixture(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


@pytest.fixture
def sleeps():
    return []


@pytest.fixture
def llm(sleeps):
    with GeminiLLM(KEY, sleep=sleeps.append) as c:
        yield c


def ok() -> httpx.Response:
    return httpx.Response(200, json=fixture("generate_ok.json"))


def test_protocols(llm):
    assert isinstance(llm, LLMProvider)


@respx.mock
@pytest.mark.parametrize("status", [429, 503])
def test_retries_then_succeeds(llm, sleeps, status):
    route = respx.post(LLM_URL).mock(
        side_effect=[
            httpx.Response(status, headers={"retry-after": "7"}),
            httpx.Response(status),
            ok(),
        ]
    )
    assert llm.generate_json("p", {})
    assert route.call_count == 3
    assert sleeps == [7.0, 2.0]
    assert llm.calls == 3


@respx.mock
def test_fails_after_exhausting_retries(llm, sleeps):
    route = respx.post(LLM_URL).mock(return_value=httpx.Response(429))
    with pytest.raises(AIError, match="429") as exc:
        llm.generate_json("p", {})
    assert route.call_count == 4  # 1 + 3 retries
    assert len(sleeps) == 3
    assert exc.value.rate_limited
    assert KEY not in str(exc.value)


@respx.mock
def test_non_retryable_error_fails_at_once(llm, sleeps):
    route = respx.post(LLM_URL).mock(return_value=httpx.Response(400))
    with pytest.raises(AIError, match="400"):
        llm.generate_json("p", {})
    assert route.call_count == 1 and sleeps == []


@respx.mock
def test_transport_error_message_has_no_key(llm):
    respx.post(LLM_URL).mock(side_effect=httpx.ConnectError(f"boom {KEY}"))
    with pytest.raises(AIError) as exc:
        llm.generate_json("p", {})
    assert KEY not in str(exc.value)


@respx.mock
def test_generate_json_ok(llm):
    route = respx.post(f"{API}/models/gemini-flash-lite-latest:generateContent").mock(
        return_value=httpx.Response(200, json=fixture("generate_ok.json"))
    )
    schema = {"type": "OBJECT", "properties": {"firmware_min": {"type": "NUMBER"}}}
    assert llm.generate_json("extract", schema) == {"firmware_min": 9.0, "firmware_max": 13.6}
    req = route.calls[0].request
    body = json.loads(req.content)
    assert req.headers["x-goog-api-key"] == KEY and KEY not in str(req.url)
    cfg = body["generationConfig"]
    assert cfg["temperature"] == 0
    assert cfg["responseMimeType"] == "application/json"
    assert cfg["responseSchema"] == schema
    assert body["contents"][0]["parts"][0]["text"] == "extract"
    assert llm.calls == 1


@respx.mock
def test_generate_json_custom_model(sleeps):
    with GeminiLLM(KEY, model="gemini-x", sleep=sleeps.append) as c:
        respx.post(f"{API}/models/gemini-x:generateContent").mock(
            return_value=httpx.Response(200, json=fixture("generate_ok.json"))
        )
        assert c.generate_json("p", {}) and c.model == "gemini-x"


@respx.mock
@pytest.mark.parametrize("name", ["generate_not_json.json", "generate_blocked.json"])
def test_generate_json_invalid(llm, name):
    respx.post(LLM_URL).mock(return_value=httpx.Response(200, json=fixture(name)))
    with pytest.raises(AIError):
        llm.generate_json("p", {})


@respx.mock
def test_generate_json_retries_503(llm, sleeps):
    route = respx.post(f"{API}/models/gemini-flash-lite-latest:generateContent").mock(
        side_effect=[httpx.Response(503), httpx.Response(200, json=fixture("generate_ok.json"))]
    )
    assert llm.generate_json("p", {})["firmware_min"] == 9.0
    assert route.call_count == 2 and sleeps == [1.0]


def test_redact_hides_gemini_key():
    assert KEY not in redact(f"error with {KEY}", KEY)


def test_429_waits_the_retry_delay_from_the_body():
    from workers.ai.gemini import _retry_wait

    body = {"error": {"code": 429, "details": [{"@type": "x.RetryInfo", "retryDelay": "37s"}]}}
    assert _retry_wait(httpx.Response(429, json=body), 0) == 38.0
    assert _retry_wait(httpx.Response(429, json={"error": {}}), 2) == 4.0
    assert _retry_wait(httpx.Response(429, headers={"retry-after": "500"}), 0) == 65.0
