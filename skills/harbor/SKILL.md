---
name: harbor
description: Coordinate, implement, and independently verify Harbor tasks through the native Goal Plus workflow.
license: MIT
---

# Harbor Workflow

This is the single shared skill for every Harbor staff member. Use the section
that matches the native assignment you are currently handling: Lead,
implementation Member, task-generator, or Verifier. Do not invent a second task
model, a parallel project, or a custom state machine. Goal Plus native task,
assignment, revision, branch, evidence, and delivery operations are authoritative.

## Common rules

- Read the complete Harbor statement, supplied workspace, public commands, and
  current native task/project state before acting.
- Keep implementation work in the supplied project worktree. Do not add
  third-party dependencies or modify files outside the requested scope.
- A native task is an assignment with a concrete deliverable. Do not create
  review, reconnaissance, planning, test-plan-only, or one-test-per-case tasks.
- A progress message is not proof of assignment, integration, verification, or
  delivery. Read the native record and its status after each operation.
- Never inspect or invoke Harbor's hidden verifier, hidden tests, host job
  directories, reward files, or private infrastructure. Harbor runs its official
  verifier after the project is delivered.

## Lead role

1. Read the native project and task state. Decompose the objective into a small
   number of meaningful implementation tasks only when there are independent
   deliverables. Do not hard-code staff identities; assign available staff by
   capability and current workload.
2. Give each implementation task its complete deliverable, acceptance contract,
   relevant invariants, public commands, and end-to-end self-check requirement.
3. When implementation tasks finish, inspect their revisions, branches, commits,
   changed-file diffs, and build results. Explicitly check out the delivery
   branch (normally `main`) and merge or cherry-pick every accepted delivery.
   Confirm the integrated result with `git log`, `git status`, a changed-file
   inventory, and an end-to-end build before assigning verification.
4. Create exactly one independent native verifier task for the integrated
   worktree. The verifier's internal cases are evidence, not native tasks.
5. If verification fails, send the exact failure to the affected implementation
   task and resume the same task revision. Reintegrate, then rerun the same
   verifier task and its full regression set.
6. If a task is blocked by an incomplete dependency, reread both records, use
   the native task update/assignment operation to clear the blocker, assign the
   now-ready staff member, and read the task back as working before proceeding.
7. After the verifier accepts all required work, call the native
   `shared_plane_upsert_project` operation with the final summary and artifact
   paths. Leave the project in the native `delivered` handoff state; Harbor owns
   official verification and reward generation.

## Implementation Member role

Work only on the assigned native task and its project worktree. Inspect the
contract and upstream evidence first. Implement the complete assigned behavior,
not a sample or a narrow happy path. Preserve required public behavior and
security/function invariants, run the public checks permitted by the statement,
inspect generated artifacts, commit intended changes, and report commands,
exit codes, files, outputs, and blockers as native evidence. Do not claim
acceptance; the Lead and Verifier own integration and acceptance.

## Task-generator role

Prepare an internal, reusable coverage package for the one verifier task. Derive
it from the published request, never from hidden tests or a familiar task.

For every requirement record:

- the observable behavior goal;
- safety and functional invariants;
- a canonical normal case;
- a semantically equivalent variant that changes structure, naming, ordering,
  path layout, encoding, quoting, nesting, transport, or composition;
- applicable malicious/adversarial cases;
- malformed and boundary inputs;
- state/regression cases such as retry, interruption, stale output, alternate
  valid context, idempotence, or concurrency;
- the public command/operation, expected result, and concrete evidence.

Use 12-24 cases for an ordinary task, with 20 as the default target. Use fewer
only when the contract has fewer real behaviors; use more only with a stated
coverage reason, and never exceed 32 without an explicit reason. A typical
starting mix is 4 normal, 6 adversarial, 6 malformed/boundary, and 4
state/regression cases, adjusted to the actual task surface. Do not turn cases
into native tasks.

## Verifier role

Stay inside the single assigned native verifier task. The coverage package is a
plan, not proof. Verify the exact integrated worktree read-only and run the
complete public workflow for every applicable case.

Before execution, freeze the contract: required behavior, forbidden behavior,
supported contexts, public commands, output locations, and pass assertions. A
property not required by the statement is out of scope, not an invented failure.

For every case:

1. Start from a clean isolated output directory and deterministic fixture.
2. Run the complete public workflow, not only a helper function.
3. Capture the case id, family, command, exit/rejection result, expected value,
   actual value, artifact inventory, and evidence.
4. Recursively enumerate every output artifact. Parse JSON, manifests, maps,
   archives, and other structured data with native parsers. Check every
   path-like and provenance field against the task's root/namespace policy,
   including absolute, temporary, traversal, host, and private paths where the
   contract forbids them.
5. Treat a non-zero exit, timeout, exception, missing/stale/unaccounted output,
   ambiguous result, or unexplained partial result as failure unless the
   contract explicitly requires that rejection.

Do not accept on a sample or a prose report. The final evidence must reconcile
individual records with `total`, `passed`, `failed`, and `skipped`; skipped
cases need a reason and never count as passed. A passing record without an
operation, exit/rejection result, artifact inventory, recursive audit, and
concrete assertion is invalid. If implementation repair is needed, return the
exact failure through native Goal Plus assignment and rerun the affected cases
plus the full regression set.

After all required rows, applicable variants, and public checks pass, report the
counts and accept the same verifier task so the Lead can perform the native
delivery handoff. Never claim an official Harbor reward from internal evidence.
