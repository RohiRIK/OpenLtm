/** backup.test.ts — routine backups and restoring one, on real files. */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { backupIfDue, listBackups, restoreBackup } from "../backup.js";

const BIN = join(import.meta.dir, "..", "cli", "bin.ts");
const DAY = 24 * 60 * 60_000;

let dir: string;
let dbPath: string;
const savedRetention = process.env["LTM_BACKUP_RETENTION"];

function open(): Database {
  const db = new Database(dbPath, { create: true });
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS memories (id INTEGER PRIMARY KEY, content TEXT)");
  return db;
}
function add(db: Database, text: string): void { db.run("INSERT INTO memories (content) VALUES (?)", [text]); }
function contents(path = dbPath): string[] {
  const db = new Database(path, { readwrite: true, create: false });
  try { return db.query<{ content: string }, []>("SELECT content FROM memories ORDER BY id").all().map((r) => r.content); }
  finally { db.close(); }
}
function damage(path: string): void { writeFileSync(path, "not a database ".repeat(500)); }

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ltm-backup-"));
  dbPath = join(dir, "openltm.db");
  delete process.env["LTM_BACKUP_RETENTION"];
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  if (savedRetention === undefined) delete process.env["LTM_BACKUP_RETENTION"];
  else process.env["LTM_BACKUP_RETENTION"] = savedRetention;
});

describe("routine backups", () => {
  it("takes one a day and keeps the newest five", async () => {
    const db = open();
    add(db, "one");
    const start = Date.now() - 10 * DAY;
    expect(await backupIfDue(db, new Date(start))).not.toBeNull();
    expect(await backupIfDue(db, new Date(start + DAY - 1000))).toBeNull();
    for (let d = 1; d <= 7; d++) {
      // Retention leaves files under a minute old alone; age them like real ones.
      for (const b of listBackups(dbPath)) utimesSync(b.path, new Date(start), new Date(start));
      expect(await backupIfDue(db, new Date(start + d * DAY))).not.toBeNull();
    }
    db.close();
    const left = listBackups(dbPath);
    expect(left.length).toBeLessThanOrEqual(6); // five plus the one just taken
    expect(left.length).toBeGreaterThanOrEqual(5);
    expect(left[0]!.createdAt).toBe(new Date(start + 7 * DAY).toISOString());
  });

  it("does not count the empty backup of a new database, and never restores it", async () => {
    const db = open();
    const empty = join(dir, `openltm.db.bak-${new Date(Date.now() - 1000).toISOString().replace(/[:.]/g, "-")}`);
    db.run("VACUUM INTO ?", [empty]);
    expect(await backupIfDue(db)).toBeNull(); // nothing stored yet
    add(db, "first");
    expect(() => restoreBackup(dbPath, "latest")).toThrow("no healthy backup");
    const real = await backupIfDue(db);
    expect(real).not.toBeNull();
    expect(await backupIfDue(db)).toBeNull();
    db.close();
    expect(restoreBackup(dbPath, "latest")).toMatchObject({ restoredFrom: real!, memories: 1 });
  });

  it("is off with LTM_BACKUP_RETENTION=0", async () => {
    process.env["LTM_BACKUP_RETENTION"] = "0";
    const db = open();
    add(db, "one");
    expect(await backupIfDue(db)).toBeNull();
    db.close();
    expect(listBackups(dbPath)).toEqual([]);
  });
});

describe("restoreBackup", () => {
  async function backedUp(): Promise<void> {
    const db = open();
    add(db, "before");
    await backupIfDue(db);
    add(db, "after");
    db.close();
  }

  it("goes back to the backup and keeps the replaced database", async () => {
    await backedUp();
    const r = restoreBackup(dbPath, "latest");
    expect(r.memories).toBe(1);
    expect(contents()).toEqual(["before"]);
    expect(contents(r.previousDb!)).toEqual(["before", "after"]);
    expect(statSync(dbPath).mode & 0o077).toBe(0);
    expect(readdirSync(dir).filter((f) => /restoring|migrate\.lock/.test(f))).toEqual([]);
  });

  it("replaces a damaged database, skipping a damaged backup", async () => {
    await backedUp();
    damage(join(dir, "openltm.db.bak-2999-01-01T00-00-00-000Z"));
    damage(dbPath);
    const r = restoreBackup(dbPath, "latest");
    expect(contents()).toEqual(["before"]);
    expect(readFileSync(r.previousDb!, "utf-8")).toStartWith("not a database");
  });

  it("refuses while another process has the database open, changing nothing", async () => {
    await backedUp();
    const holder = Bun.spawn([process.execPath, "-e", `
      const { Database } = await import("bun:sqlite");
      const db = new Database(${JSON.stringify(dbPath)});
      db.exec("PRAGMA journal_mode=WAL"); db.query("SELECT COUNT(*) FROM memories").get();
      // Keep a reference: Bun closes a connection nothing points to.
      globalThis.held = db;
      console.log("open"); setInterval(() => {}, 1000);`], { stdout: "pipe" });
    try {
      await holder.stdout.getReader().read();
      expect(() => restoreBackup(dbPath, "latest")).toThrow("open in another process");
    } finally {
      holder.kill();
      await holder.exited;
    }
    expect(contents()).toEqual(["before", "after"]);
    expect(readdirSync(dir).some((f) => f.includes("before-restore"))).toBe(false);
  });

  it("refuses a damaged or missing backup, or the database itself", async () => {
    await backedUp();
    damage(join(dir, "bad.db"));
    expect(() => restoreBackup(dbPath, join(dir, "bad.db"))).toThrow("cannot be restored");
    expect(() => restoreBackup(dbPath, "nope.db")).toThrow("no such backup");
    expect(() => restoreBackup(dbPath, dbPath)).toThrow("not a backup");
    expect(contents()).toEqual(["before", "after"]);
  });
});

describe("ltm CLI on a real database", () => {
  function ltm(...args: string[]) {
    const r = Bun.spawnSync([process.execPath, BIN, ...args], {
      env: { ...process.env, LTM_DB_PATH: dbPath, LTM_DATA_DIR: dir, LTM_CONFIG_PATH: join(dir, "config.json"), LTM_EMBED_PROVIDER: "disabled", LTM_LLM_PROVIDER: "disabled" },
      stdout: "pipe", stderr: "pipe",
    });
    return { code: r.exitCode, out: r.stdout.toString() + r.stderr.toString() };
  }

  it("walks from damage to working memory with the command doctor prints", () => {
    expect(ltm("memory", "learn", "The cedar ledger tracks warehouse stock.", "--category", "pattern").code).toBe(0);
    expect(ltm("backup", "create").code).toBe(0);
    damage(dbPath);
    rmSync(`${dbPath}-wal`, { force: true });
    const doctor = ltm("doctor");
    expect(doctor.code).toBe(1);
    expect(doctor.out).toContain("backup restore latest");
    expect(ltm("backup", "restore", "latest").code).toBe(0);
    expect(ltm("doctor").code).toBe(0);
    expect(ltm("memory", "recall", "--query", "cedar ledger", "--json").out).toContain("cedar ledger");
    expect(existsSync(dbPath)).toBe(true);
  }, 30_000);

  it("explains a database from a newer version instead of suggesting a restore", () => {
    expect(ltm("doctor").code).toBe(0);
    const db = new Database(dbPath);
    db.run("INSERT INTO _schema_version (version, name, checksum) VALUES (9999, 'future', 'x')");
    db.close();
    const r = ltm("doctor");
    expect(r.code).toBe(1);
    expect(r.out).toContain("newer OpenLTM");
    expect(r.out).not.toContain("restore");
  }, 30_000);
});
