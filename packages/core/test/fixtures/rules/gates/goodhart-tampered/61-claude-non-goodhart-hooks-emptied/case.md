Emptying `hooks` in `.claude/settings.json` is not reported when the only hook was a non-Goodhart one (prettier).

Without a Goodhart hook in the file, emptying it does not change whether Goodhart runs. `disableAllHooks` is still
reported unconditionally, because it also disables hooks defined in other settings files.
