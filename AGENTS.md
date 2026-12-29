# Repository Guide for Coding Agents

Use this file to find the right source of truth for a task. The package-specific
guide owns library implementation rules; public docs own API behavior.

## Choose the right package and guide

| Task | Start here |
| --- | --- |
| Change the published TypeScript library | [`packages/model-reaction/AGENTS.md`](packages/model-reaction/AGENTS.md), then its [documentation index](packages/model-reaction/docs/README.md) |
| Use the library from an application | The installed package's `docs/README.md`, matching example, and installed `.d.ts` declarations |
| Change the DevTools extension | [`packages/devtools/README.md`](packages/devtools/README.md) and the package source/tests |
| Change the demo app | [`packages/demo/README.md`](packages/demo/README.md) and the package source |
| Inspect AI integration results | [`evaluations/ai-integration/SUMMARY.md`](evaluations/ai-integration/SUMMARY.md) |
| Change or run an AI evaluation | Read the suite README and execution guide first; preserve archived results |

The workspace contains three packages: `model-reaction` (published library),
`model-reaction-devtools` (extension), and `model-reaction-demo` (example app).
Run package scripts from the repository root with `pnpm --filter <package>`.

## When an application depends on model-reaction

Put this rule in the consuming application's own `AGENTS.md` or editor rules:

> When using `model-reaction`, open `node_modules/model-reaction/docs/README.md`
> (or `docs/README_CN.md` in that package) from the application that imports it.
> Start with one bundled example for the task. Import from public package entries,
> check signatures against the installed declarations, and confirm runtime behavior
> in the matching guide. Run the application's typecheck and relevant behavior tests.

For React submission, start with the [working form](packages/model-reaction/examples/react-best-practices/7-6-submission-flow.tsx).
Exercise a rejected draft submitted during validation and a corrected draft
submitted twice. Check the saved payload and the number of save calls.

## Library facts that commonly affect implementations

- The current checkout's library package version is declared in
  `packages/model-reaction/package.json`. Do not infer installed-package behavior
  from a historical evaluation report or from a version label alone.
- Core imports come from `model-reaction`; rule builders and error formatting
  come from `model-reaction/validation`; React hooks come from `model-reaction/react`.
- A model tracks top-level field replacement. Replace object and array values
  through `setField` / `setFields`; in-place nested mutation is not observed.
- Writes are asynchronous. Await setters before reading their committed result.
  For form submission, await `settled()` and then `validateAll()`; do not await
  either from that same model's validator or action.
- A validation failure resolves `false` and records the rejected value in dirty data.
  An in-flight write can also resolve `false` if a newer write supersedes it or
  its model is disposed. Writes started after disposal reject. Schema defaults
  are seeded without validation.
- `computed` is synchronous and pure. Put side effects in actions. Use
  `SKIP_REACTION` when the reaction should not validate, write, or trigger actions.
- React text inputs should normally use `useDraftField`; model owners dispose
  instances and components unsubscribe in their cleanup paths.

These are navigation notes, not a replacement for the detailed contracts in
[`packages/model-reaction/AGENTS.md`](packages/model-reaction/AGENTS.md),
[API](packages/model-reaction/docs/API.md), and
[React bindings](packages/model-reaction/docs/REACT.md).

## Commands

From the repository root:

```bash
pnpm install
pnpm --filter model-reaction run lint
pnpm --filter model-reaction run typecheck
pnpm --filter model-reaction run test --silent
pnpm --filter model-reaction run example:react
```

The package guide lists required checks and when DevTools tests are also needed.
For documentation-only changes, check both English and Chinese document pairs
when both exist.

## AI evaluation version boundary

`evaluations/ai-integration` contains the historical `ai-integration-v1` suite.
Its measured target is a local source build labeled `1.2.0` with unreleased
behavior, not the current package release or the npm
`1.2.0` release. Do not
update v1 prompts, references, or checks in place. Use a separately versioned
suite for current API coverage. The existing v1 report remains useful as a
historical consumer-integration result, with the limitations documented there.
