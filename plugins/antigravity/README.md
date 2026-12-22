# OpenLTM for Antigravity CLI

This opt-in plugin searches one project in an **existing** local OpenLTM database.
It does not read conversations, run hooks, inject session context, or save
memories. Search uses the existing SQLite full-text index, not an embedding service.
Tool results explicitly requested in Antigravity can become part of its model
context; only enable this plugin for a project you are comfortable exposing to
that agent. The selected project does not follow workspace changes automatically.

1. Install this checkout's core CLI, which must support `ltm mcp-recall`, and
   make `ltm` available on the PATH seen by `agy`:

   ```sh
   (cd packages/openltm-core && bun pm pack --filename ../../openltm-core-local.tgz)
   bun install --global "$PWD/openltm-core-local.tgz"
   ```

2. Run `ltm doctor` to identify your existing database's absolute path and
   choose the exact project scope you already use in OpenLTM.
3. From the repository root, run `agy plugin validate --strict ./plugins/antigravity`
   and `agy plugin install ./plugins/antigravity`. In the CLI's `/plugin` interface,
   enable OpenLTM and enter the database path and project name. Check the
   connection under `/mcp`.
4. Invoke `/openltm-recall` with a keyword. The tool returns short excerpts and
   memory IDs; it excludes global, private, hidden, stale, inactive, and
   agent/workspace-bound memories. It never selects a project based on agent
   arguments or the working directory.

To stop sharing, disable or uninstall it with `agy plugin disable openltm` or
`agy plugin uninstall openltm`. Neither changes your database. This local setup
is not an Antigravity Marketplace listing and is not for Remote Agents.
