# Spaceee 展览材料识别与验收

## 架构审计

原有路径通过浏览器取得 Camo 画面，利用一个 Teachable Machine 模型分类三个固定 ROI，再经配对 WebSocket、Supabase Realtime 和会话同步到 iPad 和电脑。模型缓存、配对授权、会话版本和手动覆盖可以继续使用。

旧路径的风险包括 01 和 02 的编号与实体位置互换、循环计数与新视频帧无关、低置信度或故障立即清空，以及每轮推理重复发送材料。模型的元数据显示 15 个材料标签、224 像素输入，包含 Silver Metallic Finish，缺少 Empty／Background。附件仅供理解实体布局。工作人员从实时视频校准实际 ROI 和空槽参考。

~~~mermaid
flowchart TD
    C["iPhone 虚拟摄像头 / USB / 内置摄像头"] --> V["电脑浏览器本地视频"]
    V --> F["新帧检查、冻结检测与重连"]
    F --> R["同帧裁剪三个已校准正方形 ROI"]
    R --> E["圆内 RGB 背景比较与运动检测"]
    R --> T["共享 Teachable Machine 模型"]
    E --> M["三个独立的时序状态机"]
    T --> M
    M --> D["确认后的状态变化 / 重连时的最新快照"]
    D --> W["配对 WebSocket + Supabase Realtime"]
    W --> I["iPad 材料槽，手动值优先"]
    I --> S["现有会话 → 电脑展示"]
    F --> H["工作人员校准和诊断"]
    M --> H
~~~

主要修改在 [相机](../../components/Camera.jsx)、[模型和循环](../../lib/teachableMachine.js)、[状态机及参数](../../features/recognition/exhibitionRecognition.js)、[校准](../../features/recognition/exhibitionCalibration.js)、[视频与推理恢复](../../features/recognition/useExhibitionRecognition.js)、[工作人员面板](../../components/exhibition/CamoMaterialScanner.jsx)、[扫描数据结构](../../features/exhibition/recognitionState.js)、[配对传输](../../features/exhibition/useExhibitionPanSocket.js)、[服务端中继](../../app/api/exhibition/socket/route.js)、[iPad 状态](../../components/exhibition/RemoteControl.jsx)和[展示入口](../../app/display/page.js)。

## 识别与同步规则

| 每槽位的观测 | 确认条件 | 数字槽位 |
| --- | --- | --- |
| 新材料或不同材料 | 第一名达到 80%，占用条件符合，连续新画面支持同一类别约 1 秒 | 显示或直接替换 |
| 已校准空槽，或未来模型的可信 Empty／Background | 连续新画面支持约 1.25 秒 | 清空当前槽 |
| 动作、低置信度、参考差异处于中间区、单槽推理失败 | 中断待确认序列 | 保留该槽最后确认值 |
| 模型、相机或网络故障 | 故障独立于槽位状态 | 保留最后确认状态，iPad 手动覆盖仍可用 |
| 恢复 | 重新采样并确认，网络恢复同步最新快照 | 更新有证据支持的槽位 |

请求 1280×720 和约 24 FPS，浏览器可协商实际值。目标识别间隔 500 ms。端到端时间还包含采样相位、推理和网络。三个裁剪在同一个视频回调中完成，由一个缓存模型顺序推理。旧媒体时间、重复的采样内容和超时推理不会累计证据。镜像同步应用于画面、圆形边界和模型输入。视频使用浏览器报告的真实宽高和视频帧回调，旧环境回退到媒体时间。TensorFlow.js 中间张量由 tidy 管理，异步结果张量在 finally 中释放。三个裁剪 canvas 循环复用。支持 Web Locks 时，同一来源只允许一个扫描标签页打开相机。

配对通信只发送确认后的槽位索引、材料 ID／空值、确认掩码、房间访问范围和顺序编号。未确认槽位保留已知值。发送端保留单次待确认发送和一个最新快照。接收端忽略重复或旧顺序编号及旧房间访问。iPad 手动值优先，移除手动值后采用该槽最近确认的相机值。识别只更新选材，生成仍由观众主动提交。

## 空槽检测与限制

工作人员将三槽清空，从同一帧真实画面保存每槽圆形内区的空间 RGB 样本、设备 ID 和画面宽高比。占用比较使用圆内像素，材料分类使用正方形裁剪。比较允许少量整体光线偏移，差异落入两个阈值之间时保留未知。改设备、镜像或 ROI 后重新采集。画面宽高比明显变化会使旧参考失效。

未来模型支持 Empty、Background 或 Empty / Background 标签。使用真实三个空槽在实际光线与阴影下的样本训练。手部遮挡是额外验证场景。当前权重和原映射继续使用。没有匹配的空槽参考且模型没有空槽类时，扫描器等待校准。

相似颜色、透明材料、高光、阴影和机位变化会影响背景比较。长时间静止的遮挡可能被当作实物。健康检查同时看浏览器的实际出帧回调、一张缩小的全景和三个槽位的像素采样。即使材料静置，盘外变化仍可证明画面更新。如果相机持续给出新时间戳，但全景和槽位采样都相同，系统保留结果、暂停累计识别证据并提示工作人员。轨道断开或停止出帧则尝试重连。极强降噪下完全静止的画面可能和驱动重播相同画面一样。会运动的驱动占位画面也可能通过检测。工作人员需核对 Camo Studio 的源头视频。

## 展览设置与紧急恢复

1. 将手机固定在装置正上方。在 Windows 的 Camo Studio 检查真实取景、光线和方向。Chrome 允许摄像头权限。也可以在面板选 USB／内置摄像头。
2. iPad 打开同一版本的 /control。电脑打开 /display?scanner=camo&staff=1 并走原配对流程，再在 iPad 进入空间选材页。切换工作与展览视图时用同一个电脑标签页。
3. 实时画面中，01 对准左下，02 对准上方，03 对准右下。用位置和大小滑杆调整三个圆。检查下方实际模型裁剪，避开中央小圆、外圈和底盘。设备旋转在 Camo 中设置，水平镜像在面板设置。
4. 确认实体槽全空，手离开镜头，画面稳定后点 **Capture all empty slots**，再点 **Save calibration**。核对三个 Confirmed 均为 empty。校准存在这一浏览器、这一域名的本地存储。换预览域名、配置文件或清除站点数据后需重新校准。
5. 同一标签页切到 /display?scanner=camo，用一片材料复核自动同步。此入口显示展览画面。工作入口显示摄像头、实际裁剪、置信度、待确认和已确认值、每轮耗时、最近成功帧、最近变化、TensorFlow.js 内存、Cloud 和故障记录。
6. 浏览器在相机轨道断开或停止出帧时做有限退避重试。工作页如果提示相机一直给出相同画面，可先在盘外移动手指，查看实时预览和状态是否恢复。仍有故障时检查 Camo Studio 的手机画面、重连手机、选对设备，再点 **Restart camera**。**Restore saved calibration** 恢复已保存设置。相机画面变化后重新校准。
7. 需要继续展览时点 **Stop recognition / Manual mode**。观众可在 iPad 逐槽选择并生成。故障排除后点 **Resume automatic recognition**。手动覆盖优先。**Reset recognition state** 清理扫描器自身确认记录并重新识别，会话的已显示材料保留到可信证据到来。
8. Cloud 掉线时保持电脑和 iPad 当前画面，恢复 Wi-Fi 后核对工作页的 Cloud 和槽位。若未恢复，用已有配对管理重新连接。

## 真实设备测试清单

在最终 Windows、Chrome、Camo、iPhone、iPad、实体样本和展台灯光组合上测试。记录日期、版本、机位与镜像、照明、样本、槽号、预期和实际结果、动作完成与界面更新的时间、失败细节、恢复时间。保留汇总样本数、正确率、P95、误变化次数和连续时长。

| 项目 | 做法 | 目标 |
| --- | --- | --- |
| 识别与槽位 | 15 种材料分别放入三槽，至少 45 个基础用例。在正常、低照、侧光反射条件下复测。 | 材料正确数／全部占用用例 ≥98%，槽号匹配 |
| 空槽和切换 | 初始空槽、逐槽放入／移除／替换、三槽同时变化。 | 空置正确数／全部空槽用例 ≥99%，其余槽保持 |
| 手遮挡 | 手经过、短暂停留，同时在另一槽放入材料。 | 遮挡槽保留，另一槽正常更新，生成计数不变 |
| 速度 | 至少 100 次实体操作。用同步视频从动作结束计到 iPad 和屏幕首次正确更新，分别计算 P95。 | P95 ≤2 秒 |
| 静置 | 材料静置 30 分钟，空槽静置 30 分钟。记录误变化、会话更新和生成次数。 | 误变化 0，无重复材料会话更新 |
| 故障 | 断手机、停止 Camo、断 Wi-Fi、刷新双端、恢复。核对材料保留、最新结果及手动生成。 | 可自动恢复时 ≤10 秒，手动流程可用 |
| 两天运行 | 连续 8 小时以上，每小时记录帧时间、推理 P95、浏览器／GPU 内存、张量数量、误变化。第二天完整重启并检查已保存校准。 | 无持续内存增长或观众故障，第二天顺利开机 |

每行按「条件｜场景｜预期｜实际｜耗时 ms｜通过？｜失败细节」记录。上表数值是验收目标。真实设备结果需要现场填写。

测耗时时，让同一段录像同时拍到实体盘、iPad 和电脑屏幕。以手离开槽位、样本已放稳或槽位已取空为起点，分别记录两块屏幕首次显示正确状态的帧。逐槽统计，也保留超时和识别错误。相机恢复单独计时，从 Camo 再次提供真实画面到两块屏幕状态正确为止。8 小时测试记录 Chrome GPU 进程占用和工作人员面板的张量指标，按小时比较。

## 软件验证记录

| 验证 | 结果 |
| --- | --- |
| 仓库 Node 测试 | 393 通过，1 跳过。覆盖 3 个实体槽位的顺序、独立状态和同时变化、初始空槽、放入、移除、替换、不确定保留、重复或过期帧、推理失败和旧同步事件。 |
| Playwright | Camo 模拟流测试在本地生产构建和 Vercel Preview 均通过。使用真实模型检查打开相机、采集和保存参考、初始空槽只发送一次、网络重连补发、模拟媒体轨断开恢复、手动覆盖、刷新保留和轨道释放。两种环境都用不变的槽位像素和变化的盘外画面测试静置，并在整帧重复时验证保留选材且相机不重启，恢复不同画面后无需手动操作。另通过 19 项双屏与选材导航回归。 |
| 模型推理 | 同一合成输入的 15 类分数与原 SDK 一致。CPU 连续追加 30 次推理，TensorFlow.js 张量数量维持在 263。Windows Chrome 使用 AMD Radeon 硬件 WebGL，120 轮共 360 次裁剪推理，每轮 3 槽的 P50 为 96 ms，P95 为 125 ms。每 30 轮采样，张量和数据缓冲均维持在 263，TensorFlow.js 报告的 GPU 张量字节数维持在 2,272,736。这是合成输入的推理阶段测量。 |
| TypeScript 与构建 | 变更文件的 ESLint、TypeScript 检查、本地 Next.js 生产构建和 Vercel Preview 构建通过。本地 Webpack 仍报告旧 TensorFlow.js 的可选 encoding 依赖警告。 |
| 实体设备 | Windows 已列出 Camo 和内置相机。实体槽定位、摄像机实际取景质量、真实样本准确率、响应时间、断线恢复及 8 小时运行仍待现场测量。 |

## 参考与许可审计

- Teachable Machine Community 可访问，Apache-2.0。沿用项目已有 SDK 和原模型，复用 SDK 的输入预处理。[官方仓库](https://github.com/googlecreativelab/teachablemachine-community)
- Parking Slot Detection 可访问。已查看自适应阈值、固定 ROI 与非零像素计数实现。仓库未找到许可文件或 SPDX 标识，代码未复制。[实现](https://github.com/Muhammedeemin/parking-slot-detection/blob/main/main.py)
- Parking Vision Workstation 可访问。比较 MobileNetV3 和传统视觉方法，支持区域配置。仓库未找到许可文件或 SPDX 标识，代码未复制。[项目说明](https://github.com/karinversan/parkingslots)
- Smart Parking-Space Detector 可访问。采用固定区域、YOLO、迟滞确认和事件输出，许可为 AGPL-3.0。Spaceee 自行实现时序确认。[项目与许可](https://github.com/jt-09/smart-parking-space-detector)
- 浏览器设备、帧回调和 GPU 资源管理对照原始文档。[MediaDevices](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices) · [MediaStreamTrack](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack) · [帧回调](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback) · [TensorFlow.js](https://www.tensorflow.org/js/guide/platform_environment)
