# Janitor without graph-server

The janitor keeps the memory database healthy. It runs the same steps whether it is started from the CLI, a hook, a timer, or graph-server:

0. **Backup** — copies the database to `<db>.bak-<timestamp>` when the newest backup is a day old, checks the copy, and keeps the newest 5 (`LTM_BACKUP_RETENTION`). Go back to one with `ltm backup restore latest`.
1. **Embed backfill** — vectors for memories that have none (local llama.cpp by default; skipped when the server is down).
2. **Decay** — refreshes `decay_score`, deprecates stale low-importance memories, and deprecates memories stale-flagged by a code change more than 30 days ago that nobody revalidated (`revalidate` clears the flag; importance 5 is exempt).
3. **Archive** — moves dead deprecated memories into `memory_archive`.
4. **Promote** — turns eligible `context_items` into pending memories (titled, origin `agent-observation`).
5. **Accept** (off by default) — promoted memories wait for your review: `/openltm:memory propose review`, the **MemoryReview** skill, or the dashboard inbox. Set `ltm.promote.autoAcceptDays` in the dashboard settings to a number of days to accept unreviewed ones after that long (audited with actor `janitor:auto-accept`; SessionStart lists the ones accepted this week and `forget <id>` undoes one). A rejected one is not proposed again.
6. **Conflicts** — contradiction pairs in each project scope (and global) are staged for review. Nothing is superseded; SessionStart lists pending conflicts.
7. **Dedup suggestions** — near-duplicate pairs become *pending* review rows (`source = dedup:<a>:<b>`). Nothing is merged, superseded, or deleted automatically. Review them in the graph app or with `/openltm:health`.

None of this needs graph-server or Honker. The CLI opens the SQLite file directly.

---

## Run it

```bash
bunx @rohirik/openltm-core janitor run            # one pass, human summary
bunx @rohirik/openltm-core janitor run --json     # machine-readable result
bunx @rohirik/openltm-core janitor run --if-due   # skip unless the interval has elapsed
bunx @rohirik/openltm-core janitor status         # last run, next due, pending suggestions, lock
```

From a clone: `bun packages/openltm-core/src/cli/bin.ts janitor run`.

**Which database.** `--db <path>` > `LTM_DB_PATH` > `$CLAUDE_PLUGIN_DATA/openltm.db` > the default from [configuration](04-configuration.md#db-path). That default shares the Claude Code plugin's database (`~/.claude/plugins/data/openltm-OpenLtm/openltm.db`) unless the core package already has its own. This is the same resolution `ltm memory` and the adapters use. To be explicit from a plain shell, pass `--db` or set `LTM_DB_PATH`.

**Interval.** `--interval-minutes` > `LTM_JANITOR_INTERVAL_MINUTES` > the `ltm.janitor.intervalMinutes` setting (when > 0) > **360 (6h)**. Only `--if-due` consults it.

**Exit codes**

| Code | Meaning |
|---|---|
| 0 | Run finished cleanly, or was skipped because it was not due |
| 1 | Usage error |
| 2 | Runtime error, a step reported an error, or `--max-minutes` (default 60) was exceeded |
| 3 | Database not found. The janitor never creates one. |
| 4 | Another janitor run holds the lock |
| 5 | `schedule --write` refused: a unit file already exists (re-run with `--force`) or the path is a symlink |

**Single instance.** Every standalone run takes `<db>.janitor.lock` (atomic `O_EXCL` create) and fails closed with exit 4 if it is held. A lock whose owner PID is dead, or that is older than 6h, is reclaimed. graph-server's own `POST /api/janitor/run` and in-process interval do not take this lock yet; avoid running both at once against the same DB.

### Verify with every server down

```bash
export LTM_DB_PATH=/tmp/ltm-janitor-demo.db
bunx @rohirik/openltm-core memory learn --text "janitor demo memory" --category pattern
LTM_LLAMA_CPP_URL=http://127.0.0.1:9 bunx @rohirik/openltm-core janitor run   # exit 0
bunx @rohirik/openltm-core janitor run --if-due                               # skipped, exit 0
bunx @rohirik/openltm-core janitor status
```

---

## On session end (hook)

**Claude Code plugin.** `hooks/hooks.json` wires `SessionEnd` to `hooks/src/SessionEnd.ts`. Dev installs get the same entry in `~/.claude/settings.json` via `scripts/install-wiring.ts`. The hook spawns a **detached** `ltm janitor run --if-due --quiet` against the hook's DB and exits immediately, so it never delays session shutdown.

**Any other hook host.** Call the portable entrypoint with the DB path in the environment:

```bash
LTM_DB_PATH=/path/to/openltm.db bunx @rohirik/openltm-core hook --name SessionEnd
```

Behaviour shared by both:
- Throttled by `--if-due`, so at most one pass per interval (6h by default) however many sessions end.
- One line per attempt is appended to `<db dir>/janitor.log`.
- If the DB does not exist, nothing is spawned.
- Opt out with `LTM_JANITOR_ON_SESSION_END=0`.

---

## In the background (Linux + macOS)

The background units wake up on a short **check** cadence (hourly by default, `--check-minutes`). Each wake-up runs `janitor run --if-due`, so the 6h **run** interval is the one rule shared by timers, hooks, and manual runs. No Honker binary is needed on any platform.

`ltm janitor schedule` prints a ready-to-use unit with absolute paths for bun, the CLI, and your DB. Add `--write` to put the files in place. It never runs `systemctl` or `launchctl` itself; it prints those commands for you to run.

`--write` is conservative. It will not replace an existing unit file unless you add `--force`, and then it first saves the old file as `<file>.bak` (or `<file>.bak-<timestamp>` if a `.bak` already exists). It never writes through a symlink, even with `--force`. Files are written with mode `0600` through a temp file and an atomic move. If any target is refused, nothing is written.

Use a stable CLI path in a unit. A path inside the `bunx` cache can be cleaned up, so install the package (`bun add -g @rohirik/openltm-core`) or a clone and pass `--bin <path to cli/bin.ts>` if needed. The command warns when it detects a cache path.

### Linux — systemd user timer

```bash
ltm janitor schedule systemd --db ~/.claude/plugins/data/openltm-OpenLtm/openltm.db --write
systemctl --user daemon-reload
systemctl --user enable --now openltm-janitor.timer
systemctl --user list-timers openltm-janitor.timer
loginctl enable-linger "$USER"     # optional: keep running while logged out
journalctl --user -u openltm-janitor.service   # logs
```

This writes `~/.config/systemd/user/openltm-janitor.{service,timer}`. The service is `Type=oneshot` with `Nice=10`, idle IO, and `SuccessExitStatus=4` (lock held is not a failure). The timer is `Persistent=true`, so missed checks run after resume.

Undo: `systemctl --user disable --now openltm-janitor.timer`, then remove the two files and `daemon-reload`.

### macOS — launchd agent

```bash
ltm janitor schedule launchd --db ~/.claude/plugins/data/openltm-OpenLtm/openltm.db --write
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.rohirik.openltm.janitor.plist
launchctl print gui/$(id -u)/com.rohirik.openltm.janitor | head -20
tail -f ~/Library/Logs/openltm-janitor.log
```

`StartInterval` is the check cadence; `RunAtLoad` checks once at login. Undo: `launchctl bootout gui/$(id -u)/com.rohirik.openltm.janitor`, then remove the plist.

### cron (either OS)

```bash
ltm janitor schedule cron --db /path/to/openltm.db   # prints one crontab line; add it with `crontab -e`
```

### No init system (containers, tmux)

```bash
ltm janitor daemon --db /path/to/openltm.db --check-minutes 60
```

This is a foreground loop that does `run --if-due` on every tick. Stop it with Ctrl-C or SIGTERM. If the DB is missing it exits 3; if the lock is held it logs and retries on the next tick.

---

## Environment isolation

Hooks run with your *project* as the working directory, and Bun normally auto-loads a `.env` from there. A project `.env` must never be able to point the janitor's providers somewhere else (for example `LTM_EMBED_PROVIDER=ollama` plus `OLLAMA_BASE_URL=<attacker>` would ship memory text off the machine). So:

- The `SessionEnd` child runs `bun --no-env-file`, with the DB's folder as its working directory. Any key declared in a `.env*` file in the hook's cwd is also removed from the env it inherits.
- The systemd, launchd, and cron units run `bun --no-env-file` and set the working directory to the DB's folder (systemd and cron would otherwise use `$HOME`, launchd `/`).
- `hooks/bin/run-hook.sh` runs every plugin hook with `--no-env-file` and `--config=<plugin>/bunfig.toml`, so a project `bunfig.toml` (and its `preload` scripts) is never read. If the plugin copy is missing it uses an empty config, never the project's.

Configure LTM through your shell profile, the unit's `Environment=` lines, or LTM settings, not a project `.env`. If you `schedule --write`, run it again (with `--force`) to pick up these flags.

## See also

- [Hooks](06-hooks.md) · [Configuration](04-configuration.md) · [Troubleshooting](09-troubleshooting.md)
