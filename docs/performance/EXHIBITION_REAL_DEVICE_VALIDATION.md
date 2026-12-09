# Spaceee 展览实机验证记录

日期：2026-11-21，新加坡时间。

## 2026-11-21 授权后的更新

用户明确授权复用现有 Spaceee Supabase，并授权应用预览迁移和创建 Vercel 预览。项目 `tjtiwumzsjeozqbzyzef` 的 SQL Editor 报告迁移成功。只读 SQL 核实预览表、函数和 RLS 均存在，anon 与 authenticated 无表 SELECT 权限，anon 无函数执行权限，service_role 拥有表 SELECT 和函数执行权限。此迁移由 SQL Editor 手动执行，不能假定已登记 Supabase CLI migration history。

新的 preview deployment 为 `dpl_8kcn3JAWvB5EfMbompmPEYUeBi1x`，地址为 https://spaceee-remote-preview-20261120-32je9gqf5-vincentlows-projects.vercel.app。Vercel 报告 Ready，构建和 TypeScript 通过。未登录请求的 `/control`、`/display` 返回 200，未经授权访问显示与预览图片 API 返回 401。该部署使用现有展览项目的 Preview 环境，连接现有 Supabase，数据并不隔离。未测试已授权会话、真实设备和付费生成。现有工作区有未提交文件，部署由本地 app、components、features、hooks、lib、public 与项目配置组成的临时快照构建。

下面的原始隔离环境阻碍记录保留为当时状态，用户随后已选择现有数据库。实际设备测试、延迟、过期及下载验证仍待完成。

## 输出分辨率 A/B

展览默认候选为 1248 × 832。用服务端环境变量 `SPACEEE_EXHIBITION_OUTPUT_SIZE=1536*1024` 可恢复旧尺寸，设为 `1248*832` 可明确启用候选。应用重启后读取新环境配置。标准生成仍请求 1536 × 1024。两组都是 3:2，同用 `qwen-image-2.1-turbo` 和 DashScope 同步 API。六张已归档的历史 Qwen 原图实测为 1536 × 1024，最近一次 47.9 秒的原图未从当前记录核实。候选符合 DashScope 的图像编辑像素和宽高比限制，真实返回尺寸要在付费样本完成后读取。 [DashScope 同步图像编辑规范](https://www.alibabacloud.com/help/en/model-studio/qwen-image-generation-and-editing-api-reference)

获授权后，固定一个空间与三种材料。建议使用 Personal Lounge、Jute、Cork、Split Marble Gray。用同一代码版本、iPad、展示电脑、网络、Qwen 区域和服务配置，按 A → B → B → A 运行。只改服务端输出尺寸。记录每次结果，包括失败和超时。保存原图后记录文件字节数和实际像素尺寸。对着两块屏幕用同一台相机记录点击与首帧，使用 Generation ID 对应两端的 `latencyAudit=1` 事件。分别记录 Qwen 请求到响应和请求到服务器预览就绪的时间，勿混用不同设备时钟。

| 次序 | 请求尺寸 | Generation ID | Qwen API | 请求 → 预览就绪 | 点击 → iPad 首帧 | 点击 → 电脑首帧 | 原图尺寸 / 字节 | 现场画质与备注 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | 1536 × 1024 | 待测 | — | — | — | — | — | — |
| B1 | 1248 × 832 | 待测 | — | — | — | — | — | — |
| B2 | 1248 × 832 | 待测 | — | — | — | — | — | — |
| A2 | 1536 × 1024 | 待测 | — | — | — | — | — | — |

在实际展示距离观察家具轮廓和房间几何是否一致，三种材料是否各自可辨，木纹、织物、灯光阴影、锐度及写实感是否合格。逐笔对比两组耗时和组内波动。候选只有在两次均有可重复的耗时优势且现场画质合格时才建议保留。否则恢复 1536 × 1024。历史样本的 47.9 秒为 Qwen API 时间，53.6 秒为 iPad 收到预览通知，56.6 秒为 iPad 可下载。这三项各有不同测点，历史样本没有电脑首帧记录。

## 当前状态

| 项目 | 状态 | 证据 |
| --- | --- | --- |
| 隔离 Supabase | BLOCKED | Supabase 项目列表有两个活跃项目和一个未激活项目，但没有证据证明任何一个是获指定的独立测试环境。此前的展览预览使用现有 Spaceee 项目。Docker 引擎当前无法连接，本机 Supabase 不能启动。 |
| 独立 Vercel 部署 | 待批准 | 现有 `spaceee-remote-preview-20261120` 与现有 Supabase 关联，不能作为本次隔离数据库验证。尚未创建或部署新项目。 |
| 迁移 | 局部验证通过 | 本地 PGlite 隔离实例执行 SQL，检查预约释放、重复发布、会话绑定、过期记录清理、无 History 和 anon/authenticated 权限。它不是实际 Supabase 的多连接并发测试。 |
| 实际设备及 Qwen | 未执行 | 本次没有新部署，也没有新付费调用。旧版的设备测试不能代表新版。 |
| 生产部署 | 未就绪 | 需要独立环境、真实双屏验证、迁移历史核对和针对部署的批准。 |

## 迁移与安全

`202611210001_exhibition_preview_first.sql` 在事务中新增带 RLS 的 `exhibition_previews` 表、索引与 service-role-only 的 `publish_exhibition_preview` 函数。函数依赖现有 `generation_jobs` 复合键、`exhibition_release` 列和 `exhibition_remote_session` 表。发布时锁定会话与任务，在同一事务写入预览引用并释放该任务的预约，同一 ID 重试要求一致的地址和素材。迁移不删除现有表或批量修改历史任务，但新函数在调用时会删除已过期的临时引用并更新目标任务。

已配对电脑与 Owner 控制端分别经服务端授权，按 Owner、session 和 generation 查询。应用仅暴露自有代理地址，provider URL 由服务端保管，代理校验 HTTPS 主机、图像类型和签名，并禁止重定向。数据库参考的租期为 20 分钟，过期后拒绝新读取，过期记录在下一次发布时清理。系统不定时清理，如果没有后续发布，过期引用可继续保存在数据库。服务端代理、真实 provider URL 可用期和实际部署的 RLS 必须在隔离环境验证。

这是一份新增式迁移，原有表仍可使用。新代码在迁移缺失时可能使双屏状态查询不可用，因此迁移与应用须按顺序在隔离环境验证。新生成记录带 `preview_ready` 语义，回退旧应用后旧状态处理未在真实部署验证。回退时先暂停新提交，等待或人工处理进行中的任务，恢复旧应用并保留新增表与记录，确认旧版恢复路径可用。不要依赖应用回退自动恢复预览记录。

此前 `202611200001` 和 `202611200002` 曾在已有项目 SQL Editor 手动执行，文档指出未登记 CLI migration history。生产迁移历史必须逐项比对实际 schema 后处理。不要直接运行所有本地迁移。当前 Git 工作区有大量已修改及未跟踪文件，包括本次路径相关文件和其他工作，部署前须明确预览构建包含的确切快照。

## 实机测试清单

隔离环境准备好后，使用同一 HTTPS 预览部署，控制端打开 `/control?latencyAudit=1`，电脑打开 `/display?latencyAudit=1`。使用隔离项目专属 Owner、配对码、服务端密钥与配置，控制端和展示端均连接隔离项目。确认未授权设备无法读取图片和管理会话。

1. 在横屏 iPad 选择三种材料，单击生成。录像同时记录按钮、两屏首帧，核对 Generation ID、完整图片和三个素材。
2. iPad 使用原图下载或分享，检查 Safari 与 PWA 各自的系统交接及实际文件。电脑检查没有下载和管理按钮。失败重试检查未增加 Qwen 请求。
3. 点击「もう一度つくる」，检查原材料卡、空槽、电脑保留旧图。单击第二次生成，验证旧图持续显示直到新图解码，之后空间及材料同步替换。
4. 每端分别刷新和断网重连，检查当前预览恢复、有效配对和旧结果保护。模拟新图读取失败及生成失败，检查电脑仍保留旧图。
5. 用测试记录验证有效期满前后、已加载画面和失效下载，确认不会显示破损图或空白。检查无自动 History/Storage 条目，下一次发布后只清理过期临时引用。
6. 测快速重复点击和状态查询，核对每个 Generation ID 的 provider attempt 数。对未知结果沿用恢复流程，禁止自动付费重试。

## 最多四次手动授权基准

在真实设备上用同一录像时间轴测点击到两端第一帧，服务器及每个浏览器内部用 `performance.now()` 跨度，按 Generation ID 关联。不同设备时钟不直接相减。iPad 的 `latency.click_to_first_visible` 为同端指标；电脑的 `latency.display_result_visible` 从本机发现状态开始。服务端 `image.provider`、`latency.provider_to_preview_ready` 和 `latency.preview_broadcast` 用于解释阶段，录像可度量跨设备体验。客户端到后端单程、跨设备 preview-ready 到首帧在没有同步时钟时标为未知。下载只记录交给系统之前的准备时长。

| 运行 | 空间与材料 | Generation ID | 点击→iPad | 点击→电脑 | Provider | Provider→preview | 下载交接 | 状态与失败 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 待指定 | 待测 | — | — | — | — | — | 未执行 |
| 2 | 与 1 相同 | 待测 | — | — | — | — | — | 未执行 |
| 3 | 第二组 | 待测 | — | — | — | — | — | 未执行 |
| 4 | 与 3 相同 | 待测 | — | — | — | — | — | 未执行 |

旧版三笔 iPad 发送请求至保存确认分别为 39.820、65.462、95.972 秒，中位数 65.462 秒。旧版两笔发送至 iPad 首图为 30.179、52.512 秒。旧版电脑首帧未记录。旧版保存确认、iPad 首图和新版电脑首图是不同终点，不能直接作为速度提升。详细证据见 [旧版延迟审计](./GENERATION_LATENCY_AUDIT.md)。

## 风险与阻碍

- **P0** 隔离 Supabase 尚未确认，不能安全执行远端迁移和真实双屏验证。生产部署前还需确认失败或未知任务不会意外触发第二次付费。
- **P1** 真机 Safari、PWA、真实 Realtime 和 Vercel 流式响应未验证。20 分钟到期后的展示与下载、provider 提前失效、断线恢复及旧版回退行为尚无实机证据。
- **P1** 过期数据库引用只有后续发布时清理，实际积累和运维清理策略需在隔离项目验证。
- **P2** Lint 有 4 条图片元素警告。开发服务器有 TensorFlow 依赖链 `encoding` 解析警告，先前生产构建通过。

## 执行边界

本次仅只读检查现有远端项目列表、运行隔离 PGlite 和创建本报告。没有生产数据库写入、远端迁移、部署、真实 Qwen 调用、提交或推送。实机结果和新版真实延迟均待测。
