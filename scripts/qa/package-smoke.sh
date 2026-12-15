#!/usr/bin/env bash
# Exercise shipped core and Pi archives from a consumer directory, not
# through workspace symlinks.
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

(
  cd "$root/packages/adapter-pi"
  cp package.json "$sandbox/pi-source-manifest.json"
  npm pack --pack-destination "$sandbox" --silent
  cmp package.json "$sandbox/pi-source-manifest.json"
  mv -- "$sandbox/rohirik-pi-ltm-$version.tgz" "$sandbox/pi-ltm.tgz"
)

cd "$sandbox/app"
printf '%s\n' '{"name":"openltm-package-smoke","private":true,"dependencies":{"@rohirik/openltm-core":"file:../openltm-core.tgz","@rohirik/pi-ltm":"file:../pi-ltm.tgz"}}' > package.json
# npm matches Pi's core dependency to the sibling tarball's version without
# requiring that the candidate version has already been published.
npm install --omit=dev --ignore-scripts --no-audit --no-fund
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

# Load the installed Pi manifest entry under Node, matching Pi's runtime.
# The small host supplies only the callbacks; the SQLite/MCP bridge is real.
timeout 60s node --input-type=module - "$version" <<'JS'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const version = process.argv[2];
const manifestUrl = new URL("./node_modules/@rohirik/pi-ltm/package.json", import.meta.url);
const manifest = JSON.parse(readFileSync(manifestUrl, "utf8"));
assert.equal(manifest.version, version);
assert.equal(manifest.dependencies["@rohirik/openltm-core"], `^${version}`);
assert.equal(manifest.pi.extensions.length, 1);
const entry = new URL(manifest.pi.extensions[0], manifestUrl);
assert.equal(import.meta.resolve("@rohirik/pi-ltm"), entry.href);
assert.equal(
  createRequire(entry).resolve("@rohirik/openltm-core"),
  fileURLToPath(import.meta.resolve("@rohirik/openltm-core")),
  "Pi must resolve the same packed core as the installed consumer CLI",
);

const { default: activate } = await import(entry.href);
const tools = new Map();
const events = new Map();
activate({
  registerTool: tool => tools.set(tool.name, tool),
  on: (name, handler) => events.set(name, handler),
});
assert.equal(typeof events.get("session_shutdown"), "function", "Installed Pi must start its bridge");
try {
  await events.get("before_agent_start")({ systemPrompt: "Package smoke" }, { cwd: process.cwd() });
  const recall = tools.get("recall");
  assert.ok(recall, "Installed Pi must register the recall tool");
  const { content } = await recall.execute("package-smoke", {
    query: "inventory checklist cobalt binder",
    project: "package-smoke",
  });
  assert.ok(content.some(item => item.text?.includes(process.env.SMOKE_TEXT)),
    "Installed Pi must recall the memory learned by the installed CLI");
} finally {
  await events.get("session_shutdown")({ reason: "quit" });
}
console.log("Packed Pi loaded its manifest entry and recalled the CLI memory");
JS
