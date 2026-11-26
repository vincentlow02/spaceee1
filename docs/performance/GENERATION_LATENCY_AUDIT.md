# Spaceee 展览生成延迟审计

日期：2026-11-21（新加坡时间）。范围：当前工作区的家具材质生成路径、现有 Vercel 双屏预览和只读 Supabase 记录。本次新增真实生成 **0 次**。工作区的仪表代码尚未部署。

本文记录改动前的真实基线，后续章节描述当时的路径和取样方法。当前本地双屏流程与新版仪表见[展览双屏预览优先](./EXHIBITION_PREVIEW_FIRST.md)。

## 结论

三笔可核对的真实生成，从 iPad **发送请求**到收到已保存结果，分别为 **39.820、65.462、95.972 秒**（中位数 **65.462 秒**）。两笔记录了首张图片可见时间：**30.179、52.512 秒**。这些记录开始于发送前，未覆盖点击到发送，也没有电脑首帧。

最近一笔 Living Room 有完整的 Vercel 后端日志。Qwen 请求及响应读取 **24.632 秒**，约占 iPad 收到结果时间的 **62%**。后端调用图像流程前的近似开销 **1.813 秒**，Qwen 返回到任务标记为已保存 **11.832 秒**。另外两笔的 Qwen 耗时未知，不能套用这个占比。电脑同步需要新版实测；**2 秒是轮询间隔**，还要加上查询、图片传输、解码和渲染时间。

## 当前生成路径

1. iPad 的 `/control` 使用现有 Space Selection 和 Material Composer。三种已确认材料通过资格检查后，[SpaceeHome](../../components/SpaceeHome.jsx) 捕获快照，[useSpaceGeneration](../../features/exploration/useSpaceGeneration.js) 生成 UUID、确认身份、把待处理 ID 写进本地，再发送一次 `POST /api/generate-space`。Generation ID 同时作为 trace ID。展览请求使用 NDJSON，服务端先发启动事件。控制端另用带 revision 的 PUT 把空间、材料与生成阶段写入共享会话。
2. [生成路由](../../app/api/generate-space/route.js) 和[执行流程](../../features/exploration/directMaterialGenerationExecution.js) 顺序完成验证、所有者认证、输入准备、原子预约、额度检查，再进入图像调用。预约拦截相同 ID 及仍占用展览的任务，检查或恢复不会重新调用 Qwen。预处理[实际入口](../../features/exploration/directMaterialGenerationV1.mjs) 会按规则排序材料、并行加载三张已审批材质图，然后顺序加载并校验房间 PNG，包含 Sharp 的完整像素解码。之后组装固定房间图、三个材质参考和家具表面编辑指令。
3. [Qwen 适配器](../../lib/qwenImageCore.js) 向 DashScope 国际同步接口提交一个 JSON 请求，其中含四张 base64 图。当前模型 **qwen-image-2.1-turbo**，目标区域 Singapore，参数为 `n:1`、`1536*1024`、`prompt_extend:false`、`watermark:false`。120 秒 provider timeout。服务端只收到最终图的 URL 和使用量等响应数据；请求跨度包含序列化、网络、服务端处理及 JSON 解析，无法从中拆出供应商排队与实际推理。应用端不自动重发 Qwen。 [官方图像编辑 API](https://www.alibabacloud.com/help/en/model-studio/qwen-image-generation-and-editing-api-reference)
4. Qwen 返回后，服务器先确认 job 是 `image_generated` 才发真实 `preview_ready`。iPad 下载并解码该图，同时服务器走独立的[持久化路径](../../features/exploration/imagePersistence.js)，顺序查历史和空间归属、检查私有 Storage 是否已存在、下载 provider 图并验签、按需创建空间、上传、重新读对象校验、写入并核对 History，最后标记 job saved。正常新任务中，同一结果可能被 iPad 和服务器各从 provider 下载一次，随后电脑再从私有 Storage 路由读取。服务端没有为当前最终图重新编码。保存失败后的重试属于恢复路径，不重跑图像生成。
5. iPad 的[结果组件](../../components/ExhibitionGenerationResult.jsx) 解码图片，并在正常动画模式下给 reveal 约 2 秒。预览与保存并行，因此首张可见、保存完成、可下载是不同事件；若保存较慢，reveal 可在保存确认前已结束。
6. [RemoteControl](../../components/exhibition/RemoteControl.jsx) 发布已保存状态。[会话路由](../../app/api/exhibition/session/route.js) 验证 saved job、更新共享行，再尝试 Realtime 通知，最多等 750 ms。通知只是 revision。电脑[展示端](../../components/exhibition/RemoteDisplay.jsx) 收到通知即重新查询，另以 2 秒间隔在每次查询结束后继续轮询。[展示状态路由](../../app/api/exhibition/display/route.js) 也能独立从 saved job 发现结果。配对屏通过[私有图片路由](../../app/api/exhibition/image/route.js) 获取对应的 Blob，经下载、解码和淡入后按原比例完整展示。两分钟展览计时与回轮播规则保持原样。

## 真实数据

查询 `generation_jobs` 的 direct 记录、对应 `generation_events`、以及最近三个 History 快照中的模型与策略。三个快照均为 `qwen-image-2.1-turbo` + `furniture-only-material-application-v3`。时间为客户端在同一 page clock 上测得，单位秒。Job age 仅为数据库 `updated_at - created_at`，会受恢复影响。

| 时间 SGT / 生成 ID 前缀 | 空间 | 发送 → 预览通知 | 发送 → 首图可见 | 发送 → 收到保存结果 | 发送 → 下载可用 | Job age |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 11-21 10:54 / `d6597d1d` | Living Room | 28.749 | 30.179 | 39.820 | 39.830 | 37.261 |
| 11-20 23:19 / `dce1dcf4` | Living Room | 51.122 | 52.512 | 65.462 | 65.493 | 61.000 |
| 11-20 17:57 / `80019f8c` | Bathroom | 85.935 | — | 95.972 | — | 92.605 |
| 样本数 / 中位数 | | 3 / 51.122 | 2 / 41.346 | 3 / 65.462 | 2 / 52.662 | 3 / 61.000 |
| 最小–最大 | | 28.749–85.935 | 30.179–52.512 | 39.820–95.972 | 39.830–65.493 | 37.261–92.605 |

三笔「收到预览通知 → 收到保存结果」分别为 **11.071、14.340、10.037 秒**（中位数 11.071 秒）。两笔「预览通知 → 首图可见」约 **1.39–1.43 秒**，叠加了浏览器请求、解码和淡入，两笔都在保存确认前已有可见图。Bathroom 的真实双屏出图和扫码由现场操作者报告，没有计时记录。 [现场记录](../IPAD_DISPLAY_DEPLOYMENT.md)

**`d6597d1d` 细分。** 在 Vercel 的 o7qp91m9g 双屏预览找到 `POST /api/generate-space` 的完整 invocation。部署日志的执行区是 `iad1`，平台标记 `prewarmed`，平台另报启动 457 ms，函数持续 38.997 秒。一个启动样本不能推断冷暖差距。 [Vercel 请求详情的字段说明](https://vercel.com/docs/logs/runtime)

| 实测区间 | 秒 | 依据 |
| --- | ---: | --- |
| 请求处理起点 → 图像流程入口，近似 | 1.813 | `generation.api` 26.446 − 同运行时内嵌的 `image.generate` 24.633，含边界记录的细微差异。验证 0.016、后端认证 0.288、额度 0.256、后续 prompt 指纹 0.001 均已包含。 |
| Qwen 黑箱 | 24.632 | `image.provider` 单次已完成单调跨度，模型报告 1 张。 |
| Qwen 返回 → job saved | 11.832 | 同运行时的 `generation.saved` 38.278 − `generation.api` 26.446；含状态更新、准备 preview、Storage、History 与最终 job。 |
| 其中，持久化内层 | 7.159 | `persistence.persisting`。从既有检查之后开始，经过下载、上传、回读验证、History 到写入完成。图片 2,359,261 bytes。 |
| 其中，上传 | 1.821 | 同一 invocation 的两条现有 wall-clock 日志差，粒度低于单调跨度。已包含在 7.159 秒。 |
| Qwen 返回 → 服务端发送预览通知 | 1.359 | 同一 invocation 的既有 wall-clock 日志差。与总保存窗口重叠。 |
| 独立的电脑同步、图片传输及首帧 | — | 这次没有电脑设备内的跨度或共同计时录像。 |

Supabase 只读读取范围共 19 条 direct job，18 saved、1 save_failed，40 条有效事件；不据此估计访客失败率。旧记录有 7 条普通 job age 17.422–25.091 秒，另有 8 条保存更新时间集中在同一分钟且相隔数小时或一天以上，不能拿这些 job age 当单次访客延迟。较旧两个有 iPad 时间的 deployment 请求未能取得细粒度历史 invoke 日志。V3 六房间本地 receipts 有模型、结果和素材信息，未包含可靠时长。

**可复现的记录缺口。** 线上 `generation_metadata_is_safe` 的只读 RPC 接受 `request_count` 和 `source`，但分别拒绝 `prompt_version`、`base_image_path + space_type`、`provider_region + reported_image_count`。最近一笔 Vercel invocation 同时出现 `EVENT_PERSISTENCE_FAILED`，而 Supabase 只有早期 backend validation/auth 事件及浏览器事件，符合终段批量 upsert 被整批拒绝的现象。版本化的后端事件没有从 Supabase 回填，未执行任何线上迁移。已有 [metadata 迁移](../../supabase/migrations/202611180002_generation_usage_metadata.sql) 可另行审核。

**纯本机输入证据。** 使用现有[18 个案例](../examples/spaceee-evaluation-v1.json)各编译两轮，只在内存中计算实际 Qwen JSON 的 UTF-8 bytes。最小 **3,890,867**、中位 **7,759,883**、最大 **13,006,254 bytes**，prompt 只有 3,780–4,401 字符。第二轮输入准备 **48–90 ms**，中位 **75.5 ms**；首轮第一个案例 259 ms，混合模块首次加载、文件读取与校验。它说明 base64 图主导请求体积，未测得线上传输或 Qwen 解码的份额。

## 新版仪表覆盖

在 `/control?latencyAudit=1` 和 `/display?latencyAudit=1` 启用。继续使用 Generation ID、原有 schema、`performance.now()` 的本地跨度与 sessionStorage。服务器在同一 NDJSON 请求的结果前附最多 40 个允许的诊断事件。同步和图片读取的诊断也随各自的现有请求返回。即使现网没有最新 SQL allowlist，用户仍可以导出数字；没有新增遥测请求、数据库表或第三方监控。导出含生成 UUID、时间、白名单状态和 metadata，省略 prompt、图像、私有链接、凭据和个人信息。

| 里程碑 | 新旧事件与测量边界 |
| --- | --- |
| T0, T1 | iPad 接受 Generate 后 `latency.generate_clicked`，`latency.click_to_request` 到启动 fetch 前。原有 `request.fetch` 独立覆盖请求到终段。 |
| T2 | `latency.request_received` 标记后端请求。客户端 `latency.request_to_headers` 到收到响应头，`latency.request_to_stream_start` 到首条确认事件，两者均含往返和调用启动/流缓冲。单程上行、DNS/TLS 和带宽不足时仍需浏览器 Network 面板，无法仅靠相减推出。 |
| T3, T4, T5 | `latency.prepare_inputs`、`latency.request_to_image_dispatch`；原有 `image.provider` 的 start → terminal 是 Qwen 黑箱。新的 `latency.provider_payload` 中 `image_bytes` 表示 JSON 请求的实际 UTF-8 bytes。 |
| T6 | `latency.provider_to_saved` 和 `latency.image_persist`。内层拆出 provider image download、Storage precheck、upload、readback；`generation.saved` 后的服务器返回就绪以 `latency.request_to_terminal` 记录。内外层相互包含。 |
| T7 | `latency.result_state_written`（会话 PUT 入口到 revision 写入）、`latency.result_broadcast`（尝试到服务端接受/失败）、`latency.controller_result_sync`（iPad PUT 往返）。接受通知不等于电脑已收到。 |
| T8 | 电脑本机 `latency.display_status_observed` 是首次发现结果的请求耗时；`latency.display_status_server` 是该请求的服务端查询跨度；有匹配的 revision 才额外记录 `latency.display_notification_to_observed`。`latency.display_image_transfer` 包含应用下载与完整 Blob，`latency.display_storage_read` 是其中服务端 Storage 子跨度，随后 `latency.display_decode` 及 `latency.display_result_visible`（从已观察到可见布局及下一帧）。没有真实屏幕像素检测。 |
| T9 | `latency.click_to_first_visible` 捕捉照片首次可见，`latency.ipad_result_visible` 要求已保存后 iPad 结果视图完成。另有 `latency.ipad_decode`、`latency.ipad_saved_to_visible` 及既有 `experience.download_enabled`。若连接中断或刷新丢失本页点击基准，端到端时长留空。 |
| 重试、失败与启动 | 按同一生成 ID 统计 `image.provider` 的 distinct attempt IDs、`latency.save_retry` 启动和 `latency.recovery_status_check` 启动。电脑下载失败或超时记录每次尝试。请求失败、保存失败与同步失败使用不同状态码；一个错误可能出现在嵌套跨度，不能重复算成多次失败。首个同模块请求用 `first_in_module`，其余为 `reused_module`。实际平台冷启动须看 Vercel `functionStartType` 和平台启动时长。 |

**独立时钟限制。** 浏览器和 Vercel 时间戳只用于关联日志。不可用 `display_visible.timestamp - ipad_click.timestamp` 当端到端耗时。T5 → T8、T7 → T8 的单一实测值仍缺失；用同一录像时间轴记录点击和两屏首帧来测实体端到端，再结合各端本地跨度解释。轮询间隔只约束理想状态下的等候机会，网络、后台限速和重试可以让它更长。

## 优化比较与优先级

| 方法 | 针对瓶颈与可能收益 | 证据级别 | 复杂度 | API 成本 / 质量 | 风险与优先级 |
| --- | --- | --- | --- | --- | --- |
| 先测再比较 Vercel 执行区与 Supabase、DashScope 邻近部署 | 可能同时缩短 provider 传输、Supabase 往返和屏幕代理延迟，秒数未知。 | 已验证 `iad1` 与 Singapore 工作负载跨区、请求体 3.89–13.01 MB；需要实际同输入区域对照。 | 中 | 同一模型及策略预计同价；成图仍做配对验证。 | 改区域须单独审核展览网络和部署计划。P1。 |
| 保存路径减少独立读的串行等待或试验更轻量的验证 | 最新保存后处理 11.832 秒中能缩掉一部分。可先仅比较并发读取既有 History 与空间归属。 | 两个读独立是代码证据，实际收益需测。7.159 秒内层含写、回读和确认，不能都省去。 | 低至中 | 不新增 Qwen 调用，原图保持。 | 任何变更都须保留权限、幂等、恢复及字节校验。P0 候选。 |
| 调整“已保存→首帧”，并优化预览与全分辨率的交接 | 在已有预览上测图片解码、淡入、电脑首次观察；如果 reveal 在保存后才开始，可测试减短最多约 2 秒的 UI 窗口。同步尚未单独实测。 | 已确认现有 reveal 和双屏轮询；本样本 iPad 已经预览，提早出预览不一定能改善最终 CTAs。 | 低至中 | 无额外 Qwen 调用；保留最终图与二维码。 | 不提高轮询频率直到实测指出是瓶颈，不在未保存时宣称完成。P0 候选。 |
| 减少四张参考图的 payload，先比较保真压缩与分辨率 | 减小网络与 provider 输入解码；毫秒/秒数未知。 | 实测 payload 较大；无质量与时延 A/B。 | 中 | 2.1-turbo 仍按输出计价；材质细节可能变化。 | 先逐材质比较，特别看纹理、布局、表面边界；不要减少参考数。P1。 |
| 合法缓存本机静态输入或经校验的请求预处理 | 本地预处理在约 0.1 秒内；缓存不会减少 provider 推理。 | 本地 18 案例，线上首次 unpack/存储金额未知。 | 低至中 | 不影响计费或质量。 | 仅缓存已审批静态图，按资产内容/版本和 scope 区分，避免在无收益时加入状态。P1。 |
| 保留全分辨率结果，用派生的小图加快传输 | 可减首屏传输，当前文件实测约 2.36 MB；完整结果另加载，收益待测。 | 多次传输是代码证据；尚无展览带宽及图片代理指标。 | 中 | 从同一结果派生不二次付费，清晰原图仍用于下载。 | 额外处理、RLS、缩略图一致性，不能让低清版成为最终展示。P1。 |
| 调整当前 Qwen 参数或比较替代模型/供应商 | 若 provider 持续占主导，潜在收益最大；无可用实测数字。 | 现有 24.632 秒只有一笔。当前 `n=1` 已无多图冗余；官方 3.0 I2I 支持最多 3 张参考输入，当前流程请求 4 张图，不能当作直接替换。 | 高 | 价格、图质和材质应用可能改变。 | 同步接口与异步接口的差异不等于推理加速；新候选先过素材审批和案例对比。P2。 [官方图像编辑 API](https://www.alibabacloud.com/help/en/model-studio/qwen-image-generation-and-editing-api-reference) |
| 复用历史成图 | 可省整次生成，但重复访客选择未必期望同一张图。 | 无缓存命中或用户需求证据。 | 高 | 可能免一次调用，但改变结果语义。 | 不自动返回另一会话历史。保留当前同 ID 幂等即可。P2。 |

当前**最安全的第一步**是先跑仪表基线，优先拆开预览通知后的约 10–14 秒窗口。若几个样本都显示独立 Supabase 读耗时明显，先做独立只读查询的受控并行比较。并行两次读的理论收益至多等于较短的那次读，实测还要考虑排队和连接竞争。观众目前已经能比保存结果早约 10–14 秒收到预览通知，在两个样本中约 1.4 秒后能看到照片，这是已有的感知收益。**可把缩短保存至最终可见的 1–2 秒作为首轮验证目标，尚无 A/B 支持这个预期**。约 2 秒的 reveal 只在它仍位于关键路径时才有可省时间。区域、输入压缩、UI 或模型对照均未实施。

## 手动基准与账单

1. 审核这份改动后部署一个已授权的独立预览。两端使用同一 Vercel deployment，打开 `/control?latencyAudit=1` 和 `/display?latencyAudit=1`，按现有流程登录和配对。在真实展览网络、横屏 iPad 和电脑上，关闭其他旧版控制端标签，保持两个页面可见。记录 preview URL、Vercel 执行区、Supabase 所在区、设备与网络、是否减少动态效果。需要检查导出链路时，先走本地 mock 或复用历史记录。
2. 首轮建议最多 **4 次手动调用**：同一案例重复两次以观察启动和稳态差异，另外两次重复另一种素材组合以观察 payload 差异（例如 `living-01` 与 `bathroom-01`，保持当前策略）。保持两轮基线后再做单变量对照。首个请求未必 cold，依据 Vercel 日志标记，未见 cold 就记录无 cold 样本，不额外刷请求。从两屏之间可以共同入镜的位置用 60 fps 录下点按钮、iPad 第一张可辨认照片、iPad 最终结果和电脑照片出现。需要测 T5 → T8 的严格单次时长时，要先做跨时钟同步；录像给实体体验总延迟，各端跨度解释内部阶段。
3. 每次两屏出图后、点「もう一度つくる」或两分钟到期前，各点一次 **Export latency trace**。它只在诊断模式出现，生成 JSON 而非图片。通过名称和完整 Generation ID 合并，失败或提前返回时仍可从同一标签的 DevTools 导出（见下）。记录真实出图、save retry、同步异常、是否手动恢复；保持一次点击，不做自动付费重试。一条 span 数缺失就标未知。
4. 在本地整理报告，命令只读文件。成功和失败分开，逐条列值及每个区间的 n/min/median/max。对同一输入或不同部署分组，保留启动类型；首轮四条样本不报 P95。若日后样本充分，报告分位方法及区间，公开样本量与失败率分母。

```powershell
node scripts/generation-report.mjs ipad-latency.json display-latency.json > latency-report.json
node scripts/spaceee-benchmark.mjs prepare > benchmark-manifest.json
```

导出的 `latencySummary` 提供各完成跨度的样本数、中位数、最小与最大值，按 generation 的 `latencyAudit` 可核对单次、失败尝试和重复传输。已有 generation report 会按 event ID 去重，可选 `--jobs jobs.json`。如果结果页已退出，同一标签的 `sessionStorage.getItem('spaceee-generation-traces-v1')` 仍保存最近 300 个事件。只导出这个键内相关 ID 的记录，勿导出整个 Storage、HAR 或含 header 的网络日志。

**预计成本。** Alibaba Cloud Singapore 国际版公开价 **USD 0.016 / 输出图**，4 张报价 **USD 0.064**，不含可能的促销、税费或实际账单差异。最新真实 trace 报告 1 张，按该价估计 USD 0.016。token 使用量与按图收费分开；费用无法核对的超时保留未知。手动实测尚未发起。 [模型价格](https://www.alibabacloud.com/help/en/model-studio/qwen-image-2-1-turbo.md)
