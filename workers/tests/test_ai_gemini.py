"""Gemini clients with recorded responses; no real calls (SPEC007 / CA14, CA4)."""

import json
import math
from pathlib import Path

import httpx
import pytest
import respx

from workers.ai import AIError, EmbeddingProvider, GeminiEmbeddings, GeminiLLM, LLMProvider
from workers.redact import redact

KEY = "AIzaSy-gemini-secret-key"
API = "https://generativelanguage.googleapis.com/v1beta"
EMBED_URL = f"{API}/models/gemini-embedding-001:batchEmbedContents"
FIXTURES = Path(__file__).parent / "fixtures" / "gemini"


def fixture(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def embed_response(request: httpx.Request, dim: int = 768) -> httpx.Response:
    n = len(json.loads(request.content)["requests"])
    return httpx.Response(
        200, json={"embeddings": [{"values": [3.0, 4.0] + [0.0] * (dim - 2)}] * n}
    )


@pytest.fixture
def sleeps():
    return []


@pytest.fixture
def emb(sleeps):
    with GeminiEmbeddings(KEY, sleep=sleeps.append) as c:
        yield c


@pytest.fixture
def llm(sleeps):
    with GeminiLLM(KEY, sleep=sleeps.append) as c:
        yield c


def test_protocols(emb, llm):
    assert isinstance(emb, EmbeddingProvider)
    assert isinstance(llm, LLMProvider)
    assert emb.model == "gemini-embedding-001" and emb.dimension == 768


@respx.mock
def test_embed_documents_request_and_normalization(emb):
    route = respx.post(EMBED_URL).mock(side_effect=embed_response)
    vectors = emb.embed_documents(["a", "b"])
    assert len(vectors) == 2
    assert vectors[0][:2] == pytest.approx([0.6, 0.8])
    assert math.isclose(sum(v * v for v in vectors[0]), 1.0)
    req = route.calls[0].request
    body = json.loads(req.content)
    first = body["requests"][0]
    assert first["model"] == "models/gemini-embedding-001"
    assert first["taskType"] == "RETRIEVAL_DOCUMENT"
    assert first["outputDimensionality"] == 768
    assert first["content"] == {"parts": [{"text": "a"}]}
    assert emb.calls == 1


@respx.mock
def test_key_in_header_not_in_url(emb):
    route = respx.post(EMBED_URL).mock(side_effect=embed_response)
    emb.embed_query("q")
    req = route.calls[0].request
    assert req.headers["x-goog-api-key"] == KEY
    assert KEY not in str(req.url) and "key=" not in str(req.url)


@respx.mock
def test_embed_query_task_type(emb):
    route = respx.post(EMBED_URL).mock(side_effect=embed_response)
    vec = emb.embed_query("how to jailbreak")
    assert len(vec) == 768
    assert (
        json.loads(route.calls[0].request.content)["requests"][0]["taskType"] == "RETRIEVAL_QUERY"
    )


@respx.mock
def test_batches_over_100_are_split(emb):
    route = respx.post(EMBED_URL).mock(side_effect=embed_response)
    vectors = emb.embed_documents([f"t{i}" for i in range(250)])
    assert len(vectors) == 250
    sizes = [len(json.loads(c.request.content)["requests"]) for c in route.calls]
    assert sizes == [100, 100, 50]
    assert emb.calls == 3


@respx.mock
def test_empty_input_makes_no_call(emb):
    assert emb.embed_documents([]) == []
    assert emb.calls == 0


@respx.mock
def test_wrong_dimension_is_rejected(emb):
    respx.post(EMBED_URL).mock(side_effect=lambda r: embed_response(r, dim=3072))
    with pytest.raises(AIError, match="768"):
        emb.embed_documents(["a"])


@respx.mock
def test_count_mismatch_is_rejected(emb):
    respx.post(EMBED_URL).mock(return_value=httpx.Response(200, json={"embeddings": []}))
    with pytest.raises(AIError):
        emb.embed_documents(["a"])


@respx.mock
def test_zero_vector_is_rejected(emb):
    respx.post(EMBED_URL).mock(
        return_value=httpx.Response(200, json={"embeddings": [{"values": [0.0] * 768}]})
    )
    with pytest.raises(AIError, match="zero"):
        emb.embed_documents(["a"])


@respx.mock
@pytest.mark.parametrize("status", [429, 503])
def test_retries_then_succeeds(emb, sleeps, status):
    route = respx.post(EMBED_URL).mock(
        side_effect=[
            httpx.Response(status, headers={"retry-after": "7"}),
            httpx.Response(status),
            embed_response,
        ]
    )
    assert len(emb.embed_documents(["a"])) == 1
    assert route.call_count == 3
    assert sleeps == [7.0, 2.0]
    assert emb.calls == 3


@respx.mock
def test_fails_after_exhausting_retries(emb, sleeps):
    route = respx.post(EMBED_URL).mock(return_value=httpx.Response(429))
    with pytest.raises(AIError, match="429") as exc:
        emb.embed_documents(["a"])
    assert route.call_count == 4  # 1 + 3 retries
    assert len(sleeps) == 3
    assert KEY not in str(exc.value)


@respx.mock
def test_non_retryable_error_fails_at_once(emb, sleeps):
    route = respx.post(EMBED_URL).mock(return_value=httpx.Response(400))
    with pytest.raises(AIError, match="400"):
        emb.embed_documents(["a"])
    assert route.call_count == 1 and sleeps == []


@respx.mock
def test_transport_error_message_has_no_key(emb):
    respx.post(EMBED_URL).mock(side_effect=httpx.ConnectError(f"boom {KEY}"))
    with pytest.raises(AIError) as exc:
        emb.embed_query("q")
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
    respx.post(f"{API}/models/gemini-flash-lite-latest:generateContent").mock(
        return_value=httpx.Response(200, json=fixture(name))
    )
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
