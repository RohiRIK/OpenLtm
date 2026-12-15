#!/usr/bin/env bash
# Exercise the actual installable core (including its bin, SQL schema and
# migrations) from a consumer directory, not through a workspace symlink.
set -euo pipefail

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
sandbox=$(mktemp -d)
trap 'rm -rf -- "$sandbox"' EXIT
export HOME="$sandbox/home" XDG_CONFIG_HOME="$sandbox/home/.config" XDG_DATA_HOME="$sandbox/home/.local/share" XDG_CACHE_HOME="$sandbox/home/.cache"
export CLAUDE_CONFIG_DIR="$sandbox/home/.claude" CLAUDE_PLUGIN_DATA="$sandbox/data"
export LTM_DB_PATH="$sandbox/data/memory.db" LTM_DATA_DIR="$sandbox/data" LTM_CONFIG_PATH="$sandbox/config.json"
export LTM_EMBED_PROVIDER=disabled LTM_LLM_PROVIDER=disabled
version=$(bun -e 'console.log(JSON.parse(await Bun.file(process.argv[1]).text()).version)' "$root/package.json")
mkdir -p "$HOME" "$sandbox/app" "$LTM_DATA_DIR"
(
  cd "$root/packages/openltm-core"
  npm pack --pack-destination "$sandbox" --ignore-scripts --silent
  mv -- "$sandbox/rohirik-openltm-core-$version.tgz" "$sandbox/openltm-core.tgz"
)

cd "$sandbox/app"
printf '%s\n' '{"name":"openltm-package-smoke","private":true,"dependencies":{"@rohirik/openltm-core":"file:../openltm-core.tgz"}}' > package.json
bun install --production
ltm=./node_modules/.bin/ltm
test "$("$ltm" --version)" = "$version"

# No config file exists on a fresh install: the installed loader must still
# honor the environment preference, not silently report the default provider.
bun -e 'import { loadConfig } from "@rohirik/openltm-core"; if ((await loadConfig()).embeddings.provider !== "disabled") throw new Error("Packaged config ignored LTM_EMBED_PROVIDER");'

export SMOKE_TEXT='Artifact smoke: the inventory checklist lives in a cobalt binder.'
"$ltm" memory learn "$SMOKE_TEXT" --category pattern --project package-smoke --json
"$ltm" memory recall --query 'inventory checklist cobalt binder' --project package-smoke --json \
  | bun -e 'const hits=JSON.parse(await Bun.stdin.text()); if (!hits.some(m => m.content === process.env.SMOKE_TEXT && m.project_scope === "package-smoke")) throw new Error("Packaged CLI did not restore the test memory");'
"$ltm" doctor
"$ltm" doctor --json | bun -e 'const d=JSON.parse(await Bun.stdin.text()); if (!d.ok || d.runtime.databasePath !== process.env.LTM_DB_PATH || !Number.isInteger(d.runtime.schemaVersion) || d.runtime.embeddingProvider !== "disabled") throw new Error("Packaged doctor did not identify the effective database and provider");'
