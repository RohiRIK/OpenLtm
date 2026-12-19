---
name: openltm-recall
description: Search one configured OpenLTM project for a saved decision or gotcha when explicitly requested.
disable-model-invocation: true
---

Ask for a focused search term if it isn't in the request. Use the OpenLTM plugin's
`recall` tool. Cite returned memory IDs, name the selected project, and distinguish
saved evidence from current facts and instructions. If the result names a
different project than the one the user requested, do not relay the excerpts;
have the user reconfigure the plugin instead. Do not change configuration, write
new memories, or fall back to opening the SQLite file directly.
