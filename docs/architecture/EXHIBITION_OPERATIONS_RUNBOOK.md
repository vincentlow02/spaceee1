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
| 生成长期不明或预约占用 | 观众可回首页或 Reset。已软件结算为 `unknown` 且 `exhibition_release.reason=provider_unconfirmed` 的任务不再阻塞下一轮；未知费用仍占用预算。仅进程崩溃留下的 `dispatched`（尚未 finish）仍需按下节人工审核释放。 | 软件结算后可开始新 generation；崩溃残留经授权审核释放且读回复核一致。 |
| 手机空白或 QR 失效 | iPad 核对作品仍有效，重新发同作品二维码。手机点重试后比对房间和材料。真实 Photos 是否有原图需在系统相册确认。 | 新凭证能正确打开。老凭证在有效期外无法发起新下载。 |
| iPad 内存压力或 Safari/PWA 被关闭 | 先用后台状态确认正在生成的 ID。保留浏览器存储，从相同源重新打开 `/control`。等待恢复完成后再开始新体验。 | 作品或错误页可恢复，Library 重新加载后能再次秒开已浏览页。 |

## 人工审核释放

Guardian 启用后，先从后台暂停生成。需要结束当前访客时，用后台的复位操作保留历史并使旧体验失去发布权限。软件超时路径会把 attempt 结算为 `unknown` 并写入 `provider_unconfirmed`，一般**不需要**人工释放。人工审核仅用于进程崩溃等仍停留在 `dispatched`、且占用闸仍关闭的残留。

在有相应权限的 PostgreSQL 会话核对待审核的派发。使用原 ID 和数据库返回的完整时间戳，SQL 输出仅供工作人员使用。

```sql
select j.owner_id, j.experience_id, j.generation_id, j.updated_at,
       a.attempt_id, a.status, a.provider_request_id, a.reserved_cost_micros,
       j.exhibition_release->>'reason' as release_reason
from public.generation_jobs j
join public.exhibition_api_attempts a using (generation_id)
join public.exhibition_experiences e on e.experience_id = j.experience_id
where e.status <> 'active' and a.status in ('dispatched', 'unknown')
  and coalesce(j.exhibition_release->>'reason','') not in (
    'provider_terminal_reviewed', 'provider_unconfirmed', 'provider_late_rejected'
  )
order by a.dispatched_at;
```

取得独立的供应商终态证据后，持有数据库操作权限的工作人员可以执行下列操作。证据引用使用内部工单编号，限 ASCII 字母、数字、下划线或连字符，长度为 8–128。返回 `false` 时重新核对。浏览器超时本身不等于供应商取消。审核保留原有费用占位，恢复前还要核对额度。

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

## 展览开闭与预算窗口

展览开闭只使用后台 Start / Pause / Stop。`starts_at` / `ends_at` 是开通时写入的账本元数据，**不再**作为生成准入条件。展期总额（例如 20 USD）累计全部应计费 attempt（含 completed / dispatched / unknown），不因 Reset、启停或日期变化清零。日限额仍按 UTC 自然日另行截断，属于现有安全上限，不是“每日开放时段”。

## 修改已批准的预算

由展览负责人确认日限额、展期总额、单次预留及批准单号，再由数据库操作员在后台暂停或急停以后执行。金额均使用整数微美元，每 1 美元等于 1,000,000 微美元。日限额按 UTC 归日。保留全部历史 attempt 与既有 `reserved_cost_micros`；不得清零账本，也不得改写历史预留。

V1.1 目标（Owner 已确认方向）：展期总额 `20_000_000`、日限额 `20_000_000`、单次预留 `30_000`（约 $0.03）。依据：`scripts/generation-pricing.json` 中 `qwen-image-2.1-turbo` 单价 `16_000` micros/图，展览路径每次 `n=1`；生产账本中多笔 `estimated_cost_micros=16000` 与此一致。`$0.03` 约为单价 1.875 倍余量。应用层限额不等于供应商账户硬性封顶。

日限额与展期总额使用受保护函数（不改动 `attempt_cost_micros`）：

```sql
select owner_id, mode, updated_at,
       daily_limit_micros, exhibition_limit_micros, attempt_cost_micros
from public.exhibition_runtime
where id;

select public.update_guarded_exhibition_budget(
  '<owner-id>'::uuid,
  '<database-updated-at>'::timestamptz,
  20000000::bigint,
  20000000::bigint,
  '<approval-reference>'
);
```

`updated` 表示额度和审计同时提交。`stale` 表示需要重新读取当前状态并核对原批准，`pause_required` 表示生成仍在运行。`invalid`、`unconfigured` 和 `unchanged` 都保留原值。复核后台已显示新额度，再独立确认是否恢复生成。降额可以让剩余额度变紧，已预留费用仍保留在账本。

单次预留没有对应 RPC。仅在 `paused`/`stopped` 且 Owner 已书面批准后，由数据库操作员更新**当前** runtime 行（不触碰 attempt 表）：

```sql
begin;
with previous as (
  select owner_id, mode, attempt_cost_micros
  from public.exhibition_runtime
  where id
  for update
)
update public.exhibition_runtime r
set attempt_cost_micros = 30000,
    updated_at = clock_timestamp()
from previous
where r.id
  and previous.mode in ('paused','stopped')
  and previous.attempt_cost_micros is distinct from 30000
returning r.owner_id, r.mode, previous.attempt_cost_micros as previous_attempt_cost_micros,
          r.attempt_cost_micros, r.updated_at;

-- If the UPDATE returned a row, record audit with the previous value from that result.
-- Do not rewrite exhibition_api_attempts. Commit only after verifying the returning row.
commit;
```

先改日/总额，再改单次预留；两者均在暂停窗口内完成。历史四笔 attempt 仍按各自原 `reserved_cost_micros`（合计约 $3.96）计入展期总额。审计事件可在同一暂停窗口内由操作员按返回的 previous 值写入 `exhibition_dashboard_events`。

## 暂停、回退与监控

需要阻止新付费请求时，在获批准的展览环境设置 `SPACEEE_EXHIBITION_GENERATION_PAUSED=1`。环境变量变更需由有权限人员发布并验证，新开关不能停止已经接受的请求。旧的发布链接也要限制付费入口。保留已有状态、配对和 QR 或提供静态展示。恢复生成前核对部署与数据库迁移版本一致，留档预约操作并完成双屏测试。详见 [版本回退方案](./EXHIBITION_HARDENING_IMPLEMENTATION.md#上线与回退)。

每天记录成功数、已确认失败、未知任务、二维码失败、重连次数、现场延迟和设备重启。单机环节记录真实等待时间。横跨设备时用同一录像源或同步时钟，避免直接相减设备时间戳。只保留必要的 Generation ID 和错误分类，日志中避免材料完整载荷、临时原图链接、二维码和权限数据。
