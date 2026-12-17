---
name: dev-flow
description: Standard workflow for feature work and bug fixes in any repo - stress-tested plan, then TDD implementation, then a review gate, a draft PR, and watching that PR through CI and review. Use when starting a new feature or bug fix, or when the user types /dev-flow.
---

# Dev Flow

One session, one model. Do not switch models or start a new session unless the user says so.

Create a todo per phase and work them in order. Do not skip a phase because the task "looks small".

**Read the project's overlay skill before Phase 0** (see `project-overlay`). It overrides this file
wherever they disagree, and it supplies what this file deliberately does not know: the real gate
commands, the branch naming convention, the ticket system, and whether this project uses PRs at
all. If the repo has no overlay, say so once - from there on you are inferring conventions that
should have been written down.

---

## Phase 0 - Ticket intake

Ask for all of this in one message, before anything else:

1. **Which input are you giving me** - the full ticket pasted in, or your own description and
   instructions? Ask; do not choose. A pasted ticket is not automatically the whole story, and a
   user's summary is not automatically complete.
2. **Ticket number and link.** Both. The number usually goes in the branch name (Phase 2), the
   link goes in the PR body. Asking now means never asking twice.
3. **Does this ticket cross repositories?** Ask outright. One ticket touching a web app, a mobile
   app and a backend is normal, and discovering it in Phase 2 means re-planning.

No ticket for this work? Say so and continue. Phase 2 will then need a branch name with no ticket
number in it: ask for one now, or say you will propose one in the repo's existing shape.

### If the ticket crosses repositories

Name a **lead repository** - the one whose design constrains the others - and work from it.

Write **one alignment spec** in the lead repo covering the contract between them: what each side
owns, what shape the data crosses in, and which side ships first. Every repo's plan then refers to
it rather than restating it, and the other repos' PRs link back to it.

One alignment spec, one plan per repo, one branch per repo, one draft PR per repo. Do not try to
make a single plan span repositories: the gates, the review and the merge are all per-repo, so a
shared plan just hides which parts are verified.

Work the repositories one at a time, lead repo first. Moving to the next repository's branch is
still a branch switch (see Guardrails): say which repo is next and wait for the user's go-ahead.

---

## Phase 1 - Plan

Route by task type. These are different problems with different entry points.

**Feature / new behaviour**

1. Invoke `grilling`. **Automatically** - do not wait to be asked, and do not tell the user to type
   `/grill-with-docs`. Keep grilling until the user tells you to stop. Their "stop" ends it; your
   own judgement that the design is now clear does not.
2. Invoke `domain-modeling` **only if** the ticket introduces a domain term or changes what an
   existing one means. Routine work does not move the domain model, and ADRs nobody needed are how
   ADRs stop being read.
3. Then `superpowers:writing-plans`.

> **Why not `/grill-with-docs`:** it is `disable-model-invocation: true`, so nothing but the user
> can trigger it. Its entire body is a call to `grilling` and `domain-modeling`, so invoking those
> two directly loses nothing. The user may still type it if they prefer.

**Bug fix**

1. Diagnose FIRST: `superpowers:systematic-debugging` (or the `diagnosing-bugs` skill).
   Never design a fix for a bug you have not reproduced and explained.
2. Then `superpowers:writing-plans`.
3. Grill the fix only if it turns out to be non-trivial.

**Required output: a plan file on disk.**
A single long session will hit context compaction. Anything living only in the transcript is on
a timer. The plan file, plus any ADRs or `CONTEXT.md` updates, is what survives.

### If the ticket is too big for one plan

Signs: it spans several subsystems, it needs a migration with a cutover, or it cannot land in one
reviewable PR. Do not write one enormous plan. Slice it.

1. **Write a decisions record first.** The grilling produced answers; capture them in one file
   with the question and the answer, and mark it authoritative. Its job is to stop the next
   session re-litigating settled decisions. If something in it looks wrong later, say so
   explicitly rather than quietly designing around it.
2. **Cut slices that each land on their own.** A slice is a plan file and a PR, not a chapter.
   Number them, and say which slices depend on which.
3. **Write a plan per slice**, when that slice starts - not all of them up front. Later slices get
   better plans once earlier ones have taught you something. Every slice plan ends at the STOP
   below: the user starts each slice's implementation, not just the first.
4. **Write a kickoff** only if the user decides the ticket will continue in another session. It
   says what is already decided, what is already built, what reading order to follow, and what
   will waste time if rediscovered.

Name these so they sort together with the ticket: a shared `<date>-<ticket>-` prefix.

### Ledgers

**Each slice gets a ledger.** Start it in Phase 2, add the gate results in Phase 3, add every fix
in Phase 4, and close it when the PR is merged or closed. Unsliced tickets have no ledger: their
Phase 3 and Phase 4 reports carry the same facts. The ledger records what actually happened, as
against what the plan said would happen:

- Task results, including anything that turned out differently.
- **Gate results, honestly.** Which gates passed, which failed, which were skipped and on whose
  decision. A gate that was not run is recorded as not run, never implied green.
- Defects found **in the plan itself**. These are the expensive lessons and the reason the ledger
  earns its keep - a plan nobody corrected is a plan the next slice repeats.
- What was deliberately left alone, and follow-ups worth their own ticket.

The ledger is where "it worked on my machine" becomes a reviewable claim. Write it as you go;
reconstructing it at the end is how the skipped gates quietly become green ones.

### STOP at the end of Phase 1

**Do not begin Phase 2 on your own. Ever.** When the plan file is written, stop and hand it to
the user: say the plan is ready, name the file, and wait.

The user decides when implementation starts, every time. This is not a formality to acknowledge
and move past. A plan being finished, obviously correct, small, or urgent is never a reason to
continue, and neither is the user having approved a similar plan before.

Resume only on an explicit instruction to start implementing. Silence is not consent, and
neither is "looks good" on the plan itself: approving a plan approves the plan, not the start of
the work. If it is ambiguous, ask.

---

## Phase 2 - Implement

**Branch first, before any code exists.** Cut it the moment the user says to start, so the default
branch stays clean and no work has to be rescued off it later.

- **Take the naming convention from the overlay.** If there is none, do not invent one from
  habit - read the repo's existing branch names and copy their shape, then say which you copied.
  House conventions vary wildly (`<user>/<TICKET>-<Title>` is as common as `feat/<ticket>-<slug>`)
  and a wrong guess is invisible until review.
- **Branch from the repo's actual default branch**, and check what it is rather than assuming
  `main` - plenty of repos develop on `staging` or `develop` and release from `main`.
- One branch per repo when the ticket crosses repositories. One slice per branch when sliced.
- This is the **only** point in the workflow authorised to create a branch.

**Default: `superpowers:subagent-driven-development`.** Do not implement inline.

Each plan task goes to its own subagent, which does TDD internally and returns a summary. The
subagent's context is discarded on return, so the main thread stays lean across a long session.
This is what makes one-session work survivable.

- **Pass `model: "opus"` explicitly** on each Agent call. Do not rely on inheritance: a default
  subagent model configured later would silently downgrade every task.
- Inside each subagent: `superpowers:test-driven-development` (or `tdd`). Failing test first,
  then implementation.
- **Batch the review checkpoints.** Let several tasks complete, then review once per coherent
  chunk. Do not gate every individual task.
- This phase authorises the Agent tool. Outside this workflow, do not spawn subagents unless
  asked.

Read the project's own rules (CLAUDE.md, AGENTS.md, docs/) and put them in the subagent brief.
Do not let a subagent pattern-match on neighbouring code: most codebases contain code predating
their current standards, so the file next door teaches the wrong thing.

Cost note: each subagent is a full Opus context. A plan with many tasks is correspondingly
expensive. That is the price of a lean main thread; say so up front rather than mid-run.

---

## Phase 3 - Review gate, then draft PR

Cheap correctness first, so no tokens are spent reviewing code that does not compile.

1. **Discover this project's gate.** Take it from the overlay. Only if there is no overlay, check
   `package.json` scripts, Makefile, CI config, or the project's CLAUDE.md for a pre-push /
   check-all script. Do not invent a command.
2. **Fast checks** - unit tests and typecheck for the affected package only.
3. **Quality pass** - the BUILT-IN `/code-review`, `medium` by default. Escalate to `high` or
   `max` only for auth, data-layer, security, or cross-package changes.
4. **Architecture pass** - ask the user to type `/improve-codebase-architecture`
   (`disable-model-invocation: true`, you cannot trigger it - and unlike `grill-with-docs` it has
   a real body, so there is nothing to call directly instead). Worth it on sprawling or
   structural diffs, not on every task.
5. **Apply fixes.**
6. **Full gate** - run the project-wide check from step 1. **It must pass before step 7.** A red
   gate ends the phase here: report it and stop. Do not open a PR on work you know is broken.
7. **Commit, push, open a draft PR.**
   - Stage by explicit path. Never `git add .` - repos may track `.env*` files holding live keys.
   - Push the ticket branch. **Never push to the default branch.**
   - `gh pr create --draft`, titled from the ticket. **Check the base branch** - `gh` defaults to
     the repo's default branch, which may not be where features land.
   - One draft PR per repo for a cross-repo ticket, each linking the alignment spec, each saying
     which repo ships first.
   - **Say what CI will and will not run.** Many repos only run tests on pull requests, so the
     push itself verified nothing. Never let a green local gate and a successful push read as
     more coverage than they are.
   - **Body:** use the repo's own template if there is one. Check
     `.github/pull_request_template.md`, `.github/PULL_REQUEST_TEMPLATE.md`, and
     `.github/PULL_REQUEST_TEMPLATE/`. Fill every section it defines; do not drop the ones that
     are awkward to answer. Only if the repo has no template, use the fallback below, and say
     that you did.
   - **Draft, always.** Do not mark it ready for review, do not request reviewers, do not merge,
     do not enable auto-merge. The draft is the handover, not the decision.
   - **Check whether draft status suppresses any CI.** Expensive suites are often configured to
     skip drafts and run only once a PR is marked ready. Where that is true, the draft you just
     opened has *less* coverage than a ready one, and nothing in the PR says so. Name the suite
     that did not run. Still do not mark it ready yourself - marking ready is the user's call,
     and it is also what starts the expensive job.
8. **Add the gate results to the ledger** if the ticket was sliced, as they actually came out.
9. **Report, then go to Phase 4.** Give the PR URL, what passed, and what did not, with the
   actual output. Then start Phase 4 straight away; it is part of this workflow, not a follow-up.

### Fallback PR body

Only when the repo defines no template of its own:

```markdown
## Ticket
<number> - <link>

## What changed
<the diff in plain language, not a list of files>

## Why
<the problem, not the solution restated>

## How it was verified
<commands actually run, and their result>

## Risk and blast radius
<what breaks if this is wrong, and what it touches>

## Not covered
<what was deliberately left out, and why>
```

`Not covered` is the section that earns the template. A PR that omits it reads as complete when it
is not.

---

## Phase 4 - Watch the PR

The PR is open, and this session still holds what no later session will: the ticket, the
grilling answers, the plan and the ledger. Keep it watching the PR so the user can move on.

### Start watching

Use the first of these that exists:

1. **The host watches the PR for you** (e.g. the Claude desktop app's PR tools): bind the PR to
   this session and offer the host's auto-fix/monitor to the user. The user turns it on - never
   enable it silently. The host then wakes this session on CI failures, conflicts and comments.
2. **No host watcher:** ask the user to type `/steward`. It is user-invoked only, so you cannot
   start it. Give them the rules below as a one-line preamble to paste with it.
3. **Neither:** say so, and tell the user Phase 4 is not running. Never poll CI on a timer
   yourself (`sleep` loops, cron, `/loop`).

### What to do when woken

| Event | Do |
|---|---|
| CI check fails | Read the failing job's log. Decide **flake or real** before touching code: check the overlay's known flaky checks, if it lists any (the fix is usually rerunning the failed jobs). Real failure: reproduce locally, fix, run fast checks, push. |
| Review comment | Make the change it asks for if it is correct. If it is wrong or unclear, do not push anything for it: tell the user what the comment says and why you disagree (`superpowers:receiving-code-review`). |
| Conflict with base | Report it. Do not merge or rebase the base branch in unless the user, or a reviewer on the PR, asks. |
| PR merged or closed | Close the ledger if there is one, report, stop watching. |

### Rules while watching

- **Fixes only.** Commit and push to the PR's own branch, staged by explicit path. Never post PR
  replies, never resolve review threads: the user owns the conversation on the PR.
- **Same bar as Phase 3.** Fast checks before every push; the full gate when the fix touches more
  than the one failing spot. A fix you could not verify is reported as unverified.
- **One commit per fix**, message naming what it answers (CI job or comment), so the reviewer can
  match them up.
- **Never** mark the PR ready, request reviewers, approve, merge, or enable auto-merge - unless
  the overlay's "PR authority" slot or the user explicitly grants it for this repo. This is the
  only exception to the Guardrails below, and it applies in Phase 4 only.
- **Record every fix** as it lands - event, cause, fix, gate result - in the ledger if the ticket
  has one, otherwise in your report to the user.
- **Stop and ask** when the same check fails twice after your fixes, or a comment would change
  the agreed plan. Those are design questions, not watch duties.

---

## Guardrails

- **Never start Phase 2 automatically.** Phase 1 ends with a plan handed over, then you wait for
  an explicit instruction to implement. The user starts the work, every time.
- **Commit, push and PR are authorised in Phases 3 and 4 only**, on the ticket's own branch.
  Phase 3: one draft PR, only after the full gate passes. Phase 4: fix commits on that same
  branch, at the bar its rules set. That authorisation does not extend to the default branch, to
  any other point in the session, or - except where Phase 4's PR-authority rule grants it - to
  marking a PR ready or merging.
- **Branches are created in Phase 2 only.** Never switch branches without explicit instruction.
- **Never `git add .`** - stage by explicit path.
- Report failures faithfully, with output. Never claim completion on unverified work.

### Name collision: `code-review`

Two skills share this name and take incompatible arguments:

- **built-in `/code-review`** - effort `low|medium|high|xhigh|max`, `--fix`, `--comment`;
  reviews the current diff. This is the one step 3 means.
- **mattpocock `code-review`** - takes a commit/branch/tag to diff *since*, reviews Standards
  and Spec in parallel subagents, and does **not** accept effort levels. Use it deliberately
  for branch-vs-main reviews, never as a drop-in for step 3.
