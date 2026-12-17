"""Job entry point for SPEC007 (index)."""

import psycopg

from workers.ai.gemini import GeminiEmbeddings, GeminiLLM
from workers.config import ConfigError, Settings
from workers.index.run import run_index


def run(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    if not settings.gemini_api_key:
        raise ConfigError("GEMINI_API_KEY is not set")
    with (
        GeminiEmbeddings(settings.gemini_api_key) as embeddings,
        GeminiLLM(settings.gemini_api_key, model=settings.gemini_llm_model) as llm,
    ):
        run_index(conn, embeddings, llm, stats)
