"""Pure validation of a model transcript before it is stored (SPEC008 / D6, CA3).

A transcript that fails is never saved as good data: the caller stores the failure reason
(`video_transcripts.reason`) and moves on. Reasons are short and stable.
"""

import re
from dataclasses import dataclass

from workers.ai.base import TranscriptResult

REASONS = ("bad_timestamp", "unordered", "out_of_range", "empty", "low_coverage", "too_few_words")

OVERLAP_TOLERANCE = 3  # seconds of rounding between one segment's end and the next start
DURATION_MARGIN = 5  # seconds a segment may go past the video duration
MIN_COVERAGE = 0.9
MIN_WORDS_PER_MINUTE = 40

_MMSS = re.compile(r"^(\d{1,2}):([0-5]\d)$")
_HMMSS = re.compile(r"^(\d{1,2}):([0-5]\d):([0-5]\d)$")


@dataclass(frozen=True)
class Segment:
    start_seconds: int
    end_seconds: int
    text: str


def parse_timestamp(value: object) -> int:
    """ "MM:SS" or "H:MM:SS" to seconds. Integers, other formats and seconds >= 60 raise
    ValueError (Flash-Lite writes bare integers as MMSS: 820 for 500 s)."""
    if not isinstance(value, str):
        raise ValueError("timestamp must be a string")
    text = value.strip()
    if m := _MMSS.match(text):
        return int(m[1]) * 60 + int(m[2])
    if m := _HMMSS.match(text):
        return int(m[1]) * 3600 + int(m[2]) * 60 + int(m[3])
    raise ValueError(f"bad timestamp: {value!r}")


def validate_transcript(result: TranscriptResult, duration_seconds: int) -> list[Segment] | str:
    """The clean segments, or the reason (one of REASONS) why the transcript is rejected."""
    parsed: list[tuple[int, int, object]] = []
    for raw in result.segments:
        try:
            parsed.append((parse_timestamp(raw.start), parse_timestamp(raw.end), raw.text))
        except ValueError:
            return "bad_timestamp"
    if not parsed:
        return "empty"

    previous_start, previous_end = 0, 0
    for start, end, _ in parsed:
        if end <= start or start < previous_start or start < previous_end - OVERLAP_TOLERANCE:
            return "unordered"
        previous_start, previous_end = start, max(previous_end, end)

    if any(end > duration_seconds + DURATION_MARGIN for _, end, _ in parsed):
        return "out_of_range"

    segments: list[Segment] = []
    for start, end, text in parsed:
        if not isinstance(text, str) or not text.strip():
            return "empty"
        segments.append(Segment(start, end, text.strip()))

    if segments[-1].end_seconds < MIN_COVERAGE * duration_seconds:
        return "low_coverage"
    words = sum(len(s.text.split()) for s in segments)
    if words < MIN_WORDS_PER_MINUTE * duration_seconds / 60:
        return "too_few_words"
    return segments
