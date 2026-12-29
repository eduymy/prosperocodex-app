import httpx
import pytest
import respx

from workers.github.client import (
    GitHubClient,
    GitHubError,
    NotFoundError,
    RateLimitExhaustedError,
)

TOKEN = "ghs_supersecrettoken123"


@pytest.fixture
def sleeps():
    return []


@pytest.fixture
def client(sleeps):
    c = GitHubClient(TOKEN, sleep=sleeps.append, clock=lambda: 1000.0)
    yield c
    c.close()


@respx.mock
def test_retries_429_respecting_retry_after(client, sleeps):
    route = respx.get("https://api.github.com/repos/a/b").mock(
        side_effect=[
            httpx.Response(429, headers={"Retry-After": "3"}),
            httpx.Response(200, json={"ok": True}),
        ]
    )
    assert client.get("/repos/a/b") == {"ok": True}
    assert route.call_count == 2
    assert sleeps == [3.0]


@respx.mock
def test_secondary_rate_limit_403_uses_reset_header(client, sleeps):
    respx.get("https://api.github.com/x").mock(
        side_effect=[
            httpx.Response(
                403, headers={"x-ratelimit-remaining": "0", "x-ratelimit-reset": "1010"}
            ),
            httpx.Response(200, json=[]),
        ]
    )
    client.get("/x")
    assert sleeps == [11.0]


@respx.mock
def test_long_rate_limit_ends_cleanly(client):
    respx.get("https://api.github.com/x").mock(
        return_value=httpx.Response(429, headers={"Retry-After": "3600"})
    )
    with pytest.raises(RateLimitExhaustedError):
        client.get("/x")


@respx.mock
def test_server_errors_back_off_then_fail(client, sleeps):
    respx.get("https://api.github.com/x").mock(return_value=httpx.Response(502))
    with pytest.raises(GitHubError):
        client.get("/x")
    assert sleeps == [1.0, 2.0, 4.0, 8.0]


@respx.mock
def test_404_raises_not_found_without_retry(client, sleeps):
    route = respx.get("https://api.github.com/repos/gone/away").mock(
        return_value=httpx.Response(404)
    )
    with pytest.raises(NotFoundError):
        client.get("/repos/gone/away")
    assert route.call_count == 1 and sleeps == []


@respx.mock
def test_plain_403_is_not_retried_and_token_never_leaks(client, caplog):
    respx.get("https://api.github.com/x").mock(return_value=httpx.Response(403, text=TOKEN))
    with pytest.raises(GitHubError) as exc:
        client.get("/x")
    assert TOKEN not in str(exc.value)
    assert TOKEN not in caplog.text


@respx.mock
def test_sends_token_and_api_version(client):
    route = respx.get("https://api.github.com/x").mock(return_value=httpx.Response(200, json={}))
    client.get("/x")
    request = route.calls.last.request
    assert request.headers["Authorization"] == f"Bearer {TOKEN}"
    assert request.headers["X-GitHub-Api-Version"] == "2022-11-28"


@respx.mock
def test_graphql_keeps_partial_errors(client):
    respx.post("https://api.github.com/graphql").mock(
        return_value=httpx.Response(
            200, json={"data": {"r0": None}, "errors": [{"type": "NOT_FOUND", "path": ["r0"]}]}
        )
    )
    data, errors = client.graphql('query { r0: repository(owner: "a", name: "b") { id } }')
    assert data == {"r0": None}
    assert errors[0]["type"] == "NOT_FOUND"


@respx.mock
def test_graphql_without_data_raises(client):
    respx.post("https://api.github.com/graphql").mock(
        return_value=httpx.Response(200, json={"errors": [{"message": "bad query"}]})
    )
    with pytest.raises(GitHubError, match="bad query"):
        client.graphql("query { nope }")


@respx.mock
def test_search_paginates_and_throttles():
    sleeps: list[float] = []
    now = [0.0]

    def clock():
        return now[0]

    def sleep(seconds):
        sleeps.append(seconds)
        now[0] += seconds

    client = GitHubClient(TOKEN, sleep=sleep, clock=clock)
    page1 = {"total_count": 150, "items": [{"full_name": f"o/r{i}"} for i in range(100)]}
    page2 = {"total_count": 150, "items": [{"full_name": f"o/r{i}"} for i in range(100, 150)]}
    route = respx.get("https://api.github.com/search/repositories").mock(
        side_effect=[httpx.Response(200, json=page1), httpx.Response(200, json=page2)]
    )
    items = client.search_repositories("topic:ps5", max_results=500)
    assert len(items) == 150
    assert route.call_count == 2
    assert sleeps == [pytest.approx(2.1)]  # second search waits for the interval
    assert route.calls[0].request.url.params["sort"] == "updated"
    client.close()


@respx.mock
def test_get_follows_the_redirect_of_a_renamed_repo(client):
    respx.get("https://api.github.com/repos/a/old/releases").mock(
        return_value=httpx.Response(
            301, headers={"Location": "https://api.github.com/repositories/1/releases?per_page=100"}
        )
    )
    moved = respx.get("https://api.github.com/repositories/1/releases").mock(
        return_value=httpx.Response(200, json=[{"id": 1}])
    )
    assert client.get("/repos/a/old/releases", {"per_page": 100}) == [{"id": 1}]
    assert moved.calls.last.request.headers["Authorization"] == f"Bearer {TOKEN}"


@respx.mock
def test_redirect_to_another_host_never_carries_the_token(client):
    respx.get("https://api.github.com/x").mock(
        return_value=httpx.Response(302, headers={"Location": "https://example.org/x"})
    )
    other = respx.get("https://example.org/x").mock(return_value=httpx.Response(200, json={}))
    client.get("/x")
    assert "Authorization" not in other.calls.last.request.headers
