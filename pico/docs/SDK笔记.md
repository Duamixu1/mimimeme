# PICO Spatial SDK 笔记（熊手之夜用）

2026-11-20，头显会话。SDK BOM **6.2.8**（与官方示例 WelcomeSpace 同版本），模拟器 **PICO Emulator 6.2.1**（`~/Library/PICO/sdk/6.2/emulator`）。

依据有三种，每条后面标出：
- 【API】用 `javap` 读本机 Gradle 缓存里的 6.2.8 AAR 得到的类和方法签名
- 【文档】官方开发者文档，链接附在条目后
- 【模拟器✓】这次在模拟器上实际跑过；【真机】只能上真机验证

## 1. 手部追踪：能拿到什么

| 数据 | 来源 | 说明 |
|---|---|---|
| 26 个关节的位置 + 旋转（每只手） | 【API】`HandTrackingProvider` → `HandTrackingData.left/right: HandPose`，`HandPose.joint(HandJoint.Index)` → `HandJoint(position: Vector3, rotation: Quat)` | 关节顺序：PALM、WRIST、拇指 4 节、其余四指各 5 节（OpenXR 约定） |
| 捏合 | 【API】`HandTrackingData.leftPinch/rightPinch: HandPinch(pinchPose, pinchValue, isReady)` | `pinchValue` 是 0–1 的连续值 |
| 指向射线 | 【API】`leftAim/rightAim: HandAim(aimPose, aimValue, isReady)` | |
| 头部位姿 | 【API】`HMDTrackingProvider` → `HMDPose(position, rotation)` | 模拟器里实测头在 (0, 1.65, 0)，朝 −Z，原点在地面 【模拟器✓】 |
| 支持状态 | 【API】`DataProvider.supportState`：`SUPPORTED / NOT_IN_FULL_SPACE / WITHOUT_PERMISSION / DEVICE_NOT_SUPPORTED` | 调试面板会实时显示 【模拟器✓】 |

读数据有两种写法：`dataFlow`（`SharedFlow`），或者 `addListener`。本工程用 `dataFlow`，代码在 `app/src/main/java/com/huozhan/kumade/tracking/HandSource.kt`。

**SDK 只认捏合类手势**：`detectSpatialTap/Drag/Rotate/Scale/TransformGesture`，`InteractionKind` 只有 DirectPinch、Poke、GazePinch、RayBasedPinch、Pointer 几种。摊掌、拍手、伸手、按平面都没有现成的识别器，SDK 也没有手部碰撞体或手部网格组件。【文档】[spatial-gestures](https://developer.picoxr.com/document/spatial-sdk/spatial-gestures/)、[interact-with-entities](https://developer.picoxr.com/document/spatial-sdk/interact-with-entities/)

所以五个手势都在 `gesture/Recognizers.kt` 里用关节坐标自己算：

| 手势 | 判定 | 单元测试 | 模拟器 | 真机 |
|---|---|---|---|---|
| reach 伸手 | 手掌沿视线水平方向离头 ≥ 0.42 m，并且在窗外区域内，保持 0.25 s；缩回 0.30 m 以内才会再次触发 | ✓ | 只能用调试按钮 | 要验证阈值 |
| palm-up 摊掌 | 掌心法线和竖直方向夹角小于约 37°，四指平均张开 ≥ 6 cm，保持 0.8 s | ✓ | 理论上可以用摄像头手部追踪，没试 | 要验证 |
| trace 描线 | 食指尖按顺序经过 15 个针脚点，每点半径 5 cm，最多可以跳过 2 个 | ✓ | 只能用调试按钮 | 要验证（近场精度） |
| press-glass 双手按玻璃 | 两只手的掌心都在玻璃面前 6 cm 到后 3 cm 之间、在玻璃范围内、掌心朝着玻璃，保持 1 s | ✓ | **做不到**（要两只手） | 要验证 |
| clap 拍手 | 两掌从张开（> 12 cm）以 ≥ 0.4 m/s 的速度合到 7 cm 以内，算一拍；两掌合拢到 15 cm 内后紧接着丢追踪，也算一拍。两拍间隔 > 0.7 s 算新的一组，> 1.6 s 算一串拍完；手締め按 3-3-3-1 匹配 | ✓ | **做不到**（要两只手） | 要验证，尤其是两掌相碰时会不会丢追踪 |

掌心法线是用关节几何算的：右手取（食指掌骨 − 手腕）×（小指掌骨 − 手腕），左手取反。这样不依赖关节四元数的轴约定。左右手的符号正确性要上真机确认；不对的话，在 `gesture/HandFrame.kt` 的 `palmNormal` 里把符号反过来即可。

## 2. 空间状态、透视和权限

| 能力 | 前提 | 权限 | 依据 |
|---|---|---|---|
| 手部追踪 | 要在 **Full Space**，也就是 Stage 已经打开 | `com.picovr.permission.HAND_TRACKING`，**运行时权限**。6.2.8 起只在 Manifest 里声明拿不到数据 | 【文档】[hand-tracking](https://developer.picoxr.com/document/spatial-sdk/hand-tracking/)、[upgrade-sdk](https://developer.picoxr.com/document/spatial-sdk/upgrade-sdk/)；【模拟器✓】未授权时显示 `WITHOUT_PERMISSION`，`adb shell pm grant` 之后变成 `SUPPORTED` |
| 头部追踪 | Full Space | 不需要 | 【文档】[hmd-tracking](https://developer.picoxr.com/document/spatial-sdk/hmd-tracking/)；【模拟器✓】 |
| 视线追踪 | Full Space，设备要有眼动硬件 | `com.picovr.permission.EYE_TRACKING`，运行时 | 【文档】[eye-tracking](https://developer.picoxr.com/document/spatial-sdk/eye-tracking/)；本工程没用 |
| Mixed 透视 | `openStage(id, style = StageStyle.Mixed)`；Stage 打开后不能再改 style | 文档里没写需要权限 | 【API】`StageStyle { Automatic(目前等于 Mixed), Mixed, Progressive, Full }`；【模拟器✓】模拟器用内置的「卧室」场景模拟透视（截图里那间屋子） |
| 平面检测 | Full Space | `com.picovr.permission.SPATIAL_DATA`，运行时 | 【API】`sense.plane.PlaneTrackingManager`；【文档】[plane-detection](https://developer.picoxr.com/document/spatial-sdk/plane-detection/)。有语义标签 FLOOR、WALL、TABLE 等。本工程只在 Manifest 里预留了声明，**没用到** |
| 空间锚点 | Full Space | 文档里没列权限 | 【API】`sense.world.WorldTrackingManager.createAnchor/loadAnchor/removeAnchor`；锚点存在设备磁盘上，每个应用最多 1024 个，只能读自己的。【文档】[spatial-anchor](https://developer.picoxr.com/document/spatial-sdk/spatial-anchor/)。**没用到** |
| 空间网格 | Full Space | SPATIAL_DATA | 【文档】[spatial-mesh](https://developer.picoxr.com/document/spatial-sdk/spatial-mesh/) |

文档里写的权限前缀是 **`com.picovr.`**，不是 `com.picoxr.`。之前 memory 里提到 SPATIAL_DATA、EYE_TRACKING 时没写前缀，以这里为准。

## 3. 容器和多窗口

- 同一时间只能开 1 个 Stage；Full Space 里可以同时开 1 个 Stage 和多个 WindowContainer。【文档】[learn-about-spatial-containers-and-space-states](https://developer.picoxr.com/document/spatial-sdk/learn-about-spatial-containers-and-space-states/)；【模拟器✓】Stage、展签窗、熊手窗三个容器同时开着（截图 `04-seoul-14-wait-windows`、`99-finished-windows`）。
- **窗口位置可以指定一部分**。6.2.8 的 `WindowContainer(..., placement = { Placement.right(anchorContainer, 40.dp) })` 能让新窗口出现在另一个窗口的上下左右。【API】【模拟器✓】熊手窗出现在展签窗右边。`openWindowContainer(id, tag, bundle)` 自己仍然不能传位置，这一点和旧笔记一致。
- 打开和关闭：在 Compose 里用 `LocalSpatialNavigator.current.openStage/openWindowContainer/closeWindowContainer`，也可以在 Compose 外面用 `Context.openStage(...)` / `Context.openWindowContainer(...)` 这些扩展函数，另有 `minimizeWindowContainer/restoreWindowContainer`。【API】【模拟器✓】
- 6.2.8 的 `Stage(...)` DSL **没有 style 参数**，参数是 `id, immersion, brightness, upperLimbRenderMode, activity, content`。style 只能在 `openStage` 时传。【API】
- `UpperLimbRenderMode.Visible/Hidden`：控制在 Stage 里显示还是隐藏真实的手臂。【API】【文档】[upper-limb-visibility](https://developer.picoxr.com/document/spatial-sdk/upper-limb-visibility/)

## 4. 3D 内容

- 基本几何体：`MeshResource.createBox(Vector3, cornerRadius) / createSphere(r) / createCylinder(height, r) / createCone(height, r) / createPlane / createCapsule / createTorus`，配合 `UnlitMaterial.create(BlendingMode)` 或 `PhysicallyBasedMaterial`，再用 `ModelEntity(mesh, material)` 包起来。【API】【模拟器✓】本工程的占位全部用 Unlit 材质，不依赖 IBL。
- GLB：`Entity.load(assets.openFd("models/x.glb"), ModelFormat.GLTF)`，Gradle 里要给 glb 加 `noCompress`。【API】【模拟器✓】资产会话放的 `cat.ukiyo-white.glb` 已经加载成功，原始高 0.32 m。
- 2D 面板挂在实体上：`SpatialView(attachments = { AttachmentPanel(key, size, alignment) { Compose } }, initial = { content, att -> att.entity(key) })`；`panelSize(w, h, LengthUnit.Meters)` 用米换算面板尺寸。【API】【模拟器✓】台词气泡就是这么挂的。
  - 坑：面板会继承父实体的朝向。背对观众的猫（白猫朝窗外）会把气泡带成反面。所以气泡挂在站的 group 上，每帧把位置移到说话的那只猫头顶。
- 坐标：`entity.convertPositionTo(Vector3, otherEntity)` / `convertPositionFrom`。本工程靠它把站内坐标的手势目标（窗口、针脚、玻璃）换算成世界坐标。【API】【模拟器✓】只验证到「目标随站一起移动」这一步。
- 官方示例的 `ibl.ktx` 和图标在本机 checkout 里只是 Git LFS 指针（没拉 LFS），所以没有拷进来。

## 5. 模拟器能做到哪一步

| 项 | 结论 |
|---|---|
| 启动 | 没有官方命令行。本次是照 `~/.pico/cli/emulator-state.json` 里记的参数直接起的：`ANDROID_AVD_HOME=~/.pico/avd ANDROID_SDK_ROOT=…/6.2/emulator/system-images ANDROID_SDK_HOME=~/.pico ./emulator -avd Pico_Emulator_6_2`。之后 `adb` 能看到 `emulator-5554` 【模拟器✓】 |
| 截图 | `adb exec-out screencap -p` 可以用，拍到的是 2160² 的单眼画面 【模拟器✓】 |
| 点空间窗口 | `adb shell input tap` **点不到**空间窗口里的按钮 【模拟器✓】。所以 debug 包里加了广播命令（见 README），用来驱动展线 |
| 头部移动 | 键盘 WASD/QE、右键拖动；只能人手操作，脚本控制不了。所以截图时用 `view` 命令把整站往后推 |
| 手部追踪 | 文档的说法：电脑摄像头加 Setting → Labs → Hand Tracking，只在眼手模式下生效，近场「初步支持」。【文档】[emulator-handtracking](https://developer.picoxr.com/document/spatial-toolkit/emulator-handtracking/)。本机配置 `handtracking/hand_depth_runtime.conf` 里写的是 MediaPipe、`num_hands = 1`，也就是**摄像头一次只追一只手**。双手按玻璃、拍手在模拟器上验证不了。Ctrl+Shift 的「双手模拟」只是镜像出一只手来测双手捏合缩放，不是真双手骨骼。**本次没有开摄像头手部追踪**，手部帧数一直是 0，全部手势都用调试按钮或广播模拟 |
| 平面 / 锚点 | 模拟器的调试界面能显示平面、锚点和网格；本机还带了 `Track_horizontal_plane` 等几个宏（文档里没写）。本工程没用这些功能 |
| 不支持 | 身体追踪、物体追踪、SpatialML、8K/HEVC、注视点渲染 【文档】 |

## 6. 与总纲的冲突或缺口（要 duami 定）

1. **「有布景时叠在实物上」需要一个对位步骤**。SDK 识别不了具体的实物（窗框、树干、展柜）：SpatialML 能跑自己的模型，但要真机，而且模拟器不支持。平面检测只能给出 TABLE、WALL 这类语义平面。现在每站在进站那一刻放到观众正前方，和实物没有关系。备选做法：
   - A. **工作人员校准模式**（推荐）：布展时在每件实物前捏住虚拟替身拖到实物上，再用 `WorldTrackingManager.createAnchor` 存下来，以后每次启动自动对齐。锚点会持久化。
   - B. 平面检测吸附：窗台吸到 TABLE 平面，玻璃吸到最近的竖直平面。全自动，但不准。
   - C. 不对位：布景只当氛围，交互全在虚拟替身上（也就是提交版现在的做法）。
2. **一个房间里怎么「走」五站**：现在是每到一站就把新的布景放在观众当下的正前方，观众原地转身也能走完。如果要沿真实路线走，需要上面的 A 方案，每站一个锚点。
3. 拍手、双手按玻璃在模拟器上只能用按钮验证，**提交版录屏里要说明这两项是真机录的，或者是模拟操作**。
4. 猫爪手环（ESP32 + 蓝牙）：SDK 没有专门的接口。理论上走 Android 的 BLE API 就行（PICO OS 是 Android 36），没验证过，这一版也没做。
