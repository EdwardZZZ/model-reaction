# Source Architecture

This guide maps the current `src/` modules and their main call paths. Public
behavior is specified by [API.md](API.md), [REACT.md](REACT.md), and the READMEs.

[中文版本](ARCHITECTURE_CN.md) | English

## Module map

```text
src/
├── index.ts                 # Core factory and public exports
├── types.ts                 # Public contracts and private type helpers
├── describe-error.ts        # Shared inspection of thrown values
├── core/
│   ├── model-manager.ts     # State ownership and the write pipeline
│   ├── write-preparation.ts
│   ├── event-emitter.ts
│   ├── pending-tasks.ts
│   └── value/               # clone-default, deep-equal, object helpers
├── reaction/                # Dependency graph, scheduling, action execution
├── validation/              # Optional index.ts plus rules and field validation
├── react/
│   ├── index.ts             # React public exports
│   ├── context.ts
│   ├── selectors.ts
│   └── field/               # Committed field state and input drafts
├── devtools/
│   ├── index.ts             # Optional model factory and registration
│   └── selector-observer.ts # Private selector observation capability
└── __tests__/               # Behavior, integration, and type contracts
```

Optional package entries use their directory's `index.ts`; internal directories
have no forwarding barrels. Keep public APIs before private implementation in
each module. Single-owner helpers stay local; shared helpers have a concrete
domain such as value inspection.

```mermaid
flowchart LR
    Consumer[Consumer] --> Entry[src/index.ts]
    Entry --> Manager[core/ModelManager]
    Manager --> Validation[validation/validate-field]
    Manager --> Reaction[reaction/ReactionSystem]
    Manager --> Tasks[core/PendingTasks]
    Reaction --> Graph[reaction/reaction-graph]
    Reaction --> Actions[reaction/ActionExecutor]
    Actions --> Tasks
    ReactEntry[model-reaction/react] --> ReactAdapter[react/*]
    ReactAdapter --> PublicModel[ModelReturn / ModelEvents]
    DevEntry[model-reaction/devtools] --> DevAdapter[devtools/index.ts]
    DevAdapter --> Entry
    DevAdapter --> Graph
```

| Path | Responsibility | Boundary |
| --- | --- | --- |
| `src/index.ts`, `src/types.ts` | Core entry point, public types, and factory | Does not export `ModelManager` or internal pipeline types |
| `src/core/` | Model state, field-write flow, default cloning, structural comparison, events, and pending tasks | `ModelManager` is the sole owner of data, dirty data, errors, and validation freshness |
| `src/validation/` | Field validation, rule builders, and error formatting | Core calls `validate-field.ts`; rules and formatting have a separate entry |
| `src/reaction/` | Dependency indexing, scheduling, computed writeback, and action lifecycle | Uses `ReactionSystem` callbacks to access the model; owns no model data |
| `src/react/` | Provider, field bindings, draft state, and selector hooks | Reads the public model surface; ships through `model-reaction/react` |
| `src/devtools/index.ts` | Optional hook and model-inspection adapter | Exports only `createModel`; reads through the public model API and shares dependency parsing |
| `src/react/selectors.ts` | Selector Hooks, snapshot caching, and committed derived-value reporting | Only committed values seed equality; the extension owns observations; no additional model subscriptions |
| `src/devtools/selector-observer.ts` | Stable shallow snapshots, synchronous top-level read collection, and private observation types | Opt-in adapter only; React imports types only; no package exports |
| `src/__tests__/` | Core behavior, React adapter, and integration tests | Integration tests also protect README examples |

`core/write-preparation.ts` owns the prepared-write type and stateless preparation
helpers; none are added to package exports. Default cloning and structural
comparison stay in separate files under `core/value/`. Both use `object.ts`
for plain-object detection and own enumerable string/Symbol keys.
`validation/index.ts` exports rule builders and implements the small error
formatter. React and DevTools remain separate package entry points.
Single-field bindings live in `react/field/`: `field-state.ts` subscribes to
committed values and validation results, and tracks pending writes in React
state. `draft-field.ts` handles draft input.
`devtools/index.ts` keeps its hook types and helpers private. Tests observe registered
instances through a capturing global hook instead of importing internal helpers.
Selector cache and reporting helpers remain private within `react/selectors.ts`;
`devtools/selector-observer.ts` keeps collection and its shared type contract together.

`types.ts` groups schema/inference, errors/events, and instance APIs. Field tag
values share one map; inferred reads also include defaults and computed results.
`ValidationErrors` and string/number field-key types are shared across adapters.
`Model<T>` remains a caller-supplied value contract; see [API.md](API.md#data-type-inference).

Type contract tests live in `__tests__/type-inference.test.ts`, with exact
assertions in `__tests__/public-type-contracts.ts`. `verify:exports` compiles
that same contract against built declarations through Bundler and NodeNext
ESM/CommonJS consumers in a temporary directory, then removes the directory.
`tsconfig.build.json` excludes the whole test directory, including helpers;
the default typecheck project still checks all source and tests.

## Value handling

`core/value/object.ts` recognizes `Object.prototype` and `null` as plain-object
prototypes and enumerates own enumerable string/Symbol keys without reading
their values. Cloning and equality share these rules.

| Value | Default cloning | Equality |
| --- | --- | --- |
| Primitives | Return unchanged | `===`: `NaN` differs from itself, signed zeros match |
| Arrays | Recursively clone elements | Compare length and elements |
| Plain objects | Recursively clone enumerable own values, preserving the prototype | Compare enumerable own keys/values; prototype differences are ignored |
| Date / RegExp | Keep the original reference | Compare timestamp or source/flags |
| Map / Set / class instances | Keep the original reference | Reference identity |

`cloneDefault` uses one WeakMap to preserve shared references and cycles within
each cloned default. `deepEqual` tracks only the current comparison path in a
WeakSet; it removes nodes on return so sibling branches sharing a value are
still compared structurally. Encountering a cycle falls back to reference
identity instead of comparing distinct cyclic graphs structurally.

## Write path

```text
setField ─┐
         ├─> runBatch
setFields┘    ├─ prepareFieldWrites: resolve the whole batch, then transform once
              ├─ validateAndCommit: validate each field, commit or record dirty data
              │  └─ first field with rules builds the batch's shared candidate snapshot
              ├─ await all field results, including rejections
              ├─ trigger one reaction pass for fields that really changed
              └─ release the batch task, so settled() covers the whole operation
```

- `validateAll()` shares the validation/commit path but reads dirty or committed values without transforming them again.
  After `runBatch()` releases its compute task, it awaits `settled()` in a
  `finally` block, including rejection paths. On normal completion it checks
  the pass result plus current dirty values and errors, emits
  `validation:complete`, and returns. It adds no tracked task for this wait.
  It refreshes validator errors and retains errors raised by computations or actions. New explicit
  writes and computed writebacks retain their usual error-reset behavior.
- `setField()` / `setFields()` return after the batch; downstream work may
  remain. Full validation waits for all tracked work, without repeating the
  pass or implicitly waiting before creating its candidate snapshot.
- Reaction writeback uses `updateField()` and preserves its reaction stack and initialization context.
- Fields commit independently, so `setFields()` is not an all-or-nothing transaction.
- Each field increments its own validation request ID. Freshness compares only
  requests for that field; there is no global request counter. A batch reserves
  every ID before invoking any validator. Reentrant newer writes supersede
  these reserved IDs; stale entries neither clear errors nor validate or commit.
- `validateAndCommit()` requests the snapshot only for fields with rules and reports a valid
  commit to its caller. The batch collects changed fields for one reaction pass;
  reaction writeback forwards changes or initialization to downstream fields.
  The enclosing batch or scheduled reaction tracks the whole write, including
  field validation. Fields do not create an additional pending task.
- A valid commit clears any dirty entry before notifying listeners. Only
  changed values update data, invalidate its snapshot, and emit `field:change`;
  unchanged values can still propagate reaction initialization. `ModelManager`
  emits directly through its typed event bus. Validation and reaction errors
  are recoverable events; subscribe with `model.on(...)` to observe or log them.
- `ModelManager` keeps request IDs, state updates, events, and commit logic. Extract stateless preparation or calculation helpers; avoid splitting state ownership.

## Reaction Scheduling

The owning field name identifies a reaction within its model instance.
Construction uses `eachReactionEdge` to build
`dependentsByField: Map<dependency field, Set<owning field>>`. Execution reads the owner's
definition from fixed schema without a job or definition cache. A trigger pass
uses `firstSourceByOwner: Map<owner, first triggering source>`, preserving changed-field traversal
and first owner appearance order and appending only the actual source to the
reaction stack.

`eachReactionEdge` visits every declared dependency → computed-field edge,
including duplicates. Runtime indexing and DevTools choose their own grouping.

Index deduplication does not alter `reaction.fields`; computation reads the
original array, including repeated reads. `initializingFields` retains owners
whose initialization is incomplete, surviving ordinary rescheduling.
Debounce acquires a replacement compute task before releasing the old one and
removes the timer record before user code. A local run closure captures this
invocation's field, path, and task release function. Validation request IDs
still protect commits; success passes the owner and action array to the executor.

## Action Scheduling

This section records internal scheduling invariants. Public behavior and
migration examples remain in [API.md](API.md#action-queue).

| Owner | State and responsibility |
| --- | --- |
| `ReactionSystem` | Field dependency index, first triggering sources, initialization markers; at most one pending debounced computation per owner and runtime path diagnostics |
| `ActionExecutor` | One Map keyed by action reference and a coalesced microtask flush |
| `PendingTasks` | Separate `compute` / `action` counts, compute-idle notification, and `settled()` completion |
| `ModelManager` | Validation request IDs, committed state, and host-field errors |

1. After a computed value validates and commits, register each function in
   `Map<ReactionAction, { field, endTask }>`. Delete and reinsert matching keys:
   the last arrival supplies the host for action context and errors and moves
   to the end.
   Preserve the pending record's task on replacement; each unique function
   acquires one action task covering its wait and returned Promise.
2. Compute idle schedules a microtask flush. Recheck compute idle when that
   microtask runs, take a snapshot, and clear the Map before calling user code.
   Immediately before each call, read the host's committed value through the
   model callback and pass `{ field, value }`; do not store values in the queue.
   Call all ready functions in registration order without waiting between them
   or rechecking calculation. Reentrant registrations belong to a later flush.
3. Each call observes its own PromiseLike and releases its task in `finally`.
   Deduplication does not include running calls. Errors use the recorded host
   and do not stop other functions. There are no host versions, execution
   groups, schema sorting, or per-item calculation barriers.
4. Task release is idempotent. Disposal clears the queue and prevents remaining
   ready calls. `ModelManager` disposes the shared tasks to release pending
   settlement immediately; started Promise rejections remain observed, with
   post-disposal model error reporting suppressed.

The compute count covers input preparation, validation, debounce waits,
computed writeback, reaction registration, and batch release. The
action count covers unique queued functions and started calls. Reactions never await actions;
`settled()` waits for both counts, and `validateAll()` reuses that global wait
after releasing its batch. Neither method may be awaited by an action or
validator on the same model. The full-validation completion event runs after
settlement; listener updates are subsequent work.

Cycle and missing-dependency diagnostics follow the declared calculation
graph and runtime reaction paths. Closure reads and writes inside actions
cannot be inferred; there is no complete construction-time check for
side-effect writeback cycles.

## Retained Design Decisions

- **Fixed schema configuration:** compose definitions before `createModel` and
  keep their shared references unchanged for the instance's lifetime. The
  factory does not deep-clone or freeze schema. This permits construction-time
  dependency indexing and later reads from the same definition source; it does
  not imply that all dependencies are valid or change missing-dependency and
  cycle diagnostics. The public contract is [Schema lifetime](API.md#schema-lifetime).
- **Structural equality:** keep `deepEqual`; equal-content replacement objects
  do not become changes solely because their references differ. Switching to
  `Object.is` would alter downstream validation and reaction/action triggers
  as well as `Date`, `NaN`, and signed-zero behavior.
- **Two selector Hooks:** `useModelSelector` filters model notifications and
  resubscribes when its selector/comparator changes; `useModelComputed`
  subscribes by model and compares snapshots. Shared render-local caching
  protects concurrent renders; merging the Hooks would change a subscription
  policy. The public choice is documented in [REACT.md](REACT.md#usemodelselector-vs-usemodelcomputed).
- **One reaction per field:** use owning field names for identity, retain
  trigger-pass deduplication, and compute independently when owners reuse a
  reaction object.
- **One validation policy:** rules execute condition/validation in order and
  stop at the first error. Batch keys are prechecked before input values are
  read or transformed; fields then validate and commit independently.
- **Safe field dictionaries:** only own schema keys count as fields. Storage
  and snapshots must support names such as `constructor` and `__proto__`
  without inherited reads or prototype setters. Initialization seeds every
  declared field into null-prototype storage, including own `undefined` values.
  Spreading it into ordinary frozen data/candidate snapshots retains those keys;
  only non-derived defaults other than `undefined` start initial reactions.
- **UI boundaries:** local editing text and write exceptions belong in draft
  bindings; core dirty data contains failed model values. React and DevTools
  remain optional entry points, with no UI policy added to core state.
  `DraftSession` stays in `react/field/draft-field.ts`; its completion listener is
  registered in a microtask before the write's async validation resumes, so
  reentrant edits do not claim an earlier synchronous completion dispatch.
  Activity effect cleanup pauses reconciliation, not the session's pending
  write observation or error updates. Each write releases its observer on
  settlement; session identity guards isolate model/field switches.

## Dependency rules

1. `core` coordinates state, value handling, and lifecycle; `validation` and `reaction` provide focused capabilities.
2. `reaction` requests model reads and writes through callbacks; it does not mutate `ModelManager` state directly.
3. `react` consumes `ModelReturn` and model events; it does not import `core/` or `reaction/` implementations.
4. `devtools` reads through the public model surface. Shared `eachReactionEdge` keeps dependency graph interpretation consistent.
5. `types.ts` describes public contracts. Internal options and intermediate types stay in their owning modules and are not re-exported from the package entry.
6. `eslint.config.mjs` enforces these boundaries at nested directory depths.
   React may import DevTools observation types, but not its runtime.
   DevTools' dependency on the shared reaction graph is intentional.

## Where to start

| Change | Read first |
| --- | --- |
| Writes, dirty data, events, lifecycle | `core/model-manager.ts`, `core/write-preparation.ts` |
| Default cloning and structural equality | `core/value/clone-default.ts`, `core/value/deep-equal.ts` |
| Validation order, timeout, and errors | `validation/validate-field.ts` |
| Dependency edges or reaction scheduling | `reaction/reaction-graph.ts`, `reaction/reaction-system.ts` |
| Action eligibility and execution | `reaction/reaction-system.ts`, `reaction/action-executor.ts` |
| React field state and subscriptions | `react/field/field-state.ts`, `react/field/draft-field.ts`, `react/selectors.ts` |
| Application field UI state | [React UI recipe](REACT.md#field-ui-state) |
| DevTools hook, graph, and snapshots | `devtools/index.ts`, `devtools/selector-observer.ts` |

For public contract changes, check `src/index.ts`, both READMEs, and integration
tests. For dependency graph changes, check both Reaction and DevTools consumers of
`eachReactionEdge`.
