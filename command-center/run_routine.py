"""Command-line runner for Command Center routines (for Claude Desktop / Task Scheduler).

  python run_routine.py list
  python run_routine.py <routine-name>

Takes a routine NAME only (never free text or paths). Same safety rules as the web page:
read-only tools, timeout, output cap, audit line, one job at a time.
Exit codes: 0 ok, 1 run failed/timeout, 2 usage/unknown/invalid/disabled, 3 another job running.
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
            print(f"{r['name']}\t{state}")
        return 0
    match = next((r for r in routines if r["name"] == argv[1] and not r["error"]), None)
    if match is None:
        print("unknown or invalid routine", file=sys.stderr)
        return 2
    if not match["enabled"]:
        print("routine is disabled", file=sys.stderr)
        return 2
    if not server.acquire_run_lock():
        print("another job is running", file=sys.stderr)
        return 3
    try:
        prompt = server._build_prompt(match["skill"], match["effort"], match["task"])
        status, _code, text = server.execute_claude(
            uuid.uuid4().hex, match["skill"], match["model"], match["effort"],
            prompt, server.READ_ONLY_TOOLS, routine=match["name"])
    finally:
        server.release_run_lock()
    sys.stdout.buffer.write(text.encode("utf-8", errors="replace") + b"\n")
    return 0 if status == "done" else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
