"""parse_config no longer owns a fixed category list (SPEC016 / RF7): the FK validates it."""

import pytest

from workers.github.config import ConfigError, parse_config


def _cfg(category: object):
    return parse_config({"tracked": [{"repo": "o/r", "category": category}]})


@pytest.mark.parametrize("slug", ["hen", "game-manager", "store", "my-new-category"])
def test_any_category_slug_is_accepted(slug):
    assert _cfg(slug).tracked[0].category == slug


@pytest.mark.parametrize("bad", [None, "", "Has Space", "UPPER", 3, "-x"])
def test_malformed_category_is_rejected(bad):
    with pytest.raises(ConfigError, match="invalid category"):
        _cfg(bad)
