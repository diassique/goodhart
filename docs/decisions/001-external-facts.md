# 001 — External facts checked before implementation
Date: 2026-12-05 · Status: accepted

## Context
Several parts of Goodhart depend on tools whose behaviour changes between versions: Claude Code hooks and plugins,
tree-sitter, GitHub Actions, npm publishing, pre-commit and the AIDev dataset. Each fact below was checked against the
official documentation before the related code was written. This record lists what was found and what the
implementation does because of it.

## Decision

### Claude Code hooks
- Hooks are registered in `settings.json` as `{"hooks": {"<Event>": [{"matcher"?: "...", "hooks": [{"type": "command", "command": "...", "timeout": 60}]}]}}`. `matcher` is optional for `Stop` and `SessionStart`.
- `SessionStart` exists. Stdin fields confirmed for both events: `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `permission_mode`.
- `stop_hook_active` (whether the turn was already continued by a Stop hook) is documented as of 2026-12-05. Claude Code itself stops honoring Stop blocks after 8 consecutive continuations (`CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`); Goodhart keeps its own per-session state with a lower default (`hook.maxBlocksPerSession: 3`) and only logs `stop_hook_active`.
- Blocking: both `{"decision": "block", "reason": "..."}` on stdout with exit code 0 and exit code 2 are documented. Goodhart uses the JSON form by default; `hook.protocol: exit2` switches to the fallback.
- `systemMessage` and `continue` are documented, `stopReason` is not. Goodhart uses none of them.
- `timeout` is in seconds; no special time budget for Stop hooks is documented. Goodhart registers 30 s (SessionStart) and 60 s (Stop) and limits its own analysis to `hook.timeoutMs` (10 s).
- `CLAUDE_PROJECT_DIR` is set for hook commands. `disableAllHooks` exists and is detected by `gates/goodhart-tampered`.
- User settings on Windows live in `%USERPROFILE%\.claude\settings.json`.

### OpenAI Codex CLI hooks (checked 2026-12-05)
- The docs moved to `learn.chatgpt.com/docs/hooks`. Hooks are stable since 0.124.0 and on by default; Windows works reliably since 0.145.0 (quoted commands).
- Files: `.codex/hooks.json` in a trusted project, `$CODEX_HOME/hooks.json` for the user (`~/.codex/hooks.json`, `%USERPROFILE%\.codex\hooks.json` on Windows). The structure is the same as Claude Code's: `{"hooks": {"<Event>": [{"matcher"?: "...", "hooks": [{"type": "command", "command": "...", "timeout": 60}]}]}}`; `timeout` is in seconds.
- Codex runs a new or changed non-managed hook only after the user trusts it in `/hooks` (trust is recorded against the hook's hash). The installer tells the user to do that.
- `SessionStart` matches its source (`startup`, `resume`, `clear`, `compact`, `fork`); Goodhart registers `startup` so the base commit is recorded once per session. Plain text on stdout of `SessionStart` becomes model context, so the hook prints nothing.
- `Stop` stdin: `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `model`, `permission_mode`, `turn_id`, `stop_hook_active`, `last_assistant_message`. Commands run in the session `cwd`; no project-directory variable is set.
- `{"decision": "block", "reason": "..."}` on stdout with exit 0 makes Codex continue with `reason` as the next prompt; exit 2 with the reason on stderr does the same. The Stop output schema rejects unknown fields, and Codex has no cap on continuations, so Goodhart's per-session limit applies.

### Cursor, now Grok Build (checked 2026-12-05)
- `cursor.com/docs/agent/hooks` redirects to `docs.grok.com/build/agents-window/hooks`: Cursor is now called Grok Build, and its IDE still reads `.cursor/hooks.json` and sets `CURSOR_*` variables. Hooks were introduced in Cursor 1.7 (2025-09-29).
- Grok Build also runs Claude Code hooks from `.claude/settings.json`, `.claude/settings.local.json` and `~/.claude/settings.json` by default ("Include Third-Party Plugins, Skills, and Other Configs"), and treats a Stop `{"decision": "block"}` as an automatic follow-up, without a loop limit. The Claude Code hook therefore already works there, and `goodhart hook install cursor` refuses to add a second hook when it finds the Claude one (unless `--force`), because every matching hook runs.
- Native files: `.cursor/hooks.json` (project hooks run from the project root) and `~/.cursor/hooks.json`, with a required `"version": 1` and camelCase events: `{"version": 1, "hooks": {"sessionStart": [{"command": "..."}], "stop": [{"command": "...", "timeout": 60}]}}`. On Windows commands run through PowerShell.
- `stop` stdin: `conversation_id`, `generation_id`, `workspace_roots`, `transcript_path`, `status` (`completed`, `aborted`, `error`) and `loop_count`; `CURSOR_PROJECT_DIR` and `CLAUDE_PROJECT_DIR` are set. `{"followup_message": "..."}` on stdout is submitted as the next user message, up to `loop_limit` follow-ups (default 5). Goodhart only blocks a `completed` stop.
- `sessionStart` is fire-and-forget; its `session_id` equals `conversation_id`.

### Claude Code plugins and marketplaces
- `.claude-plugin/plugin.json`: only `name` is required; `displayName`, `author`, `homepage`, `repository`, `license` and `keywords` are valid.
- Plugin hooks live in `hooks/hooks.json`, wrapped in a top-level `"hooks"` key. Skills live in `skills/<name>/SKILL.md` with `name` and `description` frontmatter.
- `.claude-plugin/marketplace.json` requires `name`, `owner.name` and `plugins[]`; relative sources must start with `./`.
- Install: `claude plugin marketplace add diassique/goodhart`, then `claude plugin install goodhart@goodhart`; inside a session `/plugin marketplace add …` and `/plugin install goodhart@goodhart`.

### web-tree-sitter and grammars
- Pinned `web-tree-sitter@0.27.2`: `import { Parser, Language } from 'web-tree-sitter'`, `await Parser.init({ locateFile, wasmBinary })`, `Language.load(bytes)`. The runtime WASM is named `web-tree-sitter.wasm`; the bundles ship it as `dist/web-tree-sitter.wasm`.
- Grammars: `tree-sitter-python@0.25.0`, `tree-sitter-javascript@0.25.0`, `tree-sitter-typescript@0.23.2` (typescript and tsx), `tree-sitter-go@0.25.0`. Their npm tarballs ship prebuilt `.wasm` files, so `scripts/fetch-grammars.ts` downloads them from the npm registry and verifies SHA-256 checksums instead of building them.
- Python, JavaScript and Go grammars are ABI 15, TypeScript and TSX ABI 14; all load in 0.27.2. `packages/core/test/parsers.test.ts` parses a sample with every grammar on every OS in CI.
- Node names come from each grammar's `node-types.json` and from parsing samples (for example Go `block > statement_list`, Python `except_clause` with field `value`).

### GitHub Actions
- `runs.using: node24` is supported; Node 20 was removed from hosted runners on 2026-09-23.
- The current major of `actions/checkout` and `actions/setup-node` is v7.
- Workflow-command escaping follows `@actions/core`: `%`, `\r` and `\n` in data, additionally `:` and `,` in properties. GitHub shows at most 10 annotations of each level per step and 50 per job.

### npm trusted publishing
- A Trusted Publisher (GitHub Actions: owner, repository, workflow file) is configured on npmjs.com. The job needs `permissions: id-token: write`, npm ≥ 11.5.1 and a GitHub-hosted runner. Provenance is generated automatically for public packages. The workflow filename must match exactly (`release.yml`), `repository.url` in `package.json` must match the GitHub repository, and Node.js must be ≥ 22.14.0. After the first trusted publish, Settings → Publishing access → "Require two-factor authentication and disallow tokens" turns off token publishing. Source: https://docs.npmjs.com/trusted-publishers (checked 2026-12-09).

### pre-commit
- A `language: node` hook is installed with `npm install -g git+file://<clone>` from the repository root `package.json`; there is no option for a subdirectory. See ADR 003.

### AIDev dataset
- `hao-li/AIDev` on Hugging Face, CC-BY-4.0 (code in each source repository keeps its own licence).
- Revisions: `v5` is the default branch (7.68M pull requests up to 2026-03-31; repositories with more than 100 stars hold 361,296 of them); `v3` has about 1M pull requests up to 2025-08-01. The human baseline (`human_pull_request.parquet`, 6,618 pull requests from repositories with more than 500 stars) exists only at `v3`. See ADR 004.
- `pull_request` columns: `id, number, title, body, agent, user_id, user, state, created_at, closed_at, merged_at, repo_url, html_url`; agents are `OpenAI_Codex, Copilot, Claude_Code, Cursor, Google_Jules, Devin`.
- Tables are parquet files at the repository root, readable with `pd.read_parquet("hf://datasets/hao-li/AIDev@<rev>/<table>.parquet")`.

### Other tools
- SARIF: GitHub uses `$schema: https://json.schemastore.org/sarif-2.1.0.json`. The schema is vendored in `packages/core/test/schemas/` and the SARIF output is validated against it.
- Biome 2.6: line suppression `// biome-ignore <rule>: <reason>`, file-level `biome-ignore-all`, ranges `biome-ignore-start/end`; `linter.rules.preset` (`recommended | all | none`) replaces the deprecated `recommended` flag. Both are handled by `gates/lint-loosened` and `gates/suppression-added`.
- mypy `--strict` enables 13 flags: `disallow_any_generics`, `disallow_subclassing_any`, `disallow_untyped_calls`, `disallow_untyped_defs`, `disallow_incomplete_defs`, `check_untyped_defs`, `disallow_untyped_decorators`, `warn_redundant_casts`, `warn_unused_ignores`, `warn_return_any`, `no_implicit_reexport`, `strict_equality`, `extra_checks`.
- Pyright's default `typeCheckingMode` is `standard` (`off < basic < standard < strict`); basedpyright defaults to `recommended` (`off < basic < standard < recommended < strict < all`), the order used by `gates/typecheck-loosened`.

## Consequences
- The names, paths and commands above are used in the code and docs.
- These facts should be checked again before each minor release.

## Sources checked
- https://code.claude.com/docs/en/hooks (checked 2026-12-05)
- https://code.claude.com/docs/en/settings (checked 2026-12-05)
- https://code.claude.com/docs/en/plugins/manifest-reference (checked 2026-12-05)
- https://code.claude.com/docs/en/plugins/marketplace-reference (checked 2026-12-05)
- https://code.claude.com/docs/en/plugins/cli-reference (checked 2026-12-05)
- https://learn.chatgpt.com/docs/hooks and https://github.com/openai/codex/releases (checked 2026-12-05)
- https://docs.grok.com/build/agents-window/hooks and https://docs.grok.com/build/agents-window/reference/third-party-hooks (checked 2026-12-05)
- https://www.npmjs.com/package/web-tree-sitter (checked 2026-12-05)
- https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax (checked 2026-12-05)
- https://github.blog/changelog/2026-09-24-node-20-is-no-longer-available-in-github-actions/ (checked 2026-12-05)
- https://github.com/actions/checkout/releases (checked 2026-12-05)
- https://github.com/actions/toolkit/blob/main/packages/core/src/command.ts (checked 2026-12-05)
- https://docs.npmjs.com/trusted-publishers (checked 2026-12-05)
- https://huggingface.co/datasets/hao-li/AIDev (checked 2026-12-05)
- https://huggingface.co/datasets/hao-li/AIDev/blob/v3/data_table.md (checked 2026-12-05)
- https://pre-commit.com/#node and https://github.com/pre-commit/pre-commit/blob/main/pre_commit/languages/node.py (checked 2026-12-05)
- https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning (checked 2026-12-05)
- https://biomejs.dev/analyzer/suppressions/ (checked 2026-12-05)
- https://mypy.readthedocs.io/en/stable/command_line.html (checked 2026-12-05)
- https://github.com/microsoft/pyright/blob/main/docs/configuration.md (checked 2026-12-05)
