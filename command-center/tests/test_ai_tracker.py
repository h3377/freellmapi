import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "examples/skills/ai-tracker/scripts/fetch.py"

FEED = b"""<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
 <entry><yt:videoId>AAA</yt:videoId><title>New one</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=AAA"/><published>2026-12-16T10:00:00+00:00</published></entry>
 <entry><yt:videoId>BBB</yt:videoId><title>Seen one</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=BBB"/><published>2026-12-16T09:00:00+00:00</published></entry>
 <entry><yt:videoId>CCC</yt:videoId><title>Too old</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=CCC"/><published>2026-11-01T09:00:00+00:00</published></entry>
</feed>"""
NOW = datetime(2026, 12, 17, 8, 0, tzinfo=timezone.utc)


@pytest.fixture()
def fetch(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("ai_fetch", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    monkeypatch.setattr(mod, "CONFIG", tmp_path / "channels.json")
    monkeypatch.setattr(mod, "DATA_DIR", tmp_path / "data")
    monkeypatch.setattr(mod, "SEEN", tmp_path / "data" / "seen.json")
    (tmp_path / "channels.json").write_text(json.dumps(
        {"feeds": [{"name": "Chan", "url": "https://example.test/feed"}], "max_items": 5}), encoding="utf-8")
    monkeypatch.setattr(mod, "http_get", lambda url: FEED)
    monkeypatch.setattr(mod, "get_transcript", lambda vid: f"transcript of {vid}")
    return mod


def test_parse_and_select(fetch):
    items = fetch.parse_feed(FEED, "Chan")
    assert [i["video_id"] for i in items] == ["AAA", "BBB", "CCC"]
    new = fetch.select_new(items, {"BBB"}, NOW, 3, 5)
    assert [i["video_id"] for i in new] == ["AAA"]  # BBB seen, CCC older than lookback
    assert len(fetch.select_new(items, set(), NOW, 3, 1)) == 1  # max_items cap


def test_digest_truncates_and_marks_missing_transcript(fetch):
    items = [{"title": "T", "feed": "F", "url": "u", "published": "p", "transcript": "x" * 50},
             {"title": "U", "feed": "F", "url": "u2", "published": "p", "transcript": None}]
    d = fetch.build_digest(items, 10, NOW)
    assert "(truncated)" in d and "x" * 11 not in d and "unavailable" in d


def test_main_exit_codes_and_seen_state(fetch, capsys, monkeypatch):
    monkeypatch.setattr(fetch, "datetime", type("D", (datetime,), {"now": classmethod(lambda cls, tz=None: NOW)}))
    assert fetch.main() == 0
    out = capsys.readouterr().out
    assert "New one" in out and "transcript of AAA" in out
    assert json.loads(fetch.SEEN.read_text()) == sorted(["AAA", "BBB"])
    assert (fetch.DATA_DIR / "digests" / "2026-12-17.md").exists()
    assert fetch.main() == fetch.NO_NEW_EXIT  # second run: nothing new


def test_main_all_feeds_failing_is_error(fetch, monkeypatch):
    def boom(url):
        raise OSError("down")
    monkeypatch.setattr(fetch, "http_get", boom)
    assert fetch.main() == 1


def test_http_get_requires_https(fetch):
    monkeypatch_get = importlib.util.spec_from_file_location("x", SCRIPT)
    mod = importlib.util.module_from_spec(monkeypatch_get)
    monkeypatch_get.loader.exec_module(mod)
    with pytest.raises(ValueError):
        mod.http_get("http://insecure.test/feed")
