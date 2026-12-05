# Cursor (Grok Build)

Cursor is now called Grok Build. Its agent runs Claude Code hooks from `.claude/settings.json` by default, so if you
installed the [Claude Code hook](claude-code.md), Goodhart already checks Cursor's changes; you do not need anything
else.

Without the Claude Code hook, install Cursor's own:

```bash
npx goodhart hook install cursor                # .cursor/hooks.json (commit it for the team)
npx goodhart hook install cursor --scope user   # ~/.cursor/hooks.json
```

The installer refuses when it finds the Claude Code hook, because Cursor runs every matching hook and Goodhart would
run twice on every stop; `--force` installs it anyway. Remove with `goodhart hook uninstall cursor --scope …`.

## What gets registered

```json
{
  "version": 1,
  "hooks": {
    "sessionStart": [{ "command": "npx -y goodhart@0 hook run cursor --event session-start", "timeout": 30 }],
    "stop": [{ "command": "npx -y goodhart@0 hook run cursor", "timeout": 60 }]
  }
}
```

## How it behaves

- `sessionStart` records `HEAD` for the conversation.
- On `stop`, findings at or above `hook.blockOn` make Cursor continue: Goodhart prints
  `{"followup_message": "<agent report>"}`, which Cursor sends as the next message.
- Only completed turns are checked. A turn you aborted, or one that ended with an error, is left alone.
- Cursor allows 5 automatic follow-ups by default; Goodhart's own `hook.maxBlocksPerSession` (default 3) applies
  first. A clean check resets the counter.
- Not a git repository, a Goodhart error or an analysis slower than `hook.timeoutMs` (10 s): the hook exits quietly.
