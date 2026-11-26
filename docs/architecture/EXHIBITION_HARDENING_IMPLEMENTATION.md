# Spaceee 展览可靠性加固

**2026-11-22 · Asia/Singapore**

沿用 Next.js 16.4.5、Inline Qwen、单 Owner、Supabase 原子预约和 Preview-First。创建下一件作品仍使双屏回到六空间轮播，下一次进入房间时显示原始空间。候选改动集中在任务预约、恢复、双屏回退和浏览器资源管理。模型、V3 家具目标、提示词、原始参考图和展览默认 `1248 × 832` 保持原配置。

本轮基于 `codex/ipad-display-control` 的本地脏工作树和 HEAD `e5d5058`。改动前，156 个相关的已有修改或未跟踪文本文件已备份并逐个核验 SHA-256。备份目录为 `C:\Users\user\AppData\Local\Spaceee-Hardening-Baseline-20261122-000607`，其中 `status.txt` 保存原始状态，`head.txt` 保存 HEAD，`source` 与 `sha256.json` 对应。配置密钥和二进制资料留在原位。请按文件比较备份与工作树后再回退，避免覆盖后续工作。

## 预约与生成恢复

```mermaid
flowchart LR
  S["Generate · Owner + Generation ID"] --> R["原子预约全局配额"]
  R --> G["一次性领取 provider dispatch"]
  G --> Q["现有 Inline Qwen"]
  Q -->|确认成功| P["原子发布 Preview"]
  Q -->|明确失败| F["终态释放"]
  Q -->|结果不确定| U["needs_review · 保持预约"]
  P --> D["双屏解码 · iPad QR"]
  V["观众返回轮播"] --> A["保留 ID · 标记 abandoned"]
  A -->|预约仍活动| U
  A -->|ID 尚未预约| T["同 ID 的拒绝记录"]
  U --> O["工作人员核验任务结束后释放"]
```

- **P0-01** `202611220001_exhibition_safe_abandonment.sql` 为生成任务增加可空的 `provider_started_at`，并添加仅服务端角色可调用的 `begin_exhibition_provider_request` 与 `dismiss_exhibition_generation`。前者在活动行上只允许领取一次。后者使用同一全局锁和 ID 锁，保留已存在的 release。没有预约记录时，插入已释放的 ID 拒绝记录，阻止网络迟到的同一请求再次发起生成。
- `directMaterialGenerationExecution` 在实际 provider 调用前经过数据库领取。只有可确认的终态或现有预览发布可以释放。观众离开后返回的图受既有写入条件约束，无法覆盖另一位访客或重新出现在履历。提交前尚有待确认的离开记录时，客户端先处理原 ID，服务端仍独立检查预约。浏览器请求取消最多结束本地等待。同步 provider 一旦接受请求，需要服务端终态或运营证据确认结束。
- **P0-02** 备用恢复与正常恢复共用 `pollExistingGeneration`，单次状态请求最多 5 秒。控制端恢复按 15 秒窗口，瞬时问题最多再尝试三个窗口。匹配的 404 可短暂重查，429 尊重服务端等待提示，401/403 进入授权处理。回首页、重新核对状态都使用原 ID 和既有 UI。会话与 ID 守卫忽略迟到响应。明确失败可以重新选择，仍不确定的任务保留数据库锁。
- `SPACEEE_EXHIBITION_GENERATION_PAUSED=1` 在 `/api/generate-space` 创建任务和访问 Qwen 之前返回 503。只应由操作者在独立展览部署使用。状态、预览与扫码仍可通过各自路由查询。

## 双屏、Library 与结果

| 范围 | 候选行为 | 尚需验证 |
| --- | --- | --- |
| 双屏拖动 | 配对展示端每 1.25 秒通知一次接收状态。控制端仅在 3.75 秒接收有效期内走私有 Socket。断线通知、心跳失效及连接不可用时使用现有 HTTP 回退。继续用 `panScope` 和序号丢弃旧位置，并持久化最后姿态。 | 真机连续快速反向拖动、展场 Wi-Fi、真实 Vercel／Supabase 链路和渲染帧。 |
| 双屏恢复 | 前台、联网恢复与 pageshow 主动刷新，状态请求保持单独在途。配对 Cookie 仍为 24 小时，管理员解锁策略保持原配置。 | 展前重连、每日重新配对、真实后台恢复。 |
| iPad Library | 继续复用同账户标签页内缓存。已载入资料立即显示，保存和删除触发刷新，回到前台或恢复联网时可对 60 秒以上的缓存重新查询。缓存上限为 8 页、24 张图和 48 MiB 原始图 Blob，最多 4 个图片请求在途。离开可见范围或换账户释放订阅，最后使用者离开后撤销被淘汰的 URL。 | 现场 iPadOS 内存压力和大图库，解码缓存由浏览器管理。 |
| 结果及 QR | 结果到期保留已看见的作品，关闭失效二维码，退出不可用探索，允许开始下一轮。二维码在作品有效期内可重发。手机继续保存完整原图。生成到预览的路径无额外保存屏障。 | 上游提前失效，最终由下一次代理请求的 410 确认。需要实测 Safari 分享到 Photos。 |

## 修改范围

- 生成和恢复 API：`app/api/generate-space/route.js`、`app/api/generate-space/route.test.mjs`、`app/api/generation-jobs/abandon/route.js`、`app/api/generation-jobs/abandon/route.test.mjs`、`app/api/generation-jobs/status/route.js`、`app/api/generation-jobs/status/route.test.mjs`。
- 生成和恢复模块：`features/exploration/directMaterialGenerationExecution.js`、`features/exploration/directMaterialGenerationPipeline.js`、`features/exploration/generationJobsRepository.js`、`features/exploration/generationRecovery.js`、`features/exploration/generationRecovery.test.mjs`、`features/exploration/useSpaceGeneration.js`。
- 截止时间、双屏与恢复视图：`app/api/exhibition/socket/route.js`、`app/api/exhibition/socket/route.test.mjs`、`components/exhibition/RemoteControl.jsx`、`components/exhibition/RemoteDisplay.jsx`、`components/exhibition/ExhibitionGenerationBackdrop.jsx`、`components/SpaceeHome.jsx`、`components/GenerationAnimationPreview.module.css`、`features/exhibition/useExhibitionPanSocket.js`。
- Library 与结果：`features/exploration/historyRepository.js`、`features/exploration/libraryCache.js`、`features/exploration/libraryCache.test.mjs`、`components/history/SpaceGallery.jsx`、`components/history/SpaceThumbnail.jsx`、`components/ExhibitionGenerationResult.jsx`、`components/ExhibitionDownloadQr.jsx`、`app/api/exhibition/mobile-download/route.js`。
- 新增前向迁移与验证：`supabase/migrations/202611220001_exhibition_safe_abandonment.sql`、`scripts/verify-exhibition-reservation.mjs`、`playwright.config.js`、`tests/browser/exhibition-intro.spec.js`、`tests/browser/exhibition-pan-benchmark.spec.js`、`tests/browser/exhibition-remote.spec.js`、`tests/browser/exhibition-recovery.spec.js`、`tests/browser/exhibition-soak.spec.js`、`tests/browser/tactile-material-dock.spec.js`、`tests/browser/workspace-material-navigation.spec.js`。
- 文档：本目录的审计、行动计划、加固实现、最终验证及值班手册，以及 [生成恢复说明](../EXHIBITION_GENERATION_RECOVERY.md)。

## 上线与回退

1. 在隔离 Supabase 核对原预约、放弃任务、展览会话、管理员和 Preview-First 迁移，验证角色权限。先打开生成暂停开关并停用旧版展览访问入口，再处理进行中的任务。仅凭旧记录 `visitor_abandoned` 无法确认上游请求已结束。
2. 审核并应用新 SQL，确认 `provider_started_at`、两个新 RPC、兼容旧入口的函数和应有授权。SQL Editor 手动执行不等于 Supabase CLI 已登记。先核对完整历史，并把历史移除规则表的 SQL 排除在发布操作外。
3. 部署候选应用后验证配对、只读结果、锁、二维码和回退。完成真机验收后解除生成暂停。旧版部署地址也应停用付费 POST，避免跨版本写入或产生第二种预约行为。
4. 回退时先停新付费 POST，保留新数据库列、函数与任务审计记录。旧版应用不会领取新的 provider dispatch 标记，回退应用只能在已限制生成的条件下提供页面。需要恢复付费时重新上线匹配版本。数据库回退另行审核，禁止以恢复旧的提前解锁行为作为回退方法。
