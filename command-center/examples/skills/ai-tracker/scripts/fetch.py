"""Deterministic fetch step for the ai-tracker routine (no Claude, no tokens).

Checks the feeds in ../channels.json for videos not seen before, pulls transcripts
(youtube-transcript-api, optional) and prints ONE markdown digest to stdout.

Exit codes: 0 = digest printed, 10 = nothing new (the runner then skips Claude), other = error.
Seen video ids are saved to ../data/seen.json as soon as the digest is built; a copy of every
digest goes to ../data/digests/<date>.md so a failed Claude step never loses the content.

channels.json:
  {"feeds": [{"name": "Some channel",
              "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCxxxxxxxx"}],
   "lookback_days": 3, "max_items": 5, "max_transcript_chars": 30000}
"""
from __future__ import annotations

import json
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parent.parent
CONFIG = SKILL_DIR / "channels.json"
DATA_DIR = SKILL_DIR / "data"
SEEN = DATA_DIR / "seen.json"
NO_NEW_EXIT = 10
MAX_FEED_BYTES = 2 * 1024 * 1024
NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}


def http_get(url: str) -> bytes:
    if not url.startswith("https://"):
        raise ValueError("feed urls must be https")
    req = urllib.request.Request(url, headers={"User-Agent": "command-center-ai-tracker/1"})
    with urllib.request.urlopen(req, timeout=20) as resp:  # noqa: S310 - https enforced above
        return resp.read(MAX_FEED_BYTES)


def get_transcript(video_id: str) -> str | None:
    """Plain-text transcript, or None when unavailable / library not installed."""
    try:
        from youtube_transcript_api import YouTubeTranscriptApi  # type: ignore
    except ImportError:
        return None
    try:
        if hasattr(YouTubeTranscriptApi, "get_transcript"):
            parts = YouTubeTranscriptApi.get_transcript(video_id)
            return " ".join(p["text"] for p in parts)
        fetched = YouTubeTranscriptApi().fetch(video_id)
        return " ".join(sn.text for sn in fetched)
    except Exception:  # noqa: BLE001 - captions disabled, blocked, etc.
        return None


def parse_feed(xml_bytes: bytes, feed_name: str) -> list[dict]:
    root = ET.fromstring(xml_bytes)
    items = []
    for entry in root.findall("a:entry", NS):
        vid = entry.findtext("yt:videoId", default="", namespaces=NS)
        link = entry.find("a:link[@rel='alternate']", NS)
        url = link.get("href") if link is not None else ""
        items.append({
            "id": vid or url,
            "video_id": vid,
            "title": (entry.findtext("a:title", default="", namespaces=NS) or "").strip(),
            "published": entry.findtext("a:published", default="", namespaces=NS),
            "url": url,
            "feed": feed_name,
        })
    return items


def select_new(items: list[dict], seen: set[str], now: datetime, lookback_days: int, max_items: int) -> list[dict]:
    cutoff = now - timedelta(days=lookback_days)
    fresh = []
    for it in items:
        if not it["id"] or it["id"] in seen:
            continue
        try:
            when = datetime.fromisoformat(it["published"].replace("Z", "+00:00"))
        except ValueError:
            continue
        if when >= cutoff:
            fresh.append(it)
    fresh.sort(key=lambda i: i["published"], reverse=True)
    return fresh[:max_items]


def build_digest(items: list[dict], max_chars: int, now: datetime) -> str:
    out = [f"# New videos ({now.date().isoformat()})", ""]
    for it in items:
        out += [f"## {it['title']}", f"- Channel/feed: {it['feed']}", f"- URL: {it['url']}",
                f"- Published: {it['published']}", ""]
        text = it.get("transcript")
        if text:
            clipped = text[:max_chars]
            out.append("Transcript" + (" (truncated)" if len(text) > max_chars else "") + ":")
            out.append(clipped)
        else:
            out.append("Transcript: unavailable (title and link only).")
        out.append("")
    return "\n".join(out)


def load_seen() -> set[str]:
    try:
        return set(json.loads(SEEN.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return set()


def main() -> int:
    try:
        cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
        feeds = cfg["feeds"]
    except (OSError, ValueError, KeyError) as exc:
        print(f"cannot read channels.json: {exc}", file=sys.stderr)
        return 1
    lookback = int(cfg.get("lookback_days", 3))
    max_items = int(cfg.get("max_items", 5))
    max_chars = int(cfg.get("max_transcript_chars", 30000))
    now = datetime.now(timezone.utc)
    seen = load_seen()

    candidates: list[dict] = []
    failures = 0
    for feed in feeds:
        try:
            candidates += parse_feed(http_get(feed["url"]), feed.get("name", feed["url"]))
        except Exception as exc:  # noqa: BLE001 - one bad feed must not stop the others
            failures += 1
            print(f"feed failed ({feed.get('name', '?')}): {type(exc).__name__}", file=sys.stderr)
    if failures and failures == len(feeds):
        return 1

    fresh = select_new(candidates, seen, now, lookback, max_items)
    if not fresh:
        return NO_NEW_EXIT
    for it in fresh:
        it["transcript"] = get_transcript(it["video_id"]) if it["video_id"] else None

    digest = build_digest(fresh, max_chars, now)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "digests").mkdir(exist_ok=True)
    (DATA_DIR / "digests" / f"{now.date().isoformat()}.md").write_text(digest, encoding="utf-8")
    SEEN.write_text(json.dumps(sorted(seen | {i["id"] for i in fresh})), encoding="utf-8")
    sys.stdout.buffer.write(digest.encode("utf-8"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
