import { describe, expect, it } from "bun:test";
import { commitRepoDir } from "../../../hooks/lib/commitCommand";

describe("commitRepoDir — detect git commit in a Bash command", () => {
  const cases: [string, string | null][] = [
    ["git commit -m x", "/w"],
    ["git add -A && git commit -m 'x'", "/w"],
    // Found in a live Claude Code run: global -c options before `commit` were missed.
    ["git -c user.name=qa -c user.email=a@b -c core.hooksPath=/dev/null commit -m 'add parser'", "/w"],
    ["git -C ../repo commit -am x", "/repo"],
    ["git -C '/abs path' commit", "/abs path"],
    ["git --no-pager commit -m x", "/w"],
    ["cd x && git commit --amend --no-edit", "/w"],
    ["git status", null],
    ["git commit-tree abc", null],
    ["git log --grep commit", null],
    ["legit commit", null],
    ['git -c user.name="A B" commit -m x', "/w"],
    ['git --git-dir="/a b/.git" -C "/a b" commit', "/a b"],
    ["git -C /my\\ repo commit", "/my repo"],
    ["git -c core.editor='x -C /evil' commit", "/w"],
    ['git -C "unterminated commit', null],
  ];
  for (const [command, expected] of cases) {
    it(`${JSON.stringify(command)} → ${expected}`, () => {
      expect(commitRepoDir(command, "/w")).toBe(expected);
    });
  }

  it("rejects adversarial option runs quickly (no exponential backtracking)", () => {
    const start = performance.now();
    // 34 repeats hung the previous pattern for over 12 seconds.
    for (const prefix of ["git ", "\tgit -c ", "\tgit -C "]) {
      for (const unit of ['-c "" ', '-C "" ', "-C -A ", "-C -C ", '"" -c ', '"" -C ', "--a ", "\\a "]) {
        for (const n of [34, 1000]) expect(commitRepoDir(`${prefix}${unit.repeat(n)}!`, "/w")).toBeNull();
      }
    }
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
