/**
 * commitCommand.ts — find `git … commit` in a Bash command line.
 *
 * Claude rarely types a bare `git commit`: it uses global options such as
 * `git -c user.name=x commit`, `git -C ../repo commit` or `git --no-pager commit`.
 * Returns the directory the commit ran in (from `-C`, resolved against cwd),
 * or null when the command makes no commit.
 */
import { isAbsolute, resolve } from "path";

// git, then any global options (-C <dir>, -c <k=v>, --flag[=v], -x), then `commit`.
// Every alternative starts with a different character, so a command that does not
// match fails without exponential backtracking.
const WORD = String.raw`(?:"[^"]*"|'[^']*'|\\.|[^\s"'\\])+`;
const GIT_COMMIT_RE = new RegExp(
  String.raw`(?:^|[\s;&|()\x60$])git((?:\s+(?:-[Cc]\s+${WORD}|--[\w-]+(?:=${WORD})?|-(?![Cc]\s)[A-Za-z]+))*)\s+commit(?=\s|$|[;&|)])`,
);
const OPTION_RE = new RegExp(String.raw`\s+(?:-([Cc])\s+(${WORD})|--[\w-]+(?:=${WORD})?|-(?![Cc]\s)[A-Za-z]+)`, "g");

/** The value a shell passes on: quotes removed, backslash escapes resolved. */
function unquote(word: string): string {
  return word.replace(/"([^"]*)"|'([^']*)'|\\(.)/g, (_m, dq, sq, esc) => dq ?? sq ?? esc);
}

export function commitRepoDir(command: string, cwd: string): string | null {
  const m = GIT_COMMIT_RE.exec(command);
  if (!m) return null;
  let dir = cwd;
  for (const [, flag, word] of (m[1] ?? "").matchAll(OPTION_RE)) {
    if (flag !== "C") continue;
    const raw = unquote(word!);
    dir = isAbsolute(raw) ? raw : resolve(dir, raw);
  }
  return dir;
}
