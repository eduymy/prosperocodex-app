from workers.index.chunking import chunk_document, estimate_tokens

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
