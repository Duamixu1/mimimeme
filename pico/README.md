# 熊手之夜 · PICO Spatial SDK 应用

「活展 · 九命猫」参加 PICO Space Program 2026（Spatial SDK / Kotlin 赛道）的头显端。展线总纲见 [`../docs/展线·熊手之夜.md`](../docs/展线·熊手之夜.md)：白猫替出不去的主人逛酉之市，走江户 → 首尔 → 纽约 → 伦敦 → 回到窗边五站。每站做一个手部动作，带回一件吉祥物挂到熊手上。

SDK 能力、权限、模拟器边界，以及和总纲冲突的地方，写在 [`docs/SDK笔记.md`](docs/SDK笔记.md)。

![回到窗边：熊手挂高、三个画框亮起](docs/screenshots/12-home-07-done.jpg)

## 目前进度（2026-11-20）

- [x] 工程以官方示例 WelcomeSpace 为基础，Spatial SDK BOM 6.2.8，能在 PICO Emulator 6.2.1 上构建、运行
- [x] 站点状态机：读剧本会话的正式稿 `docs/剧本/script.json`（98 拍），按 trigger 推进；每次等手势有两级超时（先提示，再由猫替观众做完），展线永远不会卡住
- [x] 剧本可直接替换：构建时自动拷进 APK；也可以 `adb push` 到设备上不重装，见「换剧本」
- [x] 台词气泡：用 `AttachmentPanel` 挂在说话的猫头顶（旁白挂在画框上方）；`textProp` 在调试页「有实物布景」时切换
- [x] 五个手势识别器：reach、palm-up、trace、press-glass、clap（能数手締め 3-3-3-1）。每个都有单元测试，可以单独开关；调试面板显示实时状态，并带模拟按钮
- [x] 剧本的 54 个 anim、32 个声音全部有映射：已实现 24、近似 26、占位 4；声音文件到了自动播放。对照表见 [`docs/动作音效对照.md`](docs/动作音效对照.md)
- [x] 五站虚拟替身：江户格子窗（含窗外富士和去酉之市的人）、首尔老树（爬树的猫、麻雀）、纽约绗缝架（布猫和针脚）、伦敦玻璃展柜（青铜猫、日出）、回到窗边。四只猫都已经换成资产会话的 Tripo 模型：白猫、首尔虎斑（爬树的和树下的共用）、红布猫、青铜猫。**红布猫是待修版本**：头的左侧多印了一张脸，等 duami 定怎么修
- [x] 资产槽位：`../assets/models/<槽位>.glb` 有文件就自动换上，没有就用占位几何体
- [x] 多窗口：展签窗（当前站、作品信息、台词、调试）+ 熊手窗（吉祥物，点「挂上」触发 `item:<id>`）+ Stage，三个同时开着
- [x] 模拟器上从江户走到结尾，控制台无崩溃，截图在 [`docs/screenshots/`](docs/screenshots/)，日志在 [`walkthrough-log.txt`](docs/screenshots/walkthrough-log.txt)
- [ ] 真机：手势阈值、坐标系、透视下的观感，见下方「要真机验证的清单」
- [ ] 实物对位（A/B/C 方案待定）、音效文件、猫的骨骼动画、熊手拿在观众左手里（现在挂在墙上 + 熊手窗）

## 构建

**Gradle 工程根在仓库根目录**（`settings.gradle.kts`、`gradlew` 都在 `huozhan/` 下），app 模块的源码在 `pico/app`。这是 Vibe Lab 云打包的要求：工程根必须是仓库根；Gradle wrapper 8.13、AGP 8.13.x；云端用 JDK 17 构建，项目的 Java/Kotlin target 不能超过 17（我们是 11）；`./gradlew assembleRelease` 要产出唯一一个 release APK，不配签名（平台统一签）。详见 [Vibe Lab 提交要求](https://developer.picoxr.com/document/distribute/pico-vibelab-requirements/)。

本机用 JDK 17–23 都行（Gradle 8.13 不支持在 JDK 25 上运行，Android Studio 自带的 JBR 25 不能用）。还需要 Android SDK（compileSdk 35）。

```bash
cd huozhan            # 仓库根
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
./gradlew :app:assembleDebug          # 产物 pico/app/build/outputs/apk/debug/app-debug.apk
./gradlew :app:testDebugUnitTest      # 状态机（正式稿 + 占位稿）和手势识别的单元测试
./gradlew assembleRelease             # 和云打包一样的命令，产物 pico/app/build/outputs/apk/release/app-release-unsigned.apk
```

`local.properties` 里写 `sdk.dir=…`（放在仓库根），这个文件不进仓库；也可以只设环境变量 `ANDROID_HOME`。用 Android Studio 时打开仓库根目录。

## 在模拟器上跑

1. 用 Android Studio 的 PICO 面板启动模拟器，或者在命令行里起（参数取自 `~/.pico/cli/emulator-state.json`）：
   ```bash
   cd ~/Library/PICO/sdk/6.2/emulator && ANDROID_AVD_HOME=~/.pico/avd ANDROID_SDK_ROOT=$PWD/system-images ANDROID_SDK_HOME=~/.pico ./emulator -avd Pico_Emulator_6_2
   ```
2. 安装、授权、启动：
   ```bash
   adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```
   ```bash
   adb shell pm grant com.huozhan.kumade com.picovr.permission.HAND_TRACKING
   ```
   ```bash
   adb shell am start -n com.huozhan.kumade/.platform.LaunchActivity
   ```
3. 在展签窗点「开始展线」：打开 Stage（Mixed 透视）和熊手窗，进入江户站。
4. 手势：点展签窗右上角「调试」，每个识别器后面都有「模拟」按钮，拍手另有「手締め」按钮按 3-3-3-1 的节奏模拟。也可以在模拟器的 Setting → Labs 打开摄像头手部追踪，但摄像头**一次只追一只手**，所以双手按玻璃和拍手只能用按钮。
5. 吉祥物：猫递过来之后，熊手窗里会出现「挂上」按钮。

### 用脚本走一遍（截图用）

模拟器里 `adb shell input tap` 点不到空间窗口，所以 debug 包注册了一个广播接收器（release 包不注册）：

```bash
adb shell am broadcast -a com.huozhan.kumade.DEBUG --es cmd start
```
```bash
adb shell am broadcast -a com.huozhan.kumade.DEBUG --es cmd gesture --es arg reach
```

可用命令：`reload`（重读剧本）、`prop on|off`（有实物布景的台词）、`start`、`full`（Full 全虚拟）、`close`、`gesture <reach|palm-up|trace|press-glass|clap>`、`tejime`、`hang <sparrow-feather|red-heart|scarab>`、`skip`、`jump <0-4>`、`debug on|off`、`recenter`、`view <米>`（把整站往后推，模拟器相机固定时拍全景用）、`hide` / `show`（最小化或恢复两个窗口）、`restart`。

把五站走完并截图。脚本盯着日志里的「等待：…」替观众做手势 / 挂吉祥物，不依赖节拍 id，剧本换版也能用；`IDLE=1` 时什么都不做，用来验证提示和替做能走完：

```bash
tools/walkthrough.sh docs/screenshots
```

## 在真机上跑

1. 打开 PICO 设备的开发者模式和 USB 调试，连上电脑，用 `adb devices` 确认能看到设备。
2. `adb install -r app/build/outputs/apk/debug/app-debug.apk`，或者在 Android Studio 里 Run。
3. 第一次点「开始展线」会弹出手部追踪权限，要允许。拒绝的话，展线照样能走：手势全部走超时节拍，或者用调试按钮。
4. 站在 2 × 2 m 的空地上。每进一站，布景会出现在你当前面朝方向的正前方 0.7–0.9 m。位置不对就点调试页的「重新摆放」。
5. 调试页打开时，Stage 里会出现绿点（掌心）和黄点（食指尖）。用它们核对追踪坐标和布景坐标是不是重合，还有一块 HUD 显示识别器状态。

## 要真机验证的清单

| # | 项 | 怎么看 | 不对时改哪里 |
|---|---|---|---|
| 1 | 手部关节坐标和 Stage 实体坐标在同一个空间 | 打开调试，看绿点和黄点是否贴着真手 | `tracking/HandSource.kt` 做一次坐标换算 |
| 2 | 掌心法线方向（左右手） | 摊掌时调试页「摊开手掌」那一行的「朝上」应接近 1 | `gesture/HandFrame.kt` 的 `palmNormal` 符号 |
| 3 | 伸手阈值 0.42 m、窗外区域 | 不同身高的人伸手出窗都能触发，站着不动不会误触 | `ReachRecognizer`、`Props.edo` 的 `reachZone` |
| 4 | 摊掌保持 0.8 s、张开 6 cm | 麻雀能落下，握拳时不会落 | `PalmUpRecognizer` |
| 5 | 描针脚：近场精度、5 cm 半径 | 15 个针脚能描完，金色进度跟手 | `TraceRecognizer`、`Props.newyork` 的针脚点 |
| 6 | 双手按玻璃：法向距离 −3～+6 cm | 两手都贴上 1 s 触发 | `PressGlassRecognizer` |
| 7 | 拍手：两掌相碰时会不会丢追踪；手締め节奏 | 正常速度拍 3-3-3-1 能过；轻轻合掌不算 | `ClapRecognizer`（已有「快速合拢后丢手也算一拍」的兜底） |
| 8 | Mixed 透视下手部追踪有数据，`supportState` 是 SUPPORTED | 调试页第一行 | `NightLauncher.open` 的 style |
| 9 | 运行时权限弹窗能弹出来 | 首次点「开始展线」 | `LabelWindow.openNight` |
| 10 | 布景摆放距离、气泡大小和可读性 | 戴上头显看 | `StationProps.standOff`、`NightStage` 的 `panelSize` |
| 11 | 熊手窗出现在展签窗右边 | 开始展线时 | `Main.kt` 的 `placement` |
| 12 | 帧率和开场卡顿：四只猫 GLB（各约 1.9 万面、0.9–1 MB）+ 几百个占位件 | 观感，或 `adb shell dumpsys gfxinfo`；打开 Stage 时不应弹「无响应」 | 资产减面；`ModelSlots.preload` / `Geo` 网格缓存 |

### 开场卡顿（ANR）

四只猫模型到齐后，模拟器上打开 Stage 弹过一次「熊手之夜 isn't responding」。原因是整套布景都在主线程上同步搭建，主线程卡了 5 秒以上：8 次 GLB 加载，加上几百次网格创建。已修：
- 每个 GLB 只用 `Entity.loadSuspend` 异步加载一次，之后 clone 复用
- 相同参数的网格和材质只创建一次
- 每搭完一站让出一次主线程

现在从打开 Stage 到摆好第一站约 1.7 秒。`tools/walkthrough.sh` 结束时也会检查 ANR。

## 结构

```
app/src/main/
  assets/anim-map.json           剧本 anim / sfx → 头显端动作的映射
  assets/exhibits.json           展签窗的作品信息
app/src/placeholder/script.json  占位剧本（仓库里没有 docs/剧本/script.json 时才用）
  java/com/huozhan/kumade/
    Main.kt                      三个容器：展签窗、熊手窗、Stage
    script/Script.kt             script.json 数据模型和解析
    tour/TourEngine.kt           站点状态机（纯 Kotlin，可单测）
    tour/TourStore.kt            进程内单例：剧本 + 状态机 + 手势，用 StateFlow 给三个容器共享
    tour/AnimMap.kt              anim / sfx id 映射（数据在 assets/anim-map.json）
    audio/AudioCues.kt           音效、环境声、盖章声（assets/sfx/ 有文件就播）
    gesture/                     Vec3、HandFrame、五个识别器、GestureHub（纯 Kotlin，可单测）
    tracking/HandSource.kt       SDK 手部 / 头部追踪 → HandFrame
    stage/                       Stage 内容：StageScene（摆放、气泡、动画）、Props（五站占位）、ModelSlots（GLB 槽位）
    ui/                          展签窗、熊手窗、气泡、调试读数
    platform/                    Application、LaunchActivity、debug 广播命令
tools/walkthrough.sh             模拟器上把五站走完并截图
tools/anim_table.py              生成 docs/动作音效对照.md
docs/SDK笔记.md                  SDK 能力和限制
```

### 换剧本

剧本以剧本会话的 `docs/剧本/script.json` 为准（格式和语义见 `docs/剧本/动作与音效清单.md`，`docs/剧本/check.py` 校验）。三种换法：

1. **重新构建**：`./gradlew :app:assembleDebug` 会把 `docs/剧本/script.json` 拷进 APK；仓库里没有这个文件时，用占位稿 `app/src/placeholder/script.json`。
2. **不重装**：把文件推到设备上，然后在调试页点「重载剧本」，或者发 `reload` 广播：
   ```bash
   adb push ../docs/剧本/script.json /sdcard/Android/data/com.huozhan.kumade/files/script.json
   ```
   ```bash
   adb shell am broadcast -a com.huozhan.kumade.DEBUG --es cmd reload
   ```
   设备上有这个文件时优先用它；要退回 APK 里的版本就把它删掉。
3. 剧本里新增 anim / sfx id：在 `app/src/main/assets/anim-map.json` 里加一行映射（不加也能跑，只是不动、不响，并会在日志里列出来），然后运行 `python3 tools/anim_table.py` 重新生成对照表。`FormalScriptTest.everyAnimAndSoundIsMapped` 会检查有没有遗漏。

### script.json

字段：`{ version, stations:[ { id, title, time, ambience, stamp, next, beats:[ { id, trigger, speaker, text, textProp, anim, sfx, next, hold, waits, force, cue } ] } ] }`。站的顺序按 `station.next` 串起来。

`trigger` 可以是这些：
- `enter`
- `after:<id>`
- `timer:<秒>`
- `gesture:reach|palm-up|trace|press-glass|clap`
- 拍手可以带参数：`gesture:clap:10` 表示拍满 10 下，`gesture:clap:3-3-3-1` 表示按这个节奏
- `item:<id>`

推进规则（照 `docs/剧本/动作与音效清单.md`「等待和超时」，实现在 `tour/TourEngine.kt`）：
- 一拍播完（加上 `hold`）接 `next`。
- 接上的是 `gesture:` / `item:` 节拍 G 时开始等待计时，同时把吉祥物递到观众面前。
- 到时间就播 `timer:N` + `waits: G` 的提示：不带 `force` 的播完接着等，计时不清零；带 `force` 的播完直接播 G，由猫替观众做完。
- 提示播着时观众做了手势，这句播完就接 G。
- 猫还没说完时观众就照做了，也会记下来，等待一开始就触发。
- 不带参数的 `gesture:clap` 表示 3 秒内拍手 ≥ 3 下；`gesture:clap:first` 表示第一下拍手就开播（会打断还没说完的号召句或提示，让音效从观众这一下起拍）。
- `gesture:reach:high` 要求手高过头；`gesture:trace:outline` / `gesture:trace:heart` 选纽约的两条路径。不带参数时兜底：`home` 站的 reach 按举高判，trace 按出现顺序。

旧占位稿的这些写法仍然兼容（正式稿没用到）：
- `station.exhibit`：展签信息
- `station.item`：这一站带回的吉祥物
- `beat.give`：递出吉祥物
- `beat.timeout`：等待的秒数，默认 40
- `beat.fallback`：超时后播哪一拍；不写就照常播这一拍
- `beat.hint`：等待时的提示文字
- `beat.duration`：台词显示多久，不写按字数估

`speaker` 认 `narrator`、`white-cat`、`seoul-climber`、`seoul-sitter`、`quilt-cat`、`bastet`。认不出的一律挂在白猫身上。展签窗读 `station.exhibit`；剧本里没有这个字段时，用 `app/src/main/assets/exhibits.json` 按站 id 兜底。

### 资产槽位

把 `../assets/models/<槽位>.glb` 放好，重新构建就会被拷进 APK，不用改代码。约定和 `docs/Tripo资产清单.md` 一致：面朝 +Z，原点在底面中心，单位米；代码会再按目标高度等比缩放。

用到的槽位（2026-11-20 已到的标 ✓）：
- 猫：`cat.ukiyo-white` ✓、`cat.joseon-tabby` ✓、`cat.quilt-red` ✓（待修版本）
- 猫像：`statue.gayer-anderson` 还没有；没有时先用青铜色的活猫 `cat.bastet-bronze` ✓ 顶上
- 布景：`edo.kumade`、`edo.lattice-window`、`joseon.old-tree`、`america.quilt-frame`
- 结尾 `frames:awaken` 的三个小画框也用这些猫模型

模型的摆法（`stage/Props.kt`）：
- 首尔爬树的猫：先转 180°，再绕 X 转 +90°，竖着贴在树干朝观众那面，头朝上、背朝观众。没有骨骼，「回头看」用整只左右摆代替。
- 红布猫：先转 +90°，再绕 X 转 +90°，侧躺在被面上，头朝 +X；`quilt:peel-off` 时两层旋转回到 0，站起来面朝观众。
- 青铜猫：站在展柜里，高 0.42 m。

## 版权

工程骨架改自 PICO 官方示例 WelcomeSpace（Apache 2.0）。四件展品的图像授权见 `../web/public/exhibits/*/knowledge.md` 和资产清单。
