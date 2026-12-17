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
