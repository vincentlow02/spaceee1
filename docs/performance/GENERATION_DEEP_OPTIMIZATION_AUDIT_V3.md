# Spaceee 生成性能深度审计 V3

2026-11-21，新加坡时间。审计当前工作区的展览 Preview-First 路径，线上证据来自此前已发生的 Vercel 预览和对应的 Supabase 事件。线上样本与当前工作区并非同一提交。此次只新增本报告，未修改生成、显示或授权代码，未部署、迁移、提交、推送或触发付费生成。

## 结论

**30 秒内出首帧有可能，但目前没有证据表明电脑展示端能稳定做到。** 最新 iPad 实测为 32.574 秒，其中收到预览之后还有 2.859 秒。三个 Preview-First 样本均没有可比的电脑端到端首帧。两次相同请求分辨率的实测分别用了不同的房间和材料，预览耗时差了 20.005 秒。已记录的一次 Qwen 调用自身用了 47.862 秒，说明仅优化页面和交付链路不足以让那类慢样本达标。

**先测电脑的预览发现与传输，再决定是否调整代码。** 优先区分 Realtime 与轮询、授权与上游首包、完整下载、解码和首次绘制。同时离线验证一个改动小、位置明确的候选：预留成功后，非关键审计事件的入库是否可移出 Qwen 发送前。认证、预约锁、额度扣除与结果授权必须保留。

## A. 实际关键路径

```mermaid
flowchart TD
    A["iPad 点击：材料资格与快照、会话、持久化 Generation ID"] --> B["T0：iPad fetch POST /api/generate-space，传材料 ID 和快照"]
    B --> C["Vercel 执行启动、NDJSON 确认、限制大小并解析验证"]
    C --> D["Supabase verifiedGuest 和展览 Owner 校验"]
    D --> E["并行：查 Owner 会话 / 检查预览表可用"]
    E --> F["并行加载三张材料图；随后校验并完整解码房间 PNG、编译 prompt"]
    F --> G["再次 verifiedGuest → 原子预约 → 可选审计入库 → 额度 RPC"]
    G --> H["指纹 → JSON 序列化 → 向 Singapore DashScope 发送四张 base64 图"]
    H --> I["等待 Qwen 同步 JSON 响应、读取并解析图片 URL"]
    I --> J["发布 RPC：写临时引用并释放预约，尚未传图片字节"]
    J --> K["NDJSON 终段 → iPad 收到 preview_ready 状态"]
    K --> L["iPad 预览代理：Owner / 会话 / 引用 → OSS 字节 → Blob → 解码 → 首帧"]
    K --> M["iPad 独立 PUT：校验引用、共享状态和 revision，广播 changed"]
    B -. "生成中共享状态可先记录 Generation ID" .-> N["电脑 Realtime 通知或 2 秒轮询查询"]
    J --> O["响应结束后尝试广播 changed"]
    O --> N
    J -. "持有当前 ID 时，轮询可直接发现已发布预览" .-> N
    M --> N
    N --> P["配对鉴权 + 预览查询 → 电脑发现当前结果"]
    P --> Q["另发图片请求：配对鉴权 + 引用查找 → OSS → 完整 Blob"]
    Q --> R["Image.decode → 更新结果 → 约 1.2 秒淡入开始 → 电脑首帧"]
    L -. "访客主动打开日语 QR 弹窗才执行" .-> S["签发手机链接；手机扫码请求原图"]
```

- **发图前。** [SpaceeHome](../../components/SpaceeHome.jsx) 捕获材料快照，[`useSpaceGeneration.generate`](../../features/exploration/useSpaceGeneration.js) 确认会话、写本地待处理 ID，设置 `traceStartedAt`，才序列化快照并调用 `fetch`。浏览器没有上传四张参考图。请求与 [RemoteControl](../../components/exhibition/RemoteControl.jsx) 写入 `generation` 共享状态有重叠；控制器同步排队与生成 POST 分属不同请求。
- **后端处理。** [生成路由 `POST`](../../app/api/generate-space/route.js) 打开展览 NDJSON 和审计选项。[`executeDirectMaterialGeneration`](../../features/exploration/directMaterialGenerationExecution.js) 依次做限体积读取与验证、认证、预览前置检查、图片与 prompt 准备、预约、部分追踪记录入库、额度检查，再走 [direct pipeline](../../features/exploration/directMaterialGenerationPipeline.js)。额度、预约、身份以及已批准素材校验均是硬门槛；内部三图读取和前置会话／预览表查询分别已经并行。
- **发布与终段。** [`publishExhibitionPreview`](../../lib/supabase/exhibitionPreviews.js) 等待 Supabase RPC。它通过[事务](../../supabase/migrations/202611210001_exhibition_preview_first.sql)绑定 Owner、会话和已预约任务，创建 20 分钟临时引用，标记 `image_generated` 并释放预约。偶发发布重试沿用相同 ID，不再次生成。展览分支返回应用自己的预览地址；[流封装](../../features/exploration/generationEventStream.js)发 `response` 终段，iPad 在 `applyPreviewResult` 标记 `experience.preview_received`。这一路径中的“收到预览通知”不是较旧保存路径使用的中间 `preview_ready` stream message。若 `after()` 可用，广播和终段追踪在响应后执行；否则追踪回落为同步，广播仍有轮询兜底。
- **保存与下载。** 展览两屏第一次出图不经过 Library 或 Storage 的持久化流程。非展览／恢复路径仍可能走 [`persistGeneratedImage`](../../features/exploration/imagePersistence.js) 和 `markSaved`，其历史耗时不可视为展览首屏可节省时间。现版 iPad 展览页只呈现 QR 下载；[`ExhibitionDownloadQr.loadLink`](../../components/ExhibitionDownloadQr.jsx) 在打开时才调用签发 API。`experience.download_enabled` 记录的是结果可发起下载，不代表二维码已生成、扫码已发生或手机已保存。

## B. 真实观测与可用追踪

三组 `generation_events` 于本次只读复核。时间均为秒，iPad 各列为本机请求起点。`—` 表示没有取得可验证数字。

| 请求尺寸 / ID 前缀 | 空间 | Qwen API 黑箱 | iPad 收到预览 | iPad 第一张图可见 | QR 入口可用 | 预览通知 → iPad 首图 | 电脑首帧 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1536 × 1024 / `e3010ab1` | 临时记录已清理，未确认 | 47.862 | 53.573 | 56.652 | 56.644 | 3.079 | — |
| 1248 × 832 / `3863c4da` | Personal Lounge，Jute / Oak Knotty E190 / Split Marble Gray | — | 49.720 | 52.601 | 52.599 | 2.881 | — |
| 1248 × 832 / `efcf5578` | Bedroom，Jute / Cork / Oak Knotty E190 | — | 29.715 | 32.574 | 32.570 | 2.859 | — |

`e3010ab1` 的 47.862 秒来自该次先前核对的 Vercel `image.provider` 成功跨度，未从本次数据库补出。三条均为 `image_generated` 且释放原因为 `preview_ready`。三条均未找到持久化的电脑 `latency.display_*` 记录。较旧的 `d6597d1d` 在保存路径上有完整记录：Qwen 24.632 秒，服务端请求起点到进入图像流程约 1.813 秒，Qwen 返回到保存 11.832 秒，成图 2,359,261 字节；这不是当前 1248 预览的分段或文件尺寸。见[旧版审计](./GENERATION_LATENCY_AUDIT.md)。

| 操作 | 现有记录 / 实际耗时 | 是否阻塞电脑首帧 | 并发性、证据限制与候选 |
| --- | --- | --- | --- |
| 点击 → fetch、函数启动与请求传输 | 三条无可用细分；`latency.click_to_request`、`request_to_headers`、`request_to_stream_start` 已定义。旧路径一笔 `prewarmed` 启动 457 ms。 | fetch 前不计入本目标；启动和上行计入 | 头／首条消息含往返及缓冲，不能推出单程；用 Vercel 启动类型和本机 Resource Timing 区分。 |
| 校验与首次后端身份验证 | 校验三条各 0.012；首次认证 0.713 / 0.642 / 0.795，分别对应上表顺序 | 是 | 分开测第二次认证。首次 `auth.getUser()` 及 Owner 校验保留。 |
| 预览前置检查、第二次认证、预约、审计、额度 | 无完整单项时间；旧版额度一笔 0.256，当前预约事件只有 completed 标记；审计等待超时上限 1.5 秒 | 是 | 前置两个查询已并行；不并行执行预约与扣额度。增加受保护阶段的分段，并把非关键事件写入拿来做 A/B。 |
| 参考图准备、序列化 | 两条服务端 `prepare_inputs` 都为 0.189，最近一条缺；本机见下一节 | 是 | 房间与材料读取可尝试重叠，勿重复算作推理收益。 |
| Qwen 同步请求 | 47.862 秒、旧路径 24.632 秒各一笔；另两条 1248 样本无 provider 跨度 | 是 | 跨度从 JSON 序列化前到响应 JSON 验证后，包含网络与供应商处理。需要区分上传、等待头、读取 JSON，供应商内部仍不透明。 |
| Qwen 返回 → 发布事务、通知发出 | `latency.preview_asset_ready`、`provider_to_preview_ready` 已存在，这三条没有完整终段；`after()` 广播的 750 ms 是超时设置 | 事务阻塞；广播与 iPad 响应可并行 | 用同 invocation 单调时钟测 RPC；区分后台动作完成时间和电脑收到消息时间。 |
| 电脑发现结果 | `display_status_observed`、`display_status_server`、`display_notification_to_observed` 已存在；三条电脑实测均缺 | 是 | 轮询/广播可能竞争；记录赢家、轮询相位、实际 revision 和授权查询时间。 |
| 状态发现 → 电脑发图请求 → blob | `display_image_transfer` 测开始至完整 Blob，`display_preview_source_ready` 仅测服务端上游头+签名前缀；三条实测均缺 | 是 | 图片鉴权、首包与余下字节未分开；两端代理各自拉相同图片，耗时不一定相加。 |
| 解码、绘制与下载 | 电脑 `display_decode` 与 `display_result_visible` 已定义但无实机样本；iPad 已观测通知后 2.859–3.079 秒组合窗口 | 图片解码和绘制阻塞；QR 不阻塞 | iPad `ipad_preview_transfer`、`ipad_decode` 可拆开，缺审核数据。`requestAnimationFrame` 是可绘制代理，不是像素测量。 |

前端 `experience.*` 会异步发送到数据库。高级 `latency.*` 大多在浏览器 `sessionStorage` 的 `spaceee-generation-traces-v1`，最多保留 300 条。`latency_audit` 随已有 NDJSON 回传最近 40 条白名单后端事件。`after()` 中的广播记录晚于该批输出，应另从 Vercel runtime logs 获取。旧审计曾证实线上安全元数据校验令部分后端批次入库失败。本次证实三笔缺失细分，并未确认当前生产 schema 的全部 allowlist，也未拿到最近一次完整 invocation。当前电脑页面没有导出按钮，需从该展示标签页仅导出此键对应 ID 的安全事件。设备时间戳只做关联。用同一台相机记录两个屏幕，iPad 同屏记录请求标记或用 `click_to_request` 校正摄录的点击起点，并保留误差；不能拿电脑墙钟减 iPad 墙钟。 [追踪实现](../../features/exploration/latencyAudit.js) · [Vercel Runtime Logs](https://vercel.com/docs/logs/runtime)

## C. Qwen 请求和网络

[`generateQwenImageCore`](../../lib/qwenImageCore.js) 使用 `https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation`，Singapore (`ap-southeast-1`)，`qwen-image-2.1-turbo`。[`buildQwenImageEditRequest`](../../lib/qwenImageRequest.js) 固定一张输出 `n:1`、`prompt_extend:false`、`watermark:false`，预览已知使用 1248 × 832，常规工作区为 1536 × 1024。输出尺寸设置不改变输入素材像素。一次 POST，120 秒超时，应用不会自动重发付费请求。响应是同步 JSON，包含 `output.choices[0].message.content` 中的图片 URL，未返回图片字节。官方文档支持 2.1 同步 I2I 的 URL 和 base64 输入，`b64_json` 输出仅支持指定 3.0 同步模型；不适用于当前模型。官方亦推荐同区域工作空间域名，是否更快需实测。 [DashScope 同步图像编辑规范](https://www.alibabacloud.com/help/en/model-studio/qwen-image-generation-and-editing-api-reference)

使用[现有 18 个案例](../examples/spaceee-evaluation-v1.json)、相同代码及两组已确认的真实选材，在本机用正常编译函数重建请求。禁止网络，只测字符串和素材 metadata。每组 `min / median / max`：JSON **3,890,866 / 7,759,882 / 13,006,253 bytes**；第 2 轮预处理 **115 / 164 / 182 ms**、`JSON.stringify` **25 / 44 / 94 ms**（第 1 轮中位分别 171 和 47 ms）。本机进程、文件缓存与 Vercel 不同，这是大小的直接证据和 CPU 量级参考。

| 重建样本 | 房间底图 | 三张材料参考图（按发送顺序） | 原始图字节合计 → JSON |
| --- | --- | --- | ---: |
| `3863c4da` | PNG，1536 × 1024，2,484,916 B | Jute JPEG 300 × 300 / 28,648 B；Oak JPEG 600 × 400 / 38,084 B；Split Marble PNG 1254 × 1254 / 4,406,240 B | 6,957,888 → 9,281,613 B |
| `efcf5578` | PNG，1448 × 1086，2,434,141 B | Cork JPEG 1133 × 768 / 403,515 B；Jute JPEG 300 × 300 / 28,648 B；Oak JPEG 600 × 400 / 38,084 B | 2,904,388 → 3,876,751 B |

四图 base64 将二进制字节放大约三分之一，两组 JSON 体积相差约 2.39 倍。方向与耗时变化一致，但房间、材料、部署和时间都变化，无法据此估计网络耗时或推理收益。线上 `provider_payload.image_bytes` 只记录 JSON 字节，实际上传、DNS/TLS、连接复用和到达 HTTP 响应头的时间没有单独跨度。供应商 2.1 返回的 `usage.width` / `height` 未被现有 `providerUsageMetadata` 保存，当前样本只能确认请求尺寸，不能用历史文件大小或本地 mock 代替真实输出尺寸。旧 Vercel 运行样本在 `iad1`，现部署构建位置不等于每笔函数执行位置，须按 invocation 再查，亦应确认 Supabase 区域。优先测试同配置网络路径，画质不变的参考图 URL 方案仍会让 provider 另取四张图，并增加可达性和授权边界，现证据不足以先做。

## D–F. 图片、双屏和后端的可动环节

**图片交付。** [iPad 预览路由](../../app/api/exhibition/preview/route.js)顺序执行 Owner 认证、找会话、查临时引用；[电脑图片路由](../../app/api/exhibition/image/route.js)重新校验配对 Cookie、会话和引用。两者走同一个 [`exhibitionPreviewResponse`](../../lib/exhibitionPreviewResponse.js)，安全检查后流式代理原始 OSS 字节，`private, no-store`、禁止重定向、限制 MIME、签名和体积。不在代理内做出图压缩、base64 解码或整图缓存。两端各请求一份，手机扫码时在授权期限内才可能请求第三份。首图链路确实重复上游读取，但两个设备本来都需要字节，竞争/去重收益未知。首次尝试前 `Blob` 必须收齐，之后 `Image.decode()` 才将同一个对象 URL 交给界面；图像 DOM/CSS 可能再走同源解码缓存，不会再次走网络。按请求尺寸，一份 RGBA 解码表面约 4 MiB，另有压缩 Blob、浏览器／GPU 表面和旧图；真实 Safari 内存及重复解码需测。iPad 临时预览直接 `setReveal('complete')`，代码中的 2 秒动画计时仅用于其他结果，不能从最近的 2.9 秒中扣除。电脑淡入 1.2 秒是完整动画时间，首帧阈值 0.1 在动画开始后即可达到，不能算成固定 1.2 秒可省。当前 QR 的签发与手机取图都已经延迟到访客操作；仅保留原图本身所需的 Blob，不能因下载按钮已隐藏就假定图像传输可省。

**双屏发现。** [`RemoteDisplay.poll`](../../components/exhibition/RemoteDisplay.jsx) 收到 `changed` 后以 revision 触发重新请求；[展示状态 GET](../../app/api/exhibition/display/route.js)先查有效配对会话，再按当前 ID 查预览。没有消息时，轮询间隔为上次请求完成后约 2 秒；这是配置，不是分位数或最坏上界。发布后的后台通知和控制器 PUT 的通知是两条机会，电脑状态请求与图片请求是两个连续 HTTP 请求；前者查询过的 session/preview 在后者再次查。相同 ID、状态和到期时间的状态被去重，不会每轮重下图；加载错误有 3 秒重试。应先按同一 ID 记录数据库发布点、收到通知或轮询启动、状态请求结束、图像响应头、最后字节、解码完成和首帧，再考虑同一服务端查询合并或在受保护路由提前启动图片读取。不得因优化向广播暴露私有 URI、去掉逐请求授权，或依赖会丢失的单一路信号。

**画面切换约束。** 当前代码加载完并解码再原子安装新图，但只显示匹配当前 Generation ID 的 `loadedResult`，请求新图时可能先显示普通空间底图；明确回到选空间时主动撤走结果。不能将“新图准备前旧图一直显示”当作已具备的行为。任何后续交付 A/B 都要单独验证原地替换保留旧画面直到新图解码、失败与重试不会造成闪屏；首页仍是明确结束上一轮的界线，过期、解绑及换访客不延续旧作品。双屏探索和 QR 继续以正确的 Generation ID 为准。

**后端顺序。** [`verifiedGuest`](../../lib/supabase/server.js) 每次构造请求态客户端并调用 `auth.getUser()`。[`createVerifiedGenerationJobsRepository`](../../lib/supabase/generationJobs.js) 同一请求又调一次并比对 Owner。保留第一次经过服务端验证的身份，由受限的内部调用显式传递已验证 Owner，是可以测试的去重；不能把第二次检查已占首次 0.642–0.795 秒当成证据，也不能在其他路由用未经认证参数构造 service-role 仓库。[`persistGenerationTrace`](../../features/exploration/persistGenerationTrace.js) 起始阶段仍在关键路径等待，`appendEvents` 顺序查任务归属再 `upsert`，超时只结束等待，不取消已发出的请求。将这批非关键追踪与必要工作并行或经可靠后台提交，是可离线验证的候选。捕获超时、归属和日志缺失仍需保持；`generation_jobs` 预约、失败状态、额度和幂等不可剪掉。预览表健康检查是每次走的失败保护，不能在没有同等校验保证时删除。房间全像素校验与材料加载可以探索并行或已审批、按内容/版本缓存，线上 0.189 秒的现有证据使其优先级较低。没有足够样本把冷启动、某个 DB 查询或缓存不足认定为主要瓶颈。

## G. 优先级

| 优化 | 当前证据与分类 | 可验证的潜在收益 | 风险 | 复杂度 | 优先级 |
| --- | --- | --- | --- | --- | --- |
| 拆开发布 → 电脑首帧，核对 Realtime 与轮询 | **Verified** 存在 2 秒轮询兜底、两步 HTTP 和浏览器完整下载；电脑实际跨度缺失 | 定位可省窗口。如果等在轮询，成功通知可能省掉部分到下一轮轮询的等待，不能预报均值 | 低，只读同端追踪与录屏 | 低 | P0，先做 |
| 起始追踪写入移出 Qwen 发起前、复用同一已校验身份 | **Verified** 一个有界非关键 await 和两个 `auth.getUser()`；各自独立线上时间待测 | 追踪 await 单项至多受 1.5 秒配置限制，正常收益取实测；身份去重只省第二次认证的实际时间 | 低至中；先证明失败、孤儿 job、所有者隔离和 trace 恢复 | 低至中 | P0，首个代码实验 |
| 电脑状态／读图减往返，保留两个授权入口和失效校验 | **Testable hypothesis** 两条链都做授权及查预览，iPad 交付总窗约 2.9 秒 | 若授权查询/上游首包为主，可测试减少 1–2 秒作为实验门槛，不是已测收益；传输占主导时这一改动帮助有限 | 中，涉及鉴权边界、重连和失败画面 | 中 | P1，分段支持才做 |
| 同一模型与输入测试函数位置或同区工作空间域名 | **Testable hypothesis** 历史 `iad1` 到 Singapore，JSON 3.89–13.01 MB；官方推荐工作空间域名 | 可能同时改善 provider upload 与区域往返；秒数未知，工作空间域名和函数区域分开测 | 中；保留稳定回滚、同账号区域、跨区可用性与成本保护 | 中 | P1，后端/传输阶段主导才做 |
| 静态原始素材缓存、房间与材料读取重叠 | **Verified** 每次读取校验且存在串行边，但真实两笔全部输入准备仅 0.189 秒 | 本机量级为数十至数百毫秒，依赖缓存/冷启动；不做安全校验减配 | 低至中；内容缓存可能绕过批准版本 | 中 | P2 |
| 跨设备同图上游合并、预签素材 URL、渐进图或改 RLS 缓存 | **Speculative** 存在重复上游取图，但没有真实请求竞争、下载字节及首包数据 | 未知；可能增加额外处理、失效和重试，现不计入达标计划 | 高；权限、访问到期、首帧可靠性和画质 | 高 | 暂缓 |

以上优先项均保持现有模型、输出尺寸、提示词和参考图字节。生产代码候选的目标是保持每次成功生成一次 `n:1` 调用，JS/数据库实验只能用复用现有记录或 mock。真实对照涉及独立授权，不能因失败或超时补刷付费请求。

## H. 30 秒预算与接下来三个实验

1. **补齐同一次双屏基线。** 两端同一部署、同一真实展览网络、固定 Bedroom + Jute / Cork / Oak Knotty E190，打开 `?latencyAudit=1`。先用保存的本地录像/trace 或隔离 mock 自验导出和计时，然后仅在单独获授权的手动使用中记录共同时间轴、请求开始、双屏第一张可辨认照片、两端分段、输入/输出指纹和尺寸、失败和重复尝试。至少收集多次同输入才谈稳定；少样本只报每次、可比组内范围和 30 秒完成比例，不报 P95。让电脑分别记录广播可用和仅轮询的路径。已有仪表可先直接用，缺的分段在另一个受审阅实验里补。
2. **用离线注入测发图前开销。** 在同配置隔离环境为第二次认证、前置检查、预约、审计写和 quota 加单独观测，用 mock 延迟测基线及一次只改一个变量的候选，先移开可选追踪等待，再评估同请求 Owner 复用。比较 `request_to_image_dispatch`，检查预约、记录关联、额度、401/409/429、无效引用、断网与单一 provider attempt 的行为。以同比少 **0.5–1.0 秒**为值得继续实机验证的门槛，达不到便保留现有路径；该数是决策门槛，非预测。
3. **用同一成图隔离电脑交付。** 在隔离测试配对环境以同一张真实尺寸的原始 fixture 重放已发布预览，控制消息在／不在、上游响应头与字节速度。比较 `observed → bytes → decode → frame`，验证断线、过期、旧图与新图原子交接、材料同步及 iPad-only QR。只有本实验指向请求往返时才试授权下的查询合并；若主要时间留在 provider 跨度，则使用固定输入、逐笔获准的手动区域或同区域名对照，保持模型、图片、提示词、尺寸不变。

**预算边界。** 最新 iPad 参考比目标多 2.574 秒；在这一次 iPad 收到通知时只剩 0.285 秒，若交付仍约 2.859 秒，iPad 需要最迟约 27.141 秒收到通知。这是该次路径的预算约束，无法作为电脑阶段的推算。若同输入的 provider 黑箱能维持在约 24–25 秒量级，其他阶段总计需控制在约 5–6 秒内，30 秒在技术上合理；若 provider 单段超过 30 秒，Spaceee 其余环节即使变快也无法挽回该次。供应商排队、实际推理时长及其波动不能由当前代码控制或单独测得。**目前能直接量化的主要可控窗口是 iPad 通知后的约 2.9 秒；电脑最可能的可控区间是发布后的发现与传输，但缺实测，不能假定和 iPad 相同。** 单次快慢与分辨率、输入内容、payload、网络和服务负载都可能有关。做低成本计时、移出可选等待值得投入；在拿到电脑分段前，不值得改写同步、改素材或投入图像缓存基础设施。

本次离线验证包括两轮 18 组输入重建，以及 Qwen mock、生成路由、展示状态、授权图片、预览和移动下载共 35 项测试，34 通过，1 项需外部浏览器模拟环境而跳过。Mock 结果用于核对路径和访问边界，未计入展览耗时。
