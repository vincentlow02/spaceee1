# Spaceee 展览双屏预览优先

## 生成与交付

旧版 iPad 可在保存期间看到 provider 预览。电脑要等服务端下载并校验图片、上传到私有 Storage、回读并核对 History、标记 job saved，再同步结果、下载和解码。旧版 iPad 的下载和扫码也依赖保存结果。

新版沿用现有的 Owner 登录、三种材料、家具参考、Qwen 请求及 Generation ID 预约。Qwen 返回后，一次 PostgreSQL 事务登记短期预览及实际房间和材料，并把已完成的付费预约标为可释放。iPad 从该请求直接得知预览就绪，电脑从现有 Realtime 通知或轮询发现同一预览。两端经各自授权的路由流式接收同一份原图，然后各自解码、显示。预览发布不写 Storage、History，也不创建下载链接。普通生成继续走现有 Progressive Preview、Retry Saving、Library 和 QR。

```mermaid
flowchart LR
  A[iPad 选择三种材料] --> B[Owner 验证与原子预约]
  B --> C[Qwen 单次返回原图地址]
  C --> D[原子发布短期预览并释放预约]
  D --> E[iPad 授权传输与显示]
  D --> F[配对屏发现预览并授权传输]
  E --> G[按需把已加载的原图交给系统]
  E --> H[重新打开当前房间的材料卡片]
  F --> I[保留当前结果直到下一张解码或到期]
```

### 传输与生命周期

- 选择方案 A。服务端持有 Qwen 签名 URL，两个浏览器只知道应用内相对地址。受信任 HTTPS 主机、无重定向、20 MiB 上限、图片类型及文件签名校验均在服务端。图片直接流过 Vercel，浏览器收到的字节与 provider 原图一致。两屏分别付出一次应用代理和图片传输，实际地区和带宽是待测成本。若展览实测发现 provider URL 地区访问、过期或错误率不满足现场需求，再考虑方案 B 的私有 Storage 短期副本。方案 C 会让电脑继续依赖当前永久保存路径。 [Alibaba 图像接口](https://www.alibabacloud.com/help/en/model-studio/qwen-image-generation-and-editing-api-reference) [Alibaba 临时 URL 说明](https://www.alibabacloud.com/help/en/model-studio/text-to-image) [Vercel 流式响应](https://vercel.com/docs/functions/streaming-functions)
- 应用预览租期 20 分钟。过期后服务端拒绝交付，电脑释放本地 Blob，并回到会话当前的状态。若控制端已回到选择页，则恢复轮播。过期的引用在发布下一条预览时清理，短期表不存图片字节。若 provider 提前撤销资源，会显示重新加载或返回的操作，已解码的电脑预览在有效期内可继续展示。断线期间电脑保留有效原图，重新上线读取同一会话最新有效结果。确认失去配对资格时释放本地预览。
- iPad 的「画像をダウンロード」复用已加载的原图 Blob。支持分享文件时，在点击手势内交给系统分享，否则尝试浏览器文件下载。提示语确认交接，实际写入设备由浏览器和观众决定。失败可重试同一文件。电脑没有下载组件；读取权限只针对当前配对会话内、仍有效的图片。浏览器为展示收到像素后，操作系统仍可截屏。 [Web Share API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Share_API)
- 「もう一度つくる」清空当前房间的材料，重开项目原有材料卡片，不提交生成或下载。旧图留在电脑上直到新图解码。已明确失败可以保留材料重选和提交；未知请求仍以同一 ID 查询，服务端预约继续生效。对数据库发布的重试沿用同一 ID 和 URL。它与 Qwen 调用分开。

## 延迟与已知限制

实机旧版从 iPad 发出请求到保存确认分别为 39.820、65.462、95.972 秒，中位数 65.462 秒。旧版 iPad 两次首图为 30.179、52.512 秒。旧版电脑没有实测首图。一次完整 Vercel 样本含约 1.813 秒前置工作、24.632 秒 provider 往返及 11.832 秒返回后至保存确认。其中保存内层跨度为 7.159 秒。新版从电脑的关键路径移除了 Storage 上传、回读、History 写入与保存确认；旧版 iPad 原本就与这些操作并行。新版增加短期参考登记和授权原图代理，省下的净时长只有同设备实测才能确定。 [真实基线及取样细节](./GENERATION_LATENCY_AUDIT.md)

新版开启 `?latencyAudit=1` 后以 Generation ID 关联以下本地单调时钟跨度。

| 里程碑 | 记录与边界 |
| --- | --- |
| T0、T1 | iPad `latency.generate_clicked`，服务端 `latency.request_received`。跨环境的单程延迟无可靠时钟。 |
| T2、T3 | 服务端 `image.provider` 开始及完成，包含 Qwen 网络和响应读取。 |
| T4 | `latency.preview_asset_ready`（原子发布）及 `latency.provider_to_preview_ready`。 |
| T5 | 服务端 `latency.preview_broadcast`（Realtime 接受或失败，以运行日志为证）；轮询独立回退。 |
| T6 | 电脑 `latency.display_result_visible`（本机首次发现到图片可见），以及查询、通知后的发现、传输、provider 首部校验、解码。 |
| T7 | iPad `latency.click_to_first_visible`、`latency.ipad_result_visible`，以及 `latency.ipad_preview_transfer`、`latency.ipad_decode`。刷新后没有原始点击的基准，留空。 |
| T8、T9 | `latency.optional_download_ready` 的开始和完成（点击到生成待交接的本地 File），另记交接失败。 |

两个浏览器的时间戳不直接相减。线下 E2E 通过同一 Playwright 进程的单调时钟记录，真实展览则通过同一录像测量。当前新版真实 Qwen、Vercel 流式传输、实际 Realtime、iPad Safari/PWA 系统分享及两台物理设备端到端时长均待验证。

| 本机 Chromium 双窗口，1 次首轮样本 | 测试点击前至可见 | 释放 mock 预览至可见 |
| --- | ---: | ---: |
| iPad 控制端视口 | 1.067 秒 | 0.422 秒 |
| 电脑展示端视口 | 1.569 秒 | 0.924 秒 |

条件：同一 Playwright 进程的单调时钟、PNG fixture、禁用动效、电脑使用既有 2 秒轮询回退、浏览器确认可见布局与解码。第一次点击后的时间包含测试主动等待 mock 生成阶段及 Playwright 检测间隔。它证明相同样本在无保存操作的情况下完成双屏交付。线上净加速仍需用同输入的旧版与新版测量。

## 本地验证与部署顺序

- 全量 Node 测试及浏览器测试使用 fixture 或 mock。新浏览器用例验证双端首图、下载失败后复用原图、同一房间重开材料卡、电脑在断线和下一张加载失败时保留旧图、替换后刷新恢复。既有四条浏览器用例覆盖旧版已保存结果与 QR、配对、轮播和状态恢复。生产构建使用本机 Next.js 16.4.5 Turbopack。隔离 PGlite 执行真实 PostgreSQL SQL，检查事务、预约、权限、过期清理和 History 不变；这个验证使用单个 PGlite 连接。
- 升级前在隔离 Supabase 环境确认既有预约及配对迁移已应用，再应用 `202611210001_exhibition_preview_first.sql`。代码预检表及 Owner 会话，缺失时阻止付费操作。需要确认 Vercel 已配置 Owner 验证、Supabase service role、现有生成预约及 Qwen；两个设备使用同一部署。上线前先验证临时 URL 和真实 Realtime，并观察流式传输错误。
- 如需回退，先暂停新的展览提交，让现有预览用完租期或由现场人员结束会话，再回滚应用部署到上一版。保留这个加法迁移和既有生成记录；无需删除预览表或历史。若有状态未知的预约，按原工作人员流程核对，避免付费重试。

### 授权后实机复测

1. 在已获批准的独立预览应用迁移并部署。控制端与展示端分别访问 `/control?latencyAudit=1` 和 `/display?latencyAudit=1`，以展览账号登录、配对，记录设备模式、网络、部署地区与应用版本。
2. 选一个固定房间和三种材料，单次点击。录像同步拍到手指、iPad 和电脑，标记两端第一张可辨认的原图。检查材料顺序、完整显示、iPad 无侧栏及电脑无管理/下载入口。在 iPad 测系统分享及下载，电脑持续展示；取消分享和重试下载后，核对只有一个 provider attempt。
3. 点「もう一度つくる」。同一空间的原材料卡会打开、三个槽为空、电脑仍显示旧图。断开并恢复一次电脑网络，刷新验证恢复。下一次由用户明确点击，核对旧图在新图解码之前保留、新图与材料一起替换。同一旧版/新版输入用于有授权的对照，分别记录 provider、资源传输及首图时间。
4. 以 Generation ID 关联 iPad 的诊断导出、电脑同一标签的 `sessionStorage.getItem('spaceee-generation-traces-v1')` 和后端日志。用录像算两端物理首帧，使用各端单调时长解释阶段。过期行为可先用 fixture 或等待租期验证；没有必要为它额外发起 Qwen。

## 实现文件

- 生成与恢复：`app/api/generate-space/route.js`、`app/api/generation-jobs/status/route.js`、`features/exploration/directMaterialGenerationExecution.js`、`features/exploration/generationJobsRepository.js`、`features/exploration/generationRecovery.js`、`features/exploration/useSpaceGeneration.js`。
- 短期预览：`app/api/exhibition/display/route.js`、`app/api/exhibition/image/route.js`、`app/api/exhibition/preview/route.js`、`app/api/exhibition/session/route.js`、`features/exhibition/previewState.js`、`features/exhibition/sessionState.js`、`lib/exhibitionPreviewResponse.js`、`lib/supabase/exhibitionPreviews.js`、`supabase/migrations/202611210001_exhibition_preview_first.sql`。
- 展览组件：`components/ExhibitionGenerationResult.jsx`、`components/SpaceeHome.jsx`、`components/exhibition/RemoteControl.jsx`、`components/exhibition/RemoteDisplay.jsx`。
- 测试：`app/api/generate-space/route.test.mjs`、`app/api/generation-jobs/status/route.test.mjs`、`app/api/exhibition/display/route.test.mjs`、`app/api/exhibition/image/route.test.mjs`、`app/api/exhibition/preview/route.test.mjs`、`app/api/exhibition/session/route.test.mjs`、`scripts/verify-exhibition-preview-postgres.mjs`、`tests/browser/exhibition-preview-first.spec.js`。
- 文档：`docs/performance/GENERATION_LATENCY_AUDIT.md`、`docs/performance/EXHIBITION_PREVIEW_FIRST.md`。
