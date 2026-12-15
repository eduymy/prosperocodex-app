from workers.redact import redact

DSN = "postgresql://postgres.abc:s3cr3t@aws-0-eu.pooler.supabase.com:5432/postgres"


def test_removes_explicit_secret():
    assert "s3cr3t" not in redact(f"failed for {DSN}", DSN)
    assert DSN not in redact(f"failed for {DSN}", DSN)


def test_removes_credentials_in_any_postgres_url():
    out = redact(f"error: {DSN}")
    assert "s3cr3t" not in out
    assert "postgres.abc" not in out
    assert "postgresql://***@aws-0-eu.pooler.supabase.com" in out


def test_removes_password_key_value():
    assert "s3cr3t" not in redact("host=x password=s3cr3t user=y")


def test_keeps_unrelated_text():
    assert redact("all good", None) == "all good"
