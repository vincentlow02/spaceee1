# Spaceee 展览候选版验证

**2026-11-22 · Asia/Singapore**

**CONDITIONAL GO，限受控预览验证。** 两项本地 P0 回归已通过。生产放行仍需核对目标数据库与旧任务、展场网络下的双屏拖动，以及 iPad 和 iPhone 的真实设备体验。

## 环境与安全边界

验证基于本地 `codex/ipad-display-control` 工作树，Node 24.19.0、Next.js 16.4.5、`.next-hardening` 生产构建。Playwright 启动本机测试服务时开启生成暂停并拦截服务端对外 fetch。浏览器用例替换所有付费生成与远程测试数据。全局预约用真实本机 PostgreSQL 16.16 的独立连接和临时数据库测试。辅助 SQL 检查使用内存 PGlite。未部署，未迁移生产，未提交付费生成。

本地候选源文件 SHA-256 清单 `C:\Users\user\AppData\Local\Spaceee-Hardening-Candidate-20261122.json` 覆盖 422 个源码、资产、迁移和构建配置文件。清单 SHA-256 为 `8abefeec462c05276880bdf0d64851255cc8ebe179b93408d741fc7afa6ec1fc`。通过验证的 `.next-hardening/BUILD_ID` 文件 SHA-256 为 `d80ebd0c68dc0271d69ad74d3bf3542b1c0437159173baa855650e25980c64fc`。

## 已确认的结果

| 检查 | 证据 |
| --- | --- |
| 完整离线测试 | 修复前 373 通过、0 失败、1 跳过。修复后 383 通过、0 失败、1 跳过。跳过项需要显式提供浏览器仿真 URL。 |
| 静态检查 | TypeScript 通过。ESLint 无错误，只有 `GenerationAnimationPreview.jsx` 已有的 3 项 `<img>` 警告。 |
| 生产构建 | Turbopack 编译和生产构建通过。构建使用测试 Supabase 的公开配置。 |
| Chromium 浏览器 | 完整套件 35 通过、0 失败、1 跳过。压测作为独立任务运行，见下。 |
| 桌面 WebKit 浏览器 | 完整套件 34 通过、1 跳过，拖动基准的松手事件采样有一项失败。校正测试事件的采样位置并适配桌面 WebKit 没有系统级移动触控滚轮模拟的限制后，单独复测通过。覆盖 35 个用例。未用真机 iPadOS。 |
| 原子预约与角色 | 本地真实 PostgreSQL 通过不同 ID、不同 Owner 的独立连接并发、相同 ID 幂等、多阶段离开竞争、确认终态释放、晚到预览和履历阻挡、仅经核验的工作人员释放以及配额规则。 |
| 预览与会话 SQL | PGlite 通过预览单事务写入和释放、到期清理、会话绑定、不会创建永久 History、客户端角色拒绝、单会话和 revision 冲突。 |
| 恢复 | 浏览器验证匹配 404 后找回原 ID 的已保存图、迟到响应无法覆盖轮播、401/403/429 均可离开。有限 503、一直 503、无响应及离线恢复由自动化故障用例覆盖。 |
| QR 与手机原图 | 候选浏览器用例验证二维码重试、预览和二维码各自过期、手机页面失败后再次加载、分享取消后原图字节校验。电脑展示页没有下载控件。真实 iOS Photos 待验收。 |

## 拖动性能

同一 Windows 主机上的 Chromium 控制端和展示端，两种传输均人为增加 120 毫秒中继延迟。共六组连通手势加一组断线，按同机 `performance.timeOrigin + performance.now()` 关联。rAF 观察首次至少 1 px 的位移，毫秒值是浏览器合成代理指标。

| 传输 | 输入到展示第一帧 P50 / P95 | 展示接收到帧 P50 / P95 | 展示帧间隔 P95 | 乱序记录 |
| --- | ---: | ---: | ---: | ---: |
| 修复前模拟 HTTP | 166.9 / 232.7 ms | 见原审计记录 | 见原审计记录 | 见原审计记录 |
| 候选模拟 HTTP | 166.8 / 232.8 ms | 36.2 / 99.4 ms | 18.2 ms | 0 |
| 候选模拟私有 WebSocket | 166.7 / 233.8 ms | 38.2 / 99.2 ms | 19.7 ms | 0 |

模拟 WebSocket 在连通场景用了私有链路，在展示端不可接收时回退到 HTTP。模拟中继刻意相同，数据只能验证两条路径和回退。没有证据表明换传输能降低现场的 1–2 秒卡顿。真机诊断应记录同一手势从发送、接收、应用到物理画面的时间，区分回退和渲染，并跨多个 300 秒 Socket 窗口观察。发布审核需核对目标计划和区域的 WebSocket 能力，以及当前真实 Wi-Fi 的 Jitter、丢包和跨站延迟。

真机复测时，从同一个已批准的地址打开 `/control?panAudit=1` 和 `/display?panAudit=1`，同一房间各录慢拖、连续快反向和松手三组。用序号匹配两端的 `socket_sent`／`http_fallback`、`received`、`applied`，分别导出浏览器的 `window.spaceeePanAuditEvents`。用同一录像里的触摸和展示画面校准端到端时间。先在展场 Wi-Fi 测，再用稳定网络复测。若私有接收端连续在线时依旧卡顿，检查展示电脑 DevTools 的帧、主线程长任务与合成，记录已收未应用或已应用未清晰显示的区别。

同时检验预览优先。在纯模拟两秒快照回退的 Chromium 子用例里，从模拟结果释放到 iPad 可见用了 165–180 ms，电脑用了 945–1,964 ms。它表明落到轮询时，电脑可能接近多等一轮。这个测量只覆盖结果通知，不能当成拖动传输数据或真实 Qwen 出图时间。

## 重复访客与内存

使用同一生产构建，持续 **482 秒、138 个完整模拟访客**。交替选择茶室和寝室及两组材料，打开 Library，拖动，两屏查看结果，验证 QR 的 Generation ID，手机核验原图 SHA-256，复位到轮播。138 次明确生成动作对应 138 次拦截的生成 POST，扫码失败后重试没有额外生成。验证通过 138 次手机读取与 13 次人为 QR 失败恢复。417 个模拟移动包，作品 Library 列表和原始缩略图各请求一次，记录的未处理浏览器错误为 0。测试期间还执行了其他浏览器回归，Windows 指标可能受并发测试影响。

| 测量 | 第 1 轮 | 第 60 轮 | 第 138 轮 |
| --- | ---: | ---: | ---: |
| iPad 角色 JS 堆，GC 后 | 10.22 MiB | 13.07 MiB | 12.61 MiB |
| 电脑角色 JS 堆，GC 后 | 6.46 MiB | 7.46 MiB | 6.94 MiB |
| 手机角色 JS 堆，GC 后 | 4.03 MiB | 4.09 MiB | 4.05 MiB |
| 测试浏览器进程集 Windows Working Set | 796.8 MiB | 1,522.4 MiB | 1,536.9 MiB |
| 角色 DOM 节点数 | 197 / 170 / 122 | 197 / 170 / 122 | 197 / 170 / 122 |
| 角色事件监听数量 | 557 / 381 / 336 | 557 / 381 / 336 | 557 / 381 / 336 |
| 采样仍在途 API | 0 | 1 | 0 |

计时器、Blob URL 与普通 WebSocket 观察计数在轮播检查点没有累积。私有传输仍由覆盖心跳与回退的独立测试验证。后半段进程内存约 1.5 GiB，展览 iPad 的进程和图像解码内存仍需实测。长任务、帧间隔和渲染线程累计时间见 Playwright 附件。8 分钟样本不能证明 8 小时，更不能证明 72 小时稳定。

## 现场放行条件

| 优先级 | 条件 | 当前状态 |
| --- | --- | --- |
| P0 | 核对部署数据库迁移登记、角色、未结束的旧请求。上线窗口要暂停新生成，并限制仍可调用旧 API 的预览地址。 | 仅隔离数据库验证。本轮未访问目标项目。 |
| P1 | 在真机展场进行快拖、断网、恢复、后台与更新，记录私有 Socket 确认以及断线切换。 | 已测试模拟传输，实机根因待证实。 |
| P1 | 用 iPad Safari／PWA、展示电脑与 iPhone 做一次完整操作，包括扫码后在 Photos 找到原图、压测 Library 触发内存压力及日间设备配对到期恢复。 | 桌面 Chromium 和桌面 WebKit 使用 fixture。iPadOS、照片系统与 GPU 尚未验收。 |
| P1 | 8–12 小时长时间测试和三天展期运营演练。 | 有界本机测试见下文。 |
| P1 | 核对 Owner、管理员哈希、签名服务密钥、Qwen 余额、实际 quota 函数／UTC 窗口、Vercel 和 Supabase 配额。 | 本机验证权限和部分配额语义，未核对云配额或账户余额。 |

配对与扫码必须使用同一批准 HTTPS 来源。公开参数为 `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`。`SUPABASE_SERVICE_ROLE_KEY`、`QWEN_API_KEY`、`SPACEEE_ADMIN_PASSWORD_HASH` 与 `SPACEEE_EXHIBITION_OWNER_ID` 属于服务端配置。核对目标部署的 Preview-First 表和原子预约 RPC。共享 Supabase 的多个预览可影响同一个单例会话。历史规则表删除 SQL 位于 `docs/manual-migrations/202611150001_remove_material_application_rules.sql`，在 `supabase/migrations` 之外。发布前逐份核对迁移清单。详见 [加固实现](./EXHIBITION_HARDENING_IMPLEMENTATION.md) 和 [值班手册](./EXHIBITION_OPERATIONS_RUNBOOK.md)。

离线构建仅供复测。实际预览部署需要用其公开 Supabase 配置独立构建，检查 Vercel Node 运行时、区域和功能限额，以及 240 秒生成路由和 300 秒 Socket 的目标配置。部署前请独立验证 Supabase Realtime 私有 Broadcast、临时预览 RLS、终态权限和二维码同源访问。生产配置、服务可用性、Qwen 延迟与账单无法从 Windows 本机构建推出。

## 长时间复测命令

本机已有 fixture 生产构建时，可用下列命令运行 8 小时，模拟每轮至少 90 秒的真实操作间隙。结果 JSON 位于 Playwright 附件中。同步观察 iPad 实际内存与 `/display` 进程，记录运行中缓存及后台恢复行为。

```powershell
$env:SPACEEE_E2E_PRODUCTION='1'
$env:SPACEEE_SOAK_CYCLES='100'
$env:SPACEEE_SOAK_MINUTES='480'
$env:SPACEEE_SOAK_IDLE_MS='90000'
npm run test:browser -- tests/browser/exhibition-soak.spec.js --workers=1 --output=test-results/exhibition-soak-8h
```
