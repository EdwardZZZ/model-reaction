# Coding Agent Guide

## Using this package in an application

Open the [documentation index](docs/README.md) or [中文导航](docs/README_CN.md) in
the package installed by the application. Choose one example for the task:

| Application task | Start with |
| --- | --- |
| Bind text inputs and display validation or write errors | [React bindings example](examples/react-bindings.tsx) |
| Save a React form while validation is pending, prevent duplicate saves, and retry failures | [Runnable submission form](examples/react-best-practices/7-6-submission-flow.tsx) and [run instructions](examples/README.md#try-the-submission-form) |
| Compose typed schema fragments and replace nested data | [Schema composition](examples/schema-composition/SCHEMA_COMPOSITION.md) |
| Keep the previous derived value and skip its action | [Pause and resume a quote with `SKIP_REACTION`](examples/reaction-system.ts) |

Copy the relevant example into application code. Use the public import paths in
the example. The installed `package.json` maps each public entry to its `.d.ts`
in `exports`. Use those declarations for signatures and the matching guide for
runtime behavior. Run the application's typecheck and relevant tests.

The sections below guide work on the library in its source repository.

## 1. Mental Model

- `data` holds committed values. Writes validate first; schema defaults are
  seeded directly and bypass validation.
- `dirtyData` holds each field's latest failed model value. Read or clear it
  through `getDirtyData()` / `clearDirtyData()`, not internal state.
- Reactions derive field values from declared dependencies. Construction runs
  an initial reaction pass; await `settled()` to observe its completion.
- Schema configuration stays fixed from `createModel` until disposal, including
  shared definitions, rules, arrays, and defaults. This is a caller contract,
  not deep freezing or a complete schema clone; see
  [Schema lifetime](docs/API.md#schema-lifetime).

The model tracks top-level field replacement. Snapshots are stable and
shallow-frozen; nested values are not observed. Replace objects, arrays, and
mutable built-ins such as `Date` through `setField` / `setFields`.

## 2. Writes and Validation

| Need | Public API |
| --- | --- |
| Write one field | `await model.setField(name, value)` |
| Write a batch | `await model.setFields({ a, b })` |
| Read committed state | `model.data` / `model.getField(name)` |
| Revalidate dirty and committed values | `await model.validateAll()` |
| Wait for model work, outside actions and validators | `await model.settled()` |
| Observe a value outside React | `model.subscribe(selector, callback)` |
| Release an owned instance | `model.dispose()` |

Writes return `Promise<boolean>`: validation failure resolves `false`;
exceptional writes reject. Failed values stay out of `data`.
`await setField` covers the field's validation and commit, not the full
downstream chain.
For submission, use `await model.settled(); const valid = await model.validateAll();`.
Full validation checks one candidate snapshot, then waits for all tracked work
and includes remaining dirty values and errors in its result. It does not
repeat cross-field validation after action writeback. Never await the same
model's `settled()` or `validateAll()` inside a validator.
Full validation preserves existing `reaction_error` entries and does not retry
unchanged computations or actions. New explicit writes or computed writebacks
reset the host's old errors; see the [recovery contract](docs/API.md#validation).

Each field accepts one reaction. Rules run condition/validation in order and
stop at the first error; `strictMode` and `failFast` no longer exist.
Unknown keys emit `field:not-found` and reject before any batch value is read
or transformed. Fields commit independently: `setFields` is not a transaction.
Direct-write validators see a shared transformed candidate snapshot, including
their own new value. `validateAll` does not transform dirty values again.
Reserve all batch request IDs before invoking validators so reentrant newer
writes can supersede any field in that batch.
Put old-value preconditions in the business write entry point.

Import rule builders and error formatting from `model-reaction/validation`.
Field `type` metadata does not perform runtime validation; defaults may be
invalid until explicitly validated. Structural equality remains unchanged.
Migration details: [API.md](docs/API.md#migrating-to-20).

## 3. Reactions and React

`computed` must be synchronous and pure, with all inputs declared in `fields`.
Its output follows the validation/commit path; invalid output enters dirty
data and cannot start actions. `SKIP_REACTION` skips that computation's write
and actions.

`action` is an optional array of functions receiving `{ field, value }`: the
owning field and its latest committed value read immediately before each call.
No-argument functions remain valid; read other fields through a model closure.
In inferred schemas, narrow the action's `unknown` value before use. Explicit
`createModel<T>` supplies the owning `T[K]`; reusable inferred-schema reactions
use `Reaction<Computed, unknown>`. TypeScript consumers require 5.4 or newer.
Successful computations queue functions by reference; the last registration
replaces the earlier pending record, supplies its context field, and moves
to the end.
After calculation settles, the whole queue is called without waiting between
items. Returned Promises remain tracked. Never await the same model's
`settled()` or `validateAll()` inside an action. Details:
[action queue](docs/API.md#action-queue).

For a React submission, keep the displayed draft on validation failure, check
input-level write errors, and lock edits and duplicate submits through the save
attempt. Release the lock in `finally`. See the [submission contract](docs/REACT.md#submission-flow).

Use `useDraftField` for text inputs and show
`writeError?.message ?? meta.errors[0]?.message` under `showError`. Non-text controls can use
`useModelFieldState`. Preserve the distinct subscription policies of
`useModelSelector` and `useModelComputed`.
The owner creates and disposes the model; components unsubscribe in cleanup.
Draft write observers last until their writes settle, including across Activity
effect cleanup; preserve the current session's latest write result and error.
Do not use a route-independent singleton for independently owned editors.
Complete recipes: [React bindings](docs/REACT.md) and [examples](examples/README.md).
For inferred schema modules, start with the checked [schema composition recipe](examples/schema-composition/SCHEMA_COMPOSITION.md).

## 4. Source Boundaries

[Architecture](docs/ARCHITECTURE.md) owns the module map, write pipeline,
action lifecycle, and retained design decisions.

- `ModelManager` alone owns model data, validation freshness, and errors.
- Reaction code accesses the model through callbacks.
- React consumes public types/events; core does not import React or DevTools.
- DevTools reads public model state and shares dependency parsing.
- Keep internal options/types out of package exports.
- Support own schema keys such as `constructor` and `__proto__`.
- Keep files focused; document complex background in Markdown and use a short
  reference in code. Compose schemas from uniquely named field fragments.

## 5. Deliberate Omissions

Do not add or simulate these core capabilities:

| Omission | Application alternative |
| --- | --- |
| Core `touched` or draft text | UI state; `useDraftField` owns the standard text-input flow |
| `commitDirty` / `resetDirty` | Recreate the model to reset; do not bypass validation |
| Side effects in validators | Pure checks in validators; side effects in actions or business orchestration |
| Synchronous batching across separate setters | Use `setFields` |
| All-or-nothing transactions | Application preflight or a disposable candidate model |
| Plugin / middleware framework | Compose schema fragments and named domain functions |
| `model.describe()` introspection | Iterate the plain schema literal |

## 6. Required Checks

From the repository root, run all three before submitting:

```bash
pnpm --filter model-reaction run lint
pnpm --filter model-reaction run typecheck
pnpm --filter model-reaction run test --silent
```

Typecheck covers source, tests, and checked examples. Then run the React
example SSR smoke check; mounted behavior is covered by the React suite:

```bash
pnpm --filter model-reaction run example:react
```

If the change affects DevTools integration or reaction dependency edges,
also run:

```bash
pnpm --filter model-reaction-devtools run test
```

Keep English and Chinese document pairs in sync. Public type changes require
checking `src/types.ts`, exports, implementation, and public
documentation. The repository's `src/__tests__/integration.test.ts` exercises
the core documentation scenarios. Check changed Markdown snippets separately.

For a change to published guidance, run `npm pack --dry-run` from this package
directory to check that relative links resolve to shipped files. To verify the
consumer workflow, install the local tarball from `npm pack` in a separate
application, copy the example there, and check it against the installed types.
Workspace examples resolve imports to source. The [example index](examples/README.md#validation)
lists the optional store integrations and the dependencies they use.
