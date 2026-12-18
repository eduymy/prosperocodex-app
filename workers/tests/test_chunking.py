from workers.index.chunking import chunk_document, chunk_transcript, estimate_tokens

README_ID = "github:owner/repo:readme"
TITLE = "owner/repo — README"


def readme(content, **kw):
    return chunk_document("github", README_ID, TITLE, content, **kw)


def words(n, prefix="w"):
    return " ".join(f"{prefix}{i}" for i in range(n))


def test_splits_by_headings_with_context_prefix():
    md = (
        "# Repo\n\n"
        + words(30, "a")
        + "\n\n## Instalación\n\n"
        + words(30, "b")
        + "\n\n### Requisitos\n\n"
        + words(30, "c")
    )
    chunks = readme(md, max_tokens=60, overlap_tokens=10)
    assert [c.ordinal for c in chunks] == list(range(len(chunks)))
    last = chunks[-1].content
    assert last.startswith("owner/repo — Repo > Instalación > Requisitos\n\n")
    assert "c0" in last and "b0" not in last
    assert chunks[0].content.startswith("owner/repo — Repo\n\n")


def test_hash_inside_code_block_does_not_split():
    md = "# Top\n\nintro\n\n```bash\n# not a heading\necho hi\n```\n\nafter"
    chunks = readme(md)
    assert len(chunks) == 1
    assert "# not a heading" in chunks[0].content
    assert "Top > not a heading" not in chunks[0].content


def test_no_chunk_exceeds_max_tokens():
    md = "# A\n\n" + "\n\n".join(words(70, f"p{i}x") for i in range(6))
    md += "\n\n## B\n\n" + words(500, "long")  # a single huge paragraph
    for max_tokens in (40, 100, 400):
        for c in readme(md, max_tokens=max_tokens, overlap_tokens=15):
            assert c.token_count <= max_tokens
            assert c.token_count == estimate_tokens(c.content)


def test_overlap_between_consecutive_pieces():
    md = "# T\n\n" + words(300, "z")
    chunks = readme(md, max_tokens=100, overlap_tokens=26)  # 20 words overlap
    assert len(chunks) > 2
    for a, b in zip(chunks, chunks[1:], strict=False):
        tail = a.content.split("\n\n", 1)[1].split()[-20:]
        head = b.content.split("\n\n", 1)[1].split()[:20]
        assert tail == head
    # nothing lost: every word appears somewhere
    joined = " ".join(c.content for c in chunks)
    assert all(f"z{i}" in joined for i in range(300))


def test_small_sections_merge_and_empty_sections_dropped():
    md = "# A\n\nshort\n\n## Empty\n\n## B\n\nalso short"
    chunks = readme(md)
    assert len(chunks) == 1
    assert "short" in chunks[0].content and "also short" in chunks[0].content


def test_release_single_chunk_without_heading_path():
    chunks = chunk_document(
        "github", "github:owner/repo:release:42", "owner/repo v1.2", "v1.2\n\n# Notes\n\nfixes"
    )
    assert len(chunks) == 1
    assert chunks[0].content.startswith("owner/repo v1.2\n\n")
    assert "Notes" in chunks[0].content


def test_long_release_is_split():
    chunks = chunk_document(
        "github", "github:owner/repo:release:1", "owner/repo v1", words(400), max_tokens=100
    )
    assert len(chunks) > 1
    assert all(c.token_count <= 100 for c in chunks)


def test_youtube_video_single_chunk():
    chunks = chunk_document("youtube", "abc123", "Jailbreak 9.00", "Jailbreak 9.00\n\nTutorial")
    assert len(chunks) == 1
    assert chunks[0].content.startswith("Jailbreak 9.00\n\n")


def test_empty_document_has_no_chunks():
    assert readme("") == []
    assert readme("  \n\n \t") == []
    assert chunk_document("youtube", "x", "t", "") == []


def test_banned_url_removed():
    banned = "https://dlpsgame.com/games/foo.pkg"
    chunks = chunk_document("youtube", "v", "Video", f"Video\n\ndescarga {banned} ya")
    assert banned not in chunks[0].content
    assert "[enlace eliminado]" in chunks[0].content


def test_whitespace_is_normalized():
    chunks = chunk_document("youtube", "v", "Video", "a   b\t\tc\r\n\r\n\r\n\r\nd")
    assert chunks[0].content == "Video\n\na b c\n\nd"


def test_deterministic():
    md = "# A\n\n" + words(250) + "\n\n## B\n\n" + words(250, "q")
    assert readme(md, max_tokens=80, overlap_tokens=12) == readme(
        md, max_tokens=80, overlap_tokens=12
    )


# --- transcripts (SPEC008 T6) ---


def _segs(n, words=10, step=30):
    return [
        (i * step, (i + 1) * step, " ".join(f"w{i}x{j}" for j in range(words))) for i in range(n)
    ]


def test_transcript_groups_segments_and_keeps_first_start():
    chunks = chunk_transcript("Video", _segs(10), [], 60)
    assert len(chunks) > 1
    assert [c.ordinal for c in chunks] == list(range(len(chunks)))
    assert chunks[0].start_seconds == 0
    assert all(c.token_count <= 60 and c.token_count == estimate_tokens(c.content) for c in chunks)
    starts = [c.start_seconds for c in chunks]
    assert starts == sorted(starts) and set(starts) <= {i * 30 for i in range(10)}
    assert chunks[0].content.startswith("Video\n\n")  # no timestamp in the prefix
    assert "w0x0" in chunks[0].content and "w9x9" in chunks[-1].content


def test_transcript_never_crosses_a_chapter():
    chapters = [(0, "Intro"), (90, "Exploit")]
    chunks = chunk_transcript("Video", _segs(6), chapters, 400)  # all would fit in one chunk
    assert [c.start_seconds for c in chunks] == [0, 90]
    assert chunks[0].content.startswith("Video — Intro\n\n")
    assert chunks[1].content.startswith("Video — Exploit\n\n")
    assert "w2x0" in chunks[0].content and "w3x0" not in chunks[0].content
    assert "w3x0" in chunks[1].content


def test_transcript_segments_before_first_chapter_have_title_prefix_only():
    chunks = chunk_transcript("Video", _segs(4), [(60, "Later")], 400)
    assert chunks[0].content.startswith("Video\n\n") and chunks[0].start_seconds == 0
    assert chunks[1].content.startswith("Video — Later\n\n") and chunks[1].start_seconds == 60


def test_transcript_max_size_counts_the_prefix():
    title = "A fairly long video title with several words"
    chunks = chunk_transcript(title, _segs(30, words=7), [(0, "Chapter one")], 50)
    assert all(estimate_tokens(c.content) <= 50 for c in chunks)
    assert all(c.content.startswith(f"{title} — Chapter one\n\n") for c in chunks)


def test_transcript_long_segment_is_split_and_keeps_its_start():
    long_text = ". ".join(" ".join(f"s{i}w{j}" for j in range(8)) for i in range(20)) + "."
    segs = [(0, 30, "short intro"), (30, 120, long_text), (120, 150, "short outro")]
    chunks = chunk_transcript("V", segs, [], 40)
    assert all(c.token_count <= 40 for c in chunks)
    middle = [
        c for c in chunks if "s0w0" in c.content or "s19w7" in c.content or "s10w3" in c.content
    ]
    assert len(middle) >= 1
    pieces = [c for c in chunks if c.start_seconds == 30]
    assert len(pieces) > 1
    assert chunks[0].start_seconds == 0 and chunks[-1].start_seconds == 120
    joined = " ".join(c.content for c in pieces)
    assert all(f"s{i}w{j}" in joined for i in range(20) for j in range(8))


def test_transcript_without_chapters_and_empty_input():
    assert chunk_transcript("V", [], [], 400) == []
    assert chunk_transcript("V", [(0, 5, "   ")], [], 400) == []
    only = chunk_transcript("V", [(5, 10, "hello world")], [], 400)
    assert len(only) == 1 and only[0].start_seconds == 5 and only[0].content == "V\n\nhello world"


def test_transcript_strips_banned_urls():
    segs = [(0, 30, "get it at https://github.com/ps5/exploit and https://pirate.example/x")]
    from workers.legal import BANNED_DOMAINS

    banned = f"https://{sorted(BANNED_DOMAINS)[0]}/game.pkg"
    segs.append((30, 60, f"download {banned} now"))
    chunks = chunk_transcript("V", segs, [(0, f"Ch {banned}")], 400)
    text = " ".join(c.content for c in chunks)
    assert banned not in text and sorted(BANNED_DOMAINS)[0] not in text
    assert "github.com/ps5/exploit" in text
