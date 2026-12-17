# 活展·画中猫

## PICO 分支使用说明

- [候选 15 · 稳定版](https://github.com/Duamixu1/mimimeme/tree/3fe91f7ee5732b81456d525d58f433dc1f6ef371)对应双画短展和五站夜游。模拟器连续运行 30 分 24 秒，完成 64 轮短展和 1 轮夜游。需要复现验收包时请使用该提交。
- 本分支后续提交在 Debug 构建中加入「互动实验」。可以选蓝衣或橙衣模拟双人交叉，观看本地短片，或录音回听。真实相机一次只提供一组肩点，尚未在头显完成真人交叉测试。语音服务尚未接入。Release 构建不包含实验入口、实验相机模型和短片。
- [四馆地图和房间导航](https://github.com/Duamixu1/mimimeme/tree/fb6d81d2c1ceae067c994bc2d2a719f1854df9a1/web)保留在原来的网页目录。[11 月网页体验版](https://github.com/Duamixu1/mimimeme/tree/a10cf3c4e2f5edc516497d73e772dc767bf110fc/web)也可独立查看。

PICO Space Program 2026 · Spatial 空间应用创作。观众伸手唤出海报上的黑猫，再摊掌接住一只蝴蝶。每一景只让一只立体猫回应观众。

## PICO 头显体验

1. 从展签选择「开始 · 画中猫」。按系统提示授予手部追踪和空间数据权限。
2. 在斯坦伦《黑猫巡演》前向前伸手并稍停。切到闵贞《猫蝶图》后手心向上，等蝴蝶落下。需要帮助时可以点「看示范」。
3. 回到首页，选择「熊手之夜 · 五站」。从江户窗边出发，去首尔接雀、纽约描线、伦敦触碰玻璃，最后回到窗边合拍。

### 构建 Android 应用

从仓库根目录运行。已验证的本地环境为 JDK 21、Android SDK 35、Gradle Wrapper 8.13 和 PICO Spatial SDK 6.2.8，目标架构为 arm64-v8a。先设置 `ANDROID_HOME` 和 `JAVA_HOME`。首次构建需要下载依赖。

```sh
./gradlew :app:testDebugUnitTest :app:testReleaseUnitTest :app:assembleDebug :app:assembleRelease
```

可安装的调试包位于 `pico/app/build/outputs/apk/debug/app-debug.apk`。本地 Release 默认未签名。脚本和模型由 Gradle 从仓库内复制，无需启动网页服务或提供对话 API 密钥。原画与展签出处见 [两画短展](pico/app/src/main/assets/gallery/tour.json) 和 [夜场](pico/app/src/main/assets/exhibits.json)。

本次 PICO 展线以手势和空间交互为主。网页的问答、展品视频和手机摄像头跟随均不计入头显交付功能。模拟器演示使用调试输入，头显新版手势与落点尚待实测。

## 配套网页 · 九命猫

在展品前，让展品里的猫活过来：读它、问它、看它怎么被做出来、走进它的时代，再把它放出来，跑到你身边的人和物上。

「活展」是一条博物馆可以反复用的管线：给一件展品和馆方资料，打包成一份 `exhibit.json` 加一个素材文件夹，头显里的应用和网页都只读这份配置。第一个案例是展览「九命猫」，四只来自不同博物馆的猫：

| 展品 | 收藏 | 类型 |
|---|---|---|
| 歌川广重《名所江户百景 · 浅草田甫酉の町詣》1857（窗边的白猫） | 大都会艺术博物馆 | 木版画 |
| 盖尔-安德森猫，埃及晚期 | 大英博物馆 EA 64391 | 青铜像 |
| 卞相璧《猫雀图》，朝鲜王朝 18 世纪 | 韩国国立中央博物馆 | 绢本设色 |
| 《猫纹贴布被》（Cat quilt），约 1850 | 大都会艺术博物馆 美国馆 | 纺织品 |

### 网页目录

```
docs/            架构与分工、Tripo 资产清单、参考资料
web/             网页体验版（Vite + Three.js + MediaPipe）
  src/app/       主流程、窗口、Stage（沉浸度合成、放它出来）
  src/cat/       程序化的猫和猫像
  src/worlds/    四个时代的场景，以及放出来时飞进现实的道具
  src/ar/        摄像头、物体检测、展品识别、视线
  src/chat/      和猫对话
  server/        开发服务器里的对话接口（代理 Claude）
  public/exhibits/  四件展品的 exhibit.json、资料和图片
```

### 运行网页体验版

```bash
cd web
npm install
npm run dev
```

打开 http://localhost:5199 。

- 不给摄像头权限也能体验：页面会换成一间画出来的演示展厅。
- 用摄像头：点右上角「打开摄像头」，对准四件展品任意一件的原作、打印件或另一块屏幕上的图。
- 在线对话：在 `web/.env.local` 写一行 `ANTHROPIC_API_KEY=...`（这个文件不进仓库），重启开发服务器。没有凭证时，猫用 `exhibit.json` 里的预设回答。对话用 Claude Opus 5.5，被安全策略拒答时由服务端自动换模型接着答。
- 手机上用摄像头需要 HTTPS，局域网调试要配证书，或者部署到 HTTPS 地址。

调试页：`/dev/cat.html`（猫）、`/dev/world.html?w=edo`（场景）、`/dev/ar.html`（视觉）。

分享版：`node scripts/build-share.mjs` 输出到 `web/dist-share/`，是不带摄像头和识别模型的静态页面，可以发布成 Claude Artifact（对话用 Claude 的 sample 能力）或放到任何静态托管上。

## 图片与资料

展品图片来自各馆开放图像和维基共享资源，作者与许可写在每件展品的 `exhibit.json` 的 `credit` 和 `sources` 里。比赛作品，非商用。
