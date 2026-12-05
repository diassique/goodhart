# Codex

Goodhart plugs into the OpenAI Codex CLI as a **Stop hook**: when Codex wants to end its turn, Goodhart checks the
session's changes and, if quality gates were weakened, makes Codex continue with a message that says what to fix. It
works like the [Claude Code hook](claude-code.md); Codex uses the same hook protocol.

## Install

```bash
npx goodhart hook install codex                # .codex/hooks.json (commit it for the team)
npx goodhart hook install codex --scope user   # $CODEX_HOME/hooks.json, ~/.codex/hooks.json by default
```

**Then trust the hooks once:** Codex runs a new or changed hook only after you review it. Open `/hooks` in Codex and
trust the two Goodhart hooks. Project hooks also need a trusted project. Hooks need Codex 0.124 or later, and 0.145 or
later on Windows.

Remove with `goodhart hook uninstall codex --scope …`.

## What gets registered

```json
{
  "hooks": {
    "SessionStart": [{ "matcher": "startup", "hooks": [{ "type": "command", "command": "npx -y goodhart@0 hook run codex --event session-start", "timeout": 30 }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "npx -y goodhart@0 hook run codex", "timeout": 60 }] }]
  }
}
```

If `goodhart` is a dev dependency, the installer uses `npx --no-install goodhart` instead.

## How it behaves

- `SessionStart` (on `startup`) records `HEAD`, so changes Codex commits during the session are still checked.
- On `Stop`, findings at or above `hook.blockOn` make Codex continue: Goodhart prints
  `{"decision": "block", "reason": "<agent report>"}`, and Codex uses the reason as its next prompt.
- Codex has no limit on such continuations, so Goodhart's own limit matters: after `hook.maxBlocksPerSession`
  (default 3) blocks, Codex may stop and a warning is printed. A clean check resets the counter.
- Not a git repository, a Goodhart error or an analysis slower than `hook.timeoutMs` (10 s): the hook exits quietly.
- `hook.protocol: exit2` sends the reason on stderr with exit code 2 instead, which Codex also accepts.
