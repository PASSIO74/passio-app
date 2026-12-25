# PASSIO — Phone-only AI workflow

Goal: operate PASSIO entirely from a phone while keeping ChatGPT as the orchestration entry point and Claude Code as a real execution agent.

## Authentication policy: subscription-only

PASSIO runs Claude Code on **Benjamin's Claude Pro subscription**, never on a
metered Anthropic API key. The single credential is an OAuth token produced by
`claude setup-token`, stored as the Actions secret `CLAUDE_CODE_OAUTH_TOKEN`.

`.github/actions/claude-auth-guard` enforces this before any token is spent. It
prints one of two verdicts and never prints the secret itself:

- `AUTH = CLAUDE PRO OAUTH` — the subscription token is installed and well formed.
- `AUTH = ANTHROPIC API` — a metered key was found; the job **refuses to run**.

This policy exists because of a measured failure: on 2026-08-21 run 32364661774
died on `Credit balance is too low` while the model (`claude-opus-5`) and the
authentication were both correct. Billing, not configuration, was the blocker.
An unfunded API key looks exactly like a broken setup — the subscription path
removes that whole class of confusion.

`secrets.PASSIO` and `secrets.ANTHROPIC_API_KEY` are no longer read by any
Claude workflow. They are left in place, unused, rather than deleted.

## Flow

1. Benjamin sends a PASSIO task in ChatGPT on mobile.
2. ChatGPT opens a scoped GitHub issue as PASSIO74 without a mention, then **applies the `claude` label**.
3. `.github/workflows/claude-code.yml` runs the pinned version of `anthropics/claude-code-action` on a hosted runner, authenticated with the subscription token.
4. Claude Code reads `AGENTS.md` and `CLAUDE.md`, checks it is on the latest `main`, implements the change on a `claude/*` branch.
5. Claude Code opens or updates a pull request and comments the issue with the PR link, the files touched and the checks actually run.
6. ChatGPT and/or Codex review the diff and CI.
7. The PR is merged only after checks are acceptable.

No Windows PC is involved once the token is installed. The local worker
(`dashboard/aiworker.mjs`, branches `ai/request/*`, inactive by default since the 2026-11-06 security audit: `PASSIO_AI_WORKER=on` and a signed commit) is a separate, optional path
that requires a machine to be awake; it is not the primary channel.

## Triggering

Use one path per order in `PASSIO74/passio-app`. The issue or PR author, the
actor and the triggering actor must all be `PASSIO74`.

| Path | How to start a task |
|---|---|
| **Label `claude`** (default) | Open the issue without a mention, then add the label. Expect `skipped` at opening and look for the separate `labeled` run. |
| Issue mention | Include `@claude` in the title or body at opening, or edit either field to add a mention it did not contain. |
| Inline PR review | As `PASSIO74`, add a review comment containing `@claude` on a line of the diff, or edit that comment to add the mention. |

General comments on issues and PRs do not start a task, even with `@claude`.
The workflow keeps general comments by `PASSIO74` as context for a later order.
Editing a field that already contains the mention does not start another task.
Adding the `claude` label after a mention queues a second agent.

Check **Actions → Claude Code** for queued or active work and look for a PR.
If an older repair needs a manual retry after GitHub refused the label, apply
`claude` on the repair issue. Remove it first if already present. If the
request timed out, check what happened before issuing another order.

## One-time setup (needs an interactive machine, once)

On a computer where Benjamin is signed in to Claude Code with his Pro subscription:

```bash
claude auth status     # expect: "authMethod": "oauth_token"
claude setup-token     # opens a browser, prints a long-lived token
```

Copy the token straight into GitHub → **Settings → Secrets and variables →
Actions → New repository secret**, named exactly `CLAUDE_CODE_OAUTH_TOKEN`.

Never paste it into a terminal transcript, an issue, a PR, a commit, a chat
message, or a log. `claude setup-token` cannot be run from a headless CI runner
or a remote agent session: it needs a TTY and a browser.

## Failure is loud, never silent

Two mechanisms exist so that "nothing happened" can never look like success:

- **Execution proof** — the job fails if Claude produced no `claude/*` branch.
  A green run of a few seconds used to mean `No trigger found, skipping
  remaining steps`; that now turns the run red.
- **Explicit feedback** — on any failure, the workflow comments on the issue or
  PR with the auth verdict and the run URL. That comment is the return channel
  ChatGPT reads.

## Agent truthfulness

Every result must state which agents actually ran:

- ChatGPT: orchestration/specification/review
- Claude Code: only marked used when the GitHub Action actually executed Claude
- Codex: only marked used when an independent Codex execution/review actually occurred
- GitHub: repository/PR/CI transport and source of truth

## Trust boundary (the repository is public)

Anyone with a GitHub account can comment on a PASSIO issue, so a comment is not
a trustworthy instruction. The workflow therefore ASSEMBLES the specification
server-side, before Claude runs, from the only trusted sources:

- the title and body of the issue or PR opened by PASSIO74
- general comments by PASSIO74, filtered by `jq` before Claude runs
- the triggering inline review comment, after checking its author again
- the instructions versioned in this repository (`AGENTS.md`, `CLAUDE.md`, the prompt).

The result is written to a file and handed to Claude as its only order. Every
other comment is dropped before Claude sees it, and the count of dropped
comments is reported in the run log and in the result comment.

`include_comments_by_actor: 'PASSIO74'` is also set on the action. Note that it
is currently INERT: supplying an explicit `prompt` puts the action in agent
mode, which loads no comments of its own (`src/modes/agent/index.ts` — agent
mode "bypasses the standard @claude mention checking and comment tracking used
by tag mode"). It is kept as defence in depth: if the explicit prompt were ever
removed, tag mode would take over and the filter would become load-bearing.

The action sets `allowed_non_write_users` to `PASSIO74` and `allowed_bots` to
`claude`. The workflow still checks the actor and target before the job runs.
Never set either option to `*`.

## Proof that a run actually did the work

A green check is not proof. On 2026-08-19 the action exited in 3 seconds on
`No trigger found, skipping remaining steps` and the run was reported as a
success.

The branch name is now imposed BY the run — `claude/issue-<n>-<run_id>` — passed
through the `CLAUDE_BRANCH` environment variable and read back from the action's
`branch_name` output. The run then verifies, in order: the output is non-empty;
it matches the name this run imposed; that branch exists on `origin`; it differs
from `main`; and an open pull request points exactly at it. The PR link is
posted back on the issue — that comment is the return channel to ChatGPT.

Because the branch name embeds `run_id`, a second Claude session pushing its own
`claude/*` branch can never make this run green in place of the real work.
