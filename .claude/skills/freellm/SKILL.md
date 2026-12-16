---
name: freellm
description: >-
  Routes lightweight tasks, drafts, summaries, or MVP experiments through the
  local FreeLLMAPI router (free-tier LLM providers with automatic rate-limit
  fallback) via a small runner script. Use when Claude token limits are tight
  or when testing non-sensitive prompts on free models.
---

# freellm

Offloads suitable lightweight or experimental tasks to free-tier LLMs through
the FreeLLMAPI router, using a deterministic Python runner so the main Claude
session stays focused and token-efficient.

## Guardrails (Required)
1. **No secrets in prompts or code.** Read the router URL and key only from
   environment variables (`.env`, git-ignored). Never hardcode, print, or
   commit them. `.env.example` lists variable names only.
2. **Privacy.** Do NOT send customer PII, private keys, database dumps, or
   proprietary logic to free-tier providers unless their retention/training
   policy is verified and acceptable.
3. **Single entry point.** Route every request through
   `scripts/call_freellm.py`. Provider choice and fallback are handled by the
   router (`auto:smart` default, `auto`, `auto:fast`, `auto:coding`, or a model name).
4. **Rate limits.** On 429/5xx/timeouts the router already fails over between
   providers. The script retries at most twice, then returns a clear error.
   Never loop indefinitely.
5. **Quality caveat.** Free models are weaker than Claude. Treat output as a
   draft and review it before relying on it.

## Setup
```bash
# .env (git-ignored)
FREELLM_BASE_URL=http://localhost:31415/v1
FREELLM_API_KEY=            # unified freellmapi-... key from the dashboard
```

## Workflow
1. Confirm the task contains no sensitive data or secrets.
2. Run the script:
   ```bash
   python3 .claude/skills/freellm/scripts/call_freellm.py \
     --model auto:smart --prompt "Summarize: ..."
   # or pipe a long prompt:  cat notes.txt | python3 .../call_freellm.py --model auto:smart
   ```
3. Review the output; the served model is printed to stderr.
4. If it fails (router down, no keys, quota exhausted), report the error to
   the user instead of retrying in a loop.

## Good fits
Drafts, summaries, rewrites, brainstorming, boilerplate, simple classification.
## Poor fits
Security-sensitive code, large refactors, anything needing Claude-level reasoning.
