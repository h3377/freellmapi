import importlib
import os
import stat
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
PORT = "5501"

STATUS = """# Mastermind status
- ✅ git
- ✅ node: present
- ❌ docker: missing
| tool | state |
|---|---|
| python | ✅ |
| ffmpeg | Missing |
- just a note
"""

STUB = """#!{py}
import sys, time, os
argv = sys.argv[1:]
prompt = argv[argv.index("-p") + 1]
if "SLEEP" in prompt:
    time.sleep(30)
if "FLOOD" in prompt:
    sys.stdout.write("x" * 100000)
    sys.stdout.flush()
print("ARGV:" + repr(argv))
"""


@pytest.fixture()
def cc(tmp_path, monkeypatch):
    home = tmp_path / "home"
    (home / "skills" / "secret-checker").mkdir(parents=True)
    (home / "skills" / "secret-checker" / "SKILL.md").write_text(
        "---\nname: secret-checker\ndescription: Finds leaked secrets\n---\nbody\n", encoding="utf-8")
    (home / "skills" / "plain").mkdir()
    (home / "skills" / "plain" / "SKILL.md").write_text("# Plain\nFirst line here\n", encoding="utf-8")
    (home / "skills" / "no-skill-md").mkdir()
    (home / "MASTERMIND_STATUS.md").write_text(STATUS, encoding="utf-8")
    stub = tmp_path / "claude_stub"
    stub.write_text(STUB.format(py=sys.executable), encoding="utf-8")
    stub.chmod(stub.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv("CC_HOME", str(home))
    monkeypatch.setenv("CC_PORT", PORT)
    monkeypatch.setenv("CC_CLAUDE", str(stub))
    monkeypatch.setenv("CC_JOB_TIMEOUT", "2")
    monkeypatch.setenv("CC_MAX_OUTPUT", "2048")
    monkeypatch.syspath_prepend(str(ROOT))
    sys.modules.pop("server", None)
    server = importlib.import_module("server")
    server.RUNS_DIR = tmp_path / "runs"
    server.AUDIT_LOG = server.RUNS_DIR / "audit.log"
    client = TestClient(server.app, base_url=f"http://127.0.0.1:{PORT}")
    client.headers.update({"X-Token": server.TOKEN})
    return server, client, home


def wait_job(client, job_id):
    for _ in range(80):
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["status"] != "running":
            return job
        time.sleep(0.1)
    raise AssertionError("job never finished")


def run(client, **over):
    body = {"skill": "secret-checker", "model": "sonnet", "effort": "low", "task": "hello"}
    body.update(over)
    return client.post("/api/skills/run", json=body)


def test_index_served_with_token_and_csp(cc):
    server, client, _ = cc
    r = client.get("/")
    assert r.status_code == 200
    assert server.TOKEN in r.text and "__TOKEN__" not in r.text and "__NONCE__" not in r.text
    assert "script-src 'nonce-" in r.headers["content-security-policy"]


def test_api_requires_token_and_host(cc):
    server, client, _ = cc
    assert client.get("/api/skills", headers={"X-Token": "wrong"}).status_code == 401
    assert client.get("/api/skills", headers={"X-Token": ""}).status_code == 401
    assert client.get("/api/skills", headers={"Host": "evil.example"}).status_code == 403
    assert client.get("/", headers={"Host": "localhost:5501"}).status_code == 403


def test_status_counts(cc):
    _, client, _ = cc
    s = client.get("/api/status").json()
    assert (s["present"], s["missing"]) == (3, 2)
    assert {"name": "docker: missing", "state": "missing"} in s["items"]


def test_skills_match_folders_and_unknown_rejected(cc):
    _, client, _ = cc
    skills = {s["name"]: s["description"] for s in client.get("/api/skills").json()["skills"]}
    assert skills == {"plain": "First line here", "secret-checker": "Finds leaked secrets"}
    assert run(client, skill="../etc").status_code == 400
    assert run(client, skill="no-skill-md").status_code == 400


def test_validation(cc):
    _, client, _ = cc
    assert run(client, model="gpt").status_code == 400
    assert run(client, effort="max").status_code == 400
    assert run(client, task="x" * 2001).status_code == 422
    assert run(client, allow_write=True).status_code == 400  # no confirmation


def test_run_read_only_and_injection_safe(cc, tmp_path):
    server, client, _ = cc
    sentinel = tmp_path / "pwned"
    task = f'a"b\'c; & touch {sentinel} | $(touch {sentinel}) `touch {sentinel}`'
    job = wait_job(client, run(client, task=task).json()["job_id"])
    assert job["status"] == "done" and job["exit_code"] == 0
    assert not sentinel.exists()
    out = job["output"]
    assert "'Read', 'Grep'" in out and "'Edit'" not in out and "'Bash'" not in out
    assert "--max-turns" in out and "'8'" in out
    assert len(list(server.RUNS_DIR.glob("*.md"))) == 1
    audit = server.AUDIT_LOG.read_text()
    assert "skill=secret-checker" in audit and "exit=0" in audit and "touch" not in audit


def test_write_opt_in_adds_tools(cc):
    _, client, _ = cc
    job = wait_job(client, run(client, allow_write=True, confirm_write=True).json()["job_id"])
    assert "'Edit'" in job["output"] and "'Bash'" in job["output"]


def test_timeout(cc):
    _, client, _ = cc
    job = wait_job(client, run(client, task="SLEEP").json()["job_id"])
    assert job["status"] == "timeout" and "timeout" in job["output"]


def test_output_cap(cc):
    _, client, _ = cc
    job = wait_job(client, run(client, task="FLOOD").json()["job_id"])
    assert len(job["output"]) < 2048 + 200 and "truncated" in job["output"]


def test_one_job_at_a_time(cc):
    _, client, _ = cc
    first = run(client, task="SLEEP")
    assert first.status_code == 200
    assert run(client).status_code == 409
    wait_job(client, first.json()["job_id"])


def test_bad_job_id(cc):
    _, client, _ = cc
    assert client.get("/api/jobs/..%2Fetc").status_code in (400, 404)
    assert client.get("/api/jobs/" + "0" * 32).status_code == 404
