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


def test_firmware_check_validates_without_database(monkeypatch):
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert main(["firmware-sync", "--check"]) == 0  # the repository matrix is valid


def test_firmware_check_reports_an_invalid_matrix(monkeypatch, caplog):
    from workers.firmware_matrix.config import ConfigError

    def broken():
        raise ConfigError("entries[0] x: invalid kind 'warez'")

    monkeypatch.setitem(__import__("workers.cli").cli.CHECKS, "firmware-sync", broken)
    assert main(["firmware-sync", "--check"]) == 2
    assert "invalid kind 'warez'" in caplog.text


def test_invalid_firmware_matrix_fails_before_touching_the_db(monkeypatch):
    from workers.firmware_matrix.config import ConfigError

    def broken():
        raise ConfigError("boom")

    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@127.0.0.1:1/nope")
    monkeypatch.setitem(__import__("workers.cli").cli.CHECKS, "firmware-sync", broken)
    assert main(["firmware-sync"]) == 2  # 1 would mean it tried to connect


def test_check_is_only_for_jobs_with_offline_config():
    assert main(["healthcheck", "--check"]) == 2


def test_youtube_sync_requires_an_api_key(monkeypatch):
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@127.0.0.1:1/nope")
    monkeypatch.delenv("YOUTUBE_API_KEY", raising=False)
    assert main(["youtube-sync"]) == 2


def test_alerts_check_validates_without_database(monkeypatch):
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert main(["alerts-config-sync", "--check"]) == 0


def test_youtube_key_never_reaches_the_logs(monkeypatch, caplog):
    key = "AIzaSy-very-secret"
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", f"postgresql://u:p@127.0.0.1:1/{key}")
    monkeypatch.setenv("YOUTUBE_API_KEY", key)
    assert main(["youtube-sync"]) == 1
    assert key not in caplog.text
