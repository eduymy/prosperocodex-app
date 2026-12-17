"""Pure document chunking for the search index (SPEC007 RF1, RF9). No DB, no network.

Strategy by document kind:
- GitHub README (`external_id` ends with `readme`): split by Markdown headings (ignoring `#`
  inside fenced code blocks); tiny sections are merged with the next one when they fit;
  oversized sections are split by paragraphs, then sentences, then words, with overlap.
- GitHub release and YouTube video: a single chunk unless it exceeds `max_tokens`.

Every chunk starts with a context prefix (document title, plus the heading path for READMEs)
and a blank line. The prefix counts towards the size. Banned URLs are stripped (legal rule 5).

Token estimate: `ceil(words * 1.3)`, words being whitespace-separated. It is deterministic
and dependency-free; it slightly overestimates for English prose, which keeps chunks safe
under the embedding model limit. Computed with integers to avoid float drift.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from workers.legal import strip_banned_urls

README_SUFFIX = " — README"
_HEADING = re.compile(r"^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$")
_FENCE = re.compile(r"^ {0,3}(```|~~~)")
_SENTENCE_END = re.compile(r"(?<=[.!?])\s+")
_BLANK_LINES = re.compile(r"\n\s*\n+")


@dataclass(frozen=True)
class Chunk:
    ordinal: int
    content: str
    token_count: int


def count_words(text: str) -> int:
    return len(text.split())


def tokens_for_words(words: int) -> int:
    return -(-13 * words // 10)  # ceil(words * 1.3)


def estimate_tokens(text: str) -> int:
    return tokens_for_words(count_words(text))


def _max_words(tokens: int) -> int:
    return max(1, 10 * tokens // 13)  # largest w with ceil(1.3 w) <= tokens


def _normalize(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = "\n".join(re.sub(r"[ \t]+", " ", line).rstrip() for line in text.split("\n"))
    return _BLANK_LINES.sub("\n\n", text).strip()


@dataclass
class _Section:
    path: tuple[str, ...]
    text: str  # includes its own heading line

    @property
    def words(self) -> int:
        return count_words(self.text)


def _split_sections(markdown: str) -> list[_Section]:
    sections: list[_Section] = []
    stack: list[tuple[int, str]] = []
    path: tuple[str, ...] = ()
    lines: list[str] = []
    in_fence = False

    def flush() -> None:
        text = "\n".join(lines).strip()
        if text:
            sections.append(_Section(path, text))

    for line in markdown.split("\n"):
        if _FENCE.match(line):
            in_fence = not in_fence
        m = None if in_fence else _HEADING.match(line)
        if m:
            flush()
            lines = [line]
            level, name = len(m.group(1)), m.group(2).strip()
            while stack and stack[-1][0] >= level:
                stack.pop()
            stack.append((level, name))
            path = tuple(n for _, n in stack)
        else:
            lines.append(line)
    flush()
    return sections


def _merge_small(sections: list[_Section], budget: int) -> list[_Section]:
    """Join a tiny section (< budget/4 words) with the next one when both fit."""
    merged: list[_Section] = []
    for sec in sections:
        prev = merged[-1] if merged else None
        if prev and prev.words < budget // 4 and prev.words + sec.words <= budget:
            merged[-1] = _Section(prev.path, f"{prev.text}\n\n{sec.text}")
        else:
            merged.append(sec)
    return merged


def _units(text: str, budget: int) -> list[tuple[str, str]]:
    """Break text into (separator, piece) units, each of at most `budget` words."""
    units: list[tuple[str, str]] = []
    for para in re.split(r"\n\s*\n", text):
        para = para.strip()
        if not para:
            continue
        sep = "\n\n"
        if count_words(para) <= budget:
            units.append((sep, para))
            continue
        for sentence in _SENTENCE_END.split(para):
            if count_words(sentence) <= budget:
                units.append((sep, sentence))
            else:
                for word in sentence.split():
                    units.append((sep, word))
                    sep = " "
            sep = " "
    return units


def _pack(text: str, budget: int, overlap: int) -> list[str]:
    """Greedy pack of units into pieces of at most `budget` words, with word overlap."""
    if count_words(text) <= budget:
        return [text]
    units = _units(text, budget)
    overlap = min(overlap, budget // 2)
    pieces: list[str] = []
    cur: list[tuple[str, str]] = []
    cur_words = 0
    fresh = 0  # units in `cur` that are new (not overlap)

    def render(items: list[tuple[str, str]]) -> str:
        return "".join((s if i else "") + t for i, (s, t) in enumerate(items))

    for unit in units:
        w = count_words(unit[1])
        if cur and cur_words + w > budget:
            if fresh:
                pieces.append(render(cur))
            tail: list[tuple[str, str]] = []
            tail_words = 0
            for u in reversed(cur):
                uw = count_words(u[1])
                if tail_words + uw > overlap:
                    break
                tail.insert(0, u)
                tail_words += uw
            if tail_words + w > budget:
                tail, tail_words = [], 0
            cur, cur_words, fresh = tail, tail_words, 0
        cur.append(unit)
        cur_words += w
        fresh += 1
    if cur and fresh:
        pieces.append(render(cur))
    return pieces


def _prefix(title: str, path: tuple[str, ...], is_readme: bool, max_words: int) -> str:
    base = title.removesuffix(README_SUFFIX) if is_readme and path else title
    prefix = f"{base} — {' > '.join(path)}" if is_readme and path else base
    words = prefix.split()
    if len(words) > max_words // 2:  # never let the prefix starve the body
        prefix = " ".join(words[: max(1, max_words // 2)])
    return prefix


def chunk_document(
    source_kind: str,
    external_id: str,
    title: str,
    content: str,
    max_tokens: int = 400,
    overlap_tokens: int = 60,
) -> list[Chunk]:
    """Split a document into ordered chunks of at most `max_tokens` estimated tokens."""
    clean, _ = strip_banned_urls(content)
    clean = _normalize(clean)
    title = _normalize(strip_banned_urls(title)[0]).replace("\n", " ")
    if not clean:
        return []

    max_w = _max_words(max_tokens)
    overlap_w = min(10 * max(0, overlap_tokens) // 13, max_w // 2)
    is_readme = source_kind == "github" and external_id.rsplit(":", 1)[-1].endswith("readme")

    if is_readme:
        sections = _split_sections(clean)
        # budget for merging is approximate: prefix size varies per section
        sections = _merge_small(sections, max(1, max_w - count_words(title) - 8))
    else:
        sections = [_Section((), clean)]

    chunks: list[Chunk] = []
    for sec in sections:
        prefix = _prefix(title, sec.path, is_readme, max_w)
        body_budget = max(1, max_w - count_words(prefix))
        for piece in _pack(sec.text, body_budget, min(overlap_w, body_budget // 2)):
            text = f"{prefix}\n\n{piece}" if prefix else piece
            chunks.append(Chunk(len(chunks), text, estimate_tokens(text)))
    return chunks
