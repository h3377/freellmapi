#!/usr/bin/env python3
"""Call the FreeLLMAPI router (OpenAI-compatible) and print the answer."""
import argparse, json, os, sys, time, urllib.request, urllib.error


def load_env(path=".env"):
    if not os.path.exists(path):
        return
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def main():
    load_env()
    p = argparse.ArgumentParser()
    p.add_argument("--model", default="auto:smart")
    p.add_argument("--prompt", help="Prompt text; reads stdin if omitted")
    p.add_argument("--system", default=None)
    p.add_argument("--timeout", type=int, default=60)
    a = p.parse_args()

    prompt = a.prompt or sys.stdin.read()
    if not prompt.strip():
        sys.exit("error: empty prompt")
    base = os.environ.get("FREELLM_BASE_URL", "http://localhost:31415/v1").rstrip("/")
    key = os.environ.get("FREELLM_API_KEY")
    if not key:
        sys.exit("error: FREELLM_API_KEY is not set (put it in .env)")

    msgs = ([{"role": "system", "content": a.system}] if a.system else [])
    msgs.append({"role": "user", "content": prompt})
    body = json.dumps({"model": a.model, "messages": msgs}).encode()
    req = urllib.request.Request(
        base + "/chat/completions", data=body,
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"},
    )

    last = None
    for attempt in range(3):  # 1 try + 2 retries, no infinite loops
        try:
            with urllib.request.urlopen(req, timeout=a.timeout) as r:
                d = json.load(r)
            print(d["choices"][0]["message"]["content"])
            print(f"[served by: {d.get('model', '?')}]", file=sys.stderr)
            return
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}: {e.read().decode(errors='replace')[:300]}"
            if e.code not in (429, 500, 502, 503, 504):
                break
        except Exception as e:  # network/timeout
            last = str(e)
        time.sleep(2 * (attempt + 1))
    sys.exit(f"error: freellm request failed ({last})")


if __name__ == "__main__":
    main()
