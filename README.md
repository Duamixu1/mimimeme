# 活展 · 九命猫

在展品前，让展品里的猫活过来：读它、问它、看它怎么被做出来、走进它的时代，再把它放出来，跑到你身边的人和物上。

「活展」是一条博物馆可以反复用的管线：给一件展品和馆方资料，打包成一份 `exhibit.json` 加一个素材文件夹，头显里的应用和网页都只读这份配置。第一个案例是展览「九命猫」，四只来自不同博物馆的猫：

| 展品 | 收藏 | 类型 |
|---|---|---|
| 歌川广重《名所江户百景 · 浅草田甫酉の町詣》1857（窗边的白猫） | 大都会艺术博物馆 | 木版画 |
| 盖尔-安德森猫，埃及晚期 | 大英博物馆 EA 64391 | 青铜像 |
| 卞相璧《猫雀图》，朝鲜王朝 18 世纪 | 韩国国立中央博物馆 | 绢本设色 |
| 《猫纹贴布被》（Cat quilt），约 1850 | 大都会艺术博物馆 美国馆 | 纺织品 |

参赛：PICO Space Program 2026 · Spatial SDK 赛道。

## 目录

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

PICO 头显版（Kotlin · Spatial SDK）从 W1 开始开发，复用 `web/public/exhibits/` 里的配置。

## 运行网页体验版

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
