# Spaceee 三天展览架构与可靠性审计

**2026-11-21 · Asia/Singapore**

> 本文保留修复前的审计证据。2026-11-22 候选版的变更、复测结果和展览放行条件另见 [加固实现](./EXHIBITION_HARDENING_IMPLEMENTATION.md)、[最终验证](./EXHIBITION_FINAL_VALIDATION.md) 和 [值班手册](./EXHIBITION_OPERATIONS_RUNBOOK.md)。

## 结论

**暂未达到三天无人值守运行的放行条件。** 当前架构可以保留。两个展览阻断项都集中在生成恢复：放弃未知任务会提前释放全局预约，重载后只剩服务器会话时，部分状态会让控制端停在等待页。拖动卡顿是已报告的实机问题，现有证据仍不足以判定主因。应先补齐两端传输证据，区分丢包、HTTP 回退和电脑渲染，再决定是否改同步方案。

审计以本机 `codex/ipad-display-control` 工作树为准，HEAD 是 `e5d5058`。开始时 Git 显示 49 项修改、8 项删除、92 项未跟踪条目，目录按 Git 默认粒度统计。生成、预览、履历、双屏、纪念页及其迁移均含未提交内容，也有独立的历史清理和本地文件。没有切换分支或工作树。仅新增两份审计文档，离线测试脚本、日志及数据库实例均为临时资源。最近预览的构建日志和上一轮 HTTP 验证仅证明当时构建可达、未授权握手被拒，不能证明这次实机的传输模式。

下文中 **已复现** 指本轮隔离测试观察到的结果，**源码确认** 指代码可直接证明的行为，**推断** 指具备明确触发条件但尚未观测其影响，**待验证** 指需要真机、托管服务或运行日志。早期 Preview-First 文档保留了旧版「留在结果图或回同一空间材料」的描述。当前版本点「もう一度つくる」回到选空间，展示端回到轮播，选下一间房后显示该房的原图，这是已实现的交互。依据见 [RemoteControl.jsx](../../components/exhibition/RemoteControl.jsx#L151)、[RemoteDisplay.jsx](../../components/exhibition/RemoteDisplay.jsx#L296)、[当前部署历史](../IPAD_DISPLAY_DEPLOYMENT.md)。

## 1. 架构与数据流

```mermaid
flowchart LR
  IPad["iPad /control"] --> Workspace["空间轮播 · 三个材料槽 · 2D 取景"]
  Workspace --> Session["/api/exhibition/session · Owner + revision"]
  Session --> DB["Supabase 会话、任务、预览表"]
  Session --> Change["Supabase Broadcast · changed / fallback pan"]
  Workspace --> SocketA["配对授权 WebSocket · control"]
  SocketA --> Broker["服务端私有 Supabase Broadcast"]
  Broker --> SocketB["配对授权 WebSocket · display"]
  Workspace -. 连接不可用 .-> Pan["/api/exhibition/pan · Owner + 当前视图校验"]
  Pan --> Change
  SocketB --> Display["电脑 /display · 2D 与作品"]
  Change --> Display
  Display --> Read["/api/exhibition/display · 配对 Cookie + 2 秒回查"]
  Read --> DB
  Workspace --> Generate["/api/generate-space · 预约 + 配额"]
  Generate --> Qwen["DashScope 同步图像编辑"]
  Generate --> DB
  Qwen --> Asset["服务端代理原图"]
  Asset --> IPad
  Asset --> Display
  IPad --> QR["签发 5 分钟原图凭证"]
  QR --> Phone["手机 /souvenir · 原图 + 房间 + 三种材料"]
  Asset --> Phone
  Workspace --> History["/api/spaces · Owner 履历及标签页缓存"]
  History --> Storage["Supabase 私有 Storage"]
```

```mermaid
sequenceDiagram
  participant I as iPad
  participant A as Next.js / Vercel
  participant S as Supabase
  participant Q as Qwen
  participant D as 展示端
  I->>I: 校验三个材料，创建 Generation ID，保存恢复记录
  I->>A: 单次 POST 生成，同时同步会话阶段
  A->>S: Owner 校验、预约、配额
  A->>Q: V3 家具编辑，房间图 + 三张参考
  Q-->>A: 原图来源
  A->>S: 原子登记临时预览并释放预约
  A-->>I: NDJSON 返回同一 ID 的预览地址
  A-->>D: changed 通知，2 秒查询兜底
  I->>A: Owner 预览代理
  D->>A: 配对预览代理
  Note over I,D: 各自下载和解码原图后显示
  I->>A: 按需签发同一作品的 QR
```

| 状态或资源 | 权威来源和边界 |
| --- | --- |
| 空间、材料、生成阶段、2D 探索与最终相机位置 | iPad 内存先响应。服务器的 `exhibition_remote_session.state` 与 `revision` 负责跨屏同步。会话写入按 Owner、session ID、revision 条件更新。配置一套单设备展览，全局会话行只有一条。见 [会话 API](../../app/api/exhibition/session/route.js#L75)、[会话迁移](../../supabase/migrations/202611200001_exhibition_remote_session.sql#L3)。 |
| 拖动中间位置 | iPad 浏览器维护归一化 x/y、zoom 和序号。电脑按空间、阶段、Generation ID、`panScope` 和 sequence 投影，丢弃旧序号。同一视图重进分配新 scope。中间位置不写数据库，松手后约 180 ms 写最终镜头。见 [panState.js](../../features/exhibition/panState.js#L4)、[RemoteControl.jsx](../../components/exhibition/RemoteControl.jsx#L374)。 |
| 管理、配对和网络 | `/control` 校验 Supabase 非匿名 Owner。配对码 5 分钟、一次性，设备 Cookie 24 小时，作用域 `/api/exhibition`。Admin 是 15 分钟的短期会话，验证 scrypt 哈希，使用持久化尝试次数限制。见 [exhibitionSession.js](../../lib/supabase/exhibitionSession.js#L7)、[pair/route.js](../../app/api/exhibition/pair/route.js#L8)、[exhibitionAdmin.js](../../lib/supabase/exhibitionAdmin.js#L6)。 |
| 生成权、恢复和已保存结果 | `generation_jobs` 负责状态、全局预约与 Generation ID 幂等。浏览器 `localStorage` 最多保留 8 条最近记录，按 Owner 恢复。旧的保存流程另有 sessionStorage 短期保存凭证，`/retry-save` 只重试保存。见 [generationRecovery.js](../../features/exploration/generationRecovery.js#L5)、[useSpaceGeneration.js](../../features/exploration/useSpaceGeneration.js#L59)、[status/route.js](../../app/api/generation-jobs/status/route.js#L17)。 |
| 展览预览与历史 | `/control` 的请求带展览头，默认 `1248×832`，使用 `qwen-image-2.1-turbo`。按 Owner、session、Generation ID 登记 20 分钟临时预览。登记与预约释放同一事务，**该路径不创建 Library 履历或永久 Storage**。标准/保存路径的已保存作品由 `spaces`、`space_generations` 与私有对象负责。见 [生成路由](../../app/api/generate-space/route.js#L27)、[Qwen 请求](../../lib/qwenImageRequest.js#L4)、[预览迁移](../../supabase/migrations/202611210001_exhibition_preview_first.sql#L23)。 |
| 手机纪念页 | 短期凭证绑定 Owner、session、Generation ID。手机只读获取一次原图及三种材料，照片原始字节交给 Web Share 或长按。正稿可透过 Storage 代理。标签页 Blob 由页面负责释放。见 [mobile-download/route.js](../../app/api/exhibition/mobile-download/route.js#L35)、[Souvenir.jsx](../../app/souvenir/Souvenir.jsx#L24)。 |
| Library 和静态材质图 | 履历的权威仍是已验证账户的 `/api/spaces` 与私有图片端点。iPad 缓存作用域为当前 Owner 和标签页，已存 Blob 最多 24 张/48 MiB、查询页最多 8 页。材质目录使用原始静态照片，CSS 方形 cover，HTTP 新鲜期 1 小时。详情使用原图。见 [libraryCache.js](../../features/exploration/libraryCache.js#L4)、[SpaceGallery.jsx](../../components/history/SpaceGallery.jsx#L30)、[next.config.mjs](../../next.config.mjs#L6)。 |

主要入口还包括独立 `/` 的 [空间选择](../../app/page.js#L1)，展览以 [控制端](../../app/control/page.js#L1)、[展示端](../../app/display/page.js#L1) 和 [纪念页](../../app/souvenir/page.jsx#L3) 为验收对象。旧保存分支仍通过标准请求、已有作品和状态恢复可达。旧 HTTP Pan 仍在断线时生效。历史 SQL 中存在 Queue 定义，当前两条生成路径由 `POST` inline 调度 Qwen，无须引入 Queue 或 Worker。业务状态有四份可组合视图：iPad 即时 UI、共享会话、Generation Job、临时预览引用。关键风险在于终止、过期和刷新时各自更新的顺序。未发现展览主链路中需要先重构的循环依赖。

## 2. 拖动卡顿与双屏同步

**已确认实机有卡顿。当前没有该次实测的两端 WebSocket 帧、回退请求、掉帧和机器负载，因此具体主因待验证。**

| 逐段检查 | 代码确认的机制与可能表现 |
| --- | --- |
| iPad 输入与分发 | 本地以 Motion 值移动，无需等网络。发送器只保留最新未发送值，私有 WS 约 30 Hz，HTTP 约 20 Hz、最多三个移动请求和一个松手请求。进入新视图时必须等共享会话 PUT 确认 scope 才开始发送。PUT 含服务器鉴权、条件更新和最多 750 ms 的通知等待，入场后的首拖可能被挡住。见 [RemoteControl.jsx](../../components/exhibition/RemoteControl.jsx#L347)、[panSender.js](../../features/exhibition/panSender.js#L1)、[session/route.js](../../app/api/exhibition/session/route.js#L105)。 |
| 私有 WS 与半断开 | 真实路径有两端 Vercel WebSocket 和两个服务端 Supabase 订阅。控制端收到的是自己 broker 已订阅的 `ready`，没有电脑订阅或应用成功的确认。电脑断开而控制端还在线时，控制端可能继续发送并认为已处理，直到电脑重连或最终镜头由快照恢复。网络慢时客户端丢可替换的中间帧，服务端对积压关闭连接。目前没有把丢弃和回退原因记进拖动审计。Vercel 函数最大时长到期会关 WebSocket，此路由配置 300 秒。重连 0.5 秒起、上限 8 秒，只由 close 触发，未做 wake/online 主动重建或应用层握手超时。见 [socket/route.js](../../app/api/exhibition/socket/route.js#L19)、[useExhibitionPanSocket.js](../../features/exhibition/useExhibitionPanSocket.js#L5)、[Vercel WebSocket 生命周期](https://vercel.com/docs/functions/websockets#handle-disconnections-and-reconnects)。 |
| HTTP 回退与快照 | HTTP Pan 每个位置都需要 Owner 鉴权、查询配对与视图，再由 Supabase HTTP Broadcast 转发。收到普通 `changed` 通知后，电脑还要查完整快照。单飞查询避免积压。缺通知时每次查询结束后再等 2 秒，超时上限 12 秒。这个 2 秒路径能解释丢流后松手才跳到最终位置，不能证明持续拖动的每一帧都等 2 秒。见 [pan/route.js](../../app/api/exhibition/pan/route.js#L11)、[RemoteDisplay.jsx](../../components/exhibition/RemoteDisplay.jsx#L83)。 |
| 电脑画面 | 电脑用 Motion frame 对 48 ms 线性插值，每个新样本从当前相机位置开始新插值。方向快速反转时会有跟随误差。浏览器若因全屏背景合成掉帧，或上游更新间隔抖动，单纯换协议不会修正绘制时序。显示端根据视图变化唤醒新 scope，保留一个提前到达的有效值。需要看真实帧间隔、纹理/分辨率、长任务和 GPU 合成时间，不能把合成卡顿或 48 ms 设为已经证实的主因。见 [ImmersiveRoomViewer.jsx](../../components/workspace/ImmersiveRoomViewer.jsx#L160)、[ImmersiveRoomViewer.module.css](../../components/workspace/ImmersiveRoomViewer.module.css#L12)。 |
| 并发与轮询负担 | 电脑快照 2 秒，Owner 配对状态每 5 秒查一次且 interval 内请求没有超时或单飞保护，服务器两个 WS 各每 10 秒检查配对。在正常低延迟时这类请求量有限，弱网时 Owner 查询可能重叠。结果阶段另查预览和已保存任务。观察现有开销，优先给挂起的查询加期限和单飞。见 [RemoteControl.jsx](../../components/exhibition/RemoteControl.jsx#L249)、[socket/route.js](../../app/api/exhibition/socket/route.js#L71)、[display/route.js](../../app/api/exhibition/display/route.js#L12)。 |

本轮既有 Chromium benchmark 在**同一台电脑、模拟 120 ms HTTP 转发**条件下测量。六次可见首帧的中位数 166.9 ms，P95 232.7 ms。电脑收包至估计首帧中位数 32.4 ms，P95 107.8 ms。电脑帧间隔 P95 19.3 ms，117 个发送样本中有 12 个在故障注入时未收到，普通阶段无乱序，最终位置恢复。房间入口约 1.52 s，包含原有动画和测试观察时间，单列，不计入拖动延迟。该 benchmark 没有测真实私有 WS。双屏模拟测试只验证私有 WS 传递位置以及成功时不走 HTTP。见 [基准用例](../../tests/browser/exhibition-pan-benchmark.spec.js#L51)、[私有连接模拟](../../tests/browser/exhibition-remote.spec.js#L280)。

下一次在展览网络上同时录像两屏，并抓两端 WebSocket 握手、ready/close、发送和接收间隔，记录 HTTP Pan 数量、最终快照、电脑 frame/长任务和 GPU。用序号关联同一个动作，跨设备首帧用同一相机计时。控制端未收到 ready 时查鉴权和 join。控制端发送而电脑没收到时查两端订阅与平台生命周期。电脑已稳定收包仍卡时先看渲染。现有 `?panAudit=1` 最多 2,400 条，长录制应以短窗口分段，日志避开 Cookie、配对码、token 和 topic。见 [panAudit.js](../../features/exhibition/panAudit.js#L1)。

## 3. 三天运行及跨功能行为

| 场景 | 恢复、边界与还需验证的内容 |
| --- | --- |
| 电脑刷新、断网和切换 Wi-Fi | Cookie 有效时重查共享快照。503/网络超时保留目前画面并继续查，401 释放现有 Blob 并进入配对。Realtime 恢复触发快照。实时图先解码再亮相。3 秒重试处理暂时不可用，410/本地租期到期会回房间或轮播。某些失败会一直停在自动重试且没有本地工作人员提示。已 mock 断网、重连和坏图，实际机器睡醒与两端同时恢复待测。见 [RemoteDisplay.jsx](../../components/exhibition/RemoteDisplay.jsx#L83)。 |
| iPad 刷新、中途丢线或 Qwen 晚到 | 浏览器提交期限 250 秒，Vercel 生成路由 240 秒，Qwen HTTP 请求 120 秒。中断后若有本地记录，按原 ID 查询。每轮 15 秒，间隔从 1 秒递增到 5 秒，部分未知错误 10 秒后重启一轮。恢复与 QR 都没有二次 Qwen 调用。只有共享会话的恢复是另一套轮询，缺少统一出口，详见 P0-02。普通失败可重选，保存失败有存储重试。本地中止无法证明已提交的远端请求已停止。见 [前端期限](../../features/exploration/useSpaceGeneration.js#L15)、[生成路由](../../app/api/generate-space/route.js#L27)、[状态回查](../../features/exploration/generationRecovery.js#L139)。 |
| 状态晚到、重复点击及跨访客 | 本地 `requestRef` 与持久记录挡重复提交。服务端 advisory lock 和唯一 ID 挡并发及同 ID 重放。Preview 发布按 session 和 job 校验。同一访客返回轮播后旧画面撤下，材料清空。放弃任务的墓碑拦截晚到的预览和后续 History/Storage 写入，却提前释放不同 ID 的预约。见 P0-01。 |
| 预览生命周期及三端读取 | 临时引用 20 分钟，过期读取拒绝，发布下一张时顺便删除过期行。没有永久图，provider URL 可能更早失效。iPad、电脑和手机各读取一次独立代理，没有共享 CDN 缓存。代理校验 HTTPS 来源、禁止重定向，验证 MIME/签名，限 20 MiB/30 秒。手机和电脑同读时会叠加上游连接，当前速率和真机内存峰值待测。见 [exhibitionPreviewResponse.js](../../lib/exhibitionPreviewResponse.js#L6)、[预览迁移](../../supabase/migrations/202611210001_exhibition_preview_first.sql#L50)。 |
| JS 生命周期与图片内存 | 展示端撤销已替换或过期的 Blob，取消旧请求、重试 timer、订阅。结果端和纪念页的 effect abort fetch 并撤销 Blob。2D viewer 清理拖动、ResizeObserver、frame 和提示定时器。库把移出视口的图片卸下并保留有限字节缓存。压缩字节上限不等于解码像素或 GPU 内存上限。一次图的原图 Blob、解码及短暂重叠都应计入。断线下未返回的缩略图 fetch、连续加载更多导致的 DOM 增长、跨多页刷新都是风险。见 [RemoteDisplay.jsx](../../components/exhibition/RemoteDisplay.jsx#L213)、[SpaceThumbnail.jsx](../../components/history/SpaceThumbnail.jsx#L10)、[ExhibitionGenerationResult.jsx](../../components/ExhibitionGenerationResult.jsx#L54)、[ImmersiveRoomViewer.jsx](../../components/workspace/ImmersiveRoomViewer.jsx#L64)。 |
| Library 缓存与变更 | 在同一标签页和 Owner 下，首次查询后分页数据和私图可立即复用。保存成功、重试保存、改名、删除、分享可触发本地失效。临时展览预览不应新增永久历史。没有 TTL、外部变更订阅或回前台校验，所以其他设备改历史可能一直显示旧数据直到重载或本地变更。类别筛选在已加载页上执行，旧分类的结果需要加载更多。见 [SpaceeHome.jsx](../../components/SpaceeHome.jsx#L115)、[SpaceGallery.jsx](../../components/history/SpaceGallery.jsx#L49)、[libraryCache.js](../../features/exploration/libraryCache.js#L31)。 |
| 手机 QR、相册与保存失败 | 服务器校验同源签发、Owner、session、generation 及 HMAC/过期。扫码只读页面，先取 inline 原图，成功后由用户点击系统分享，或使用长按。新访客复用同一 session 时上一张已签二维码在租期内可使用，这是正常的纪念品语义。五分钟只管新请求，已经取得的 Blob 仍可分享或存相册。链接过期后重扫需要仍能打开旧作品或再次签发。已重置的展览临时结果没有公开检索入口。网络失败可以重新加载同一链接，不生图。Native iOS 分享弹窗与 Photos 实际写入待实测。见 [exhibitionDownloadToken.js](../../lib/exhibitionDownloadToken.js#L10)、[Souvenir.jsx](../../app/souvenir/Souvenir.jsx#L27)、[QR 组件](../../components/ExhibitionDownloadQr.jsx#L15)。 |
| Safari/PWA 及整夜运行 | 布局具备横屏提示和 viewport-fit。窗口 `online` 恢复与定时器存在，后台冻结、锁屏唤醒、Safari/PWA 标签回收、认证过期和定时器恢复顺序没有完整实机证据。24 小时设备配对无法覆盖 72 小时，且重新配对需要管理员。应按每天开场重新核验。见 [控制布局](../../app/control/layout.jsx#L1)、[pair/route.js](../../app/api/exhibition/pair/route.js#L15)、[RemoteControl.jsx](../../components/exhibition/RemoteControl.jsx#L185)。 |

## 4. 安全、数据库与上线边界

- **储存与权限。** 私有 Gallery、Generation Job、预览、设备会话均做了 RLS 或服务器绑定。服务端密钥不发给浏览器。预览登记函数只授予 service role，SQL 本轮在隔离 PGlite 上重跑。真实托管数据权限以先前只读核查记录为历史证据，本轮没有重新连接或改变其配置。见 [History RLS](../../supabase/migrations/202610200001_space_history.sql#L36)、[Job RLS](../../supabase/migrations/202610260001_generation_jobs.sql#L155)、[预览权限](../../supabase/migrations/202611210001_exhibition_preview_first.sql#L15)。
- **双屏还保留能力型旧主题。** 私有 Pan 主题由服务端 HMAC 派生、不会回传。`/api/exhibition/display` 返回配对哈希派生的旧主题，浏览器以 publishable key 直接订阅。旧主题仅分发快照通知和回退 Pan，正常 API 的权威仍通过 Cookie 和 Owner 校验。知道旧主题的客户端能做什么由托管 Realtime 配置决定。按可能泄露处理，日志中不要采集主题名，后续评估私有化及广播限流，谨慎保留回退。见 [exhibitionSession.js](../../lib/supabase/exhibitionSession.js#L14)、[RemoteDisplay.jsx](../../components/exhibition/RemoteDisplay.jsx#L195)、[Supabase Realtime 授权](https://supabase.com/docs/guides/realtime/authorization)。
- **认证和有成本的路径。** Owner 和展览头的组合由服务端检查，未配置必需资源就 fail closed。Qwen 同步 POST 的 120 秒 AbortSignal 能中止当前 HTTP 等待。应用没有 provider task ID、查询或取消请求。NDJSON 断开时只停止向浏览器写事件，已启动的执行仍可继续。`claim_space_generation` 在预约后、provider 前执行。源码迁移初始值为全局 100、每账号 10，以 UTC 日窗口累计，支持服务端账号豁免。实际环境值和 Qwen 额度仍需只读确认。QR 代理需合法凭证，短期内可重复读取同一原图。见 [生成路由](../../app/api/generate-space/route.js#L73)、[断开行为](../../features/exploration/generationEventStream.js#L5)、[配额迁移](../../supabase/migrations/202611050001_generation_lifecycle_controls.sql#L3)、[DashScope 同步和异步接口](https://www.alibabacloud.com/help/en/model-studio/qwen-image-generation-and-editing-api-reference)。
- **环境约束。** Vercel 两端需同一 HTTPS host。核对 Next.js 16.4.5、Fluid compute、函数地区、`NEXT_PUBLIC_SUPABASE_URL` 和 publishable key，以及仅服务端的 `SUPABASE_SERVICE_ROLE_KEY`、`SPACEEE_EXHIBITION_OWNER_ID`、`SPACEEE_ADMIN_PASSWORD_HASH`、`QWEN_API_KEY`。`SPACEEE_EXHIBITION_OUTPUT_SIZE` 覆盖展览尺寸。`SPACEEE_SERVER_IMAGE_PERSISTENCE` 关系到标准保存，`SPACEEE_PERSISTENT_GENERATION_JOBS` 关系到事件入库增强，预约在当前代码中仍是必需的。最近预览与既有环境共用 Supabase，不具备数据隔离。若仍在使用曾通过聊天传递的管理员密码，正式放展前轮换。目标数据库有 SQL Editor 手动迁移历史，需核对 CLI 登记。见 [配置读取](../../app/api/generate-space/route.js#L96)、[实机验证记录](../performance/EXHIBITION_REAL_DEVICE_VALIDATION.md)、[恢复和迁移记录](../EXHIBITION_GENERATION_RECOVERY.md)、[Vercel WebSockets 限制](https://vercel.com/docs/functions/websockets#limits-and-pricing)。

## 5. 风险优先级

| 优先级与状态 | 证据与触发 | 概率和影响 | 最小改法及回归风险 |
| --- | --- | --- | --- |
| **P0-01 已复现 · 放弃未知任务提前释放全局预约** | `leaveUnresolved` 停止浏览器等待并 POST abandon。SQL 将仍为 `running` 的任务设为 `visitor_abandoned` 并写 `exhibition_release`。隔离 PGlite 证实第二个 ID 从 occupied 变成 reserved，旧 ID 晚到发布被拒。当 Qwen 仍在跑时，第二次点击可再派付费请求。实际重叠和计费未执行。见 [hook](../../features/exploration/useSpaceGeneration.js#L313)、[放弃迁移](../../supabase/migrations/202611170002_abandon_exhibition_generation.sql#L10)、[预约迁移](../../supabase/migrations/202611170001_exhibition_generation_reservation.sql#L22)。 | 发生率取决于超时和观众离场。出现即丢失旧作品并可能双收费。 | 分开「离开页面／屏蔽晚到 UI」与「释放付费预约」。独立确认请求结束后才释放，未确认走现有 operator 证据检查。保留正常失败/预览成功释放，不删 ID。回归重点是旧 job 卡锁、晚到预览不能覆盖下一位、旧数据库迁移不能直接重放。 |
| **P0-02 已复现 · 只剩共享会话的重载恢复无退出路径** | Chromium 用已登录且无本地 Generation ID 的新标签打开共享会话的 `generating` 阶段，状态接口连续返回 3 次匹配 ID 的 404，仍一直显示等待且无返回按钮。备用 `recover` 只处理 `response.ok`，无请求超时，固定 5 秒续查。持续 401/503 或请求挂起也可进同一缺口，后几种为源码推断。见 [恢复 effect](../../components/exhibition/RemoteControl.jsx#L265)、[备用界面](../../components/exhibition/RemoteControl.jsx#L465)、[status/route.js](../../app/api/generation-jobs/status/route.js#L19)。 | iPad 本地数据丢失、换浏览器或网络不稳时出现，影响整个展位。 | 为备用恢复加期限、识别同 ID 404/未知并显示现有返回操作。保持预约，前台或 online 查原 ID。明确失败与未知分开。回归重点是短暂 503 后仍可恢复结果。 |
| **P1-01 用户已报告 · 拖动卡顿、接收端半断开** | 控制 WS ready 并不证明电脑 ready，平台 300 秒重连、缺少实时路径证据。48 ms 插值和 HTTP 回退都有可验证的影响。见第 2 节。 | 高，已在现场设备可见。房间物理拖动体验受损。 | 先测量。依证据只改渲染、接收端健康感知或回退中的一个。保持同序号和最后位置，防止两个通道乱序或重放。 |
| **P1-02 源码确认 · 24 小时配对与重连盲点** | 配对过期后变 401，登录/配对不是静态可续。管理需要 Owner 和管理员。Owner 5 秒轮询没有超时，恢复与唤醒没有统一策略。见 [pair API](../../app/api/exhibition/pair/route.js#L15)、[RemoteControl](../../components/exhibition/RemoteControl.jsx#L249)。 | 三天一定跨越默认配对时长。若过期处于营业中需工作人员介入。 | 每日开场重配和演练。仅在现场出现需要时加单飞、deadline、online/visibility 补查。避免延长管理登录或把配对接口公开。 |
| **P1-03 源码确认 · Library 外部变更与内存压力** | 模块级缓存有上限，缺少外部失效。图库 DOM 和已挂载图片超出缓存单独计数。多页旧查询时一批并发刷新，私图读取无超时。见 [Library effect](../../components/history/SpaceGallery.jsx#L49)、[缩略图 effect](../../components/history/SpaceThumbnail.jsx#L12)。 | 同一 iPad 新临时预览本身不触发。其他设备改永久历史和翻很多页时可见。Safari 内存压力待测。 | 保留即时缓存。需要外部同步时做稀疏、条件式焦点重验证。如发现增长，限制图请求并发及 DOM 范围。不得通过降画质或公共缓存处理私图。 |
| **P1-04 部分已确认 · Preview/QR 上游和过期状态不一致** | 预览发布只登记 URL，结果图有效性要各端后取验证。托管上游中断或提前失效会影响三端。电脑按租期释放图，iPad 已加载的临时结果却仍可亮着 QR 和 Explore。签发新 QR 时服务器已拒绝。已下载的手机 Blob 保留是预期行为。见 [代理](../../lib/exhibitionPreviewResponse.js#L6)、[展示端过期处理](../../components/exhibition/RemoteDisplay.jsx#L179)、[iPad resultReady](../../components/ExhibitionGenerationResult.jsx#L41)、[签发权限](../../app/api/exhibition/mobile-download/route.js#L35)。 | iPad 留在结果超过租期即可触发状态差异。实际上游提前失效率待测。影响当次作品和扫码。 | 先为已过期结果显示明确状态，禁用新的 QR 和双屏探索，保留重开入口。只在实测上游不可靠时考虑可清理的私有临时副本。错误处理不触发生图。 |
| **P1-05 源码确认 · 共享环境和运行手册落差** | 单行会话、全局生成预约。预览与既有环境共用数据，同步和发布会竞争。部分旧文档将临时作品说成持久作品或描述旧的回退 UI。见 [预约 SQL](../../supabase/migrations/202611170001_exhibition_generation_reservation.sql#L26)、[环境记录](../performance/EXHIBITION_REAL_DEVICE_VALIDATION.md)。 | 高，开多个不同版本展览标签时容易发生。 | 开展期间固定同一部署和唯一控屏，核对配置与迁移登记。回退先暂停提交，明确回退版对现存预览和锁的兼容性。 |
| **P1-06 待验证 · 单 Owner 的每日容量** | 所有访客使用同一 Owner。没有应用豁免时，一套账号按同一 UTC 日窗口消费配额。Supabase 应用预算、Qwen 服务限额和账务属不同层。见 [配额 SQL](../../supabase/migrations/202611050001_generation_lifecycle_controls.sql#L43)、[生成执行](../../features/exploration/directMaterialGenerationExecution.js#L229)、[已有测试账号配置说明](../UNLIMITED_ADMIN_TESTING.md)。 | 视目标环境配置而定。达限时即使两屏正常也不能出图。 | 开场前只读核对 Owner 豁免、账务和剩余额度，以预计访客数规划。核对 UTC 换日时场地当地时间，无需为审计调整额度。 |
| **P2 · 旧广播、双套恢复与 trace** | 兼容路径有必要，但同类状态映射分散。部分请求在故障时重复查。展示浏览器的旧 topic 为能力型访问。 | 操作量或异常增多后才明显。 | 只合并造成 P0-02 的状态分类，保持小改。审查后为旧广播补运维指标与访问控制，保留证据。 |
| **P3 · 目录整理** | 历史迁移、标准保存和实验文档出现在同一工作树。 | 不影响已测主流程。 | 展后再整理。禁止因名字旧就移除仍在用的保存与回退适配器。 |

## 6. 验证与放行

| 已执行或待执行 | 结果 |
| --- | --- |
| 全量离线 Node | **373 通过，0 失败，1 跳过**。跳过的是需要额外服务器配置的浏览器模拟入口。此轮独立运行 Playwright。测试守卫禁用外部付费网络。 |
| 隔离数据库 | PGlite 实际执行现有 SQL，通过预览原子发布、资格校验、去重、租期、无 History 和角色权限。额外独立复现 P0-01。Docker PostgreSQL 当前不可启动，**本轮没有多连接真实 PostgreSQL 并发验证**，不能以单连接代替。 |
| Chromium 双屏、2D、手机、Library | **11 项通过**。覆盖快速/反向/长拖、位置边界、断线、刷新、旧结果不串、素材、重复请求、一次扫码打开原图、过期提示与相同图片重试。最新 Preview-First 浏览器模拟通过两种动效偏好，延迟仅计本机夹具。 |
| 同标签短周期重复 | 24 轮预试通过，随后独立跑完 **100 轮，耗时 181 秒**。每轮开履历、选固定房间与三材料、显示双屏图、打开并关闭 QR、返回轮播。100 次 mock 生成、100 次 QR 签发，历史列表和同一私图各请求 1 次。8 次采样均无悬挂 API，mock 通知订阅只加入一次，无未处理页面异常。无线网络、Vercel 私有 WS、手机实际保存和真实动画负载不在这组测量内。 |
| 当前线上与 72 小时实机 | **待验证**。既往授权生成、旧版 QR 扫描与本轮无关。放行需要当前生产候选的真机两屏、iPhone Photos、真实 Vercel WS 连续重连观察、配对过期演练和至少一晚实机 soak。没有发起付费 Qwen、实时环境故障注入或生产数据库操作。 |

基础检验可复跑 `npm test`，以及 `npm run test:browser -- exhibition-pan-benchmark.spec.js exhibition-preview-first.spec.js exhibition-souvenir.spec.js exhibition-remote.spec.js exploration-boundaries.spec.js --workers=1`。隔离迁移检查使用 [PGlite 测试](../../scripts/verify-exhibition-preview-postgres.mjs)。P0-01 复现步骤另在临时实例用两个新 ID 依次 reserve、abandon 和再 reserve。P0-02 和短周期测试以同源 route mock 实现，所有业务请求在本机拦截。

100 轮的资源样本来自开发构建的桌面 Chromium，两个标签全程不重启，使用 reduced motion，GC 后在返回轮播时采样。JS heap 与监听器数有小幅增长，观察窗内还未证实稳定平台。Blob URL 计数保持固定。当前数据不足以判断增长来自应用、开发构建或浏览器，也不足以判定无限增长。

| 指标 | 第 1 轮 iPad 模拟 / 电脑 | 第 24 轮 iPad 模拟 / 电脑 | 第 100 轮 iPad 模拟 / 电脑 |
| --- | ---: | ---: | ---: |
| GC 后 JS heap | 36.1 / 27.2 MiB | 39.8 / 29.3 MiB | 41.3 / 30.3 MiB |
| DOM 节点 | 616 / 220 | 622 / 224 | 634 / 234 |
| JS 事件监听器 | 899 / 660 | 937 / 702 | 1003 / 782 |
| 活 Blob URL | 1 / 0 | 1 / 0 | 1 / 0 |
| 累计 Renderer TaskDuration | 2.197 / 0.435 秒 | 30.785 / 4.146 秒 | 111.468 / 13.398 秒 |

这些 CPU 时间包含本机开发构建与自动化观察，不能外推真机功耗或渲染负载。下一轮使用生产构建做同样采样，再在 iPad 真机记录 JavaScript、图片解码/GPU 和进程总内存。

适合保留：单设备 Owner、冻结的 V3 实际生成参数、Preview-First、相机持久快照、签名 QR、Storage-only 保存重试和清晰的轮播过渡。需要修的是离开与释放预约之间的约束，以及备用恢复出口。网页切换、图像缓存和同步渲染可以局部改进，现有证据不要求替换 Vercel/Supabase、改 provider、改质量或另做 admin 系统。放行的执行步骤和回退标准见 [展览行动计划](./EXHIBITION_ACTION_PLAN.md)。
