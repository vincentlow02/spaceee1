# Spaceee 整体架构导览

> 基于 2026-12-09 当前工作区源码，包括尚未提交的修改。本文描述代码中的结构，不代表部署环境已启用相应功能、迁移已执行或展览设备已通过验证。旧的 `01-current-architecture.md` 是历史快照，与当前代码存在差异。

## 1. 一句话理解

Spaceee 是一个 Next.js 全栈应用：用户选择空间和材料，系统通过相机识别或材料库获得材料，服务端组织底图、材料参考图和提示词，调用 Qwen 生成空间图像，再通过 Supabase 保存结果。展览模式在此基础上连接控制端、大屏和管理后台。

```mermaid
flowchart TB
  U[用户] --> W[空间工作台 / 和 /space-selection]
  U --> C[展览控制端 /control]
  V[展览观众] --> D[展览大屏 /display]
  O[工作人员] --> A[管理后台 /admin-dashboard]
  W --> R[材料库和相机识别]
  C --> R
  W --> API[Next.js API 路由]
  C --> API
  D --> API
  A --> API
  API --> G[材料生成与任务编排]
  G --> Q[Qwen 图像生成服务]
  API --> S[Supabase Auth / PostgreSQL / Storage / Realtime]
  G --> S
  S -. 展览状态和变更通知 .-> D
```

图中 Supabase 表示多个能力，并不意味着浏览器能直接访问所有数据：敏感操作由服务端路由和 service role 执行，并由身份、所有权及展览控制规则限制。

## 2. 从上到下看

| 层 | 主要位置 | 职责 |
|---|---|---|
| 页面入口 | `app/` | Next.js App Router 页面、API 路由、全局布局。 |
| 界面 | `components/` | 工作台、材料卡片、生成结果、历史、展览控制及显示组件。 |
| 业务功能 | `features/` | 材料选择、识别、生成、历史记录、展览状态和通信。 |
| 基础设施 | `lib/` | Supabase 客户端、Qwen 请求、材料目录、图像下载和模型加载。 |
| 数据与资源 | `supabase/migrations/`、`public/` | 数据库结构及策略、空间底图、模型、材料图片等。 |
| 验证与运维 | `tests/`、`scripts/`、`docs/` | 自动测试、诊断脚本、运维和历史设计文档。 |

技术栈以 [package.json](../../package.json) 为准：Next.js 16、React 19、Supabase、Teachable Machine、PixiJS、Tailwind CSS；Node 测试和 Playwright 分别覆盖逻辑与浏览器场景。

## 3. 用户入口

| 路由 | 用途 | 代码入口 |
|---|---|---|
| `/` | 空间工作台、材料选择、生成和历史 | [app/page.js](../../app/page.js)、[SpaceeHome.jsx](../../components/SpaceeHome.jsx) |
| `/space-selection` | 选择空间类型并进入体验 | [page.js](../../app/space-selection/page.js) |
| `/control` | 展览控制端 | [page.js](../../app/control/page.js)、[RemoteControl.jsx](../../components/exhibition/RemoteControl.jsx) |
| `/display` | 展览展示端 | [page.js](../../app/display/page.js)、[RemoteDisplay.jsx](../../components/exhibition/RemoteDisplay.jsx) |
| `/admin-dashboard` | 展览运维和数据看板；受环境与权限控制 | [page.jsx](../../app/admin-dashboard/page.jsx) |
| `/souvenir` | 展览作品的手机端纪念页面 | [page.jsx](../../app/souvenir/page.jsx) |
| `/recognition-test`、`/generation-preview` 等 | 诊断、试验或预览页面；部分可能调用真实生成 | `app/` 对应目录 |

## 4. 核心流程：从材料到图片

```mermaid
sequenceDiagram
  participant User as 用户
  participant UI as 工作台
  participant API as 生成 API
  participant DB as Supabase
  participant Q as Qwen
  User->>UI: 选空间、从材料库或相机选择材料
  UI->>UI: 校验选择并生成 snapshot
  UI->>API: POST /api/generate-space（snapshot、生成 ID）
  API->>DB: 验证身份、预留和记录生成任务
  API->>API: 校验输入，准备底图、材料参考图和提示词
  API->>Q: 图像编辑请求
  Q-->>API: 临时生成图像地址
  API-->>UI: 返回结果；流式模式可先返回预览
  API->>DB: 按配置保存图片、历史与任务状态
  UI->>API: 查询状态或仅重试保存（需要时）
  API-->>UI: 保存确认或错误状态
```

1. [useSpaceWorkspaceMaterials.js](../../features/workspace/useSpaceWorkspaceMaterials.js) 协调相机与材料库选择；[materialSelectionState.js](../../features/materials/materialSelectionState.js) 负责选择状态和生成资格。材料的权威目录位于 [materials.js](../../lib/materials/materials.js)。
2. 前端 [useSpaceGeneration.js](../../features/exploration/useSpaceGeneration.js) 提交快照并管理生成、保存和恢复状态。
3. [生成路由](../../app/api/generate-space/route.js) 验证请求和身份，并调用 [directMaterialGenerationV1.mjs](../../features/exploration/directMaterialGenerationV1.mjs) 准备生成输入；[directMaterialGenerationPipeline.js](../../features/exploration/directMaterialGenerationPipeline.js) 调用 Qwen。空间类型、参考图和材料提示词分别由 `features/exploration/` 中的配置及模块提供。
4. `generation_jobs` 跟踪任务；图片和历史记录通过 [imagePersistence.js](../../features/exploration/imagePersistence.js)、[spaces API](../../app/api/spaces/route.js) 和 Supabase Storage/数据库保存。具体保存路径受配置及执行场景影响。
5. 展览流式请求可以先显示临时预览，再等待保存完成；保存失败时支持仅重试保存。见 [渐进式预览](../PROGRESSIVE_IMAGE_REVEAL.md)。不能把预览出现当作持久化已经完成。

## 5. 相机识别

```mermaid
flowchart LR
  Camera[浏览器摄像头] --> Regions[视频区域裁剪]
  Regions --> Model[Teachable Machine 模型]
  Model --> Adapter[类别转换与置信度处理]
  Adapter --> Stable[稳定识别状态]
  Stable --> Selection[材料槽位]
  Library[材料库] --> Selection
  Selection --> Snapshot[生成快照]
```

[Camera.jsx](../../components/Camera.jsx) 管理摄像头；[lib/teachableMachine.js](../../lib/teachableMachine.js) 加载和调用模型；`features/recognition/` 负责区域、模型适配、稳定结果和展览识别。模型默认配置见 [recognitionConfig.js](../../features/recognition/recognitionConfig.js)。识别结果和材料库选择最终汇入工作台状态，但具体识别效果需要真实设备与现场验证。

## 6. 展览模式：控制端与大屏

```mermaid
flowchart LR
  Staff[工作人员] --> Admin[管理后台]
  Controller[控制端] --> Session[展览会话 API]
  Display[大屏] --> Pair[配对 API]
  Pair --> Session
  Session --> DB[(Supabase 展览会话与体验状态)]
  Controller --> Gen[生成 API]
  Gen --> Preview[展览预览记录]
  Preview --> DB
  DB -. Realtime 通知及轮询恢复 .-> Display
  Controller --> Pan[画面移动 API / socket]
  Pan --> Display
  Admin --> DB
  Display --> QR[二维码 / 手机纪念页]
```

`features/exhibition/` 定义会话、预览、移动和安全相关逻辑；`app/api/exhibition/` 提供配对、会话、显示、预览、移动、管理和看板等接口。生成完成后，服务端可以发布展览预览并通过广播通知大屏；通知失败时大屏轮询可恢复。Guardian 相关保护、心跳和后台可用性受配置影响，具体上线步骤见 [展览连接管理](../EXHIBITION_CONNECTION_ADMIN.md) 和 [iPad 与大屏部署](../IPAD_DISPLAY_DEPLOYMENT.md)。

## 7. 数据和安全边界

- **身份**：Supabase 客户端及服务端身份处理位于 [browser.js](../../lib/supabase/browser.js) 和 [server.js](../../lib/supabase/server.js)。展览操作还包含 owner、控制设备、同源等检查，是否启用取决于模式。
- **持久数据**：主要表包括 `spaces`、`space_generations`、`generation_jobs`、`generation_events`，以及 `exhibition_remote_session`、`exhibition_previews`、`exhibition_experiences`、`exhibition_runtime` 等。以 [迁移目录](../../supabase/migrations) 的完整历史为准；迁移文件存在不等于目标数据库已应用。
- **图片**：生成服务可能先返回临时地址，持久图片保存到 Supabase Storage；下载与移动端分享由服务端接口处理。
- **密钥**：Qwen 密钥和 Supabase service-role 密钥在服务端使用；浏览器只使用公开配置。生成可能产生费用。
- **失败恢复**：生成 ID、任务状态、流式预览与保存重试帮助恢复中断；对于供应商结果不确定的情况，不能假定安全地再次发起付费生成。

## 8. 推荐阅读顺序

1. [README](../../README.md)：运行方式、依赖和重要路由。
2. [SpaceeHome.jsx](../../components/SpaceeHome.jsx)：看用户工作台如何把材料、生成、历史和展览组合起来。
3. [useSpaceWorkspaceMaterials.js](../../features/workspace/useSpaceWorkspaceMaterials.js) → [useSpaceGeneration.js](../../features/exploration/useSpaceGeneration.js)：看前端状态与请求。
4. [生成 API](../../app/api/generate-space/route.js) → [生成执行](../../features/exploration/directMaterialGenerationExecution.js) → [生成管线](../../features/exploration/directMaterialGenerationPipeline.js)：看服务端主链路。
5. [Supabase 迁移](../../supabase/migrations) 与 [历史仓库](../../features/exploration/historyRepository.js)：看数据模型和保存。
6. [RemoteControl.jsx](../../components/exhibition/RemoteControl.jsx)、[RemoteDisplay.jsx](../../components/exhibition/RemoteDisplay.jsx)：看展览双屏。

注意：部分旧文档仍描述历史 queue/worker、planner 或旧材料流程；当前路由和 `package.json` 应优先于这些历史叙述。本文是源码导览，没有调用付费服务、连接生产数据库、运行现场设备或核验部署配置。
