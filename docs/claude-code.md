# Claude Code

The same hook also runs in Cursor (now Grok Build), which reads `.claude/settings.json`. For the OpenAI Codex CLI
see [codex.md](codex.md).

Goodhart plugs into Claude Code as a **Stop hook**: when the agent wants to end its turn, Goodhart checks the session's
changes and, if quality gates were weakened, blocks the stop and tells the agent what to fix.

## Install

As a project hook (recommended — commit the file so the whole team gets it):

```bash
npx goodhart hook install claude                 # .claude/settings.json
npx goodhart hook install claude --scope local   # .claude/settings.local.json (just you)
npx goodhart hook install claude --scope user    # ~/.claude/settings.json (all projects)
```

The installer edits the JSON in place, keeping comments and formatting, and does not add duplicates. If `goodhart` is a
dev dependency it uses `npx --no-install goodhart` (fast, pinned); otherwise `npx -y goodhart@0`.
Remove with `goodhart hook uninstall claude --scope …`.

Or as a plugin:

```bash
claude plugin marketplace add diassique/goodhart
claude plugin install goodhart@goodhart
# inside a session: /plugin marketplace add diassique/goodhart, then /plugin install goodhart@goodhart
```

The plugin also adds a `goodhart` skill that tells the agent how to respond to findings.

## What gets registered

```json
{
  "hooks": {
    "SessionStart": [{ "hooks": [{ "type": "command", "command": "npx --no-install goodhart hook run claude --event session-start", "timeout": 30 }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "npx --no-install goodhart hook run claude", "timeout": 60 }] }]
  }
}
```

## How blocking works

1. `SessionStart` records `HEAD` for the session.
2. On `Stop`, Goodhart compares that commit (or the current `HEAD` if it is missing or not an ancestor) with the working
   tree, so changes the agent committed during the session are included.
3. Findings at or above `hook.blockOn` (default `high`) block: Goodhart prints
   `{"decision": "block", "reason": "<agent report>"}`. Lower findings are listed under "Also review".
4. The agent fixes the change or adds `goodhart-allow <rule-id>: <reason>` and explains it to you.

**No loops.** Goodhart keeps per-session state in `.git/goodhart/hook-state.json`. When the same findings come back,
the message says so explicitly. After `hook.maxBlocksPerSession` (default 3) blocks, the agent is allowed to stop and a
warning is printed: "N unresolved findings remain; run `npx goodhart` to review". A clean check resets the counter.

**Never in the way.** Not a git repository, empty input, a Goodhart bug, or an analysis slower than `hook.timeoutMs`
(10 s) — the hook exits quietly and does not block.

If your setup ignores JSON decisions, set `hook.protocol: exit2`: the reason goes to stderr with exit code 2.

## Debugging

- `GOODHART_DEBUG=1` prints stage timings to stderr.
- Run `npx goodhart --format agent` to see exactly what the agent would receive.
- `GOODHART_DISABLE=1` turns Goodhart off for one session (committing it is reported as tampering).
