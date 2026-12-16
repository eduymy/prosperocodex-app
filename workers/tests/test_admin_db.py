"""SPEC006 — workers read the panel's configuration from the database (CA4).

GitHub config (RF5, RF6), known repos for candidates, firmware matrix repo check and the
legal list shared by Python and SQL (RF9).
"""

import psycopg
import pytest

from workers.firmware_matrix.config import ConfigError as MatrixConfigError
from workers.firmware_matrix.config import load_matrix
from workers.github.config import load_config
from workers.jobs.alerts import known_repos
from workers.jobs.firmware import tracked_repos
from workers.legal import BANNED_DOMAINS

pytestmark = pytest.mark.db


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:  # autocommit off: everything is rolled back
        yield c
        c.rollback()


def test_github_config_comes_from_the_database(conn):
    conn.execute(
        "insert into public.github_candidates (full_name, state) values "
        "('pc-test/Ignored', 'ignored'), ('Blaze414/ps5-theme', 'ignored')"
    )
    conn.execute("update public.github_topic_groups set enabled = false where name = 'trucos'")
    conn.execute("update public.github_discovery_settings set min_stars = 25")

    config = load_config(conn)

    assert "ntfargo/relapse-exploit" in config.tracked_names  # seeded by the migration
    assert "pc-test/ignored" in config.ignored
    assert "blaze414/ps5-theme" not in config.ignored  # tracking wins over an old decision
    groups = {g.name: g for g in config.discovery.topic_groups}
    assert "trucos" not in groups  # disabled groups are not searched
    assert groups["juegos-dumpers-formatos"].sensitive
    assert config.discovery.min_stars == 25
    assert "ps5 homebrew in:name,description" in config.discovery.text_queries


def test_untracked_repos_leave_the_config(conn):
    conn.execute(
        "update public.github_repos set tracked = false where full_name = 'Swordpdf/PS5SX2'"
    )
    assert "swordpdf/ps5sx2" not in load_config(conn).tracked_names
    assert "swordpdf/ps5sx2" not in known_repos(conn)


def test_known_repos_include_ignored_candidates(conn):
    conn.execute(
        "insert into public.github_candidates (full_name, state) values ('X/Ignored', 'ignored')"
    )
    known = known_repos(conn)
    assert "x/ignored" in known
    assert "aydencharles/onionhen" in known


def test_firmware_matrix_repo_must_be_tracked_in_the_database(conn):
    load_matrix(tracked_repos=tracked_repos(conn))  # the repository matrix is valid
    conn.execute(
        "update public.github_repos set tracked = false where full_name = 'ntfargo/Relapse-Exploit'"
    )
    with pytest.raises(MatrixConfigError, match="not tracked in github_repos"):
        load_matrix(tracked_repos=tracked_repos(conn))


def test_legal_lists_match(conn):
    (sql_list,) = conn.execute("select public.banned_domains()").fetchone()
    assert set(sql_list) == set(BANNED_DOMAINS)
    for domain in BANNED_DOMAINS:
        (found,) = conn.execute(
            "select public.banned_domain(%s)", (f"https://sub.{domain}/x",)
        ).fetchone()
        assert found == domain
