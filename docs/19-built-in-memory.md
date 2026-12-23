# OpenLTM and Claude Code's built-in memory

Claude Code already remembers things by itself. It calls this *auto memory*: Claude writes notes to a `MEMORY.md` file per repository and reads the file back in the next session ([official docs](https://code.claude.com/docs/en/memory)). This page says when that is enough, when OpenLTM adds something, and what we measured.

## Which one do you need?

**Built-in memory is enough** if you use only Claude Code and each project has up to about a hundred things to remember. It needs no install, it is plain markdown, and Claude reads the whole list, so it can connect a question to a note that uses different words.

**OpenLTM helps** when at least one of these is true:

- You use more than one agent (Claude Code, OpenCode, Pi, OpenClaw, Hermes) and want them to share what they know.
- Your notes have outgrown the part of `MEMORY.md` that is loaded.
- You want some memories to follow you across every project.
- You want to review what is saved, see its history, and be able to restore a backup.

You can run both.

## How they differ

| | Built-in auto memory | OpenLTM |
|---|---|---|
| Works in | Claude Code | Claude Code, OpenCode, Pi, OpenClaw, Hermes, any MCP host |
| Scope | One repository, with its worktrees | Per project, plus memories shared by all projects |
| Loaded at session start | First 200 lines or 25 KB of `MEMORY.md` | An index of the most relevant memories, about 2 KB |
| Added to each prompt | Nothing further | Up to 5 memories that match the prompt (Claude Code) |
| The rest | Claude opens topic files when it decides to | The agent calls `recall` |
| Old notes | Stay until you or Claude edits them | Unimportant ones fade; ones tied to a file are flagged when it changes |
| Storage | Markdown files | One SQLite file, with an audit log and daily backups |
| Setup | None | Plugin install, and Bun |

The built-in column follows the official docs as read on 2026-12-23.

## What we measured

`bun run bench:builtin` asks one question: is the memory a prompt needs in front of the model? It saves a growing number of memories per project and sends prompts that each need one known memory. No model runs, so **this does not measure answers**.

| Memories in the project | Built-in: share of the index loaded | OpenLTM, same words: on the prompt / with `recall` | OpenLTM, other words: on the prompt / with `recall` |
|---:|---:|---:|---:|
| 35 | 100% | 92% / 100% | 10% / 27% |
| 100 | 100% | 92% / 100% | 7% / 27% |
| 200 | 84% | 88% / 100% | 7% / 27% |
| 700 | 21% | 82% / 90% | 3% / 20% |

"Same words" is 50 prompts that share vocabulary with the memory they need. "Other words" is 30 prompts that ask for the same memories in different vocabulary, such as "which linter should I run?" for a memory about Ruff.

What this says:

- **Up to about a hundred memories, built-in memory has everything in view.** OpenLTM does not beat that. It costs up to 25 KB of context in every session.
- **Past the limit, built-in memory stops seeing part of the list.** OpenLTM still finds most memories when the prompt shares words with them, from an index of about 2 KB.
- **OpenLTM's weak spot is different wording.** The default search matches words. If you ask in other words, it usually misses.

[Search by meaning](15-local-embeddings.md) is meant for that last case. With a small test model (all-MiniLM-L6-v2) it raised "other words" from 27% to only 33% at 35 memories. The model itself ranked the right memory in its top 10 for all 30 prompts; `recall` then dropped most of them, because it ignores matches under a fixed similarity of 0.5 and this model scores lower. Lowering that limit fixed this test but made results slightly worse on a public benchmark (LoCoMo, 4 conversations: a right memory in the top 10 for 66.7% of questions instead of 69.1%), so we left it alone for now. We have not run it with bge-m3, the model the setup guide recommends.

### Limits of this benchmark

- The "same words" prompts are the ones the prompt hook was tuned on, so expect lower numbers in your projects.
- We wrote both prompt sets. They are small.
- Built-in memory is modelled at its best, with one line per memory holding the full text. In real use Claude has to notice the line, and it is asked to shorten a long index, so notes may be merged or dropped before they fall off the end.
- The filler memories come from this repo's changelog and docs, so the numbers move a little as those change. These are from 2.27.0.

A fair test of answers needs a model to do the same tasks with each kind of memory. We have not run that yet.

## Run it yourself

```bash
bun run bench:builtin                 # word search, the default
bun run bench:builtin -- --semantic   # with your embedding server
bun run bench:builtin -- --verbose    # every prompt, found or missed
```
