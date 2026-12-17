# model-reaction monorepo

A [pnpm workspace](https://pnpm.io/workspaces) containing the `model-reaction`
library, its browser DevTools extension, and a demo app.

For installation and a quick start, see the library README:
[English](packages/model-reaction/README.md) |
[中文](packages/model-reaction/README_CN.md).
The documentation index covers API contracts, React, architecture, and examples:
[English](packages/model-reaction/docs/README.md) |
[中文](packages/model-reaction/docs/README_CN.md).

## Working with a coding agent

Start with the repository [agent guide](AGENTS.md), then follow the package-specific
guide for the area you are changing. For application code that consumes the library,
use the documentation shipped with the installed package and verify its `.d.ts`
signatures; the historical AI evaluation below targets a different package version.

## Packages

| Package | Path | Description |
| --- | --- | --- |
| `model-reaction` | [packages/model-reaction](packages/model-reaction) | The core library: schema-driven model with validation, reactions, and batch operations. Published to npm. |
| `model-reaction-devtools` | [packages/devtools](packages/devtools) | Browser DevTools extension: inspect the data tree, dependency graph, and change timeline. Not published. |
| `model-reaction-demo` | [packages/demo](packages/demo) | Vite + React app demonstrating the library and the extension. Not published. |

## Repository development

```bash
# Requires Node >=18 and pnpm.
pnpm install

# Run repository checks:
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build

# Or target one package:
pnpm --filter model-reaction run test        # library
pnpm --filter model-reaction-devtools run build
pnpm --filter model-reaction-demo run dev     # demo dev server
```

## Layout

```
.
├── packages/
│   ├── model-reaction/   # library (src, docs, examples, benchmarks)
│   ├── devtools/         # browser extension
│   └── demo/             # Vite + React demo
├── pnpm-workspace.yaml
└── tsconfig.base.json    # shared compiler options (each package extends it)
```

Library contribution rules and required checks: [AGENTS.md](packages/model-reaction/AGENTS.md).

AI consumer-integration evaluation tasks and acceptance criteria:
[English](evaluations/ai-integration/README.md) |
[中文](evaluations/ai-integration/README_CN.md).
The proposed current-API follow-up suite and its launch gates:
[English](evaluations/ai-integration/NEXT_SUITE.md) |
[中文](evaluations/ai-integration/NEXT_SUITE_CN.md).

## License

ISC — see [packages/model-reaction/LICENSE](packages/model-reaction/LICENSE).
