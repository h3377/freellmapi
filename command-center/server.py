"""Local Command Center (MVP): System Status card + Skills Deck running `claude -p`.

Security model (same pattern as local_agent/webchat.py):
  * binds 127.0.0.1 only
  * every request must carry the exact Host header 127.0.0.1:<port>
  * every /api/* call needs the per-run X-Token embedded in the served page
  * subprocesses are started with shell=False and a fixed argv; the only
    user-influenced element is the prompt, passed as ONE argv element
  * the server never reads .env/tokens and never echoes environment variables
"""
from __future__ import annotations

import hmac
import os
import re
import secrets
import shutil
import subprocess
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, Field

APP_DIR = Path(__file__).resolve().parent
CC_HOME = Path(os.environ.get("CC_HOME", APP_DIR.parent)).resolve()
SKILLS_DIR = CC_HOME / "skills"
STATUS_FILE = CC_HOME / "MASTERMIND_STATUS.md"
MASTERMIND_PS1 = CC_HOME / "Mastermind.ps1"
RUNS_DIR = APP_DIR / "runs"
AUDIT_LOG = RUNS_DIR / "audit.log"

PORT = int(os.environ.get("CC_PORT", "5500"))
CLAUDE_BIN = os.environ.get("CC_CLAUDE", "claude")
POWERSHELL_BIN = os.environ.get("CC_POWERSHELL", "powershell")

MODELS = {"sonnet", "opus", "haiku"}
EFFORTS = {"low", "medium", "high"}
MAX_TASK_CHARS = 2000
MAX_OUTPUT_BYTES = int(os.environ.get("CC_MAX_OUTPUT", 200 * 1024))
JOB_TIMEOUT_S = int(os.environ.get("CC_JOB_TIMEOUT", 300))
RERUN_TIMEOUT_S = 120
MAX_SKILL_FILE_BYTES = 64 * 1024
MAX_STATUS_FILE_BYTES = 512 * 1024
MAX_TURNS = 8
READ_ONLY_TOOLS = ["Read", "Grep"]
WRITE_TOOLS = ["Read", "Grep", "Edit", "Bash"]

TOKEN = secrets.token_urlsafe(32)
JOB_ID_RE = re.compile(r"^[0-9a-f]{32}$")

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

_jobs: dict[str, dict[str, Any]] = {}
_jobs_lock = threading.Lock()
_running_job: str | None = None


# --------------------------------------------------------------------------- guards
@app.middleware("http")
async def guard(request: Request, call_next):
    host = request.headers.get("host", "")
    if host != f"127.0.0.1:{PORT}":
        return JSONResponse({"error": "bad host"}, status_code=403)
    if request.url.path.startswith("/api/"):
        supplied = request.headers.get("x-token", "")
        if not hmac.compare_digest(supplied.encode(), TOKEN.encode()):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


# --------------------------------------------------------------------------- helpers
def _read_capped(path: Path, limit: int) -> str:
    with path.open("rb") as fh:
        raw = fh.read(limit)
    return raw.decode("utf-8", errors="replace").lstrip("\ufeff").replace("\r\n", "\n")


def _audit(skill: str, model: str, exit_code: int | str) -> None:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    line = f"{stamp}\tskill={skill}\tmodel={model}\texit={exit_code}\n"
    with AUDIT_LOG.open("a", encoding="utf-8", newline="\n") as fh:
        fh.write(line)


_PRESENT_RE = re.compile(r"(✅|✔|\bpresent\b|\bok\b|\bfound\b|\binstalled\b)", re.I)
_MISSING_RE = re.compile(r"(❌|✗|✘|\bmissing\b|\bnot found\b|\babsent\b)", re.I)
_ITEM_RE = re.compile(r"^\s*(?:[-*+]|\d+[.)]|\|)\s*(.+?)\s*\|?\s*$")


def parse_status(text: str) -> dict[str, Any]:
    """Tolerant parser: a list/table row marked present/missing becomes an item.

    A row that matches both (e.g. "Missing: foo (was present)") counts as missing.
    Rows that match neither, header separators and blank lines are ignored.
    """
    items: list[dict[str, str]] = []
    for line in text.split("\n"):
        m = _ITEM_RE.match(line)
        if not m:
            continue
        body = m.group(1)
        if re.fullmatch(r"[\s|:\-]+", body):
            continue
        if _MISSING_RE.search(body):
            state = "missing"
        elif _PRESENT_RE.search(body):
            state = "present"
        else:
            continue
        label = re.sub(r"[|]", " ", body)
        label = re.sub(r"(✅|✔|❌|✗|✘)", "", label)
        label = re.sub(r"\s+", " ", label).strip()[:200]
        items.append({"name": label, "state": state})
    return {
        "present": sum(1 for i in items if i["state"] == "present"),
        "missing": sum(1 for i in items if i["state"] == "missing"),
        "items": items,
    }


def scan_skills() -> list[dict[str, str]]:
    skills: list[dict[str, str]] = []
    if not SKILLS_DIR.is_dir():
        return skills
    for child in sorted(SKILLS_DIR.iterdir(), key=lambda p: p.name.lower()):
        skill_md = child / "SKILL.md"
        if child.is_symlink() or not child.is_dir() or not skill_md.is_file():
            continue
        text = _read_capped(skill_md, MAX_SKILL_FILE_BYTES)
        desc = ""
        in_front = text.startswith("---")
        for raw in text.split("\n")[1:] if in_front else text.split("\n"):
            line = raw.strip()
            if in_front and line == "---":
                in_front = False
                continue
            if in_front:
                if line.lower().startswith("description:"):
                    desc = line.split(":", 1)[1].strip().strip("\"'")
                    break
                continue
            if line and not line.startswith("#"):
                desc = line
                break
        skills.append({"name": child.name, "description": desc[:240]})
    return skills


# --------------------------------------------------------------------------- jobs
def _run_claude(job_id: str, skill: str, model: str, effort: str, prompt: str, tools: list[str]) -> None:
    global _running_job
    exe = shutil.which(CLAUDE_BIN) or CLAUDE_BIN
    argv = [
        exe, "-p", prompt,
        "--model", model,
        "--allowedTools", *tools,
        "--max-turns", str(MAX_TURNS),
    ]
    status, exit_code, out = "error", "n/a", b""
    truncated = timed_out = False
    try:
        proc = subprocess.Popen(
            argv, shell=False, cwd=str(CC_HOME),
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        )
        timer = threading.Timer(JOB_TIMEOUT_S, lambda: (_flag(), proc.kill()))
        flags = {"timeout": False}

        def _flag() -> None:
            flags["timeout"] = True

        timer.start()
        try:
            assert proc.stdout is not None
            while True:
                chunk = proc.stdout.read(4096)
                if not chunk:
                    break
                room = MAX_OUTPUT_BYTES - len(out)
                if len(chunk) > room:
                    out += chunk[: max(room, 0)]
                    truncated = True
                    proc.kill()
                    break
                out += chunk
            proc.wait()
        finally:
            timer.cancel()
        timed_out = flags["timeout"]
        exit_code = proc.returncode
        status = "timeout" if timed_out else ("done" if exit_code == 0 else "failed")
    except FileNotFoundError:
        out = b"claude CLI not found on PATH (set CC_CLAUDE to its full path)."
    except Exception as exc:  # noqa: BLE001 - surfaced to the UI as text only
        out = f"runner error: {type(exc).__name__}".encode()
    text = out.decode("utf-8", errors="replace")
    if truncated:
        text += "\n\n[output truncated at %d KB]" % (MAX_OUTPUT_BYTES // 1024)
    if timed_out:
        text += "\n\n[stopped: timeout after %d s]" % JOB_TIMEOUT_S
    try:
        RUNS_DIR.mkdir(parents=True, exist_ok=True)
        (RUNS_DIR / f"{job_id}.md").write_text(text, encoding="utf-8", newline="\n")
    except OSError:
        pass
    _audit(skill, model, exit_code)
    with _jobs_lock:
        _jobs[job_id].update(status=status, exit_code=exit_code, output=text, finished=time.time())
        _running_job = None


class RunRequest(BaseModel):
    skill: str = Field(max_length=120)
    model: str
    effort: str
    task: str = Field(default="", max_length=MAX_TASK_CHARS)
    allow_write: bool = False
    confirm_write: bool = False


# --------------------------------------------------------------------------- routes
@app.get("/", response_class=HTMLResponse)
async def index() -> HTMLResponse:
    nonce = secrets.token_urlsafe(16)
    html = (APP_DIR / "index.html").read_text(encoding="utf-8")
    html = html.replace("__TOKEN__", TOKEN).replace("__NONCE__", nonce)
    csp = (
        "default-src 'none'; connect-src 'self'; img-src 'self' data:; "
        f"style-src 'nonce-{nonce}'; script-src 'nonce-{nonce}'; base-uri 'none'; form-action 'none'"
    )
    return HTMLResponse(html, headers={"Content-Security-Policy": csp})


@app.get("/api/status")
async def api_status() -> dict[str, Any]:
    if not STATUS_FILE.is_file():
        return {"available": False, "present": 0, "missing": 0, "items": []}
    parsed = parse_status(_read_capped(STATUS_FILE, MAX_STATUS_FILE_BYTES))
    parsed["available"] = True
    parsed["updated"] = datetime.fromtimestamp(STATUS_FILE.stat().st_mtime, timezone.utc).isoformat(timespec="seconds")
    return parsed


@app.post("/api/status/rerun")
async def api_status_rerun() -> dict[str, Any]:
    if not MASTERMIND_PS1.is_file():
        raise HTTPException(404, "Mastermind.ps1 not found")
    exe = shutil.which(POWERSHELL_BIN) or POWERSHELL_BIN
    argv = [exe, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(MASTERMIND_PS1)]
    try:
        proc = subprocess.run(
            argv, shell=False, cwd=str(CC_HOME), stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=RERUN_TIMEOUT_S,
        )
    except subprocess.TimeoutExpired:
        raise HTTPException(504, "re-run timed out")
    except FileNotFoundError:
        raise HTTPException(500, "powershell not found")
    return {"exit_code": proc.returncode}


@app.get("/api/skills")
async def api_skills() -> dict[str, Any]:
    return {"skills": scan_skills()}


@app.post("/api/skills/run")
async def api_skills_run(req: RunRequest) -> dict[str, Any]:
    global _running_job
    if req.skill not in {s["name"] for s in scan_skills()}:
        raise HTTPException(400, "unknown skill")
    if req.model not in MODELS:
        raise HTTPException(400, "bad model")
    if req.effort not in EFFORTS:
        raise HTTPException(400, "bad effort")
    if "\x00" in req.task:
        raise HTTPException(400, "bad task")
    if req.allow_write and not req.confirm_write:
        raise HTTPException(400, "write access needs explicit confirmation")
    tools = WRITE_TOOLS if req.allow_write else READ_ONLY_TOOLS
    prompt = (
        f"Use the skill named '{req.skill}' (see skills/{req.skill}/SKILL.md). "
        f"Reasoning effort: {req.effort}.\nTask:\n{req.task.strip() or '(no extra task text)'}"
    )
    job_id = uuid.uuid4().hex
    with _jobs_lock:
        if _running_job is not None:
            raise HTTPException(409, "another job is running")
        _running_job = job_id
        _jobs[job_id] = {"status": "running", "skill": req.skill, "model": req.model,
                         "started": time.time(), "output": "", "exit_code": None}
    threading.Thread(
        target=_run_claude, args=(job_id, req.skill, req.model, req.effort, prompt, tools), daemon=True
    ).start()
    return {"job_id": job_id}


@app.get("/api/jobs/{job_id}")
async def api_job(job_id: str) -> dict[str, Any]:
    if not JOB_ID_RE.match(job_id):
        raise HTTPException(400, "bad job id")
    with _jobs_lock:
        job = _jobs.get(job_id)
        if job is None:
            raise HTTPException(404, "unknown job")
        return dict(job)


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
