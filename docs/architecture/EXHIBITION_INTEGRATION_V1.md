# Spaceee Exhibition Integration V1

核对日期为 2026-11-26。分支为 `feature/exhibition-integration-v1`，独立 worktree 位于 `D:/spaceee-exhibition-integration-v1`。候选适合进入获授权的隔离预演。生产放行仍为 **NO-GO**。

## Git 审计

| 来源 | 审计结论 |
| --- | --- |
| `8150198`、`ec1568b`、`afaafc6` | 集成从 `8150198` 开始。ArUco 的 Detector、Worker、Marker PDF/SVG、材料映射及测试来自 `ec1568b`。此前的展览运行实现、报表、守卫及迁移由 `afaafc6` 捕获。 |
| `codex/ipad-display-control`、`feature/exhibition-experience`、`codex/next-security-1645` | 三个分支指向 `e5d5058`，其展览祖先为 `e338723` 与 `f8993be`。实时查询的远程展览分支也指向 `f8993be`。旧分支没有可供额外合并的新展览提交。 |
| `master`、`feature/shoji-feedback`、`phase1-contract-regression`、`origin/masters` | 前三者指向 `0b847a8`。后者指向 `c198dca`。均为较早的产品历史。 |
| 原工作树未提交内容 | 按路径比较了 218 项相关应用、组件、服务端、SQL、测试和架构文档改动，识别专用实现另沿 ArUco 历史追溯。现行 Safety、Recovery、Dashboard 和 SQL 已在基线。剩余差异是 ArUco 后续改动、旧识别及其测试，以及六份尚未纳入的架构文档。 |
| 三个 detached 验证 worktree | 均基于 `e5d5058`。与当前候选比较，分别覆盖 37、29、25 个相关改动路径，来自旧的预约、恢复、预览和展示验证。当前实现已涵盖这些功能，并包含后续 Guardian、预算及私有回退迁移。 |
| `D:/spaceee-next-security` 和历史本地拷贝 | 安全 worktree 的未提交配置与候选的 Next.js 16.4.5 对照。三个独立备份目录为 2026-11-17、20、21 留档。检查了 stash 和 Agent 检查点在展览路径上的提交历史。 |

本分支沿用现有提交的实现，补入原工作树的操作手册、加固说明和验收记录。历史文档可能提到当时的旧识别版本，当前入口和设备校准以 [ArUco 说明](../ARUCO_RECOGNITION_V1.md) 为准。

## 本次集成

- 展览识别继续由 ArUco 提供。相同的 ID、槽位校准、自动识别、手动选材和故障恢复走原有路径。
- Dashboard 沿用批准的七页布局、导航和信息架构。保存作品、生成任务、trace 或设备心跳单独读失败时，响应保留可用的安装状态，标出不可用的数据，并停用相关 CSV。管理员、Owner、运行状态、账本和审计权限仍由现有服务端路径强制检查。
- 在干净 worktree 使用独立依赖安装。在 package 清单和锁文件记录 TypeScript 所需的 Node 类型，避免构建时自动补包。

## 产品决策与状态

| 决策 | 候选实现与待验收 |
| --- | --- |
| E-D01 纵深保护 | 授权、Guardian、数据库事务和付费前的持久化派发记录已集成。目标配置和旧入口清点待做。 |
| E-D02 设备认证 | Owner、管理员、控制端和只读展示凭证各自鉴权。配对、撤销、到期与跨日重新配对待实体设备验收。 |
| E-D03 Guardian | 检查有序材料槽、活跃体验、设备、运行态和预算。目标库启用需批准。 |
| E-D04 输入安全 | 六空间、15 个材料、三个互异位置及原生成契约。ArUco 对未知、遮挡及冲突保留安全确认边界。 |
| E-D05 输出安全 | 预览、私有作品、二维码和迟到发布受体验与会话约束。真实存储和手机相册流程待验收。 |
| E-D06 密钥 | Owner、管理员哈希、服务端角色密钥与供应商凭证在目标环境独立配置。旧预览及旧凭证清点待批。 |
| E-D07 费用 | UTC 日额度和展期总额由数据库事务控制。未知账单保留占位，操作员限额修改带运行版本和审计。实际报价、预算批准与账单对账待做。 |
| E-D08 匿名记录 | 体验、槽位变化、QR 和去重事件已集成。现场告知与留存安排待确认。 |
| E-D09 可观测性 | Dashboard 读取账本、trace、设备心跳和事件。局部报表故障仍可监控活跃状态。外部数据量和网络待实测。 |
| E-D10 控制中心 | 七页使用真实数据 API 和管理员认证。用户已确认临时公网真机演练通过，固定公网来源与目标环境仍待验收。 |
| E-D11 应急控制 | 暂停、急停、恢复、撤销及按当前体验版本复位。旧确认无法取消新急停。 |
| E-D12 自恢复 | 观众可退出失败体验，已知终态可释放，迟到结果无法覆盖下一轮。供应商持续未知时，下一次付费派发仍保留守卫，操作员需取得独立终态证据。 |
| E-D13 设备可靠性 | 模拟双屏、相机和网络恢复已覆盖。实体 Marker、手机、Camo 和场地 Wi‑Fi 为 PENDING。 |
| E-D14 研究分析 | JST 统计和四类 CSV 已接入，成本展示区分估算、已确认及未知。真实三天数据量待测。 |
| E-D15 故障测试 | 隔离并发、原子回滚、无权限、供应商未知、过期、掉线及历史来源故障均有本地检查。 |
| E-D16 发布 | 保留 ArUco 基线及原始分支。生产前需完成目标服务、实体设备、预算、现场管理员和 72 小时持续运行验收。 |

## 测试证据

| 验证 | 本次结果 |
| --- | --- |
| 干净依赖安装、Node、ESLint、生产构建 | 独立 `npm ci` 安装成功，Next.js 生产编译和 TypeScript 通过，改动范围 ESLint 通过。Node 测试 407 通过，1 项既有条件跳过。 |
| 完整浏览器回归 | 生产构建 46 项通过，6 项仅开发环境提供的后台原型测试在生产套件跳过，并在开发构建全部通过。 |
| 短时连续访客演练 | 55 秒内完成 36 轮，36 次模拟生成、36 次手机原图读取。3 次注入的二维码失败均恢复。各采样点均无悬挂 API 请求，未记录浏览器异常。短时采样后的浏览器进程工作集约 1.69 GB，持续趋势留待 72 小时预演。 |
| ArUco 材料 | 检测器重新读出 130/130 个 PDF/SVG 标签。浏览器以模拟 Camo 验证位置交换、手动覆盖、冻帧、断线和去重，实体识别待测。 |
| PostgreSQL 16 | 原生双连接 Guardian 验证通过，覆盖并发预约、只允许一次派发、账本写失败时事务回滚、预览释放和旧结果隔离、预算与急停竞争。 |
| 隔离 PGlite | 23 项运行时迁移链、备份恢复、私有展示 Broadcast 策略、Storage 和历史 RLS、Controller 配对、管理员限速、预览和 trace 契约通过。 |
| 本地 HTTPS | Chromium、WebKit 手机尺寸视口通过 Owner 区分、管理员 scrypt 解锁、Cookie 属性、数据库限速、七页读取、旧恢复冲突及失效清理。注入历史查询 503 时，实况与守卫状态仍可读。跨站请求返回 403。身份、数据网关和数据库使用本机隔离 fixture。 |
| 依赖审计 | 生产依赖 0 项告警。开发依赖有 7 项中等级告警，来自 ESLint 的 minimatch 依赖链。升级该链属于开发工具维护，可独立验证。 |

可从当前 worktree 执行 `npm test -- --test-concurrency=4`、`node scripts/verify-aruco-sheets.mjs` 和 `npm audit --omit=dev` 复测对应项。数据库入口为 `scripts/verify-exhibition-guardian-postgres.mjs`（独立 loopback PostgreSQL 16）及 `scripts/verify-exhibition-dashboard-postgres.mjs`（PGlite）。费用与运行故障注入使用隔离数据和模拟供应商响应。

本地生产构建使用 loopback Supabase fixture 配置。浏览器回归使用 `SPACEEE_E2E_PRODUCTION=1`、`SPACEEE_DIST_DIR=.next`、`SPACEEE_ADMIN_DASHBOARD_ENABLED=1`、`SPACEEE_SOAK_CYCLES=36` 和 `--workers=1`。开发原型另以开发服务器执行。控制端、显示端与手机页面的 fixture 用于对照请求次数、结果归属和异常恢复。

报表来源仍各自有 5,000 行读取上限。超出时值班人员能看到截断提示，受影响的导出停用。预演需测查目标环境下的数据量与响应时间，再决定是否需要服务端聚合。

## 2026-11-27 远程监控与体验历史

- 体验到期时，Dashboard 按既有租约期限显示过期状态并计算时长。控制端稍后补写结束时间，历史详情、CSV 和统计仍使用同一截止时间。此变更仅在读取时计算，无需数据库迁移。
- 历史和漏斗的已选空间取自进入选材阶段后的体验记录。仅浏览轮播后退出的体验仍计入启动，空间字段留空。
- 使用 Guardian 完成一轮隔离体验后，备份并恢复数据库，再从恢复的记录读取现有报表。核对 Studio、三个有序材料、体验时长、生成状态、估算费用、QR 打开、保存触发和重复操作去重。另一条已保存作品通过现有私有 History 关联。
- 生成预览继续受原会话和有效期限制。已持久保存的作品可在历史中查看。QR 保存触发表示点击保存或分享，无法确认手机操作系统最终写入了相册。估算与确认费用保持原字段，未知费用保留未知状态。
- 通过临时公网 TLS，用手机尺寸 WebKit 验证已有 Dashboard 的管理员解锁、七页、历史和费用、私有样本图、设备状态、急停和锁定。未授权读取和跨站急停被拒绝。演练用独立 PGlite 和测试 Owner，生成路由不对公网开放。用户随后确认手机公网演练通过。 [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
- 最新 Node 回归为 409 通过、1 项条件跳过。生产浏览器回归为 46 通过、6 项开发原型测试按生产配置跳过。短时演练完成 12 轮，注入的 QR 失败恢复。生产构建、TypeScript、改动范围 ESLint、隔离数据库备份恢复和管理员限速验证通过。

### 手机验收

1. 手机关闭 Wi‑Fi，使用蜂窝数据打开隔离 HTTPS 入口。测试账户通过 Owner 和管理员验证后，应能浏览七个既有页面。未登录、错误 Owner 或管理员到期时应看不到记录。
2. 在 Experience History 打开同一条匿名体验，核对空间、材料、时长、生成、费用、QR 和保存触发。打开测试账户的已保存图片，对照 Analytics、API Usage 与 CSV；清除管理员登录后验证私有报表拒绝读取。
3. 在 System Health 核对心跳时间、状态和恢复事件。仅在明确隔离的测试库操作急停，确认运行态和审计记录更新。实地设备心跳和手机相册另行验收。

演练保持 `SPACEEE_EXHIBITION_GENERATION_PAUSED=1`，供应商密钥为空。按变量名核查现有 Vercel 预览，项目仍声明 Qwen 密钥，清单没有 Guardian 和生成暂停开关。临时演练使用本机隔离后端。长期远程监控仍需在独立目标环境验证真实 Supabase 登录、私有存储、实时连接和管理员生命周期。实体 Marker、Camo、场地与 72 小时连续运行均未验收。生产放行仍为 **NO-GO**。

## 2026-11-27 Deployment & Persistence V1

以 `86bc39b` 为基线。用户已确认原临时公网演练通过。原 Quick Tunnel、演练进程和凭证已撤销，旧地址验证已无法到达应用。正式候选使用专用凭证与固定 HTTPS 来源，付费生成继续暂停。

| 工作项 | 候选实现与证据 | 外部依赖 |
| --- | --- | --- |
| AP-01 Supabase | 复用 23 项运行时迁移。真实 PostgREST 验证发现全新项目关闭默认授权时，服务端角色读取保存作品会被拒绝。候选改用已验证 Owner 的现有 RLS 读取保存作品，运行与账本仍走原有服务端权限。无需新迁移。 [Supabase 默认授权说明](https://supabase.com/docs/guides/api/securing-your-api#default-privileges) | 专用项目标识、只读核查权限，以及创建测试身份、写入样本和应用已批准缺失迁移的授权。托管 Auth、Storage 和 Realtime 待验收。 |
| AP-02 固定公网入口 | 已在本机确认 cloudflared 可用。拟用展览主机的环回 Next.js 和 Cloudflare 命名隧道。只读复核已有 Vercel Preview，仍声明 Qwen 密钥，未列 Guardian 与暂停配置。 [Cloudflare 命名隧道](https://developers.cloudflare.com/tunnel/get-started/) | 已批准子域、Cloudflare 隧道和 DNS 配置权限、候选主机及部署授权。 |
| AP-03 Healthchecks.io | 单独进程每分钟访问受保护的公网健康端点。探测当前安装心跳、数据库、私有样本和未结派发。两次失败触发一个失败信号，失败投递重试，恢复后发成功信号。计划停机走 Check 暂停。 [Healthchecks Pinging API](https://healthchecks.io/docs/http_api/) | 专用免费 Check 的 UUID ping URL、获准收件人和通知演练窗口。托管投递待确认。 |
| AP-04 验收 | 本机使用隔离数据库、网络故障注入和生成暂停验证。真机公网旧演练与固定域名验收分别记录。 | 固定域名的蜂窝网络、真实通知、实体 Marker、Camo、场地网络及 72 小时运行。 |

| 实际测试 | 结果与范围 |
| --- | --- |
| 隔离 PostgreSQL 16 与 PostgREST 16.6 | 通过 23 项迁移及两个真实连接的 Guardian 回归。在关闭隐式授权的本地库，通过生产构建与 HTTPS 验证匿名体验、Studio、三个有序材料、时长、生成终态、估算账本及 QR／Save 去重。重启 Next.js 后记录和管理员会话一致。其他访客读不到该 Owner 的历史作品。Auth 签发和 Storage 请求使用本地夹具。图片字节 SHA-256 一致。 |
| 权限及故障注入 | 实际停止 PostgREST 后，健康端点报告数据库和恢复读取失败。服务恢复后健康和账本读回。未结派发触发异常，急停写库，过期管理员的读写被拒绝。付费生成入口返回 `EXHIBITION_PAUSED`。 |
| 告警链路 | 回环 HTTP 验证连续失败触发一次失败信号、私有内容过滤、接收方拒绝时重试、断线和恢复后发成功信号。Healthchecks.io 托管通知与计划内静默待实测。 |
| 自动化 | 最终候选的 Node 测试 412 项通过、1 项条件跳过。构建、TypeScript、改动范围 ESLint 通过。完整生产浏览器回归为 46 项通过、6 项开发原型测试按配置跳过。保存作品权限修复后，最终候选重跑 Dashboard 与纪念品浏览器测试 11 项，全部通过。 |

人工操作顺序、专用机密和故障演练见[值班手册](EXHIBITION_OPERATIONS_RUNBOOK.md#正式候选-https-与持久化)。放行缺项见 [Release Blocker Register](EXHIBITION_P4_RELEASE_CANDIDATE.md#release-blocker-register)。外部环境、生产数据库和生产部署均未变更。生产放行仍为 **NO-GO**。

## 2026-11-27 Cloud Infrastructure Activation

Vercel Hobby 专用项目已从提交 `6001e15` 部署一个独立 Preview。使用 Vercel 的 HTTPS 地址，项目无需域名或 Cloudflare。云端承载已批准的七页后台。Windows 运行设备、识别和既有 Guardian；两端等待独立 Supabase。云端运行态写入口关闭，远程急停尚无 Windows 执行证据。 [候选 Dashboard](https://spaceee-remote-preview-20261120-pp1gow4nh-vincentlows-projects.vercel.app/admin-dashboard)

| 阶段 | 已验证或具体阻塞项 |
| --- | --- |
| Supabase | 现有 `spaceee` 项目含 22 个 Auth 身份、36 个已保存空间、35 个已保存版本及 1 个仍需审核的旧任务。免费组织达到 2 个活跃项目上限，控制台禁止新建。Guardian 会影响同库旧入口，现有库只做了只读审计。未应用迁移或写入测试记录。 |
| Vercel | Preview 状态为 Ready。公网后台返回 200，七个导航项可见；数据源未配置时返回 503 并带 no-store，未认证私有图片返回 401。生成、控制端、展示端、会话、急停写入及未配置的健康端点均返回 404。旧 Preview 的 Supabase 和 Qwen 凭证由本次部署专用占位配置覆盖。 |
| Healthchecks.io | 已创建 `Spaceee Exhibition Candidate`，周期 1 分钟、宽限 3 分钟、仅接受 POST。控制台记录 New 到 Paused 的状态变化，启用了收到 ping 仍保持暂停的规则。收件人确认、watcher 接入及真实告警投递待验收。 |
| 本地回归 | Node 415 项通过、1 项条件跳过。构建与改动范围 ESLint 通过。云端路由测试验证急停不触发 RPC，归档图片必须经过管理员会话和 Owner RLS。 |

## 2026-11-27 复用现有 Spaceee Supabase

用户指定复用 `tjtiwumzsjeozqbzyzef`。通过原项目的本地机密配置，把 Supabase URL、公钥和服务端密钥注入独立 Vercel Preview，沿用已有 Preview 的 Owner 与管理员哈希配置。已发布构建为 `2cd23ee`，部署 ID 为 `dpl_Fic6cjUqQCSngy76CBvgKLDNjPVS`。 [已连接的候选 Dashboard](https://spaceee-remote-preview-20261120-izoes7adh-vincentlows-projects.vercel.app/admin-dashboard)

- 托管 Supabase 只读核实有 36 个已保存空间、35 个已保存作品版本、非匿名 Owner、私有图片桶和管理员尝试次数 RPC。该时点无有效展示配对或管理员会话，且按 Guardian 启用条件计算的未解除旧任务数为 0。迁移账本、Guardian、体验、专用 API 账本、监控事件和心跳表尚未存在。旧数据未发生写入或迁移。
- Vercel Preview 为 Ready，后台返回 200。未登录数据接口返回 401 `SIGN_IN`，管理员与私有图片返回 401，并禁止缓存。运行态写入、生成、会话和设备入口返回 404。检查后台首页和 18 个公开 JS 文件，确认客户端连接目标项目，未发现本次部署的服务端密钥。实际 Owner 登录、管理员解锁和已认证数据读取仍待验证。
- 完整 Runtime 启用会把共享体验重置为选择页、使旧展示配对失效，并阻断旧入口直接写入会话、预约和派发生成、发布预览及取消任务。迁移本身还会调整旧表的触发器及函数。按[切换与回退步骤](EXHIBITION_OPERATIONS_RUNBOOK.md#共享-supabase-切换)处理。候选后台已可进入登录流程，无需先切换 Runtime。

生产仍为 **NO-GO**。未推送或合并 Git，未创建生产部署，无新增支出。

## 2026-11-29 共享 Supabase 增量迁移

用户确认当前为 Demo 并明确要求直接迁移，不进行数据库备份。项目现有私有 Storage 在此前操作中备份了 35 个对象，逐一通过本地 SHA-256 读回校验；没有执行数据库备份或恢复演练。

通过 Supabase 下载的根证书验证 TLS 后连接现有项目。九份 `202611250001` 至 `202611250009` SQL 在同一数据库事务中提交。原数据库没有 Supabase CLI 迁移账本，此次直接执行不代表 CLI 历史已经同步，禁止盲目重复执行。提交前和提交后均为 36 个空间、35 个已保存版本。五张新表均启用 RLS，anon 与 authenticated 无体验表 SELECT，service_role 有 SELECT。

第一次事务试运行在第九份迁移遇到 `42501`，因 Supabase 的 postgres 角色无法在函数声明中设置未知自定义参数。事务已回滚。修订第九份迁移，在实际预算更新时使用事务局部 `set_config` 并恢复原值。九份 SQL 再次整体试运行成功并回滚，随后整体提交。第九份实际执行文件的 SHA-256 为 `f66a8d0393722be809b6c0d850158a3ede7d6ce54fef290621aaa2d4e1cfbf98`。

使用真实托管数据库在单一回滚事务中模拟 Guardian 配置，验证初始 stopped、每日 USD 30、总额 USD 50、单次预留 USD 0.99，以及预算变更仅产生一条带引用的审计事件。测试事务已回滚，实际 `exhibition_runtime` 仍无记录。Dashboard、管理员权限与历史记录相关 Node 测试 16 项通过。尚未切换 Windows Runtime、进行完整体验写入、实测 Healthchecks 通知或验证云端急停。

用户希望持续运行，不按三天临时窗口限制。已于 2026-11-29 将 Guardian 初始化为 running，开始时间 2026-11-29 09:00:19 UTC，结束时间 9999-12-31 UTC。每日上限 USD 30、总额 USD 50、每次预留 USD 0.99。时间上限是满足现有数据库与应用契约的长期配置，已保留预算上限。旧入口的直接状态、生成及预览写入受到 Guardian 限制，旧展示设备需要重新配对。此操作不代表 Windows Runtime 已启动或实际设备验收通过。

真实付费生成保持暂停。Production Release 保持 **NO-GO**。

## 下一阶段与回退

1. 在候选 Preview 验证现有 Owner 登录、管理员解锁及历史作品读取。排定共享库切换窗口，核对 [迁移清单](../../supabase/exhibition-release-manifest.json)，用标记测试数据复验托管网关、私有 Realtime、Storage 和 Windows 同步。保持生成暂停。
2. 以已打印的 Marker、手机及 Camo 执行 [实体识别检查](../ARUCO_PHYSICAL_TEST.md)。用实际 iPad/Windows、现场网络及手机蜂窝网验证配对、断线、急停、复位、权限到期和二维码。
3. 负责人批准展期、UTC 日限额、总额、凭证及付费次数后才验证供应商终态和账单。核对派发记录与供应商订单，保留未知费用占位。
4. 在同一候选构建进行 72 小时预演。观察隔夜复位、配对到期、异常后的下一轮、内存、连接、预算、报表读取及故障恢复；记录每轮最多一次生成。操作步骤见 [值班手册](EXHIBITION_OPERATIONS_RUNBOOK.md)。
5. 需要回退时先暂停生成，保留原 Generation ID、账本和审计。应用可回到 `8150198` 或验证过具备相同 Guardian 契约的构建。保持数据库守卫和已写入数据，仅按批准的前向方案修订数据库。
