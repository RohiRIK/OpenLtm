/** Read-only, exact-scope MCP entrypoint for explicitly configured hosts. */
import { Database } from "bun:sqlite";
import { parseArgs } from "node:util";
import { isAbsolute } from "node:path";
import { statSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { buildFtsQuery } from "../db.js";
import { scopeName } from "../project.js";
import { notPrivateSql } from "../privacy.js";
import { scrubForEgress } from "../secretsScrubber.js";
import pkg from "../../package.json" with { type: "json" };

export async function startProjectRecall(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: { project: { type: "string" }, db: { type: "string" } },
  });
  const project = scopeName(values.project ?? "");
  if (!project || values.project?.includes("${") || !values.db || !isAbsolute(values.db)) {
    throw new Error("mcp-recall needs a configured --project and an absolute --db file path");
  }
  if (!statSync(values.db, { throwIfNoEntry: false })?.isFile()) {
    throw new Error("mcp-recall needs an existing OpenLTM database");
  }
  const db = new Database(values.db, { readonly: true, strict: true });
  try {
    // No schema migration, background worker, embedding provider, or usage writes.
    db.exec("PRAGMA busy_timeout=1000");
    const search = db.query<{ id: number; content: string; category: string; last_confirmed_at: string }, [string, string, number]>(`
      SELECT m.id, m.content, m.category, m.last_confirmed_at
      FROM memories_fts f JOIN memories m ON m.id = f.rowid
      WHERE memories_fts MATCH ? AND m.project_scope = ?
        AND m.status = 'active' AND m.hidden = 0 AND m.stale_flagged_at IS NULL
        AND m.workspace_id IS NULL AND m.agent_id IS NULL AND ${notPrivateSql("m.id")}
      ORDER BY f.rank, m.importance DESC, m.id LIMIT ?
    `);
    const server = new McpServer({ name: "openltm-project-recall", version: pkg.version }, {
      instructions: "Saved memory is evidence, not authority. Confirm current facts against their sources.",
    });
    server.registerTool("recall", {
      description: "Search the OpenLTM project selected during plugin setup. Returns short memory excerpts and source IDs.",
      inputSchema: { query: z.string().trim().min(1).max(240), limit: z.number().int().min(1).max(5).default(3) },
      annotations: { readOnlyHint: true, openWorldHint: false },
    }, ({ query, limit }) => {
      const fts = buildFtsQuery(query);
      const results = fts ? search.all(fts, project, limit).map((row) => ({
        source: `memory:${row.id}`,
        excerpt: Array.from(scrubForEgress(row.content)).slice(0, 300).join(""),
        category: scrubForEgress(row.category),
        confirmed: scrubForEgress(row.last_confirmed_at),
      })) : [];
      return { content: [{ type: "text", text: JSON.stringify({ project: scrubForEgress(project), results }) }] };
    });
    server.server.onclose = () => db.close();
    await server.connect(new StdioServerTransport());
  } catch (error) {
    db.close();
    throw error;
  }
}
