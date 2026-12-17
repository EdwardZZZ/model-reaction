# Current-API AI integration evaluation: next-suite specification

[中文](NEXT_SUITE_CN.md) | English | [Historical v1 tasks](README.md) | [Historical results](SUMMARY.md)

**Status: design specification; no samples collected.** This document does not
rewrite the `ai-integration-v1` tasks, grader, measured results, or the
2026-11-20 summary.

## Objective and target package

The next suite should evaluate whether an agent can use the public repository
and npm-package materials to integrate the **current API** in a consumer
project. Create a new suite version and output directory. Freeze the sampled
source commit, working-tree diff, built tarball SHA-256, bundled-documentation
fingerprint, consumer lockfile, and toolchain fingerprint. The package version
when this specification was written is `2.0.2`; confirm it again before
execution. A version label alone does not identify a commit, diff, or tarball.
Consumer projects must install the packed artifact, without source path mappings.

Historical v1 targets source commit
`8678594c9f0b6f828d97258f6b01a4aaf0f785fa`, labeled `1.2.0` and containing
unreleased behavior. It is not a current `2.0.2` score.

## Launch gates

Until these conditions hold, work may improve the specification and tooling, but
must not claim that a new-version result has been collected:

1. Run the offline probe on a supported host. Confirm the grading worker starts,
   filesystem-boundary probes pass, and network-denial probes pass. Never fall
   back to ordinary host grading when sandbox startup fails.
2. Run every evaluator-owned reference solution through the final suite's
   compiler, type-constraint, and runtime checks in that same sandbox. Fix the
   specification or grader before freezing hashes if any reference fails.
3. Record hashes for the separate target package, prompts, starters, fixtures,
   references, checks, and agent configuration.
4. Separate “current-API integration” from “effect of documentation changes.”
   To measure documentation impact, use a separate randomized control study;
   do not present two small before/after samples as causal evidence.

The current execution notes say Node cannot start inside the native sandbox in
the injected environment. Historical scores remain historical results; they do
not show that the new grading sandbox has run successfully.

## Required acceptance coverage

| Scenario | Known v1 gap | Next-suite acceptance requirement |
| --- | --- | --- |
| Async shipping and skipped computation | It checks that empty postcode causes no new quote and preserves fee/total; an action-level empty guard also passes | Start after a successful quote, clear and restore the postcode, then inspect `requestKey`, fee/total, validator/action counters, and service calls. Distinguish `SKIP_REACTION` from an early return inside an action. |
| Form submission | jsdom dispatches `submit` directly; it does not test the in-flight input path initiated by a user clicking the button | Click the actual submit button while draft validation and an async action are pending. Check locking, visible errors, valid payload, and `finally` unlock. Keep mounted React coverage; add a browser-level path when the environment supports it. |
| Exact types and implicit `any` | An indirect `any` escaped automated constraints and was corrected by manual review; some type failures point only at an assertion line | Use the TypeScript checker on frozen submissions to inspect exported factories, models, and field-read types. Reject implementation `any`, assertions, and suppressed diagnostics. Report field name, expected type, and actual type. |
| Version migration | The v1 migration card cannot establish current-version integration quality | Add a current-API migration card with fixed starting code and target version; report blank-slate implementation and migration repair separately. |

Every assertion must map to a business requirement stated in its task prompt.
Check exact type equality only when the task requires it. For a readonly-shape
type failure, show a useful field-level diagnostic; do not imply that one usable
shape is universally unusable.

## Sampling and reporting

- Use a fresh consumer project and session for every attempt. Retain first
  frozen submissions, each diagnostic and repair, the final submission, and
  their hashes.
- Name the initial metric “first-submission pass rate.” State that agents may
  consult docs and run permitted checks; do not call it raw first-generation
  accuracy.
- Report first pass, repaired pass, per-task results, implementation/migration
  categories, repair rounds, duration, tool calls, and tokens separately.
  Report `BLOCKED` counts and causes separately from business failures.
- Report each model configuration and prompt language separately. Record an
  immutable model version where possible; if the provider exposes only an
  alias, state that exact reproduction is unavailable. Do not pool Chinese and
  English prompt groups.
- Three attempts per task are exploratory only. For a stable task-level rate,
  choose a larger sample count before sampling; target at least 20 attempts per
  task and configuration, and report a binomial interval. Do not average high
  scores across unlike tasks into a general capability claim.
- To compare AI guidance, hold model, prompt, tools, task, and budget fixed.
  Randomize repetitions between control and treatment groups that differ only
  in the guidance. Report the difference and its uncertainty. Do not generalize
  the targeted Schema Recipe result to unrelated tasks.
- Archive the grader, references, automated semantic type review, and manual
  adjudication. Keep historical runs read-only; write new results to a new suite
  version and directory.

## Measuring repository AI-friendliness

Create a separate maintainer-task group, outside consumer integration, to check
whether an agent can:

1. select the right package, module boundary, and public export;
2. find and update the owning API docs and matching English/Chinese pages;
3. run package type checks, lint, tests, and the React example check after code
   changes;
4. avoid unrelated DevTools, demo, and historical evaluation artifacts; and
5. summarize changes, commands run, and unverified limits with concrete evidence.

These tasks measure the maintainer workflow and must not be combined with the
consumer-integration pass rate.

## Completion checklist

- [ ] Current target tarball and toolchain frozen
- [ ] Final checks and all references pass in a supported sandbox
- [ ] Supplemental AI-06, AI-08, and AI-11 cases calibrated
- [ ] Current-API migration task calibrated
- [ ] Sampling configuration, sample count, groups, and budget frozen
- [ ] Independent evidence directory sampled and manually reviewed
