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

## Routine costs and weekly caps · تكلفة الروتين وسقفها (ARMS Routines L2)
Every run now calls `claude -p ... --output-format json`. The server shows only the `result` text and writes the run's **cost (USD) and token count** into the audit line (`cost=0.620000\ttokens=41500`) and the run file's front matter. It still never writes the task text there.
- The Routines card ranks routines by **cost over the last 7 days**, most expensive first, and shows a total for every run that week.
- **Set cap** on a routine stores `"weekly_cap_usd": 4.0` in its JSON file. You can also write that key by hand. Once the last 7 days reach the cap, **Run now**, `POST /api/routines/run` (409) and `run_routine.py` (exit 4) all refuse to run it. It frees up again as old runs leave the 7-day window, or when you raise or remove the cap.
- The cap is checked **before** a run starts, so one run can go a little past it. That run then blocks the next one.
- The cost is what `claude` reports. On a subscription plan it is the API-price equivalent, not a bill, but it is still the right number to compare routines with.
- Older audit lines (without `cost=`) count as runs with no cost.

## Claude Desktop / Task Scheduler (command line)
```bash
python run_routine.py list
python run_routine.py daily
```
Takes a routine name only. Same limits as the page (read-only tools, timeout, size cap, audit line, one job at a time, shared lock). Exit codes: 0 ok, 1 failed/timeout, 2 unknown/invalid/disabled/usage, 3 another job running, 4 weekly cost cap reached.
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

## Windows launcher
Double-click `start-command-center.bat` (runs `start-command-center.ps1`): opens the page if the server is already up, otherwise starts `python server.py` minimized, waits for it, and opens `http://127.0.0.1:5500` (or `CC_PORT`). It asks you to `pip install fastapi uvicorn` if the packages are missing.

## Per-skill tools (`skills\<name>\tools.json`, optional)
```json
{"read_tools": ["mcp__Replit__search_apps"], "write_tools": ["mcp__Replit__publish_app"], "edit_bash": false}
```
- `read_tools` (Read/Grep/Glob or `mcp__server__tool`) are allowed in normal runs and in routines.
- `write_tools` (`mcp__server__tool` only) need the *Allow changes* checkbox + confirm. `edit_bash` (default false when the file exists, true when it does not) adds Edit and Bash in write mode.
- Anything else in the file (Bash, Write, odd strings) is dropped. A broken file is ignored.

## Replit skill
`examples\skills\replit\` uses the Replit connector already connected to your Claude account (tool names `mcp__Replit__*`; edit `tools.json` if yours differ, check with `/mcp` in Claude Code). Read-only: find apps, list/read files, publish status. Create/update/publish only with *Allow changes* + confirm. The Command Center stores no token and never reads `.env`; if the connector is missing locally, connect it in Claude instead of adding a token here. I did not use `cli-printing-press`: it is not something I could inspect, and the connector makes it unnecessary.

## Second Brain (`/brain`, linked from the header)
Cockpit view of your `.claude` folder: a link graph plus panels for notes/links, orphans, maturity (share of notes with 2+ links), velocity (notes changed in the last 7 days vs the 7 before), clusters, top hubs, missing notes and next actions.
- Files read (read-only, no symlinks, max 500): root `*.md` (incl. `CLAUDE.md`), `rules\**`, `skills\*\SKILL.md`, `agents\**`, `commands\**`. `command-center\` itself is excluded.
- Links found: `[[wikilinks]]` (case/space/hyphen-insensitive), `[text](file.md)`, `skills/<name>`-style path references, and mentions of skill/agent names (5+ characters). `[[x]]` with no matching note counts as a missing note.
- Hover a node to see its path and highlight its links. Colours: claude, rule, skill, agent, command, doc.

## cli-printing-press skill (plan-only by default)
`examples\skills\cli-printing-press\` wraps the third-party generator [mvanhorn/cli-printing-press](https://github.com/mvanhorn/cli-printing-press) (Go tool that builds a CLI and MCP server from an API spec). Normal runs only read (Read/Grep/Glob) and write a plan with a safety checklist. Installing or generating needs *Allow changes* + confirm (grants Edit and Bash). It is not vetted by this project: review the repo and the generated code before running either. Replit does not need it, because the connector covers Replit.

## Stop and Save as routine
- **Stop:** while a skill or routine runs (from the page), a Stop button appears. It kills the running `claude` or fetch script; the run ends as `stopped` (audit `exit=stopped`) and the lock is released. Runs started from `run_routine.py` stop with Ctrl+C instead.
- **Save as routine:** on each skill card, saves the current model, effort and task as `routines\<name>.json` (read-only runs, enabled, no fetch step; add `fetch` by hand). It asks before overwriting an existing file and refuses duplicate names.

## Mind · العقل (the main screen, `/`)
One screen with the knowledge graph in the center and Today, Health, Skills, Routines, Today's note and Recent outputs around it. Designed in Lovable with made-up sample data only, then brought home and wired to this server's API; nothing of yours was sent to Lovable.
- Graph: zoom, pan, click a note to see its links, filter by type; orphans sit in an outer ring.
- Health: checks grouped into Core files, Agents, Integrations and Hooks, folded by default.
- Ctrl+K opens the command palette (jump to a note, open a skill, run a routine). `/` focuses skill search. Ctrl+S saves the note.
- The older card dashboard is still at `/classic`, and the old graph page at `/brain`.
- The built app is committed in `ui/dist`, so the PC needs only Python. To change the UI: `cd ui`, `npm install`, `npm run build`.
- Security: scripts load only from this server (`script-src 'self'`, no inline scripts); the token is placed in a `<meta>` tag; all output is shown as text. Inline styles are allowed because the dialog library needs them.

## Daily widgets (top of the dashboard)
- **Today · اليوم:** live clock, the date in English and Arabic with the Hijri (Umm al-Qura) date, and tiles for today's runs (done / failed), routines that ran today out of those enabled, `.claude` notes changed since midnight, and open to-dos from today's note. Refreshes every minute.
- **Today's note · ملاحظة اليوم:** one plain-text note per day, saved to `command-center\notes\YYYY-MM-DD.md` (change with `CC_NOTES`). Saves on the Save button, Ctrl+S, or leaving the box. Lines like `- [ ] task` count as open to-dos, `- [x] task` as done. Max 20,000 characters; the folder is git-ignored.
- **Layout:** every card has ⠿ (drag, or focus it and use the arrow keys to move), ↔ (full width) and – (collapse). The layout is kept in this browser only (localStorage); **Reset layout** restores the default.

## Security notes
- The task text is sent to `claude` on **stdin**, never on the command line. On Windows `claude` is often a `.cmd` shim that runs through `cmd.exe`, which would treat `&`, `|`, `"` and newlines in a command-line argument as syntax. Only fixed words (model, tool names, one fixed instruction) are on the command line.
- Stop and timeout kill the whole process tree (`taskkill /T` on Windows), so a `.cmd` shim cannot leave `claude` running.
- Skill folders with unusual names (tabs, quotes, newlines) and symlinked `SKILL.md` files are ignored; the Second Brain scan skips folders that link outside the `.claude` folder.
- Anyone logged in to the same PC can open `127.0.0.1:5500` and get the page token. Do not run it on a shared machine.
