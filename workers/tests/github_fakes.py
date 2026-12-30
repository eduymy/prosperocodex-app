"""In-memory fake of the GitHub API endpoints used by SPEC002, mounted with respx."""

import base64
import json
import re
from dataclasses import dataclass, field
from urllib.parse import parse_qs

import httpx

_ALIAS = re.compile(r'r(\d+): repository\(owner: ("(?:[^"\\]|\\.)*"), name: ("(?:[^"\\]|\\.)*")\)')


@dataclass
class FakeRepo:
    full_name: str
    stars: int = 10
    archived: bool = False
    readme: str | None = "# Readme"
    readme_date: str = "2026-11-01T10:00:00Z"
    commits_30d: int = 5
    releases: list[dict] = field(default_factory=list)
    pushed_at: str = "2026-12-10T00:00:00Z"


def release(
    rid: int, tag: str, body: str = "", prerelease: bool = False, date: str = "2026-12-01T00:00:00Z"
):
    return {
        "id": rid,
        "tag_name": tag,
        "name": tag,
        "body": body,
        "prerelease": prerelease,
        "draft": False,
        "html_url": f"https://github.com/x/releases/{tag}",
        "published_at": date,
        "author": {"login": "dev"},
    }


class FakeGitHub:
    def __init__(self, repos: list[FakeRepo]):
        self.repos = {r.full_name.lower(): r for r in repos}
        self.search_results: dict[str, list[dict]] = {}  # substring of q -> items
        self.search_queries: list[str] = []

    def mount(self, router) -> dict:
        routes = {
            "graphql": router.post("https://api.github.com/graphql").mock(
                side_effect=self._graphql
            ),
            "readme": router.get(url__regex=r".*/repos/[^/]+/[^/]+/readme$").mock(
                side_effect=self._readme
            ),
            "commits": router.get(url__regex=r".*/repos/[^/]+/[^/]+/commits.*").mock(
                side_effect=self._commits
            ),
            "releases": router.get(url__regex=r".*/repos/[^/]+/[^/]+/releases.*").mock(
                side_effect=self._releases
            ),
            "search": router.get(url__regex=r".*/search/repositories.*").mock(
                side_effect=self._search
            ),
        }
        return routes

    def _repo(self, request) -> FakeRepo | None:
        owner, name = request.url.path.split("/")[2:4]
        return self.repos.get(f"{owner}/{name}".lower())

    def _graphql(self, request):
        query = json.loads(request.content)["query"]
        data = {}
        for idx, owner, name in _ALIAS.findall(query):
            r = self.repos.get(f"{json.loads(owner)}/{json.loads(name)}".lower())
            data[f"r{idx}"] = (
                None
                if r is None
                else {
                    "nameWithOwner": r.full_name,
                    "description": f"{r.full_name} description",
                    "url": f"https://github.com/{r.full_name}",
                    "isArchived": r.archived,
                    "pushedAt": r.pushed_at,
                    "stargazerCount": r.stars,
                    "forkCount": 2,
                    "issues": {"totalCount": 1},
                    "licenseInfo": {"spdxId": "GPL-3.0"},
                    "repositoryTopics": {"nodes": [{"topic": {"name": "ps5"}}]},
                    "releases": {"totalCount": len(r.releases)},
                    "latestRelease": (
                        {
                            "tagName": r.releases[0]["tag_name"],
                            "publishedAt": r.releases[0]["published_at"],
                        }
                        if r.releases
                        else None
                    ),
                    "defaultBranchRef": {
                        "target": {
                            "committedDate": "2026-12-09T00:00:00Z",
                            "history": {"totalCount": r.commits_30d},
                        }
                    },
                }
            )
        errors = [{"type": "NOT_FOUND", "path": [k]} for k, v in data.items() if v is None]
        return httpx.Response(200, json={"data": data, **({"errors": errors} if errors else {})})

    def _readme(self, request):
        r = self._repo(request)
        if r is None or r.readme is None:
            return httpx.Response(404)
        return httpx.Response(
            200,
            json={
                "path": "README.md",
                "sha": "abc",
                "html_url": f"https://github.com/{r.full_name}#readme",
                "content": base64.b64encode(r.readme.encode()).decode(),
            },
        )

    def _commits(self, request):
        r = self._repo(request)
        return httpx.Response(200, json=[{"commit": {"committer": {"date": r.readme_date}}}])

    def _releases(self, request):
        r = self._repo(request)
        if r is None:
            return httpx.Response(404)
        per_page = int(request.url.params.get("per_page", 30))
        start = (int(request.url.params.get("page", 1)) - 1) * per_page
        return httpx.Response(200, json=r.releases[start : start + per_page])

    def _search(self, request):
        q = parse_qs(request.url.query.decode())["q"][0]
        self.search_queries.append(q)
        items = []
        for key, results in self.search_results.items():
            if key in q:
                items.extend(results)
        return httpx.Response(200, json={"total_count": len(items), "items": items})


def search_item(full_name, *, stars=5, pushed="2026-12-01T00:00:00Z", fork=False, archived=False):
    return {
        "full_name": full_name,
        "description": f"{full_name} desc",
        "html_url": f"https://github.com/{full_name}",
        "stargazers_count": stars,
        "pushed_at": pushed,
        "fork": fork,
        "archived": archived,
        "topics": ["ps5"],
    }
