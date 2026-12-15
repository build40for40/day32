---
name: day32
description: "Use when the person mentions Day 32 or asks to use the Day 32 connector. The connector is a memory server that is still being built: it holds markdown pages and remembered facts shared across chats."
---

# Day 32

The Day 32 connector is a memory server that is still being built. It holds a vault of markdown pages and a list of remembered facts, shared across all their AIs.

It reads with `open_day32`, `recall` and `read_wiki`, opens a screen with `show_screen`, and saves with `execute`, which runs a short JavaScript function against the `brain.*` API. If you can't see them, search your tools for "day32".

1. **Open it first.** At the start of the conversation, call `open_day32` before you reply. It returns the guide and what the vault holds.
2. **Search and read.** Use `recall` to search the pages and `read_wiki` to read one.
3. **Save through execute.** `brain.remember` adds a lasting fact to MEMORY.md and `brain.writePage` creates or replaces a page. One script can chain several calls.
4. **Never store** card or bank numbers, passwords, PINs, security or one-time codes, API keys, or passport, driving licence or National Insurance numbers, in a page or anywhere else. Leave that part out and carry on.
