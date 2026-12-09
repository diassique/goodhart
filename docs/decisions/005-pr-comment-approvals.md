# 005 — Approvals in pull request comments
Date: 2026-12-09 · Status: proposed

## Context
A finding is allowed with a `goodhart-allow` comment in the code, a `Goodhart-Allow:` commit trailer or an `allow:`
entry in `.goodhart.yml`. All three need a new commit, and the first two are written by whoever made the change —
often the agent. A reviewer who agrees with a flagged change has no way to say so without pushing to the branch.

The rules say the Action calls the GitHub API only to post or update its PR comment. To find its sticky comment the
Action already lists the PR's comments.

## Decision
- The Action reads `/goodhart allow <rule-id> [<subject>] — <reason>` lines from the comments it already lists and
  passes them to the analysis as `Goodhart-Allow:` lines with `(approved by @login)` appended to the reason.
- Only comments from people with write access count (`author_association` OWNER, MEMBER or COLLABORATOR). Comments
  from bots and from the PR author are ignored: an agent that works under the author's token could otherwise approve
  its own change.
- Allowed findings report `source: trailer`, `location: pull request comment`, so the JSON schema does not change.
- The `comment-approvals: false` input turns this off.
- A comment does not trigger a run. The approval takes effect on the next push or when the job is re-run.

## Consequences
- The Action makes no new kind of API call: it reads the same comment list, now for one more purpose. No code or
  report leaves the runner.
- Reviewers can approve without a commit. A solo maintainer who is also the PR author still uses a trailer or a code
  comment.
- `/goodhart allow` cannot allow `gates/goodhart-tampered`, the same as a trailer.

## Sources checked
- https://docs.github.com/en/rest/issues/comments#list-issue-comments (checked 2026-12-09): each comment has
  `author_association`, one of COLLABORATOR, CONTRIBUTOR, FIRST_TIMER, FIRST_TIME_CONTRIBUTOR, MANNEQUIN, MEMBER,
  NONE, OWNER.
