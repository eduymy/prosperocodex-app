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
