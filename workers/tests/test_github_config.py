import pytest

from workers.github.config import ConfigError, load_config, parse_config


def test_seed_config_is_valid():
    config = load_config()
    assert len(config.tracked) == 10
    assert "ntfargo/relapse-exploit" in config.tracked_names
    groups = {g.name: g for g in config.discovery.topic_groups}
    assert groups["juegos-dumpers-formatos"].sensitive
    assert groups["trucos"].sensitive
    assert not groups["general"].sensitive
    assert "homebrew" not in groups["general"].topics  # only combined with ps5
    assert "homebrew+ps5" in groups["general"].topics


def _cfg(**overrides):
    data = {"tracked": [{"repo": "a/b", "category": "hen"}], "ignored": [], "discovery": {}}
    data.update(overrides)
    return data


def test_invalid_category():
    with pytest.raises(ConfigError, match="invalid category"):
        parse_config(_cfg(tracked=[{"repo": "a/b", "category": "warez"}]))


def test_duplicated_repo_is_case_insensitive():
    tracked = [{"repo": "a/b", "category": "hen"}, {"repo": "A/B", "category": "tools"}]
    with pytest.raises(ConfigError, match="duplicated"):
        parse_config(_cfg(tracked=tracked))


def test_repo_both_tracked_and_ignored():
    with pytest.raises(ConfigError, match="also listed in tracked"):
        parse_config(_cfg(ignored=[{"repo": "A/b", "reason": "x"}]))


@pytest.mark.parametrize("repo", ["no-slash", "a/b/c", "", None, "a b/c"])
def test_invalid_repo_format(repo):
    with pytest.raises(ConfigError, match="invalid repo"):
        parse_config(_cfg(tracked=[{"repo": repo, "category": "hen"}]))


def test_invalid_topic():
    discovery = {"topic_groups": [{"name": "g", "topics": ["ok", "Bad Topic"]}]}
    with pytest.raises(ConfigError, match="invalid topics"):
        parse_config(_cfg(discovery=discovery))


def test_invalid_limits():
    with pytest.raises(ConfigError, match="max_age_days"):
        parse_config(_cfg(discovery={"max_age_days": 0}))
    with pytest.raises(ConfigError, match="max_results_per_query"):
        parse_config(_cfg(discovery={"max_results_per_query": 5000}))


def test_discovery_defaults_and_limits():
    d = parse_config(_cfg()).discovery
    assert (d.min_stars, d.summary_limit) == (10, 50)
    with pytest.raises(ConfigError, match="min_stars"):
        parse_config(_cfg(discovery={"min_stars": -1}))
    with pytest.raises(ConfigError, match="summary_limit"):
        parse_config(_cfg(discovery={"summary_limit": 0}))
