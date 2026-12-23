import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { Database } from "bun:sqlite";
import { ensurePrivateDbFile, writePrivateFile } from "../lib/privateFiles.js";
import { applyConnectionPragmas } from "../sql.js";

const mode = (p: string) => (statSync(p).mode & 0o777).toString(8);

describe.skipIf(process.platform === "win32")("private files", () => {
  let dir: string;
  let prevShared: string | undefined;
  let prevUmask: number;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "ltm-private-"));
    prevShared = process.env.LTM_DB_SHARED;
    delete process.env.LTM_DB_SHARED;
    prevUmask = process.umask(0o022);
  });
  afterEach(() => {
    process.umask(prevUmask);
    if (prevShared === undefined) delete process.env.LTM_DB_SHARED;
    else process.env.LTM_DB_SHARED = prevShared;
    rmSync(dir, { recursive: true, force: true });
  });

  it("creates a new database, its WAL and its shm owner-only", () => {
    const path = join(dir, "openltm.db");
    ensurePrivateDbFile(path);
    const db = new Database(path, { create: true });
    applyConnectionPragmas(db);
    db.run("CREATE TABLE t (x)");
    expect([path, `${path}-wal`, `${path}-shm`].map(mode)).toEqual(["600", "600", "600"]);
    db.close();
  });

  it("tightens an existing database and its backups, and leaves other files alone", () => {
    const path = join(dir, "openltm.db");
    const backup = `${path}.bak-2026-01-01`;
    const other = join(dir, "notes.txt");
    for (const f of [path, backup, other]) { writeFileSync(f, ""); chmodSync(f, 0o644); }
    ensurePrivateDbFile(path);
    expect([path, backup, other].map(mode)).toEqual(["600", "600", "644"]);
  });

  it("LTM_DB_SHARED=1 keeps a deliberately shared database shared", () => {
    process.env.LTM_DB_SHARED = "1";
    const path = join(dir, "openltm.db");
    writeFileSync(path, "");
    chmodSync(path, 0o660);
    ensurePrivateDbFile(path);
    expect(mode(path)).toBe("660");
  });

  it("does nothing for :memory: or a missing directory", () => {
    ensurePrivateDbFile(":memory:");
    ensurePrivateDbFile(join(dir, "missing", "openltm.db"));
    expect(existsSync(join(dir, "missing"))).toBe(false);
  });

  it("writePrivateFile creates and rewrites a config file owner-only", () => {
    const path = join(dir, "sub", "config.json");
    writePrivateFile(path, "{}");
    chmodSync(path, 0o644);
    writePrivateFile(path, "{\"a\":1}");
    expect(mode(path)).toBe("600");
  });

  it("the CLI leaves a fresh database private", () => {
    const path = join(dir, "cli", "openltm.db");
    const r = Bun.spawnSync([process.execPath, join(import.meta.dir, "..", "cli", "bin.ts"), "memory", "learn", "private mode probe", "--category", "pattern"], {
      env: { ...process.env, HOME: dir, LTM_DB_PATH: path, LTM_DATA_DIR: dir, LTM_EMBED_PROVIDER: "disabled", LTM_LLM_PROVIDER: "disabled" },
    });
    expect(r.exitCode).toBe(0);
    expect(mode(path)).toBe("600");
  });
});
