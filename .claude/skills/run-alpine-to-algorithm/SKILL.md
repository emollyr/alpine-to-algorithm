---
name: run-alpine-to-algorithm
description: Start, run, or stop the Alpine to Algorithm ePortfolio website (Vite + React dev server on http://localhost:5173). Use when asked to run the app, start the dev server, open the site locally, or stop it.
---

Starts the website in `app/` with the Vite dev server so it can be opened at
http://localhost:5173. Paths are relative to the repo root (`alpine-to-algorithm/`).
Commands are for the Bash tool (Git Bash on Windows).

## Start

Run in the background (Bash tool `run_in_background: true`), from `app/`:

```bash
cd app && npm run dev -- --strictPort
```

Then wait until it actually serves (don't use a fixed sleep):

```bash
timeout 30 bash -c 'until curl -sf http://localhost:5173/ >/dev/null; do sleep 1; done' && echo READY
```

Pages: `/` (Journey map), `/projects`, `/notes`, `/hikes`, `/tracks`, `/about`.
`/#salzburg` jumps to a chapter.

## Stop

The `stop-app` skill covers this, with a check that the port is free. In short, kill
whatever listens on 5173 (killing the npm wrapper alone leaves Vite running):

```bash
for p in $(netstat -ano | awk '/:5173 .*LISTENING/{print $NF}' | sort -u); do taskkill //F //T //PID $p; done
```

The background task then reports "failed with exit code 1"; that is expected.

## Gotchas

- **Slow start:** Vite took ~13 s to be ready here (repo lives in OneDrive). The
  `curl` wait loop handles it.
- **`--strictPort`:** without it, Vite silently moves to 5174 if 5173 is taken. With
  it, a leftover server makes the start fail loudly; run the Stop command first.
- **`taskkill //F`:** Git Bash needs the doubled slashes, or `/F` is turned into a path.
- **No backend:** the site is static; map data is already in `app/public/data/`. No
  env vars or API keys are needed for local runs.
