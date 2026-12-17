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


def test_github_jobs_require_a_token(monkeypatch):
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@127.0.0.1:1/nope")
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    assert main(["github-discover"]) == 2


def test_youtube_sync_requires_an_api_key(monkeypatch):
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@127.0.0.1:1/nope")
    monkeypatch.delenv("YOUTUBE_API_KEY", raising=False)
    assert main(["youtube-sync"]) == 2


def test_youtube_key_never_reaches_the_logs(monkeypatch, caplog):
    key = "AIzaSy-very-secret"
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", f"postgresql://u:p@127.0.0.1:1/{key}")
    monkeypatch.setenv("YOUTUBE_API_KEY", key)
    assert main(["youtube-sync"]) == 1
    assert key not in caplog.text


def test_index_requires_a_gemini_key(monkeypatch):
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@127.0.0.1:1/nope")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert main(["index"]) == 2


def test_gemini_key_never_reaches_the_logs(monkeypatch, caplog):
    key = "AIzaSy-gemini-secret"
    monkeypatch.setattr("workers.config.load_dotenv", lambda: None)
    monkeypatch.setenv("DATABASE_URL", f"postgresql://u:p@127.0.0.1:1/{key}")
    monkeypatch.setenv("GEMINI_API_KEY", key)
    assert main(["index"]) == 1
    assert key not in caplog.text
