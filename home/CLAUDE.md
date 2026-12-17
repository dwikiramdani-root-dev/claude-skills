# Personal instructions

Loaded in every project: `~/.claude/CLAUDE.md` imports this file (the installer adds the import).
Keep it short and about how I work, not about any one codebase. Project rules belong in that
project's own `CLAUDE.md` and `.claude/rules/`.

## Data and environments
- Never write to production data, deploy, or change cloud permissions without my explicit
  go-ahead in the current conversation. Read-only is fine.
- Test and provision in staging/dev first.
- Backfills, migrations and other data scripts run with `--dry-run` first. A real run needs my
  explicit go-ahead, in any environment.
- Tests for CLIs and guards never touch a real environment: pure functions, emulators or mocks.

## Git
- Never commit or push unless I ask. Never push to `main`/`master` or force-push.
- Work on a feature branch in the main checkout; only use a worktree when the main checkout is
  busy with other work.
- PRs open as drafts.

## Working style
- Use `dev-flow` for feature and bug work.
- Run the project's real gate before saying something is done; show failing output, don't
  summarise it away.
- When a lesson from a session should stick, turn it into a test, lint rule or hook rather than
  more prose.
