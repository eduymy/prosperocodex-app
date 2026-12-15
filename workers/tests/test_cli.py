"""CLI behaviour that needs no database."""

from workers.cli import main


def test_missing_database_url_exits_non_zero(monkeypatch):
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert main(["healthcheck"]) == 2


def test_unreachable_database_exits_non_zero_without_leaking_url(monkeypatch, caplog):
    url = "postgresql://user:topsecret@127.0.0.1:1/nope"
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", url)
    assert main(["healthcheck"]) == 1
    assert "topsecret" not in caplog.text
    assert url not in caplog.text


def test_invalid_github_config_fails_before_touching_the_db(monkeypatch):
    from workers.github.config import ConfigError

    def broken():
        raise ConfigError("tracked[0] a/b: invalid category 'warez'")

    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@127.0.0.1:1/nope")
    monkeypatch.setenv("GITHUB_TOKEN", "t")
    monkeypatch.setattr("workers.cli.load_config", broken)
    assert main(["github-sync"]) == 2  # 1 would mean it tried to connect


def test_github_jobs_require_a_token(monkeypatch):
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@127.0.0.1:1/nope")
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    assert main(["github-discover"]) == 2
