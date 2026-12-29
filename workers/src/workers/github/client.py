"""Minimal GitHub API client: GraphQL + REST, retries and rate-limit handling (SPEC002 / T3)."""

import logging
import time
from collections.abc import Callable
from typing import Any

import httpx

from workers.redact import redact

log = logging.getLogger("workers.github")

API_URL = "https://api.github.com"
RETRYABLE_STATUS = {429, 500, 502, 503, 504}
MAX_WAIT_SECONDS = 90  # longer waits end the run cleanly; the next run continues


class GitHubError(RuntimeError):
    pass


class NotFoundError(GitHubError):
    pass


class RateLimitExhaustedError(GitHubError):
    """Quota exhausted for longer than we are willing to wait in this run."""


class GitHubClient:
    def __init__(
        self,
        token: str,
        *,
        base_url: str = API_URL,
        max_retries: int = 4,
        search_interval: float = 2.1,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.time,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._token = token
        self._max_retries = max_retries
        self._search_interval = search_interval
        self._sleep = sleep
        self._clock = clock
        self._last_search = float("-inf")
        self.calls = 0
        self._http = httpx.Client(
            base_url=base_url,
            headers={
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "prosperocodex-workers",
            },
            timeout=30,
            transport=transport,
        )

    def close(self) -> None:
        self._http.close()

    def __enter__(self) -> "GitHubClient":
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    # ---- public API -------------------------------------------------------------------------

    def graphql(self, query: str, variables: dict[str, Any] | None = None) -> tuple[dict, list]:
        """Run a GraphQL query. Returns (data, errors); partial errors (e.g. NOT_FOUND) are kept."""
        body = self._request(
            "POST", "/graphql", json={"query": query, "variables": variables or {}}
        )
        errors = body.get("errors") or []
        if body.get("data") is None:
            raise GitHubError(self._clean(f"GraphQL error: {errors}"))
        return body["data"], errors

    def get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        return self._request("GET", path, params=params)

    def search_repositories(self, query: str, max_results: int = 100) -> list[dict]:
        """Search repositories sorted by last update, up to max_results (≤ 1000)."""
        items: list[dict] = []
        page = 1
        per_page = min(100, max_results)
        while len(items) < max_results:
            self._throttle_search()
            body = self.get(
                "/search/repositories",
                {
                    "q": query,
                    "sort": "updated",
                    "order": "desc",
                    "per_page": per_page,
                    "page": page,
                },
            )
            batch = body.get("items") or []
            items.extend(batch)
            if len(batch) < per_page or page * per_page >= min(1000, body.get("total_count", 0)):
                break
            page += 1
        return items[:max_results]

    # ---- internals --------------------------------------------------------------------------

    def _clean(self, text: str) -> str:
        return redact(text, self._token)

    def _throttle_search(self) -> None:
        wait = self._last_search + self._search_interval - self._clock()
        if wait > 0:
            self._sleep(wait)
        self._last_search = self._clock()

    def _retry_wait(self, response: httpx.Response, attempt: int) -> float | None:
        """Seconds to wait before retrying, or None if the response is not retryable."""
        headers = response.headers
        rate_limited = response.status_code == 429 or (
            response.status_code == 403
            and ("retry-after" in headers or headers.get("x-ratelimit-remaining") == "0")
        )
        if rate_limited:
            if "retry-after" in headers:
                return float(headers["retry-after"])
            if "x-ratelimit-reset" in headers:
                return max(0.0, float(headers["x-ratelimit-reset"]) - self._clock()) + 1
            return 60.0
        if response.status_code in RETRYABLE_STATUS:
            return float(2**attempt)
        return None

    def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        for attempt in range(self._max_retries + 1):
            self.calls += 1
            try:
                # A renamed repo answers 301 to its new location (httpx drops the token if the host
                # changes).
                response = self._http.request(
                    method, path, follow_redirects=method == "GET", **kwargs
                )
            except httpx.TransportError as exc:
                if attempt == self._max_retries:
                    raise GitHubError(self._clean(f"{method} {path}: {exc}")) from None
                self._sleep(float(2**attempt))
                continue

            if response.status_code == 404:
                raise NotFoundError(f"{method} {path}: not found")
            if response.is_success:
                return response.json()

            wait = self._retry_wait(response, attempt)
            if wait is None:
                raise GitHubError(self._clean(f"{method} {path}: HTTP {response.status_code}"))
            if wait > MAX_WAIT_SECONDS:
                raise RateLimitExhaustedError(f"rate limit: retry in {int(wait)}s")
            if attempt == self._max_retries:
                if response.status_code in (403, 429):
                    raise RateLimitExhaustedError(f"{method} {path}: rate limited")
                raise GitHubError(f"{method} {path}: HTTP {response.status_code} after retries")
            log.warning(
                "%s %s: HTTP %s, retrying in %.1fs", method, path, response.status_code, wait
            )
            self._sleep(wait)
        raise AssertionError("unreachable")
