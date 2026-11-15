# SPACEEE Phase 2D — 材料还原失败的离线分析

日期：2026-10-28。仅分析与提案，新增付费 API 调用 **0**。

## 结论和证据边界

采用用户本轮人工结论：Jute 两张均为米棕编织、Oak 偏浅且细纹不足、
Felt 像普通米白织物，并且两张空间构图明显不同。现有结果没有证明 V2
优于 Legacy。本报告不新增数值评分、不判定胜负，也不把一次失败推断成
模型无法表现这些材料。

**可确认的主要结论：V2 深色 Jute 信息确实进入了已发送的客户端请求；
没有发现该描述在客户端传递链路中丢失。** 图像没有实现这项明确要求。
这能证明该次输出未遵循目标，不能单独证明模型内部为什么没遵循。

证据来自实际 Phase 2C Payload、发送前日志、固定 SpatialPlan、基图、
真实 A/B 图片和原始样本照片，不以旧架构报告替代实际文件。

## 1. 请求证据：深色描述是否真正发送

- [A：从实际 Payload 提取的完整文本](../../artifacts/material-quality-evaluation/phase2d-analysis/A.actual-sent-prompt.txt)
- [B：从实际 Payload 提取的完整文本](../../artifacts/material-quality-evaluation/phase2d-analysis/B.actual-sent-prompt.txt)
- [完整哈希、词语上下文及 14 项离线核对](../../artifacts/material-quality-evaluation/phase2d-analysis/request-evidence-audit.json)

| 核对项 | 结果 |
| --- | --- |
| A/B 非文本 Payload | 完全一致：同模型字符串、基图字节、分辨率、参数 |
| A 文本长度 / B 文本长度 | 4,086 / 5,187 字符 |
| 每个完整请求体的哈希 | 同时匹配审核 manifest 与发送前预算日志 |
| A/B 图片文件哈希 | 匹配真实执行结果记录 |
| 输入图片 | 每次只有固定空房间图片；没有上传材料照片 |
| 请求参数 | `n=1`, `1280*960`, `prompt_extend=false`, `watermark=false` |
| 预算与异常 | 已完成的历史 2 次请求；无已记录异常或报告的 fallback |
| 模型 / seed 的限制 | 请求均为 `qwen-image-2.1-turbo`；响应未回显模型名，请求没有 seed 字段 |
| Registry readiness | 15 个仍为 false，未改动 |

B 实际文本第 11 行包含：

```text
Color: very dark charcoal / near-black
Texture: visible repeating coarse interlaced woven grid,
with distinct horizontal/vertical thread bundles and small dark interstices
Finish: predominantly matte; no strong specular shine observed
```

B 完整请求体 SHA-256 为
`fa5b139eac443560acf62815ca4cfe090a4569c2e9e0607b10f34dd85a7e2966`，
与发送前日志一致。执行器在真实 POST 前比较了完整请求对象，成功结果也
保留了服务 request ID。因此，“V2 没有把近黑色要求送到客户端 HTTP 请求”
不符合现有证据。没有服务端解析后的 Prompt 或注意力记录，仍不能证明
服务内部如何解释、是否完整利用了每一段文本。`prompt_extend=false` 是已发送
的请求设置，不应被扩大为对服务内部所有行为的证明。

## 2. Legacy / V2 冲突片段和词语极性

| 位置 | 实际片段 | 结论 |
| --- | --- | --- |
| Legacy Jute，第 18 行 | `Visible identity: Material: Jute.` | 确实缺少深色与具体粗织要求；Legacy 的 Jute 约束不足 |
| V2 Jute，第 11 行 | `very dark charcoal / near-black`，粗交织与哑光描述 | 正向目标明确，不是仅有名称 |
| V2 Jute，第 13 行 | `Avoid: ... generic beige basket mat ... beige or straw-yellow jute ...` | 两次 `beige` 都是明确禁止项；不是要求米色 Jute |
| Legacy Oak，第 21 行 | `Warm light honey oak, following the Library image` | 的确把 Oak 引向浅蜂蜜色，偏离本次人工强调的样本外观 |
| V2 Oak，第 17 行 | `muted light-to-medium warm tan oak-brown`；`subtle lighter warm beige wood bands` | 属于 Oak 的既有照片描述，不是 Jute 配色；允许较宽的浅—中色范围 |
| V2 Oak，第 19 行 | `Avoid: uniform laminate-like beige` | Oak 的禁止替代项，不是全空间配色要求 |
| V2 Felt，第 23 行 | `warm off-white / soft ivory`，`fine, dense, nonwoven felted surface` | Felt 本身的颜色/结构要求，不能直接判为污染 Jute 的指令 |

逐词检索结果：

- A：`warm` 2 次、`honey` 1 次；分别属于 Oak 和 Felt。
- B：`beige` 4 次：Jute 禁止项 2 次、Oak 正向次色 1 次、Oak 禁止项 1 次；
  `warm` 3 次属于 Oak / Felt。
- 两份完整文本中，`rattan`、`cane`、`warm neutral` 均未出现。
- 未找到“整个咖啡厅必须米色/暖中性色”或“Jute 必须浅棕”的直接指令。

所以这里**没有证据支持明确的正向 Jute 米色指令冲突**。不同材料之间的
颜色绑定不充分、材料名称触发泛化视觉、否定词未被正确执行，均可以作为
后续假设；不能仅凭 `beige` 出现过就认定是根因。重复或长 Prompt 可能分散
约束，但没有截断/长度限制的观测，不能宣称 5,187 字符导致了截断。

## 3. Jute 的定位、面积与基图

固定计划写的是：

```text
role: secondary
application: a small, non-load-bearing interior surface detail
location: the framed woven wall insert beside the coffee counter
visibility: clearly_visible
```

这是一个语义位置，但未定义“在柜台上方的哪一面墙”、面板边界、正面角度、
最低可见面积、边缘是否能被裁切，也未限定该材料只出现在这一处。
`secondary` 与 `small detail` 还降低了它的展示优先级。`clearly_visible`
只是文本要求，不是已经验证的像素覆盖率或可辨识度。

实际 A/B 中，与这项描述相符的候选区域是画面最左侧、柜台上方的带框编织
面板：均被左图边截断，呈斜视细长区域，局部还邻近/被咖啡设备遮挡。
A 的柜台正面也出现米棕编织，说明输出没有清楚表达“一块独立、准确绑定的
深色样本面板”。这些是图像可见现象；没有逐物体材料标签，不能把每块表面
的实际材料身份当作已确认。

可见区域足以看到米棕与近黑目标不符，**不能把错误颜色仅归因于面积太小**。
但原计划没有保证足够的纤维细节面积，局部展示不足是合理的诊断因素。
本报告的检查框是人工选择的观察窗口，不是分割、面积测量或已实现的 API mask。

基图是一个明亮空房间：大窗、浅色墙地，没有 Jute 或柜台，未包含任何深色
Jute 的图像条件。它没有与“某块已有米色 Jute 必须保留”形成直接图像冲突；
它的浅色视觉背景是否影响材质生成只能保留为假设。两份文字都允许装修空间，
不能据此认定模型被强制保持了浅色材料。

## 4. Oak 与 Wool Felt 的失败分析

### Oak

Legacy 的浅蜂蜜色属于已确认的旧描述偏差。V2 已发送暖棕、细密连续木纹和
低光泽要求，但结果仍没有满足本次人工对样本的还原标准。

V2 自身包含 `light-to-medium` 和较浅暖米色次色，表达的是一个范围，不能
保证模型选到样本希望的深浅；这是一种描述精度限制，不代表数据被传错。
地板占据明显区域，因此“大面积完全没有呈现机会”不适用于 Oak。另一方面，
宽景低角度地面、远近透视和明亮光照没有保证细线纹理可辨识；原始照片也
不是校准的材质扫描。这些可解释为何缺少验证条件，不能证明具体哪个因素
造成了细纹缺失。没有材料图片/纹理图送入 API 的事实同样适用于 Oak。

### Wool Felt

两份文本都包含 non-woven / nonwoven，V2 更明确地要求细密无纺面、细短纤维、
柔和绒边、哑光，并禁止其他表面替代。没有发现这一结构描述在最终请求中丢失。

实际候选表面更像普通坐垫/椅背织物，缺少能明确识别为毡的视觉线索；仅凭
渲染图不能断言真实纤维成分。`soft furniture detail` 和 `seating-back panel`
没有规定是平面贴覆毡板还是包覆坐垫，输出采用了常见软包外形。围合/包覆的
边界也不提供清晰的毡切边来显示 `fuzzy edges`。这构成定位/表现方式不足的
证据，但“软包语义一定触发了织物先验”仍只是待验证假设。

## 5. 构图差异与根因分类

相同 SpatialPlan 并没有固定柜台尺寸、椅子数量、每件家具的坐标、遮挡关系或
完整布置。原任务本来允许初始生成自行添加家具；两种完整 Prompt 的结构和
措辞也不相同。A 采用靠背长椅/桌子组合，B 出现独立椅子和不同柜台正面，
这是可见差异。没有 seed 字段是事实，但不能证明这些变化完全由随机性造成。

| 类别 | 证据结论 | 仍不能确定的部分 |
| --- | --- | --- |
| 数据传递错误 | 当前证据未发现；已核实实际文本和发送日志 | 服务内部解析/注意力与未报告的后端行为不可见 |
| Prompt 硬冲突 | Legacy Oak 的浅色倾向明确；V2 未见正向米色 Jute 指令 | 跨材料颜色绑定、否定词效果、长文本干扰均未单独验证 |
| 定位/可见性不足 | Jute 是 small/secondary 且被裁切；Felt 表现载体未规定；细纹展示无保障 | 改定位是否足以解决颜色与纹理，尚无因果试验 |
| 指令未被遵循的输出 | B 的近黑 Jute 目标未实现，Oak/Felt 未达人工标准 | 类别先验、文本权重、图像条件、采样等具体内因不能从一次 A/B 推断 |
| 构图控制不足 | 计划只规定语义位置；完整文本与家具布置确有差别 | 不能把两张所有视觉差异仅归于 Profile V2 |

“模型不遵循指令”在此是对结果的描述，不是已经识别的内部根因。
现有证据也没有证明发生了客户端降级、换基图或换请求模型。
服务未回显模型名，不能用客户端模型名进一步证明服务实际内部模型身份。

## 6. 简短、局部强化的 V3 候选

优先只诊断 Jute，不同时调整 Oak、Felt、风格、灯光或构图。建议采用**已有 B
结果的局部编辑诊断**，把目标绑定到其实际存在的唯一面板，先检验颜色和
织纹是否能被局部执行。这里的 V3 是待审文本，不是新的生产 compiler 版本。

[完整候选文本](../../artifacts/material-quality-evaluation/phase2d-analysis/V3-jute-local-edit.candidate.txt)：

```text
Edit only the textile face inside the existing framed wall inset at the far left above the coffee counter; the inset touches the left image edge. Preserve its frame, boundary, size and perspective. Across the entire visible textile face, show very dark charcoal/near-black jute: coarse horizontal and vertical fiber bundles visibly crossing, small dark gaps, slight irregular fiber edges, and dry matte relief. Keep highlights dark gray so the face remains near-black in the existing light. Preserve readable woven relief rather than a flat black painted surface. Keep every other object and finish unchanged, including the counter front, floor, seating, windows, lighting, camera and room layout. Return one photorealistic edited image.
```

该候选把颜色、目标范围和粗织结构前置，不重复完整 15 项数据，不加入未经
核实的染色工艺、RGB、尺寸或物理性能。只要求保持已有非目标区域；没有承诺
文本编辑可以保证其像素完全相同，也没有假设现有 builder 支持区域 mask。

## 7. 最低成本的下一次单张验证方案——本阶段不执行

[结构化提案](../../artifacts/material-quality-evaluation/phase2d-analysis/single-image-validation.proposal.json)
的状态是 `proposal_only_not_authorized_or_executed`。

1. 后续单独授权后，先准备一个**独立的一次请求** Dry-run 和预算保护。不要
   运行旧的双图命令，也不要删除、重置或复用已消耗的 Phase 2C 预算。
2. 唯一图片输入选用未标注的历史 `B.png`，核对其原始 SHA-256；使用上面的
   V3 文本和相同请求模型/`1280*960`/`n=1`/`prompt_extend=false`/`watermark=false`。
   不上传检查框图，不调用 Planner，不加新参数或自动重试，不添加材料参考
   图片作为第二个条件，以免本次同时引入新的控制变量。
3. 明确记录：这里**有意将原始空房基图换成已有 B 结果**，问题转为“既有位置
   上的局部身份/颜色绑定能否修正”，不是与 Phase 2C 相同基图的整屋再生成。
   这样可减少重新设计家具的需要，但不能保证模型完全不改其他区域。
4. 只生成一张；任何校验失败、fallback、额外调用或响应异常均停止，不自动
   补图、不进行第二轮优化。
5. 人工并列检查原始 B、单张编辑结果和 Jute 原照：整个可见面是否近黑、是否
   保留交叉纤维起伏而非涂黑、是否改对面板而非边框/新增物体。再核对柜台、
   地面、座位、窗、灯光和取景。非目标构图明显变化则把控制试验标为受混杂，
   不以局部变黑掩盖其他变化。
6. 即使这一次局部成功，也只能支持局部绑定可行，不能证明整屋 V3 优于 V2，
   更不能宣布 Oak/Felt 已解决或做统计显著性判断。若失败，保留失败记录并
   停止；不能从一个样本认定模型能力的普遍上限。

## 8. 对比证据与交付范围

- [原照与 A/B 的原像素检查裁片](../../artifacts/material-quality-evaluation/phase2d-analysis/inspection-crops.png)
- [B 中 Jute 候选目标观察框](../../artifacts/material-quality-evaluation/phase2d-analysis/B-target-location-annotation.png)
- [人工检查窗口坐标与来源](../../artifacts/material-quality-evaluation/phase2d-analysis/inspection-windows.json)
- [原始完整 A/B 与实物对比](../../artifacts/material-quality-evaluation/phase2c-coffee/comparison-sheet.png)
- [原始 SpatialPlan](../../artifacts/material-quality-evaluation/phase2c-coffee/fixed-spatial-plan.json)

裁片只用于观察已有像素，未放大生成细节、未调色，窗口可能包含边框和背景；
各列的物理纹理尺度不可直接比较。原始照片和结果图片均保持不变。
观察框不是材料分割结果，不是未来 API 的 mask，更不能作为未来图片输入。

本阶段只新增该报告、请求审计/提取文本、检查图、候选文本和方案文件。
14 项离线完整性检查通过；无生产代码改动，因此没有为文档/裁片工作重跑
应用 build 或新增架构测试。Material Registry、已验证资料、原实验预算、
所有历史产物、readiness、生产 Feature Flags、Agent 和生成流程均未修改。
本阶段新增付费调用 **0**；未创建新生成预算或可执行付费选项。到此停止。
