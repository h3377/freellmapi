"""Command-line runner for Command Center routines (for Claude Desktop / Task Scheduler).

  python run_routine.py list
  python run_routine.py <routine-name>

Takes a routine NAME only (never free text or paths). Same safety rules as the web page:
read-only tools, timeout, output cap, audit line, one job at a time.
Exit codes: 0 ok, 1 run failed/timeout, 2 usage/unknown/invalid/disabled, 3 another job running,
4 the routine's weekly cost cap is reached.
"""
from __future__ import annotations

import sys
import uuid

import server


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: run_routine.py list | <routine-name>", file=sys.stderr)
        return 2
    routines = server.scan_routines()
    if argv[1] == "list":
        for r in routines:
            state = f"ERROR {r['error']}" if r["error"] else ("enabled" if r["enabled"] else "disabled")
            cap = r.get("weekly_cap_usd")
            print(f"{r['name']}\t{state}" + (f"\tcap ${cap:.2f}/week" if cap else ""))
        return 0
    match = next((r for r in routines if r["name"] == argv[1] and not r["error"]), None)
    if match is None:
        print("unknown or invalid routine", file=sys.stderr)
        return 2
    if not match["enabled"]:
        print("routine is disabled", file=sys.stderr)
        return 2
    if server.cap_reached(match):
        print("weekly cost cap reached for this routine", file=sys.stderr)
        return 4
    if not server.acquire_run_lock():
        print("another job is running", file=sys.stderr)
        return 3
    try:
        status, _code, text = server.run_job(
            uuid.uuid4().hex, match["skill"], match["model"], match["effort"], match["task"],
            server.tools_for(match["skill"], False), routine=match["name"], fetch=match.get("fetch"))
    finally:
        server.release_run_lock()
    sys.stdout.buffer.write(text.encode("utf-8", errors="replace") + b"\n")
    return 0 if status == "done" else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
