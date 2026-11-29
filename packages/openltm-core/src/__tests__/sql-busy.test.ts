/**
 * sql-busy.test.ts — bun:sqlite SQLITE_BUSY does not look like
 * message.includes("SQLITE_BUSY") or code === 5. The real shape is
 * { code: "SQLITE_BUSY", errno: 5, message: "database is locked" }.
 */
import { describe, expect, it } from "bun:test";
import { isSqliteBusy } from "../sql.js";

describe("isSqliteBusy", () => {
  it("matches the exact bun:sqlite SQLITE_BUSY shape", () => {
    const bunBusy = { code: "SQLITE_BUSY", errno: 5, message: "database is locked" };
    expect(isSqliteBusy(bunBusy)).toBe(true);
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
