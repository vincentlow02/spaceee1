# Spaceee 三天展览值班手册

**2026-11-22 · Asia/Singapore**

## 每日开场

1. 确认展览 iPad `/control` 和电脑 `/display` 指向同一个经批准的 HTTPS 发布。将 iPad 横置，接电，确认两台设备接入展场网络。短暂切到后台再回来，确认实时状态恢复。
2. 由 Owner 登录。进入「設定 → 接続管理」，解锁，生成一次性配对码，输入电脑展示页。配对码 5 分钟有效，展示凭证 24 小时有效。每个展览日开场重新检查，必要时发新码。重新发码会撤销旧展示凭证，无需清除现场生成任务。
3. 选择两个空间，快速往返拖动，确认展示端跟随，停止后最后位置一致。选择三种材料，确认电脑显示对应样品。用测试作品确认 iPhone 扫码，分享后在 Photos 找到原图。实际生成仅采用事前批准的次数。
4. 核对 Supabase 迁移与权限、Owner 额度和 Qwen 可用余额，确认托管平台配额覆盖当天时段。管理密码曾出现在沟通记录中，上线前替换，并验证旧凭证失效。只在部署机密配置中存储哈希。

## 观众流程

选择空间 → 选择三种材料 → 生成 → 双屏显示 → iPad 打开二维码 → 手机保存 → 「もう一度つくる」。点击后双屏返回六张卡片，选下一空间后显示其原始图片。

- 明确失败可重新选择。状态不明时可回首页，旧任务仍可能占用预约。应先查同一 Generation ID。切换 Wi-Fi、重新配对、刷新浏览器或关闭窗口都无法确认上游是否结束。
- 预览已失效时，可让当前观众观看已解码的图并开始下一轮。尚未到期但二维码失败时先重试同一二维码。手机已完整打开的图可使用其本地副本。凭证到期后的新扫码必须获取有效链接。

## 故障处置

| 现象 | 值班操作 | 恢复条件 |
| --- | --- | --- |
| 电脑停住或显示「接続を確認しています…」 | 确认同一 Wi-Fi 与 HTTPS 来源。等待重连并核对最后位置，必要时刷新电脑 `/display`。只有出现配对输入时才让管理员发新码。 | 两边空间、视角、三种材料一致。 |
| 控制端要求登入 | Owner 重新登录并核对同一会话。若在等待生成，先记录原 Generation ID。 | 能查询原任务，返回轮播时没有新生成 POST。 |
| 卡顿或低帧率 | 先记录当前场景、发生时间、建立连接和掉线次数，检查电脑是否输出 `received`、`applied` 和实际帧。暂停新一轮创作，在不丢任务的前提下刷新有压力的一侧。 | 重连后快拖与停止姿态吻合。排查 `socket_ready`、`receiver_ready`、`socket_closed`、`http_fallback`。 |
| 生成长期不明或预约占用 | 观众可回首页。工作人员核对原 Generation ID、服务端请求结果、provider 日志及当前数据库行。可确认上游与服务器都结束时，再按下节审核释放。 | 原 ID 终态，或者经授权完成审核释放且读回复核一致。 |
| 手机空白或 QR 失效 | iPad 核对作品仍有效，重新发同作品二维码。手机点重试后比对房间和材料。真实 Photos 是否有原图需在系统相册确认。 | 新凭证能正确打开。老凭证在有效期外无法发起新下载。 |
| iPad 内存压力或 Safari/PWA 被关闭 | 先用后台状态确认正在生成的 ID。保留浏览器存储，从相同源重新打开 `/control`。等待恢复完成后再开始新体验。 | 作品或错误页可恢复，Library 重新加载后能再次秒开已浏览页。 |

## 人工审核释放

Guardian 启用后，先从后台暂停生成。需要结束当前访客时，用后台的复位操作保留历史并使旧体验失去发布权限。在有相应权限的 PostgreSQL 会话核对待审核的派发。使用原 ID 和数据库返回的完整时间戳，SQL 输出仅供工作人员使用。

```sql
select j.owner_id, j.experience_id, j.generation_id, j.updated_at,
       a.attempt_id, a.status, a.provider_request_id, a.reserved_cost_micros
from public.generation_jobs j
join public.exhibition_api_attempts a using (generation_id)
join public.exhibition_experiences e on e.experience_id = j.experience_id
where e.status <> 'active' and a.status in ('dispatched', 'unknown')
  and j.exhibition_release->>'reason' is distinct from 'provider_terminal_reviewed'
order by a.dispatched_at;
```

取得独立的供应商终态证据后，持有数据库操作权限的工作人员可以执行下列操作。证据引用使用内部工单编号，限 ASCII 字母、数字、下划线或连字符，长度为 8–128。返回 `false` 时重新核对。浏览器超时、观众离开及本地任务失败都不足以证明上游结束。审核保留原有费用占位，恢复前还要核对额度。

```sql
select public.review_guarded_exhibition_dispatch(
  '<owner-id>'::uuid,
  '<generation-id>'::uuid,
  '<attempt-id>'::uuid,
  '<database-updated-at>'::timestamptz,
  '<verified-case-id>'
);
```

尚未启用 Guardian 的遗留任务按[原预约恢复流程](../EXHIBITION_GENERATION_RECOVERY.md)处理。

## 修改已批准的预算

由展览负责人确认日限额、展期总额及批准单号，再由数据库操作员在后台暂停或急停以后执行。两个金额均使用整数微美元，每 1 美元等于 1,000,000 微美元。日限额按 UTC 归日。保留当前单次占位、展期、已记账费用和仍未知费用。

```sql
select owner_id, mode, updated_at,
       daily_limit_micros, exhibition_limit_micros, attempt_cost_micros
from public.exhibition_runtime
where id;

select public.update_guarded_exhibition_budget(
  '<owner-id>'::uuid,
  '<database-updated-at>'::timestamptz,
  '<approved-daily-limit-in-micros>'::bigint,
  '<approved-exhibition-limit-in-micros>'::bigint,
  '<approval-reference>'
);
```

`updated` 表示额度和审计同时提交。`stale` 表示需要重新读取当前状态并核对原批准，`pause_required` 表示生成仍在运行。`invalid`、`unconfigured` 和 `unchanged` 都保留原值。复核后台已显示新额度，再独立确认是否恢复生成。降额可以让剩余额度归零，已预留费用仍保留在账本。

## 暂停、回退与监控

需要阻止新付费请求时，在获批准的展览环境设置 `SPACEEE_EXHIBITION_GENERATION_PAUSED=1`。环境变量变更需由有权限人员发布并验证，新开关不能停止已经接受的请求。旧的发布链接也要限制付费入口。保留已有状态、配对和 QR 或提供静态展示。恢复生成前核对部署与数据库迁移版本一致，留档预约操作并完成双屏测试。详见 [版本回退方案](./EXHIBITION_HARDENING_IMPLEMENTATION.md#上线与回退)。

每天记录成功数、已确认失败、未知任务、二维码失败、重连次数、现场延迟和设备重启。单机环节记录真实等待时间。横跨设备时用同一录像源或同步时钟，避免直接相减设备时间戳。只保留必要的 Generation ID 和错误分类，日志中避免材料完整载荷、临时原图链接、二维码和权限数据。

## 正式候选 HTTPS 与持久化

1. 记录获批 Supabase 项目标识、候选域名、目标主机、版本及操作人。在 Supabase 只读核对迁移账本、Owner 隔离、Storage 私有策略与 Realtime 策略。用[运行时迁移清单](../../supabase/exhibition-release-manifest.json)逐项比对。先验证可恢复的备份及私有对象。缺失迁移和样本写入各按目标授权执行。相同版本号的历史试验 SQL 按清单排除。 [Supabase 迁移 CLI](https://supabase.com/docs/reference/cli/supabase-db-push)
2. 管理后台部署到现有 Spaceee 专用 Vercel 项目，使用 `--target preview` 和该部署自带的 HTTPS 地址。Vercel 设置 `SPACEEE_EXHIBITION_CLOUD_DASHBOARD=1`，保留私有或无缓存策略，限制为七页后台、管理员登录、健康和作品读取。Windows 单独启动本地 Runtime，省略云端角色开关。设备路由、识别和本地 Guardian 控制由 Windows 运行。用户已指定复用现有 Spaceee Supabase。 [Vercel Hobby 使用条件](https://vercel.com/docs/plans/hobby)
3. 构建时使用该项目的 `NEXT_PUBLIC_SUPABASE_URL` 和公开密钥。运行时复用获准的 Owner、服务端角色密钥与 scrypt 管理员哈希。设备授权和配对码在 Windows 使用。只在目标机密配置中放置密钥。保持 `SPACEEE_EXHIBITION_GENERATION_PAUSED=1`，检查候选部署覆盖旧 Qwen 配置且付费入口不可达。
4. 用专用测试身份完成一轮样本体验，记录同一体验及 Generation ID。重启应用后从手机读取相同记录、账本、QR／保存事件及已有私有样本图。用未登录和其他访客身份核对拒绝结果。用真实蜂窝网络验证管理员锁定、到期、断线重连和急停，再记录目标链接与证据。

## 共享 Supabase 切换

1. **先验收云端读路径。** 使用原 Owner 和既有 Preview 管理员密码解锁。管理员限流和解锁会话按 Owner 共用。同一 Owner 在候选解锁会替换该 Owner 当前的管理员会话，现场有活跃会话时等操作员结束后再试。版面能显示旧归档记录时，核对私有作品与匿名拒绝。缺失新版表时，完整体验、健康和费用仍待验收。
2. **维护窗口安装结构。** 盘点同库旧部署和旧入口，暂停并排空旧付费请求。备份数据库和私有图片并验证可恢复。逐项核对已手工应用的迁移、旧 RPC、授权及 Realtime RLS。只执行确认缺失且已批准的 SQL，重点复核 `202611250001` 至 `202611250009` 对共享会话、任务、预览和 Realtime 的影响。结构安装后保持 `exhibition_runtime` 为空，先验收旧版配对与写入兼容。
3. **经批准后启用运行时。** 复核待处理任务、Owner、展期和限额。执行 `provision_exhibition_guardian` 会创建初始 `stopped` 运行态，重置共享体验并撤销旧展示与配对凭证。旧版无法再直接写入会话、预约与派发生成、发布预览或取消任务。随后切换 Windows 和 iPad 到 Guardian 版本，重新授权和配对，在付费暂停状态下完成验证。
4. **回退。** 仅回退云端后台时，停止使用该 Preview 的 URL；此步骤与数据库切换独立。Guardian 启用后，保留守卫、账本和体验记录，回退到兼容 Guardian 的版本。旧二进制不能通过切换 URL 恢复被数据库拒绝的写入。

## Healthchecks.io 值班流程

- 在获批项目创建一个专用简单周期 Check，建议周期 60 秒、宽限 180 秒。只关联已批准的免费通知渠道，优先用邮件。启用手动恢复选项，以便维护时暂停继续保持有效。只将该 Check 的 UUID ping URL 放入 watcher 的 `SPACEEE_HEALTHCHECKS_PING_URL`，无需管理 API 密钥。 [Healthchecks 配置](https://healthchecks.io/docs/configuring_checks/) · [暂停与恢复](https://healthchecks.io/docs/api/#pause-monitoring-of-a-check)
- 用 CSPRNG 生成独立 32 字节 Base64URL 的 `SPACEEE_EXHIBITION_HEALTH_TOKEN`，设在应用和 watcher 两处。应用设置 `SPACEEE_EXHIBITION_HEALTH_IMAGE_PATH` 为专用测试 Owner 已保存的私有样本路径 `<owner>/<space>/<version>`，由值班人员保留此样本。启用 `SPACEEE_EXHIBITION_HEALTH_TRACKING=1` 并打开已授权的控制、展示和扫描页面。核对 `/api/exhibition/health` 未认证时拒绝读取。
- 用现有进程管理器单独运行一个 watcher。它每分钟访问 Vercel 候选 HTTPS 的健康端点，核对数据库、Windows 同步的设备心跳、私有样本是否存在、恢复状态和运行窗口。可从应用目录执行 `node --env-file=<受限环境文件> scripts/monitor-exhibition.mjs`。连续两次失败发送一次告警信号，发送失败下一周期重试，复原时恢复成功心跳。整台 watcher 主机或外网离线时，由 Healthchecks 检测心跳中断。Storage 心跳验证存取入口和私有桶标记，完整 RLS 和图片原字节仍按验收步骤核对。监控不会调用生成供应商。 [Healthchecks Pinging API](https://healthchecks.io/docs/http_api/)
- 计划维护前停 watcher 并停用其自启，再于 Healthchecks 暂停该 Check，确认状态为 Paused。恢复时先以管理员核对服务与设备，再手动恢复 Check 并启动 watcher，核对成功心跳。急停由 Guardian 独立处理，非计划急停应保留告警。
- 告警演练限在获批候选环境。依次注入数据库或 Storage 故障、应用停机和 watcher 断网／中断。记录首次失败、通知到达、重复失败期间收到的条数、修复后恢复通知及恢复耗时。对计划停机单独确认无通知。记录收件证据与 Dashboard 时间，省略密钥、访客数据和图片链接。

## 云端候选回退与人工验收

- 出现故障时先在 Windows 保持环境级生成暂停。需要急停时使用既有本地 Guardian，核对其持久化状态与 Windows 响应。Vercel 候选的运行态写接口关闭，不能以网页显示作为执行确认。
- 回退目标须通过相同的云端角色和权限验收，再让 watcher 指向该候选 URL。没有可用回退目标时暂停 Check 并保留 Windows 的本地使用。保持当前迁移、账本、Storage 和 Owner 隔离。若临时停止监控，按上节先停 watcher 再暂停 Check。
- [ ] 现有 Supabase 完成获批准的增量迁移、Owner、访客隔离和私有作品校验。用同一匿名体验和 Generation ID 核对重启、断网续存及重复请求。
- [ ] 固定 Vercel HTTPS 用真实手机展示同一记录与 Analytics。Windows 离线时历史仍可读，设备心跳超过 120 秒展示 Stale。恢复后核对心跳与同步。急停另行验证授权、持久化、Windows 确认和失联行为。
- [ ] Healthchecks 收件人已确认。记录真实连接故障、漏心跳、恢复、重复信号和计划暂停结果。
- [ ] 实体 ArUco、Camo、真实付费链路及 72 小时验收另有签核。
