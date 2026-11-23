---
name: stop-app
description: Stop the ePortfolio website's local dev server (Vite on http://localhost:5173). Use when asked to stop, shut down, or kill the app or dev server, or to free port 5173.
---

Stops the Vite dev server that `run-alpine-to-algorithm` starts. Commands are for the
Bash tool (Git Bash on Windows).

## Stop

1. Kill whatever listens on port 5173, with its child processes. Killing only the
   npm wrapper leaves Vite running.

   ```bash
   pids=$(netstat -ano | awk '/:5173 .*LISTENING/{print $NF}' | sort -u)
   if [ -z "$pids" ]; then echo "Nothing is listening on 5173"; else
     for p in $pids; do taskkill //F //T //PID $p; done
   fi
   ```

2. Check that the port is free:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" --max-time 3 http://localhost:5173/ || echo "stopped"
   ```

   `000` or "stopped" means the server is down. Any other code means something is still
   serving; run step 1 again.

3. If the server was started in the background from this session, its task now reports
   "failed with exit code 1". That is expected after a kill, not an error to fix.

## Gotchas

- **Other ports:** a server started without `--strictPort` may have moved to 5174 or
  higher if 5173 was busy. Check with
  `netstat -ano | grep -E ':517[0-9] .*LISTENING'` and confirm with the user before
  killing anything on another port, as it may not be this app.
- **`taskkill //F`:** Git Bash needs the doubled slashes, or `/F` is read as a path.
- **Only the dev server:** this does not touch R, editor or other Node processes; it
  kills only the process tree listening on 5173.
