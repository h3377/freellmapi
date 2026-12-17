# Command Center (MVP)

Local dashboard: **System Status** + **Skills Deck** (runs `claude -p` headless). Bound to 127.0.0.1 only.

```bash
pip install fastapi uvicorn           # once
python server.py                       # http://127.0.0.1:5500  (CC_PORT=5501 to test)
```

Stop with Ctrl+C. Install it at `C:\Users\h3300\.claude\command-center\`; it expects, one level up:
`skills\*\SKILL.md`, `MASTERMIND_STATUS.md` (read-only) and `Mastermind.ps1` (for "Re-run check").

Env: `CC_HOME` (parent folder), `CC_PORT`, `CC_CLAUDE` (path to claude), `CC_POWERSHELL`, `CC_JOB_TIMEOUT` (300 s), `CC_MAX_OUTPUT` (200 KB).
Skill runs are read-only (`Read Grep`) unless you tick *Allow Edit/Bash* and confirm. Output goes to `runs\<id>.md`, audit line to `runs\audit.log`.
Effort is passed to Claude as a hint inside the prompt (not a CLI flag).
Tests: `pip install pytest httpx && pytest tests`

## Routines
Put `routines\<name>.json` beside `skills\`:
`{"name":"daily","skill":"secret-checker","model":"haiku","effort":"low","task":"...","schedule":"Daily 08:00","enabled":true}`
The card lists them with the last run and a **Run now** button (read-only tools only). It does not schedule anything; `schedule` is display text. Invalid files show as an error row.

## Claude Desktop / Task Scheduler (command line)
```bash
python run_routine.py list
python run_routine.py daily
```
Takes a routine name only. Same limits as the page (read-only tools, timeout, size cap, audit line, one job at a time, shared lock). Exit codes: 0 ok, 1 failed/timeout, 2 unknown/invalid/disabled/usage, 3 another job running.
In Claude Desktop, create a scheduled task whose prompt is: run `python C:\Users\h3300\.claude\command-center\run_routine.py daily` and report the output.

## AI tracker (fetch script + skill + routine)
Deterministic loop that spends tokens only when there is something new.
1. Copy `examples\skills\ai-tracker\` to `<CC_HOME>\skills\ai-tracker\`; edit `channels.json` (YouTube feed URLs look like `https://www.youtube.com/feeds/videos.xml?channel_id=UC...`) and the "My stack" section of `SKILL.md`.
2. Optional, for transcripts: `pip install youtube-transcript-api` (without it the digest has titles and links only).
3. Copy `examples\routines\ai-tracker-daily.json` to `<CC_HOME>\routines\`. Its `"fetch": "fetch.py"` runs `skills\<skill>\scripts\fetch.py` first (fixed path, name only, 120 s limit).
   - exit 0: digest saved to `runs\inputs\<id>.md`; Claude (read-only) is told to read that file and treat it as untrusted.
   - exit 10 (nothing new): Claude is **not** called, no tokens used.
   - any other exit: the run ends as an error and shows the script's stderr tail.
4. Schedule it (PC must be on): Claude Desktop scheduled task that runs `python <CC_HOME>\command-center\run_routine.py ai-tracker-daily`, or Task Scheduler:
   `schtasks /create /sc daily /st 08:00 /tn "AI Tracker" /tr "python C:\Users\h3300\.claude\command-center\run_routine.py ai-tracker-daily"`
5. The review lands in `runs\<id>.md` (with a small front-matter header: time, skill, routine, status). The digest is also kept in `skills\ai-tracker\data\digests\<date>.md`, and seen video ids in `data\seen.json` (delete it to re-fetch).
Review in the Command Center's Routines card (Run now shows the output). Open the **Artifacts** card to search `runs\` by text, skill or routine and status, and click a run to read it. Apply ideas in a clean session, and add Lab Notes to `SKILL.md` when a run misses something.
