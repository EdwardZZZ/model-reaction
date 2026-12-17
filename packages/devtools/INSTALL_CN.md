# Model Reaction DevTools 团队安装指南

适用于在 Chrome 中调试已接入 Model Reaction DevTools 的本地或测试页面。准备最新版 Chrome，以及维护者提供的 `model-reaction-devtools-chrome-<版本>.zip`。使用预构建包，无需克隆仓库、安装 Node.js 或运行构建。

## 首次安装

1. 从团队约定的分发位置下载安装包并解压。把解压后的目录放在固定位置，Chrome 会直接从该目录加载扩展。
2. 在用于调试的 Chrome 个人资料中，打开 `chrome://extensions`，开启右上角的「开发者模式」。
3. 点击「加载已解压的扩展程序」，选中**直接包含 `manifest.json`** 的目录。看到 **Model Reaction DevTools** 且开关已打开，说明扩展已加载。
4. 刷新要调试的页面，打开 Chrome 开发者工具，选择 **Model Reaction** 标签页。如果标签栏空间不足，在 `»` 菜单中找。

面板能看到模型字段和 **Data Tree**、**Dependencies**、**Timeline**，就可以开始使用。

## 更新扩展

1. 下载新版 ZIP，解压后用新版内容**完整替换原扩展目录里的文件**，保持目录路径不变。替换后，`manifest.json` 仍应直接位于目录下。
2. 在 `chrome://extensions` 找到 **Model Reaction DevTools**，点击卡片上的「重新加载」图标，确认版本号已更新。
3. 关闭业务页面的开发者工具，刷新页面，再打开 **Model Reaction** 面板。

如果扩展目录换了位置，通过「加载已解压的扩展程序」选择新目录，并移除旧扩展，避免重复加载。

## 常见问题

| 现象 | 处理方式 |
| --- | --- |
| 提示无法读取清单 | 确认 ZIP 已解压，选中的是直接包含 `manifest.json` 的目录。 |
| 找不到 **Model Reaction** 标签页 | 在同一个 Chrome 个人资料里检查扩展是否启用，然后关闭并重新打开开发者工具。标签可能折叠在 `»` 菜单里。 |
| 面板一直显示 `Waiting for a model from model-reaction/devtools…` | 扩展已加载。先刷新业务页面并进入会创建模型的功能；仍为空时，请应用维护者确认当前环境已接入 DevTools。 |
| 公司策略禁止打开开发者模式或加载扩展 | 请联系 IT 或 DevTools 维护者，确认团队允许的安装方式。 |

## 维护者：接入应用和分发新版

**应用接入：** 在需要调试的开发或测试环境中，通过下列入口创建模型。应用接入一次即可，其他同事只需安装扩展。

```ts
import { createModel } from 'model-reaction/devtools';
```

如果生产构建将该入口映射回 `model-reaction`，请用开发或测试环境验证。详见[在应用中启用 DevTools](../model-reaction/docs/DEVTOOLS_CN.md#在应用中启用)。

**打包分发：** 在仓库根目录运行以下命令。ZIP 中的 `manifest.json` 位于根目录，文件名取扩展的版本号。

```bash
(
  set -e
  pnpm install --frozen-lockfile
  pnpm --filter model-reaction-devtools run build
  version=$(node -p "require('./packages/devtools/dist/manifest.json').version")
  output_dir=$(mktemp -d "${TMPDIR:-/tmp}/model-reaction-devtools.XXXXXX")
  archive="$output_dir/model-reaction-devtools-chrome-$version.zip"
  cd packages/devtools/dist
  zip -qr "$archive" .
  unzip -tq "$archive"
  printf '安装包：%s\n' "$archive"
)
```

分发新构建前，更新 `packages/devtools/public/manifest.json` 和 `packages/devtools/package.json` 的版本号。解压并按首次安装步骤验证能看到模型后，把安装包和本指南一起放到团队约定的分发位置。
