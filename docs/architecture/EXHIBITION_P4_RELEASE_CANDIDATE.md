# Spaceee 展览候选版本验收报告

核对日期为 2026 年 11 月 25 日。生产放行结论为 **NO-GO**。本地候选版本已完成关键恢复和权限修复。隔离 HTTPS、真实设备、供应商账单及展场连续运行仍待验收。

这份记录对应集成前的识别版本。当前候选、Git 来源及放行条件见 [Exhibition Integration V1](EXHIBITION_INTEGRATION_V1.md)。

## 1. 系统架构与职责

```mermaid
flowchart LR
  Camera["Camo + Teachable Machine"] --> Display["Windows Display"]
  Display <-->|"私有 WebSocket · HTTP 回退"| Controller["iPad Controller"]
  Controller --> API["Next.js Exhibition API"]
  Display --> API
  API --> DB["Supabase · 配对、体验、运行模式"]
  Controller --> Generation["V3 Generate · Guardian"]
  Generation --> Ledger["PostgreSQL · 预约、预算、派发账本"]
  Ledger -->|"持久化许可"| Qwen["Qwen 同步图片编辑"]
  Qwen --> Preview["Preview-First · 两端展示"]
  Preview --> QR["短期 Souvenir 授权"]
  Generation --> History["已保存作品 · 私有 Storage"]
  Admin["Owner + Admin · Dashboard"] -->|"读取、停机、恢复、重置和撤销"| API
```

- `session_id` 关联配对设备，`experience_id` 关联一轮匿名体验，`generation_id` 关联一张作品的生成过程，`attempt_id` 关联一次可能计费的上游派发。详情分别保存在会话、体验、任务和费用账本。
- `/api/generate-space` 从服务端环境决定是否启用 Guardian。数据库验证控制端、体验、三个有序材料槽及当前空间，再在同一事务内检查预算并保存派发记录。既有 V3 提示词、参考图和模型继续由原流程处理。
- 展览使用 20 分钟短期预览，上一轮已授权的 Souvenir 只可在原有效期内访问指定作品，授权最长五分钟。普通 Library 作品继续走现有私有存储和历史记录。
- 展示端处理识别与渲染，控制端保留手动修正权。实时通道用于低延迟交互，权威状态由服务端数据决定。后台关闭不会停止现场流程。后台数据正常每十秒刷新，断线标记 stale 或 offline，认证失效立即清除受保护数据。

## 2. P1–P4 集成状态

| 阶段 | 现状 | 证据 |
| --- | --- | --- |
| P1 Guardian | 本地接入 | 真实 PostgreSQL 两连接验证不同 Generation ID 不能同时预约、同 ID 幂等、原子派发、账本写入失败回滚、预算和测试豁免隔离。 |
| P2 Runtime Recovery | 必要恢复路径本地接入 | 可以结束当前体验。已结束体验的旧任务仅在持久化上游终态或可确认未派发时自动释放。未知任务保留费用占位与生成阻塞。数据库操作员可经独立终态证据人工复核。 |
| P3 Admin Dashboard | 七页使用真实数据契约 | 历史、费用、匿名事件、设备心跳与四类 CSV 已接入。测试验证失效清理、费用未知值及日期筛选。历史连接曾只读返回 36 条生成记录、其中 10 条关联已保存版本。检查时其 P1/P3 表尚缺失。 |
| P4 Release Candidate | 本地构建、SQL 和浏览器回归 | 新增受审计的复位、带运行版本的恢复、迁移清单和数据库恢复演练。外部 HTTPS、现场网络和实体设备环节仍待批准。 |

## 3. Technical Debt Register

| 优先级 | 证据及状态 |
| --- | --- |
| Critical | 未知上游请求与体验退出曾共享阻塞判定。已在数据库检查独立派发记录并阻止重复付费。明确终态可以释放，重复审核和状态串台由测试覆盖。 |
| Critical | 打开确认框后可能切换访客或急停。已在同一数据库锁下对体验与会话版本、运行版本作比较，旧恢复请求不能取消新的急停。 |
| High | Vercel 只读清点确认已有 Spaceee 预览项目的最近 20 个部署均为 Ready，项目级 Preview 环境仍配置加密 Qwen 变量，清单未显示 Guardian 或停生图标志。两个最新 Preview 的后台页面和 API 均返回 `404`。单次部署可能有自己的配置，无法据此确定各旧链接能否派发。Guardian 初始化后数据库拒绝已验证的遗留预约路径，仍需核对旧预览的入口和凭证。 |
| High | `202611110001` 历史文件存在版本号冲突，历史试验 SQL 含删除动作及测试账单豁免。运行时清单明确排除这三份历史 SQL，清洁数据库测试按清单应用。 |
| High | 本地 HTTPS 反代会让 Next.js 使用内部请求地址，合法管理员请求此前返回 `403`。已支持固定公开 HTTPS 来源，且扫码签发使用通过验证的公开来源。 |
| High | Guardian 的双屏 HTTP 回退仍使用公开 Broadcast。已把参与回退的发送端和展示端切到一套新私有频道。数据库策略允许有效配对对应的频道读取通知，并禁止浏览器角色发布。托管 Realtime 网关待隔离环境验收。 |
| High | `source-map-js` 与 TensorFlow 间接依赖 `node-fetch` 出现高危依赖告警。已分别更新至 `1.2.4`、`2.7.0`。生产依赖审计由 8 项降到 0 项。TensorFlow 主版本和 Teachable Machine 模型沿用。[source-map-js 公告](https://github.com/advisories/GHSA-68fv-2mgg-jv7q) · [node-fetch 公告](https://github.com/advisories/GHSA-r683-j2x4-v87g) |
| High | 同步 Qwen 超时的终态和真实账单仍可能未知。保留原记录及预算，需操作员拿到外部终态证据后审核。实际生产预算及对账规则仍需批准。 |
| High | 修改预算此前依赖直接更新数据库行，缺少运行版本校验，原审计写入失败也不会撤销修改。现已增加带批准单号的操作员函数，预算与审计同时生效。 |
| Medium | Dashboard 有 5,000 行的逐来源防护限制，超过时显示错误。三天的写入量和查询时间仍需在目标环境测量。 |
| Medium | 管理员解锁只保留一条会话。手机或电脑上再次解锁会替换上一条验证，适用于单管理员值守，远程设备切换需验收。 |
| Medium | WebSocket 重连清理、HTTP 回退、相机清理和长时间资源占用有本地回归，展场网络和 PWA 长时间运行仍需实测。 |
| Medium | 旧版本回滚会失去新版恢复操作。应维持数据库防护，优先回退到已通过相同迁移验证的 Guardian 应用版本。 |
| Low | ESLint 有三条现有 `<img>` 图片规则警告，位于生成动画。 |

## 4. 已解决项目与安全验证

- `202611250007_exhibition_runtime_recovery.sql` 在 P1 使用的事务锁下隔离跨轮发布、核对旧任务终态、执行精确版本的体验重置，并为恢复运行增加状态版本条件。旧的两参数运行 RPC 可以暂停和急停，恢复运行由新版 RPC 处理。
- 新增的复核入口仅供数据库操作员，在暂停或停止状态下接受精确匹配的 Generation ID、Attempt ID 和任务时间戳。需要独立、可追查的终态证据。未知账单与预留继续保留，旧任务无法将结果发布到新体验。
- 后台依赖 Supabase 已登录 Owner 及第二层管理员验证，scrypt 哈希仅保存在服务端，管理员 Cookie 生产环境为 Secure、HttpOnly 和 SameSite Strict，有效 15 分钟。验证有持久化尝试上限。变更 API 检查同源，权限过期与直接未授权请求在本地受到拒绝。
- 后台数据、预览图与管理员会话读取会拒绝浏览器标记的跨站和同站异源请求。Windows Playwright WebKit 的本地跨站导航传入了管理员 Cookie，服务端仍返回 `403`，没有返回记录。Chromium 的相同请求未带管理员 Cookie，也返回 `403`。这两组结果来自本机浏览器，实际 iPhone Safari 仍待验证。
- 体验重置与审计写入共享事务。调用者无法重置后来的一轮。运行状态版本携带 PostgreSQL 完整时间精度。迟到的恢复提交返回冲突，暂停请求也无法削弱已经生效的急停。
- 数据库角色测试覆盖匿名与错误 Owner 无法读取私有作品、无权调用受限 RPC、正当 Owner 访问正确作品，以及重置内部审计写入失败时整笔回滚。真实 Supabase 网关和目标项目的最终权限验收仍待执行。
- `202611250008_exhibition_display_broadcast.sql` 为 Guardian 回退添加限定频道的接收和发送策略。私有 WebSocket 主路径和展示状态轮询继续工作。配对换码后，新消息发送到新频道，避免依赖 Realtime 对既有订阅立即重新计算权限。 [Supabase Realtime 授权](https://supabase.com/docs/guides/realtime/authorization) · [Supabase Broadcast](https://supabase.com/docs/guides/realtime/broadcast)
- 预算使用 UTC 日界和部署批准的展期。研究报表按 JST 归日，账本标注估算、已确认、未知。未知成本仍占用预算。`202611250009_exhibition_budget_operator.sql` 新增数据库操作员函数，要求生成已暂停或停止、提供当前版本及批准单号。写入和审计共享事务，成功会使旧恢复确认失效。后台仍提供只读限额，人工终态确认沿用数据库操作员权限。 [预算操作步骤](./EXHIBITION_OPERATIONS_RUNBOOK.md#修改已批准的预算)

## 5. 性能与自动化验证

本地浏览器性能样本使用同机 Chromium、120 ms 模拟中转和共享单调时钟。`requestAnimationFrame` 观察位移首次应用。生产构建的私有 WebSocket 模拟路径输入到展示帧 P50 为 155.8 ms、P95 为 222.1 ms，HTTP 回退模拟路径分别为 156.7 ms 和 241.5 ms。两条路径各有 6 个有效样本，未计算 P99。HTTP 回退的展示帧间隔 P50 为 16.7 ms、P95 为 23.8 ms，采样时展示端 JS 堆为 7.6 MiB。这些本地数据用于复现链路，实际网络、硬件表现与延迟变化仍待单独测量。

Camo 浏览器测试使用模拟相机帧，验证三槽识别能传输且手动修改优先。Qwen、实际 iPad–Windows 延迟、CPU、真实设备识别耗时、重连时间及三天错误率仍无新的真实样本。旧生成时长只能用于安排后续验收，需以同模型、同素材、同计时终点复测。 [历史生图性能审计](../performance/GENERATION_DEEP_OPTIMIZATION_AUDIT_V3.md)

| 验证 | 范围 |
| --- | --- |
| Node 离线测试、ESLint、TypeScript、Webpack 生产构建 | 410 通过、0 失败、1 跳过。对照 Phase 0 的 393 通过、0 失败、1 跳过。ESLint 为 0 错误、3 项既有警告。TypeScript 和生产构建通过。 |
| PostgreSQL 16.16 原生两连接 | 双 ID 预约、同 ID 幂等、原子账本、预算、急停和恢复竞争通过。新增预算编辑验证覆盖操作员限权、先暂停、陈旧操作、审计失败回滚和保留未知费用占位。 |
| 隔离 PGlite PostgreSQL | 23 项运行时 SQL 顺序、基本 Storage 与历史 RLS、私有回退频道的配对有效期与只读权限、P3 事件去重、P2 安全恢复和测试库归档恢复通过。Realtime 服务网关仍待测试。 |
| Playwright | 已有 25 项通过记录。私有回退变更后重跑 6 项生产构建双屏和拖动用例，全部通过。预算变更后 5 项后台回归通过，其中验证只读预算导航及权限说明。开发构建全流程有一次旧缩略图额外下载，生产构建对应缓存断言通过。使用本地实际 UI 与模拟 API。 |
| 本地 TLS 反代，WebKit 和 Chromium | 生产编译的 Next.js 和隔离 PostgreSQL 通过真实管理员解锁、Cookie 标记、持久化限速、七个页面、跨站 `403` 和超时失效。身份签发和数据库 REST 由本机测试服务提供。无需连接真实 Supabase 或 Qwen。 |

最新本地生产构建压测持续 122 秒，共模拟 52 轮。每轮各一次生成提交和原图读取。五次模拟 QR 发码失败均成功重试，未产生额外生成请求。Library 列表与图片各读取一次，三端无浏览器异常，四次采样均无残留 API 请求。控制端 JS 堆从 10.5 MiB 到 13.3 MiB，四次采样所见的浏览器进程合计工作集最高约 1,347 MiB。短期采样无法证明长时间内存稳定。此前开发服务器同一脚本观察到每轮两次原图请求并触发断言，生产构建两次独立压测均为每轮一次。

## 6. 实机与手机远程验证

| 场景 | 当前结果 | 现场验收标准 |
| --- | --- | --- |
| iPad Safari / PWA 和 Windows Display | NOT TESTED | 正常配对、一次触发、双端同图同材料、原图可扫码下载。刷新、双端断线重连与下一位观众互不影响。 |
| Camo 及实体材料 | NOT TESTED | 三槽逐一验证，记录材料识别时间、手动更正、断开重插恢复，观察持续运行时相机占用。 |
| 实际数据通道及 Wi-Fi | NOT TESTED | 快速往返拖动、切换空间、断网、WebSocket 重连和 HTTP 回退。至少三组各 30 次操作，独立记录 P50/P95/P99 和失败次数。 |
| 手机通过独立网络访问 HTTPS | 演练通过，正式候选待验收 | 用户确认临时公网手机演练通过，演练凭证和入口已撤销。使用正式候选域名、独立 Owner 和蜂窝网复验七页、读写权限、会话过期、断线恢复及急停。 |
| Qwen 费用、超时与正式账单 | BLOCKED | 按批准的预算、密钥和次数测试。用 Generation ID 和 Attempt ID 关联 Provider 记录，分开记录预览和真实账单时间。 |
| Supabase 服务网关和备份 | BLOCKED | 验证目标账号下 RLS、私有存储签名、Realtime 的权限和跨版本行为。还原目标环境的测试备份并校验已保存作品。 |

### Release Blocker Register

| 阻塞项 | 已有证据 | 放行所需 |
| --- | --- | --- |
| AP-01 目标 Supabase | 用户指定 Demo 无需数据库备份，九项增量迁移已原子提交。旧空间和保存版本数量保持一致，新表 RLS 与访问权限通过。Guarded 预算更新和审计在回滚事务中通过。 | 配置实际 Guardian 窗口，验收托管 Auth、Private Storage、Realtime、Windows 同步与重启持久化。 |
| AP-02 固定公网来源 | 已发布连接现有 Spaceee Supabase 的 Vercel Hobby Preview。未认证数据与图片访问被拒绝，运行态写入口关闭。 | 以现有 Owner 登录并解锁，复验实际手机、会话到期及 Windows 离线历史。云端急停须另有 Windows 执行与失联证据。 |
| AP-03 告警投递 | Healthchecks 专用 Check 已创建，周期 1 分钟、宽限 3 分钟、仅 POST、持续暂停。 | 确认通知邮箱并连接 watcher，保存真实故障、漏心跳、恢复和维护静默证据。 |
| AP-04 现场放行 | 建库、权限、故障和应用回归有隔离证据。 | 实体 Marker、Camo、实际付费链路、场地网络与 72 小时连续运行仍待验收。付费生成继续暂停。 |

## 7. 数据库迁移、停机与回滚

1. 在获准的隔离 HTTPS 环境配置独立 Supabase、测试 Owner UUID、服务端角色密钥、管理员 scrypt 哈希和获准的预览域名。设置 `SPACEEE_EXHIBITION_GENERATION_PAUSED=1`，先以无供应商密钥验证。避免从已有带 Qwen 变量的 Vercel Preview 继承凭证。如果 TLS 反代传给 Next.js 的 URL 使用内部地址，配置服务器的 `SPACEEE_EXHIBITION_PUBLIC_ORIGIN` 为精确公开 HTTPS 来源，保留公开 `Host`。生产凭证留在原环境。 [Next.js 反向代理文档](https://nextjs.org/docs/app/guides/self-hosting#reverse-proxy)
2. 对照 [运行时迁移清单](../../supabase/exhibition-release-manifest.json) 和目标库迁移账本。审阅已有 schema、RPC grants、Storage Policy 与 Realtime 的 RLS。先做可恢复快照和私有 Storage 资产清单。在目标环境应用此前缺失且已批准的 SQL。对版本号冲突使用逐文件核对路径，保留原应用记录和历史 SQL。
3. 核实旧部署、旧密钥、旧入口和旧运行任务已盘点。确保老请求已排空或取得明确终态。数据库操作员显式执行 `provision_exhibition_guardian`，由负责人确认展期、UTC 日额度、总额度和单次占位，初始运行态为 `stopped`。
4. 正式验证时使用 `SPACEEE_EXHIBITION_GUARDIAN=1` 与 `SPACEEE_ADMIN_DASHBOARD_ENABLED=1`。数据表验证完成后才启用 `SPACEEE_EXHIBITION_DASHBOARD_EVENTS=1`、`SPACEEE_EXHIBITION_HEALTH_TRACKING=1`。授权目标 iPad 与 Windows。解除环境级暂停及有凭证的付费试跑各需明确授权。
5. 回退频道部署时先应用迁移，再让两台设备打开同一个新版本并重新配对。在专用隔离项目验证 Realtime 禁用公开频道后的私有订阅、HTTP 请求超时、强制主 WebSocket 断开后的拖动和旧配对失效。检查 `exhibition_realtime` 没有加入公开 API schema 列表。 [Realtime 项目设置](https://supabase.com/docs/guides/realtime/settings#allow-public-access-to-channels)
6. 应用回滚先急停和保留日志，保持账本和数据库防护。首选包含私有回退的已验证 Guardian 版本。旧界面能够急停，恢复需要新版控制接口。回滚后再次核对生成守卫、额度和频道权限。数据库结构如需回退，单独审查前向修复。保留新体验、派发记录和作品。全库恢复仅用于已批准的灾难恢复并在隔离环境先演练。

## 8. E-D01 至 E-D16 状态

| 决策 | 当前验证与剩余验收 |
| --- | --- |
| E-D01 纵深保护 | 本地 SQL 和 API 通过。目标部署与旧入口清点待验收。 |
| E-D02 设备认证 | 一次性配对、撤销、过期和刷新回归通过。真实设备跨展期未验证。 |
| E-D03 Guardian | 有序快照、体验边界、状态和派发并发测试通过。目标库启用待授权。 |
| E-D04 输入安全 | 六空间、15 材料、三互异槽位和 V3 离线契约通过。 |
| E-D05 输出安全 | 预览范围、迟到发布和扫码权限本地通过。目标来源、真实图片与删除策略待验收。 |
| E-D06 密钥管理 | 本地仅服务器读取，浏览器无服务端凭证。部署专用权限和旧凭证清点待验收。 |
| E-D07 费用保护 | 双额度、原子账本、未知占位、测试豁免隔离与操作员预算修改通过。生产预算、价目与账单待核对。 |
| E-D08 研究采集 | 匿名体验、槽变动和 QR 去重在数据库通过。现场告知与留存安排待负责人验收。 |
| E-D09 可观测性 | Dashboard 读取账本、设备心跳、事件和 trace。外部真实数据与现场离线待验收。 |
| E-D10 控制中心 | 七页已接真实数据契约和认证。用户已通过临时公网真机演练，正式候选域名待验收。 |
| E-D11 应急控制 | 暂停、恢复、急停、撤销和复位有服务端确认。操作员预算与终态复核按权限执行。 |
| E-D12 自恢复 | 已知终态释放、原 ID 恢复和旧任务发布隔离通过。供应商持续 UNKNOWN 需要外部证据。 |
| E-D13 设备可靠性 | 有模拟双屏、相机与网络回退覆盖。实际 iPad、Windows、Camo 和 Wi-Fi 连续运行待验收。 |
| E-D14 研究分析 | 分布、组合、漏斗、JST 日期与四类 CSV 已覆盖本地读路径。真实展期量待验证。 |
| E-D15 风险测试 | 真实 PostgreSQL 并发、失权、测试账本和迟到结果回归通过。外部/实机验收待做。 |
| E-D16 发布门槛 | 本地候选版本和测试库恢复已验证。需隔离部署、真实终端与 P5 soak 才能放行。 |

## 9. P5 Soak 与放行

1. 在批准的隔离环境完成迁移核对和真实手机、iPad、Windows、Camo 验收。记录硬件、系统版本、网络、测试时间和相同匿名追踪 ID。
2. 先跑无付费的 24 小时重复体验与断网恢复。完成批准的真实生成和账单对账后，再按展期跑到 72 小时；记录峰值和终值内存、CPU、重连、识别、费用、故障和完成率。
3. 用同一版本完成停机、未知任务处理、工作设备代换及数据库恢复演练。评估未完成展场项并由负责人签字放行。

当前 release gate 为 **NO-GO**。原因是目标数据库和外部部署未应用或验收候选版本，实机和三天运行数据仍缺失。相关配置、付费生成与生产变更需另行授权。
