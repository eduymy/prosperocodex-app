"""Load and validate workers/config/github_repos.yaml (SPEC002 / RF1)."""

import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

CATEGORIES = frozenset(
    {"hen", "exploit", "payload", "game-manager", "emulator", "themes", "network", "tools"}
)
DEFAULT_PATH = Path(__file__).resolve().parents[3] / "config" / "github_repos.yaml"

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
        if category not in CATEGORIES:
            raise ConfigError(
                f"tracked[{i}] {repo}: invalid category {category!r} "
                f"(valid: {', '.join(sorted(CATEGORIES))})"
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


def load_config(path: Path = DEFAULT_PATH) -> GitHubConfig:
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise ConfigError(f"cannot read {path.name}: {exc}") from exc
    return parse_config(data)
