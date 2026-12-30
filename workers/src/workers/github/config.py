"""GitHub configuration (SPEC002 / RF1), read from the database since SPEC006 (RF5, RF6).

Tracked repos come from `github_repos where tracked`, ignored ones from the review queue
(`github_candidates.state = 'ignored'`) and the discovery searches from the github_discovery_*
tables. The admin panel edits them; `parse_config` validates the result as it did the YAML.
"""

import re
from dataclasses import dataclass, field, replace

import psycopg

# Categories live in `repo_categories` (SPEC016); the FK on github_repos.category guarantees that
# every stored value exists, so here we only check the shape of the slug.
_CATEGORY = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_REPO = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}$")
_TOPIC = re.compile(r"^[a-z0-9][a-z0-9_-]{0,49}(?:\+[a-z0-9][a-z0-9_-]{0,49})*$")


class ConfigError(ValueError):
    pass


@dataclass(frozen=True)
class TrackedRepo:
    repo: str
    category: str


@dataclass(frozen=True)
class TopicGroup:
    name: str
    sensitive: bool
    topics: tuple[str, ...]


@dataclass(frozen=True)
class Discovery:
    max_age_days: int = 180
    max_results_per_query: int = 100
    min_stars: int = 10
    summary_limit: int = 50
    topic_groups: tuple[TopicGroup, ...] = ()
    text_queries: tuple[str, ...] = ()


@dataclass(frozen=True)
class GitHubConfig:
    tracked: tuple[TrackedRepo, ...]
    ignored: frozenset[str] = field(default_factory=frozenset)  # lower-case full names
    discovery: Discovery = field(default_factory=Discovery)
    unfollowed: frozenset[str] = frozenset()  # catalog repos no longer tracked (SPEC030 / D10)

    @property
    def tracked_names(self) -> frozenset[str]:
        return frozenset(t.repo.lower() for t in self.tracked)


def _repo(value: object, where: str) -> str:
    if not isinstance(value, str) or not _REPO.match(value):
        raise ConfigError(f"{where}: invalid repo {value!r} (expected owner/name)")
    return value


def parse_config(data: object) -> GitHubConfig:
    if not isinstance(data, dict):
        raise ConfigError("config must be a mapping")

    tracked: list[TrackedRepo] = []
    seen: set[str] = set()
    for i, item in enumerate(data.get("tracked") or []):
        if not isinstance(item, dict):
            raise ConfigError(f"tracked[{i}] must be a mapping")
        repo = _repo(item.get("repo"), f"tracked[{i}]")
        category = item.get("category")
        if not isinstance(category, str) or not _CATEGORY.match(category):
            raise ConfigError(
                f"tracked[{i}] {repo}: invalid category {category!r} (expected a category slug)"
            )
        if repo.lower() in seen:
            raise ConfigError(f"tracked[{i}] {repo}: duplicated")
        seen.add(repo.lower())
        tracked.append(TrackedRepo(repo=repo, category=category))

    ignored: set[str] = set()
    for i, item in enumerate(data.get("ignored") or []):
        repo = _repo(item.get("repo") if isinstance(item, dict) else item, f"ignored[{i}]")
        key = repo.lower()
        if key in seen:
            raise ConfigError(f"ignored[{i}] {repo}: also listed in tracked")
        if key in ignored:
            raise ConfigError(f"ignored[{i}] {repo}: duplicated")
        ignored.add(key)

    return GitHubConfig(
        tracked=tuple(tracked),
        ignored=frozenset(ignored),
        discovery=_parse_discovery(data.get("discovery") or {}),
    )


def _parse_discovery(data: object) -> Discovery:
    if not isinstance(data, dict):
        raise ConfigError("discovery must be a mapping")
    max_age = data.get("max_age_days", 180)
    max_results = data.get("max_results_per_query", 100)
    if not isinstance(max_age, int) or max_age <= 0:
        raise ConfigError("discovery.max_age_days must be a positive integer")
    if not isinstance(max_results, int) or not 1 <= max_results <= 1000:
        raise ConfigError("discovery.max_results_per_query must be between 1 and 1000")
    min_stars = data.get("min_stars", 10)
    summary_limit = data.get("summary_limit", 50)
    if not isinstance(min_stars, int) or min_stars < 0:
        raise ConfigError("discovery.min_stars must be a non-negative integer")
    if not isinstance(summary_limit, int) or summary_limit < 1:
        raise ConfigError("discovery.summary_limit must be a positive integer")

    groups = []
    for i, g in enumerate(data.get("topic_groups") or []):
        if not isinstance(g, dict) or not g.get("name"):
            raise ConfigError(f"discovery.topic_groups[{i}] needs a name")
        topics = tuple(str(t) for t in g.get("topics") or [])
        bad = [t for t in topics if not _TOPIC.match(t)]
        if bad:
            raise ConfigError(f"discovery.topic_groups[{i}] invalid topics: {bad}")
        groups.append(TopicGroup(name=g["name"], sensitive=bool(g.get("sensitive")), topics=topics))

    queries = tuple(str(q).strip() for q in data.get("text_queries") or [] if str(q).strip())
    return Discovery(
        max_age_days=max_age,
        max_results_per_query=max_results,
        min_stars=min_stars,
        summary_limit=summary_limit,
        topic_groups=tuple(groups),
        text_queries=queries,
    )


def load_config(conn: psycopg.Connection) -> GitHubConfig:
    """Read the configuration edited from the admin panel and validate it."""
    tracked = [
        {"repo": repo, "category": category}
        for repo, category in conn.execute(
            "select full_name, category from public.github_repos where tracked "
            "order by lower(full_name)"
        ).fetchall()
    ]
    tracked_names = {t["repo"].lower() for t in tracked}
    ignored = [
        {"repo": repo}
        for (repo,) in conn.execute(
            "select full_name from public.github_candidates where state = 'ignored' "
            "order by lower(full_name)"
        ).fetchall()
        if repo.lower() not in tracked_names  # tracking wins over an old "ignored" decision
    ]
    settings = conn.execute(
        "select max_age_days, max_results_per_query, min_stars, summary_limit "
        "from public.github_discovery_settings where id = 1"
    ).fetchone()
    if settings is None:
        raise ConfigError("github_discovery_settings is empty")
    groups = [
        {"name": name, "sensitive": sensitive, "topics": list(topics)}
        for name, sensitive, topics in conn.execute(
            "select name, sensitive, topics from public.github_topic_groups where enabled "
            "order by name"
        ).fetchall()
    ]
    queries = [
        q
        for (q,) in conn.execute(
            "select query from public.github_text_queries where enabled order by lower(query)"
        ).fetchall()
    ]
    unfollowed = frozenset(
        name
        for (name,) in conn.execute(
            "select lower(full_name) from public.github_repos "
            "where not tracked and origin = 'catalog'"
        ).fetchall()
    )
    config = parse_config(
        {
            "tracked": tracked,
            "ignored": ignored,
            "discovery": {
                "max_age_days": settings[0],
                "max_results_per_query": settings[1],
                "min_stars": settings[2],
                "summary_limit": settings[3],
                "topic_groups": groups,
                "text_queries": queries,
            },
        }
    )
    return replace(config, unfollowed=unfollowed)
