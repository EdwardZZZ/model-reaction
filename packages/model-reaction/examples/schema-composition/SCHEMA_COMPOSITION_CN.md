# Schema 组合：保留精确类型的 Recipe

[English](SCHEMA_COMPOSITION.md) | 中文 | [示例导航](../README_CN.md)

把身份和订单拆成固定的 Schema 片段，合并后再创建模型。枚举值、默认值和校验共用
同一份字面量列表。多个模型实例可以复用 Schema 配置；每个模型会克隆自己的对象和
数组默认值。数据类型从 Schema 推导，业务更新函数独立导出。

这份 Recipe 避免三种常见的 Schema 组合问题：

| 失败 | 原因 | 修复 |
| --- | --- | --- |
| `status` 变成 `string` | 枚举默认值被宽化为 string，读值类型又包含默认值类型 | 仅对枚举列表使用 `as const`，默认值取 `statusValues[0]` |
| 行元素多出 `readonly`，数组成为 tuple | 对整个 Schema 使用 `as const` 会递归影响默认值 | 用 `satisfies` 检查片段，保留普通对象和数组的推导 |
| 非法状态仍能提交 | `type: 'enum'` 和 `values` 是元数据，不执行运行时校验 | 为 status 配置接受 unknown 的 validator |

类型契约会精确检查可变的行元素类型 `{ sku: string; qty: number }[]`。

## 直接使用

实现以这四份可编译源码为准，复制时保持它们在同一目录：

| 文件 | 职责 |
| --- | --- |
| [identity-schema.ts](identity-schema.ts) | name、status、note、address 及状态校验 |
| [order-schema.ts](order-schema.ts) | lines 与按模型克隆的默认值 |
| [business-model.ts](business-model.ts) | 合并片段，返回原生模型，导出推导类型 |
| [operations.ts](operations.ts) | 修改城市、追加行，通过顶层替换触发更新 |

```ts
import { createBusinessModel } from './business-model.js';
import { appendLine, changeCity } from './operations.js';

async function main() {
  const model = createBusinessModel();
  try {
    const citySaved = await changeCity(model, 'Shanghai');
    const lineSaved = await appendLine(model, { sku: 'pen', qty: 2 });
    if (citySaved && lineSaved) {
      console.log(model.data);
    }
  } finally {
    model.dispose();
  }
}

void main().catch(console.error);
```

这是模块内调用示意；完整可运行入口见 [runner.ts](runner.ts)。
实现只从 `model-reaction` 公开入口导入，不需要额外的 Schema helper 或核心 API。

## 为什么这样组合

### 1. 枚举列表同时约束默认值与校验

身份片段中的关键配置：

```ts
import type { FieldSchema } from 'model-reaction';

const statusValues = ['draft', 'published'] as const;
const statusField = {
  type: 'enum',
  values: statusValues,
  default: statusValues[0],
  validator: [{
    type: 'business-status',
    message: 'Status must be draft or published',
    validate: (value: unknown) => statusValues.some(status => status === value),
  }],
} satisfies FieldSchema<'enum'>;
```

上面单独展示 status 字段的写法，完整身份片段在 `identity-schema.ts`。
`statusValues[0]` 的类型是 `'draft'`，因此默认值不会向枚举联合里加入 `string`。
validator 复用同一个列表，避免允许值在元数据和校验里各维护一遍。
模型存续期间不要修改该列表或其他已使用的 Schema 配置。

片段结尾的 `satisfies Record<string, FieldSchema>` 检查 Schema 结构，并保留实际
字段类型。它不会自动把所有默认值收窄为字面量；因此枚举默认值仍需上述写法。
也不要将片段注解为宽泛的 `Record<string, FieldSchema>`，那会丢失具体字段信息。
推导规则以 [API 文档](../../docs/API_CN.md#数据类型推导)为准。

### 2. 复用 Schema 配置，隔离模型数据

`identityFields` 和 `orderFields` 是模块级 Schema 片段。business-model 模块只组合一次，
并复用这份固定配置。`createModel` 会为每个实例克隆普通对象和数组默认值，因此不同
模型拥有各自的 address、lines 数组及行对象。模型使用这些片段时，保持片段、默认值和
规则不变；需要修改配置时，创建新的 Schema 和模型。

不要对整个片段使用 `as const` 来保留 `type` 标签；`satisfies` 已能检查标签，
整段常量断言还会影响对象属性和数组元素。这里保留的精确类型如下：

| 字段 | 推导类型 |
| --- | --- |
| name | `string` |
| status | `'draft' \| 'published'` |
| note | `string \| undefined` |
| address | `{ city: string }` |
| lines | `{ sku: string; qty: number }[]` |

note 省略 default，读值包含 undefined。`BusinessModel` 取模型工厂的 `ReturnType`，
`BusinessData` 取模型的 `data` 类型，追加行的参数取 `BusinessData['lines'][number]`，
没有再手写一份完整数据 interface，也没有用 `createModel<T>` 覆盖推导。

### 3. 更新业务数据时替换顶层字段

`changeCity` 提交新的 address 对象，`appendLine` 提交新的数组并复制传入行对象。
返回值沿用 `setField` 的 `Promise<boolean>`；调用方处理校验失败或异常。
虽然嵌套对象类型可变，模型仍只观察顶层替换，不应原地修改 city 或调用 `lines.push`。
若以后加入 reactions，业务需要完整派生结果时再在外部等待 `model.settled()`。

片段字段名保持唯一，在 `createModel` 前完成合并。实例创建后不修改 Schema；
新配置使用新的片段和模型实例。模型 owner 负责 `dispose()`，订阅 owner 负责取消订阅。

## 编译与验证

从仓库根目录运行：

```bash
pnpm --filter model-reaction run typecheck
pnpm --filter model-reaction run example:schema
```

[type-contract.ts](type-contract.ts) 随示例项目编译，检查上述精确
类型，并用编译期负向用例确认错误状态、错误 qty 类型及未知字段不能写入。
其中的 `@ts-expect-error` 只用于预期失败的类型断言，不在实现里绕过诊断；
该文件的检查函数不执行，不需要复制到业务应用。

runner 验证非法状态写入、顶层替换、订阅次数和默认值引用独立。它创建并释放自己的模型，
导入四份实现文件本身不会创建实例或运行示例。示例通过既有 `examples` 打包范围交付。
