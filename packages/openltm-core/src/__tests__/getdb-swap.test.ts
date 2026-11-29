/**
 * getdb-swap.test.ts — waitForInit must close the cold-start getDb() handle
 * when it swaps in the migrated connection, so the old handle cannot keep
 * WAL locks or leave statements bound to a discarded connection.
 */
import { afterEach, describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { configure, getDb, waitForInit, _setDbForTesting } from "../shared-db.js";

let dir: string | undefined;

afterEach(() => {
  try { getDb().close(); } catch { /* may already be closed */ }
  _setDbForTesting(new Database(":memory:"));
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe("getDb cold-start handle", () => {
  it("closes the temporary handle when initDb swaps in the migrated connection", async () => {
    dir = mkdtempSync(join(tmpdir(), "ltm-getdb-"));
    configure({ dbPath: join(dir, "ltm.db") });
    const cold = getDb();
    await waitForInit();
    const warm = getDb();
    expect(warm).not.toBe(cold);
    expect(() => cold.exec("SELECT 1")).toThrow();
    expect(warm.query("SELECT 1 AS n").get()).toEqual({ n: 1 });
  });
});
