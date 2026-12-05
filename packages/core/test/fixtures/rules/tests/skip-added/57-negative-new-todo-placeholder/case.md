Adding a new `it.todo` placeholder is not reported, because it has no body, never ran and skips nothing.

`todo` counts as a skip marker on a test that existed before, and a new test that is already skipped is normally
low, but a brand-new `todo` is a plan, not a skipped check. A `todo` that replaces an existing test is still reported.
