#!/usr/bin/env bash
# Exercise shipped core, Pi and OpenCode archives from a consumer directory, not
# through workspace symlinks.
set -euo pipefail

# Optional: exercise the upgrade from a specific already-published core.
from_version=
if (( $# != 0 )); then
  if [[ $# != 2 || $1 != --from-version || ! $2 =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "Usage: $0 [--from-version MAJOR.MINOR.PATCH]" >&2
    exit 2
  fi
  from_version=$2
fi

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
sandbox=$(mktemp -d)
trap 'rm -rf -- "$sandbox"' EXIT
export HOME="$sandbox/home" XDG_CONFIG_HOME="$sandbox/home/.config" XDG_DATA_HOME="$sandbox/home/.local/share" XDG_CACHE_HOME="$sandbox/home/.cache"
export CLAUDE_CONFIG_DIR="$sandbox/home/.claude" CLAUDE_PLUGIN_DATA="$sandbox/data"
export LTM_DB_PATH="$sandbox/data/memory.db" LTM_DATA_DIR="$sandbox/data" LTM_CONFIG_PATH="$sandbox/config.json"
export LTM_EMBED_PROVIDER=disabled LTM_LLM_PROVIDER=disabled
version=$(bun -e 'console.log(JSON.parse(await Bun.file(process.argv[1]).text()).version)' "$root/package.json")
mkdir -p "$HOME" "$sandbox/app" "$LTM_DATA_DIR"
if [[ -n "$from_version" ]]; then
  mkdir "$sandbox/previous"
  (
    cd "$sandbox/previous"
    printf '%s\n' '{"name":"openltm-upgrade-source","private":true}' > package.json
    npm install --omit=dev --ignore-scripts --no-audit --no-fund "@rohirik/openltm-core@$from_version"
  )
  old_ltm="$sandbox/previous/node_modules/.bin/ltm"
  test "$("$old_ltm" --version)" = "$from_version"
  export UPGRADE_TEXT='Upgrade smoke: the cedar ledger tracks the warehouse inventory.'
  export UPGRADE_ID
  UPGRADE_ID=$("$old_ltm" memory learn "$UPGRADE_TEXT" --category pattern --project upgrade-smoke --json \
    | bun -e 'const {id}=JSON.parse(await Bun.stdin.text()); if (!Number.isInteger(id)) throw new Error("Old CLI did not create a memory"); console.log(id);')
fi
(
  cd "$root/packages/openltm-core"
  npm pack --pack-destination "$sandbox" --ignore-scripts --silent
  mv -- "$sandbox/rohirik-openltm-core-$version.tgz" "$sandbox/openltm-core.tgz"
)

pack_adapter() (
  cd "$root/packages/adapter-$1"
  cp package.json "$sandbox/$1-source-manifest.json"
  npm pack --pack-destination "$sandbox" --silent
  cmp package.json "$sandbox/$1-source-manifest.json"
  mv -- "$sandbox/rohirik-$1-ltm-$version.tgz" "$sandbox/$1-ltm.tgz"
)
pack_adapter pi
pack_adapter opencode

cd "$sandbox/app"
printf '%s\n' '{"name":"openltm-package-smoke","private":true,"dependencies":{"@rohirik/openltm-core":"file:../openltm-core.tgz","@rohirik/pi-ltm":"file:../pi-ltm.tgz","@rohirik/opencode-ltm":"file:../opencode-ltm.tgz"}}' > package.json
# npm matches the adapters' core dependencies to the sibling tarball's version without
# requiring that the candidate version has already been published.
npm install --omit=dev --ignore-scripts --no-audit --no-fund
ltm=./node_modules/.bin/ltm
test "$("$ltm" --version)" = "$version"
if [[ -n "$from_version" ]]; then
  "$ltm" memory recall --query 'cedar ledger warehouse inventory' --project upgrade-smoke --json \
    | bun -e 'const hits=JSON.parse(await Bun.stdin.text()); if (!hits.some(m => m.id === Number(process.env.UPGRADE_ID) && m.content === process.env.UPGRADE_TEXT && m.project_scope === "upgrade-smoke")) throw new Error("Upgrade did not preserve the existing memory and scope");'
fi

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

# Exercise the published OpenCode V2 entry under Bun, as the host does.
# The test supplies the registration callbacks, not a live model session.
mkdir -p package-smoke/.git
export OPENCODE_SMOKE_TEXT='OpenCode package smoke: the recovery plan lives in an amber folder.'
timeout 60s bun --eval '
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import plugin from "@rohirik/opencode-ltm";
import { deriveProjectFromCwd, waitForInit } from "@rohirik/openltm-core";

const adapter = createRequire(import.meta.url).resolve("@rohirik/opencode-ltm");
assert.equal(createRequire(adapter).resolve("@rohirik/openltm-core"),
  createRequire(import.meta.url).resolve("@rohirik/openltm-core"));
await waitForInit();
const directory = resolve("package-smoke");
assert.equal(deriveProjectFromCwd(directory), "package-smoke");
const tools = new Map(), hooks = new Map();
const registration = { dispose: async () => {} };
assert.equal(plugin.id, "openltm");
await plugin.setup({
  location: { directory },
  tool: { transform: async edit => {
    edit({ add: tool => tools.set(tool.name, tool) });
    return registration;
  } },
  session: { hook: async (name, handler) => {
    hooks.set(name, handler);
    return registration;
  } },
});
assert.ok(tools.has("ltm_recall") && tools.has("ltm_learn"));
const recalled = await tools.get("ltm_recall").execute({
  query: "inventory checklist cobalt binder", project: "package-smoke",
});
assert.ok(JSON.parse(recalled.content).some(item => item.content === process.env.SMOKE_TEXT));
const context = { system: [] };
await hooks.get("context")(context);
assert.ok(context.system.some(part => part.text.includes(process.env.SMOKE_TEXT)));
const learned = await tools.get("ltm_learn").execute({
  content: process.env.OPENCODE_SMOKE_TEXT, title: "Recovery plan location", category: "pattern", project: "package-smoke",
});
assert.ok(Number.isInteger(JSON.parse(learned.content).id));
'
"$ltm" memory recall --query 'recovery plan amber folder' --project package-smoke --json \
  | bun -e 'const hits=JSON.parse(await Bun.stdin.text()); if (!hits.some(m => m.content === process.env.OPENCODE_SMOKE_TEXT && m.project_scope === "package-smoke")) throw new Error("Packaged CLI did not find the memory written by OpenCode");'
echo "Packed OpenCode registered its V2 tools, loaded context, and shared memory with the CLI"

if [[ -n "$from_version" ]]; then
  "$old_ltm" memory recall --query 'inventory checklist cobalt binder' --project package-smoke --json \
    | bun -e 'const hits=JSON.parse(await Bun.stdin.text()); if (!hits.some(m => m.content === process.env.SMOKE_TEXT && m.project_scope === "package-smoke")) throw new Error("Previous CLI could not reopen the candidate database and read the new smoke memory");'
  echo "Upgrade from $from_version to $version and reopening with $from_version passed for the fixture"
fi
