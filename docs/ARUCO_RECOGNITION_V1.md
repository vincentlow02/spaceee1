# Spaceee ArUco V1 实验候选版

**结论**　可以开始现场测试。生产使用须通过 225 次实体测试、实际 iPad/Display 联调及至少 8 小时连续运行测试。

## 启动和打印

在 `D:/spaceee-aruco-v1` 使用 Node.js 24。全新 checkout 先运行 `npm ci`。此电脑的 D 盘空间有限，当前 worktree 通过 Windows junction 读取同盘原目录的现有依赖，可直接启动。请在普通 checkout 执行依赖安装和清理。

```powershell
Set-Location D:/spaceee-aruco-v1
$env:SPACEEE_ARUCO_V1 = '1'
$env:SPACEEE_EXHIBITION_GENERATION_PAUSED = '1'
$env:SPACEEE_WEBPACK_MEMORY_CACHE = '1'
$env:NODE_OPTIONS = '--use-system-ca'
npm run dev -- --hostname 127.0.0.1 --port 3891
```

1. 手机连接 Camo Studio，确认预览方向、焦点、曝光和摄像范围。保持 Camo 的实际输出未镜像，工作人员面板的镜像开关只用于预览及槽位坐标。允许摄像权限。如果系统隐藏设备标签，先将浏览器的默认摄像设备设为 Camo。
2. 在运行 Camo Studio 的电脑打开 [独立摄像测试](http://127.0.0.1:3891/recognition-test/aruco)。该入口可独立测试三槽、识别状态和接线恢复，无需 Supabase 账户或生成配置。
3. 先打印 [尺寸测试 PDF](../output/pdf/aruco-v1/size-test-a4.pdf)，用它比较 10、15、20、25、30 mm。同一张尺寸测试纸上的标签 ID 相同，一次只展示一个。打印设置选择 A4 和 **Actual Size / 100%**，关闭 Fit to Page。用尺量校准线外缘，应为 50 mm。标签尺寸指黑边外缘，裁切时保留四周白边。
4. 建议先用 [20 mm 材料版](../output/pdf/aruco-v1/materials-20mm-a4.pdf)完成安装校准。其他尺寸有 [10 mm](../output/pdf/aruco-v1/materials-10mm-a4.pdf)、[15 mm](../output/pdf/aruco-v1/materials-15mm-a4.pdf)和 [30 mm](../output/pdf/aruco-v1/materials-30mm-a4.pdf)。每页附同名 SVG 源文件。按 [材料映射表](../output/pdf/aruco-v1/material-marker-ids.md)贴到对应样本上，优先使用哑面白底，保留整个角点和白边。
5. 在工作人员面板对齐 Left、Top、Right 圆形边界。确认三槽为空、视野清晰，点击 **Capture all empty slots**，然后点击 **Save calibration**。看到 **Confirmed combination** 后开始。更改 Camo 镜头、摄像分辨率、画面位置、镜像或槽位范围后重新校准。

若已构建当前候选，可用相同的开关运行 `npm run start -- --hostname 127.0.0.1 --port 3891`。资源受限机器上可用 `node --use-system-ca node_modules/next/dist/bin/next build --webpack` 配合 `SPACEEE_WEBPACK_MEMORY_CACHE=1` 构建。ArUco 的脚本由当前应用同源提供。

## 完整运行入口

在已有隔离的 Spaceee 测试环境配置 Supabase 所需连接和测试账号，按现有配对流程从 iPad 打开 `/control`。Camo 主机上的配对显示端打开 `/display?scanner=camo&recognition=aruco&staff=1` 完成相机校准。日常显示使用 `/display?scanner=camo&recognition=aruco`。两台设备使用同一个测试环境的 origin，Camo 扫描端浏览器需要 localhost 或可信 HTTPS。独立测试和配对版在同一 origin 共用相机锁，切换时关闭先前的扫描页面。运行时的数据库、后台设置和配对说明见 [iPad/Display](IPAD_DISPLAY_DEPLOYMENT.md)和[迁移清单](../supabase/exhibition-release-manifest.json)。

现场识别验收期间保留 `SPACEEE_EXHIBITION_GENERATION_PAUSED=1`。如需验证生成链路，使用项目已有的隔离 mock provider。浏览器测试使用模拟设备及传输接口验证了该运行路径，实体设备联调在验收清单中记录。

## 架构审核

| 现有层 | 接入位置及实际路径 |
| --- | --- |
| Camo Capture | [Camera](../components/Camera.jsx)负责设备选择、权限、视频 track 和清理。工作人员面板与正式显示端使用同一相机锁。 |
| Teachable Machine | `useExhibitionRecognition` 的默认路径仍调用 `startRegionPredictionLoop`，使用原有模型及校准。ArUco 切换发生在该 hook 的推理端。旧 `/recognition-test` 和普通单机识别仍使用原有流程。 |
| ROI / Slot Detection | 复用 `exhibitionCrop` 的三槽坐标及镜像校准。检测全帧，要求四角在单一槽的内圈，对重复 ID 和近边界多槽命中暂停发布。 |
| Material Registry | `arucoMaterials.js` 的 0–14 对应 15 个正式 generation candidate；名字从现有材料注册表读取。检测、打印和测试共用映射。 |
| Material State | 复用槽位时间状态机和 `confirmedSlots` 传输契约。只发布三个槽位均有当前证据的完整组合。未知、待稳定或争议中的槽位保留上次对外确认状态。 |
| iPad Sync | `material_scan` 沿用 WebSocket ack、序号、重连以及手动优先策略。重复组合由现有发送器去重。 |
| Display Sync | `RemoteDisplay` 仍消费同一会话 revision、broadcast 和轮询回退。调试信息只在工作人员面板或独立摄像测试显示。 |
| Runtime Recovery | 共用 track ended、视频保活、有限重试、重置和会话机制。ArUco 停止时取消回调和超时计时器并释放 Worker。初始、断线及冻结后需要重新累计证据。 |
| Admin Dashboard | 复用相机及识别健康心跳。管理员、预算、恢复和审计 API 由实验时的运行快照提供。 |
| Manual Fallback | 工作人员使用 **Stop recognition / Manual mode** 释放相机。iPad 仍能手动选材。识别只提交材料状态，生成依旧由 iPad 的明确操作启动。 |

### 稳定规则

- 同一画面只处理一个进行中的 Worker 帧，繁忙时丢弃旧帧。长边/短边上限为 1920/1080，Camo 仍使用现有 1280 × 720、24 FPS 理想采集参数。Worker 按实际输入像素解码，诊断显示源分辨率、处理 FPS、检测耗时、从抓帧到结果的耗时，以及跳帧累计。
- 0 位载荷纠错、完整黑框。未知 ID、冲突、遮挡、边界或未符合背景证据的槽位均暂停整个组合发布。纹理候选过多时把整帧视为未知，以免用部分检测结果更新组合。
- **Confirmed** 要求同一 ID 持续达到 200 ms，单次证据间隔不得超过 400 ms。**Empty** 要求无命中、与同摄像设备及分辨率的空槽参考相符、背景稳定，持续 1250 ms。空槽样本同时比较整体差异和局部变化，移除耗时单独计量。
- 调试面板分开展示摄像连接、识别状态、当前检测 ID/名字/槽位、边界和实际裁切。若浏览器持续交付同一像素采样的时间戳，界面提示冻结并等待新像素。track 断线、缺帧或 Worker 超时通过既有退避重启。重启耗尽后由现场人员切换手动或重新打开摄像。

## 技术选型

| 方案 | 准确性、小尺寸、多标记 | 延迟、CPU、内存、体量 | 兼容性、许可与维护 |
| --- | --- | --- | --- |
| **js-aruco3** | 支持原版 `DICT_4X4_50`、四方向及多标记。仓库内候选通过 18 px 清晰图样及 32–36 px 旋转、透视、模糊合成图。实体尺寸表现待测。 | 按所需模块摘取，源文件和许可约 59 KB，纯 JS Worker。使用复用的检测器、可转移像素和一帧上限控制积压。下方记录本机检测基准。 | 浏览器 Canvas 和模块 Worker。上游声明 MIT、BSD-2-Clause、BSD-3-Clause；早期维护线，固定源码提交并保留完整许可。 |
| js-aruco2 | 同样支持多标记及 OpenCV 字典；上游 3.0 记录旧版更宽松的 Hamming 阈值和高误识风险。实体小标签和本机耗时未实测。 | npm 2.0.0 全包解压约 424 KB，可裁剪。纯 JS 可自行接入 Worker，旧版数据和算法会影响消耗。 | 浏览器脚本/CommonJS；npm 标称 MIT，分发源码的其他组件附带许可，完整采用需审核。维护关注点为旧线行为和兼容性。 |
| OpenCV.js | 官方 JS bindings 包含 ArUco 检测及检测参数。可调最小边长、纠错及角点精修，实际效果取决于目标 WASM 构建和光学输入。 | WebAssembly 可进 Worker；包体、初始化、WASM heap 和 Mat 释放取决于实际模块。当前未做定制构建或同机对比。 | 现代 WASM 浏览器；OpenCV 新版 Apache-2.0。官方项目维护，分发前需验证指定版本的 bindings 及浏览器。 |
| OpenCV Native / Python | 同样支持官方字典和多标记，参数及硬件利用可另做测试。 | 需额外进程或设备桥接，带来安装、升级和帧传输成本。CPU、内存及延迟未实测。 | 当前浏览器链路需额外连接和故障恢复，OpenCV 新版 Apache-2.0，Python 包装器单独许可。作为本地 Worker 未达硬件指标时的备选。 |

实际使用 js-aruco3 源码提交 `b96fcb83cead1b0d72d06e3758ac7c46218a2c7b`。执行 `npm view js-aruco3` 时注册表返回 404，因此只将所需的 Detector、CV、Dictionary、错误定义及单字典源文件连同许可放入仓库。运行时无 CDN、WASM 或附加服务依赖。文献与源代码见 [js-aruco3](https://github.com/danielpaul/js-aruco3)、[js-aruco2](https://github.com/damianofalcioni/js-aruco2)、[OpenCV ArUco](https://docs.opencv.org/4.x/d5/dae/tutorial_aruco_detection.html)、[OpenCV.js bindings](https://github.com/opencv/opencv/blob/4.x/platforms/js/opencv_js.config.py)、[OpenCV.js 构建](https://docs.opencv.org/4.x/d4/da1/tutorial_js_setup.html)、[OpenCV 软件许可](https://opencv.org/license/)。

本机 Ryzen 7 5800H、Node 24 上运行 `node --expose-gc scripts/benchmark-aruco.mjs`。每档使用三标记纹理合成画面，热身后重复 300 帧。计时覆盖单次解码，现场延迟还包含摄像、抓帧、稳定判定和同步。

| 合成输入 | 解码 | P50 / P95 | CPU 每帧 | GC 后 Heap / RSS 变化 |
| --- | --- | --- | --- | --- |
| 1280 × 720 | 900/900 | 33.1 / 46.4 ms | 33.5 ms | +0.20 / +0.49 MiB |
| 1920 × 1080 | 900/900 | 67.2 / 113.9 ms | 68.4 ms | +0.01 / −10.10 MiB |

短时 Node 样本只反映这个合成场景下的资源情况。记录实际 Chrome/Edge 进程的 CPU、内存和帧率仍是展场验收的一部分。

## 验证与回滚

- 最新已提交的本机展览基线为 `e5d5058`，检查时远程展览分支为 `f8993be`。独立 worktree 的 `afaafc6` 捕获本机运行中的展览、Recovery、Admin 和相机代码及测试依赖，作为可重现的 Teachable Machine 兼容底座。原工作树保留原有修改。未复制本机环境文件和密钥、缓存、个人图片或冻结产物。
- `npm test -- --test-concurrency=4` 通过 418 项，跳过原套件中的 1 项。独立 ArUco 测试覆盖 15 个 ID、三槽几何和镜像、交换和移除、重复码、遮挡、近边界、损坏码、旋转、透视、模糊和过量候选保护。
- 生产构建及类型检查通过。以构建后的应用运行 12 项 Playwright Chromium 测试，全部通过。使用模拟 Camo 视频、配对传输和生成响应，验证了 ArUco 发布及无重复更新、原 Teachable Machine、iPad/Display 手动覆盖、会话配对、刷新、断线重连、生成恢复和访客预览。生产模式下的 Admin Dashboard 浏览器套件按原配置跳过。线上数据库、付费生成和实体设备没有参与上述测试。
- 静态打印物由 `node scripts/generate-aruco-sheets.mjs` 构建，可用 `SPACEEE_PDF_PYTHON` 指定安装 ReportLab 的 Python。运行 `node scripts/verify-aruco-sheets.mjs`，使用 Poppler 和 SVG 渲染后，以运行时同一检测器校验每个 ID、位置、边长和 50 mm 线。10 张文件共 130/130 次解码。五页 PDF 已渲染检查。
- 回退识别时去掉 `recognition=aruco` 并重新打开配对显示，或关闭 `SPACEEE_ARUCO_V1` 后重启服务器。原 TM 校准和手动模式单独保存。若现场需要立即继续，优先使用 **Stop recognition / Manual mode**。Git 层以 `afaafc6` 为实验前运行底座。
- 已知风险包括亮面反光、镜头失焦、标签投影过小、托盘背景与被遮挡材料过于接近、标签贴错、圆形区域重叠，以及 Camo 换镜头但设备 ID 不变。空槽依赖实际光学环境，400 ms 的连续证据窗口和 1250 ms 的移除门槛在现场重点量测。若 Camo 反复冻结、场景里存在不可移除的重复码，或无法辨别空槽，按原手动模式继续。
- 实体测试步骤、判定标准及记录表见 [现场验收清单](ARUCO_PHYSICAL_TEST.md)。
