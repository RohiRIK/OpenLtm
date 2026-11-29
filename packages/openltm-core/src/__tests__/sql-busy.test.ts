/**
 * sql-busy.test.ts — bun:sqlite SQLITE_BUSY does not look like
 * message.includes("SQLITE_BUSY") or code === 5. The real shape is
 * { code: "SQLITE_BUSY", errno: 5, message: "database is locked" }.
 */
import { describe, expect, it } from "bun:test";
import { isSqliteBusy } from "../sql.js";
import { shouldReconcileAfterApplyFailure } from "../migrations.js";

const BUN_BUSY = { code: "SQLITE_BUSY", errno: 5, message: "database is locked" };

describe("isSqliteBusy", () => {
  it("matches the exact bun:sqlite SQLITE_BUSY shape", () => {
    expect(isSqliteBusy(BUN_BUSY)).toBe(true);
  });

  it("matches other busy encodings", () => {
    expect(isSqliteBusy({ code: 5, message: "database is locked" })).toBe(true);
    expect(isSqliteBusy({ code: "SQLITE_BUSY" })).toBe(true);
    expect(isSqliteBusy({ errno: 5 })).toBe(true);
    expect(isSqliteBusy({ message: "SQLITE_BUSY: database is locked" })).toBe(true);
  });

  it("rejects non-busy errors and non-errors", () => {
    expect(isSqliteBusy({ code: "SQLITE_ERROR", errno: 1, message: "near \"NOT\": syntax error" })).toBe(false);
    expect(isSqliteBusy({ code: "SQLITE_CANTOPEN", errno: 14, message: "unable to open database file" })).toBe(false);
    expect(isSqliteBusy(new Error("disk I/O error"))).toBe(false);
    expect(isSqliteBusy(null)).toBe(false);
    expect(isSqliteBusy(undefined)).toBe(false);
    expect(isSqliteBusy("database is locked")).toBe(false);
  });
});

describe("shouldReconcileAfterApplyFailure", () => {
  it("does not send exhausted SQLITE_BUSY into reconcile", () => {
    expect(shouldReconcileAfterApplyFailure(BUN_BUSY)).toBe(false);
    expect(shouldReconcileAfterApplyFailure({ code: "SQLITE_BUSY", errno: 5, message: "database is locked" })).toBe(false);
  });

  it("still reconciles duplicate-column / already-exists failures", () => {
    expect(shouldReconcileAfterApplyFailure(new Error("duplicate column name: status"))).toBe(true);
    expect(shouldReconcileAfterApplyFailure({ message: "index idx_memories_status already exists" })).toBe(true);
  });
});
