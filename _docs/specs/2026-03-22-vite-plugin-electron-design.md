# vite-plugin-electron 设计文档

## 概述

一个基于 Vite 8 Environment API 的 Electron 开发插件，在单个 Vite 实例中管理 main、preload、renderer 三个构建环境。目标是替代现有 `electron-vite`，提供更轻量、更现代的方案。

## 插件 API

```ts
import { defineConfig } from 'vite'
import electron from 'vite-plugin-electron'

export default defineConfig({
  plugins: [
    electron({
      main: {
        entry: 'src/main/index.ts', // 默认值
      },
      preload: {
        entry: 'src/preload/index.ts', // 支持 string | string[]
      },
      renderer: {
        // 通常无需配置，走 Vite 默认行为
      },
    }),
  ],
})
```

**约定默认值：**

- entry 未指定时自动查找 `src/main/index.ts`、`src/preload/index.ts`
- renderer 入口为项目根目录 `index.html`（Vite 默认）
- 输出目录：`dist/main`、`dist/preload`、`dist/renderer`

## Environment 架构

插件向 Vite 注册 3 个 environment：

| Environment | Target | Format | 说明 |
|-------------|--------|--------|------|
| main | node | ESM | Electron 28+ 原生 ESM |
| preload | node | CJS | sandbox 限制，CJS 更稳定 |
| renderer | browser | — | 复用 Vite 内置 client env，零侵入 |

**renderer 说明：** 不额外注册 environment，直接复用 Vite 内置的 `client` environment。配置中的 `renderer` 字段仅作为用户覆盖 build 输出目录等选项的命名空间，不对应一个自定义 environment。

**Externals：** main 和 preload 自动 externalize：
- `electron` 及其子路径（`electron/main`、`electron/renderer`、`electron/common`）
- 所有 Node.js 内置模块（含 `node:` 前缀，如 `fs` 和 `node:fs`）
- 原生 `.node` 插件

## 开发模式生命周期

```
vite dev
  │
  ├─ 1. 启动 Vite dev server (renderer HMR)
  ├─ 2. 独立构建 main + preload（调用 environment.build()，非 dev server 流程）
  ├─ 3. 启动 Electron 子进程
  │     └─ electron . → dist/main/index.js
  │     └─ 注入 VITE_DEV_SERVER_URL（从 server.resolvedUrls 获取实际端口）
  ├─ 4. Watch 循环
  │     ├─ renderer 变更 → Vite HMR（无感）
  │     ├─ preload 变更 → 重新构建 → renderer reload（不重启进程）
  │     └─ main 变更 → 重新构建 → 杀进程 → 重启 Electron
  └─ 5. Ctrl+C → 清理子进程 → 关闭 dev server
```

**关键行为：**

- preload 变更通过 WebSocket `full-reload` 信号触发 renderer reload，不重启 Electron
- Electron 进程用 `child_process.spawn` 管理，监听 `exit` 处理异常退出
- 进程重启需处理竞态：等待旧进程退出后再启动新实例
- 退出时使用 tree-kill 清理整个进程树（Electron 会产生 helper 子进程），SIGTERM 超时后 fallback 到 SIGKILL
- 主进程 console 输出透传到终端，带 `[main]` 前缀

## 构建模式

```
vite build
  │
  ├─ 并行构建 main + preload + renderer
  │     ├─ main    → dist/main/index.js
  │     ├─ preload → dist/preload/index.js
  │     └─ renderer → dist/renderer/
  │
  └─ 输出结构：
       dist/
       ├── main/index.js
       ├── preload/index.js
       └── renderer/
           ├── index.html
           └── assets/
```

**构建细节：**

- 使用 Environment API 的 `builder.buildApp()` 并行构建三个 environment
- renderer 的 base 设为 `./`（相对路径），确保 `file://` 协议下加载正确
- source map：dev 默认开启，build 默认关闭，可配置
- main/preload 不做代码分割，各自输出单文件 bundle（通过 `inlineDynamicImports: true` 实现）

## 项目结构

```
electron-vite/
├── src/
│   ├── index.ts              # 插件入口
│   ├── environments.ts       # 注册 main/preload environment
│   ├── dev.ts                # Electron 进程管理、重启逻辑
│   ├── build.ts              # buildApp 编排
│   └── utils.ts              # externals、路径解析
├── playground/               # 开发测试用示例项目
│   ├── src/
│   │   ├── main/index.ts
│   │   ├── preload/index.ts
│   │   └── renderer/
│   ├── index.html
│   └── vite.config.ts
├── package.json
├── tsconfig.json
└── tsup.config.ts
```

## 技术栈

- **语言：** TypeScript
- **插件构建：** tsup（ESM + CJS 双格式）
- **Vite：** peerDependency `^8.0.0`
- **Electron：** peerDependency `>=28.0.0`
- **Node.js：** `>=20`
- **测试：** vitest，TDD 驱动开发 + playground 集成验证

## 阶段规划

1. **Phase 1（当前）：** 核心插件开发 + playground 验证，自用
2. **Phase 2：** 打磨稳定后发布 npm，补充文档
3. 打包/分发工具集成（electron-builder / forge）后续视需要再加
