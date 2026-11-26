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
| E-D10 控制中心 | 七页使用真实数据 API 和管理员认证。手机跨网络访问待获批的隔离 HTTPS 验收。 |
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

## 下一阶段与回退

1. 在获批准的隔离 HTTPS 环境核对 [迁移清单](../../supabase/exhibition-release-manifest.json)，验证 Supabase 网关、私有 Realtime、Storage 和角色权限。先保持生成暂停，以专用 Owner 和测试数据验证。
2. 以已打印的 Marker、手机及 Camo 执行 [实体识别检查](../ARUCO_PHYSICAL_TEST.md)。用实际 iPad/Windows、现场网络及手机蜂窝网验证配对、断线、急停、复位、权限到期和二维码。
3. 负责人批准展期、UTC 日限额、总额、凭证及付费次数后才验证供应商终态和账单。核对派发记录与供应商订单，保留未知费用占位。
4. 在同一候选构建进行 72 小时预演。观察隔夜复位、配对到期、异常后的下一轮、内存、连接、预算、报表读取及故障恢复；记录每轮最多一次生成。操作步骤见 [值班手册](EXHIBITION_OPERATIONS_RUNBOOK.md)。
5. 需要回退时先暂停生成，保留原 Generation ID、账本和审计。应用可回到 `8150198` 或验证过具备相同 Guardian 契约的构建。保持数据库守卫和已写入数据，仅按批准的前向方案修订数据库。
