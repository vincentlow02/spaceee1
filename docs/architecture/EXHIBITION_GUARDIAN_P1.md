# Spaceee P1 展览准入

## 三个独立的生命周期

| ID | 起点和终点 | 持久化 |
| --- | --- | --- |
| `session_id` | 工作人员配对安装。换显示凭证和正常刷新可保留同一会话。 | `exhibition_remote_session` |
| `experience_id` | iPad 首次选择空间卡片或进入空间时分配。下一轮、退出、明确失败、急停或过期各自终结，浏览后退出也有记录。通常只有访问过的房间和最终选材留在这一阶段的记录中。 | `exhibition_experiences`。部分唯一索引保证仅一条 active。 |
| `generation_id` | 现有客户端建立 UUID 后，先把生成阶段和同一组有序材料写入服务端。预约、现有恢复接口和最终预览都沿用此 ID。 | `generation_jobs` 关联体验和 Owner。 |
| `attempt_id` | 服务端为一次可能产生费用的派发分配 UUID。账本写入和派发标记同事务。随后记录提供方响应或保留不确定状态。 | `exhibition_api_attempts`，每个 Generation ID 仅一笔。 |

体验租期使用服务端时间。允许的状态写入延长 15 分钟，页面恢复和状态变更可收尾过期体验。旧体验的迟到结果无法发布。等候结果时返回首页可保留上一笔任务和费用，下一位仍可选择空间和材料。已经签发的 QR 继续按其单张作品和最初过期时间授权，展览 Preview-First 的 20 分钟资源生命周期也继续沿用。

## 付费请求

1. 展览部署使用服务端旗标 `SPACEEE_EXHIBITION_GUARDIAN=1`。同源检查、既有 Owner 验证与独立控制端凭证缺一则拒绝，客户端请求头不决定是否启用 Guardian。
2. 服务端沿用六个房间、15 种材料、三个互异槽的快照校验。V3 家具目标、参考图、输出尺寸和 Qwen 参数沿用。预约在 PostgreSQL 内对照当前配对、体验、阶段、Generation ID、空间及有序材料。旧 ID 和并发请求无法另起一笔。
3. 适配器准备完实际请求后、调用 Qwen 前，第二个 RPC 复核所有关键条件。在同一事务中检查运行状态和两个费用上限，持久化尝试并标记已授权派发。派发、暂停、急停、控制端撤销和体验关闭在同一个安装锁下排序。
4. 同步 Qwen 适配器只在收到已提交的准入 ID 后调用一次。若数据库可能提交但响应丢失，应用不会调用 Qwen，并尽力以该调用独有的 Attempt ID 标记未派发。若进程先崩溃，账本会保守保留该笔预算。接口超时和结果无法判断时继续保留原费用占位。
5. 完成后的记账使用相同 Attempt ID。只有在有效轮次中、当前 Generation ID 仍匹配、且尝试已记录完成，才通过原有预览 RPC 发布。运行模式为 Paused 时已派发且仍属于该轮的任务可以完成。Stopped 会关闭当前体验，保留派发记录并阻止迟到结果发布。

预算单位为 USD 百万分之一，日界线为 UTC。结算以配置的每次预留为保守准入依据。明确证明未派发可排除。有效单张图且 provider 报告单张用量时记录估价。失败、未知、缺少报告的结果保留风险金额。真实账单金额在取得凭证前保持空值，已有测试账户豁免不参与这一准入。数据库派发许可是急停的排序点，许可已经提交后可能仍在网络发送或生成。

## 授权和兼容性

- iPad 仍用现场 Owner 登录。在现有连接管理中，由通过管理员密码验证的人员授权这台控制端。控制 Cookie 五项要素包括 HttpOnly、Secure（部署）、SameSite Strict、七天有效期和数据库哈希。换机授权会替换旧控制凭证。游客使用已经授权的平板。
- Windows 沿用一次性配对码与 24 小时配对凭证。Controller、Display 和管理员凭证分别验证。管理 API 支持撤销两类设备。既有连接每 10 秒复核授权，HTTP 和付费准入实时复核。Guardian 使用不同的 Broadcast 和私有 Socket 频道命名空间，普通拖动不查询费用账本。
- 这五份迁移安装后保持 dormant，正式启用要求经批准的数据库操作员配置展示窗口、明确的两个额度和每次预留金额。启用时数据库写入围栏阻止共享数据库的旧预约、派发、放弃、状态更新、配对和新预览写入。启用还会使旧展示凭证失效。普通 Library 读取、已有作品和非展览环境的普通生成流程保留。共享同一已启用数据库的普通付费历史入口必须受同一展览限制。
- 任何早于预约保护、可以直达 Qwen 的旧发布都不受数据库保护。正式启用前要停用旧入口、核对并排空正在跑的旧请求，确认生产密钥仅可由批准部署使用。历史迁移有重复的 202611110001 前缀及曾手工应用的版本。应核对目标迁移登记和现有对象，单独审查以下五个新版本。旧预览环境不在本次变更内。

## 变更与检查

| 阶段 | 迁移 | 主要代码 |
| --- | --- | --- |
| A 体验 | `202611250001_exhibition_experience.sql` | `app/api/exhibition/session/route.js`，`components/exhibition/RemoteControl.jsx` |
| B 授权 | `202611250002_exhibition_controller.sql` | `lib/supabase/exhibitionGuardian.js`，`lib/supabase/exhibitionSession.js`，`app/api/exhibition/admin/route.js`，`pair`、`pan`、`socket`，`ConnectionAdmin.jsx` |
| C Guardian | `202611250003_exhibition_guardian.sql` | `app/api/generate-space/route.js`，`SpaceeHome.jsx`，`useSpaceGeneration.js`，展示、预览、二维码与状态读取 |
| D 费用准入 | `202611250004_exhibition_api_admission.sql` | `directMaterialGenerationExecution.js`，`directMaterialGenerationPipeline.js`，`lib/qwenImageCore.js`，`lib/supabase/exhibitionPreviews.js` |
| E 安装状态 | `202611250005_exhibition_runtime.sql` | 管理 API `PATCH` 的 `running`、`paused`、`stopped` 动作，以及受控取消入口 |

具体读取入口还包括 `app/api/exhibition/display/route.js`、`image/route.js`、`preview/route.js`、`mobile-download/route.js` 及 `app/api/generation-jobs/status/route.js`。唯一的取消实现变更在 `app/api/generation-jobs/abandon/route.js`。新增针对性覆盖位于 `app/api/generate-space/route.test.mjs`、`app/api/exhibition/admin/route.test.mjs`、`app/api/exhibition/mobile-download/route.test.mjs`、`lib/qwenImageCore.test.mjs` 与 `tests/browser/exhibition-preview-first.spec.js`。既有 `app/api/generation-jobs/abandon/route.test.mjs` 更新了隔离依赖桩。

隔离 PostgreSQL 验证器为 `scripts/verify-exhibition-guardian-postgres.mjs`。它验证本机独立连接、未启用时兼容旧版、启用后围栏、历史保留、状态转换、一次性配对、凭证轮换、旧轮次拒绝、并发准入、双额度、关键写入回滚、急停和过期。需要真实 PostgreSQL、`pg` 客户端，并使用专用的 `spaceee-p1-test` 环回测试集群。单元和浏览器测试的 provider 和远端数据使用 fixture。

最终本地结果为 396 个离线测试通过、0 失败、1 跳过。Phase 0 的基线为 393 通过、0 失败、1 跳过。33 项 Playwright 回归全部通过，包括 Guardian 模式下两轮生成、中间刷新、上一轮残留草稿、双屏预览和手机 QR。隔离 PostgreSQL 16.16 验证器通过。ESLint 无错误，有三项原有图片警告。TypeScript 与 Webpack 生产构建通过，构建保留原有 TensorFlow.js 间接依赖警告。当前验证没有访问生产 Supabase、部署或触发真实生成。

## E-D01 至 E-D16 当前状态

| 决策 | 状态 | 验证范围和剩余工作 |
| --- | --- | --- |
| E-D01 纵深保护 | PARTIALLY IMPLEMENTED | 本地 API 与 PostgreSQL 验证过授权、确定性控制和付费事务，目标部署配置与运维验证待完成。 |
| E-D02 设备认证 | PARTIALLY IMPLEMENTED | SQL 验证一次性配对、设备轮换和撤销，模拟浏览器覆盖刷新。目标 iPad、Windows 和跨展览日验证待进行。 |
| E-D03 Guardian | PARTIALLY IMPLEMENTED | 状态、轮次、入场和旧版本围栏已通过 SQL。已派发且未知的任务仍需终态证据或人工审核。 |
| E-D04 输入安全 | VERIFIED | 本地验证六空间、现有 15 材料规则、V3 固定编译、非法输入拒绝及服务端有序快照绑定。 |
| E-D05 输出安全 | PARTIALLY IMPLEMENTED | 预览隔离和迟到发布拒绝已验证，已有图像校验沿用。目标账号实际 safeguards 与代表性真图仍待核对。 |
| E-D06 密钥管理 | PARTIALLY IMPLEMENTED | 沿用平台服务端凭证。本地没有变更密钥。目标部署、专用签名密钥和旧入口撤销待核对。 |
| E-D07 费用保护 | PARTIALLY IMPLEMENTED | SQL 验证事务账本、日额度、展期额度、未知保留和测试豁免隔离。生产金额、实际单价及账单对账待定。 |
| E-D08 研究采集 | PARTIALLY IMPLEMENTED | 匿名体验与生成成本已持久化，交互、QR 与健康事件、作品留存及研究告知待后续。 |
| E-D09 可观测性 | PARTIALLY IMPLEMENTED | 账本关联三种运行 ID，已有日志及相机、双屏诊断继续使用。集中设备健康和事件视图待后续。 |
| E-D10 控制中心 | MISSING | 已有连接管理与受认证的运行状态 API，完整远程 Dashboard 留待 P2。 |
| E-D11 应急控制 | PARTIALLY IMPLEMENTED | SQL 和受认证 API 支持暂停、恢复、停止及设备撤销。管理员操作审计、安全审核释放入口和设备重初始化待后续。 |
| E-D12 自恢复 | PARTIALLY IMPLEMENTED | 体验可独立结束，未派发任务可随体验回收，已有同 ID 恢复。已派发任务的未知恢复与对账仍待 P2。 |
| E-D13 设备可靠性 | PARTIALLY IMPLEMENTED | 沿用已有相机、显示端回退和校准。现场长时间运行、Wi-Fi 与跨日设备验收待进行。 |
| E-D14 研究分析 | PARTIALLY IMPLEMENTED | 体验和尝试数据可关联，完整漏斗、事件口径、时序汇总与四类 CSV 尚未实现。 |
| E-D15 风险测试 | PARTIALLY IMPLEMENTED | 本地离线权限和故障注入及真 PostgreSQL 通过。目标环境和付费实机核验未执行。 |
| E-D16 发布门槛 | PARTIALLY IMPLEMENTED | 沿用候选测试及已有运行手册。展览发布冻结、实机、24–72 小时 soak 和备份恢复需独立验收。 |

## 上线边界与 P2

P1 保留同步模型接口。当前接口只有可能随响应返回的请求 ID，未找到能用该 ID 可靠查询同步超时任务终态的契约。官方也提供同一模型族的异步路径，返回可查询的 Task ID。现有 workspace 和 key 的权限、超时之前未取得任务 ID 的处理、可取消的阶段和最终费用仍需单独验证。本阶段未更换接口。 [DashScope 官方参考](https://www.alibabacloud.com/help/en/model-studio/qwen-image-generation-and-editing-api-reference)

P2 先给工作人员提供剩余任务、可信证据、审核释放和费用对账。自动回收限于确知未派发的预约。核对已派发任务的终态前保留预约与预算。同步接口无法取得充分证据时可继续提供空间和选材体验，付费入口保持暂停，直至人工复核或经批准采用可查询的任务接口。研究事件、CSV、完整远程仪表盘、撤销和急停操作审计，以及现场三天运行验收留待后续。

发布和回退均应在经批准的环境执行。回退时先通过受控管理入口暂停或停止，保留账本和围栏。不要依靠关闭代码旗标或拆除数据库保护来恢复旧版付费能力。
