"""Keep connection strings and passwords out of logs and of ingestion_runs.error."""

import re

_URL_CREDENTIALS = re.compile(r"(postgres(?:ql)?://)[^@\s/]+@", re.IGNORECASE)
_PASSWORD_KV = re.compile(r"(password\s*=\s*)\S+", re.IGNORECASE)


def redact(text: str, *secrets: str | None) -> str:
    """Remove the given secrets and any credentials embedded in Postgres URLs."""
    for secret in secrets:
        if secret:
            text = text.replace(secret, "***")
    text = _URL_CREDENTIALS.sub(r"\1***@", text)
    return _PASSWORD_KV.sub(r"\1***", text)
