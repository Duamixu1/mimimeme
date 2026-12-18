# 跟着咪去看展 · 网页架构

网页从四座博物馆的沙盘开始。照片展厅给出猫叫和爪印，作品展签用一个问题指向一处细节，问答、短片和三维场景让观众继续探索。参见[网页导览](跟着咪去看展·网页导览.md)。

网页读取 `web/public/exhibits` 和 `web/public/tour/rooms`。PICO 短展读取 `pico/app/src/main/assets/gallery/tour.json`，五站夜游从 `docs/剧本/script.json` 构建，采用独立的手势流程。两端共用作品出处和叙事方向。

| id | 展品 | 收藏 | 类型 | 场景 world | 猫的画风 cat style |
|---|---|---|---|---|---|
| `edo-white-cat` | 歌川广重《名所江户百景 · 浅草田甫酉の町詣》1857 | 大都会艺术博物馆 JP60 等 | 木版画 | `edo` | `ukiyo-white` |
| `egypt-bastet` | 盖尔-安德森猫，埃及晚期（约前 600 年） | 大英博物馆 EA 64391 | 青铜立像 | `egypt` | `bastet-bronze` |
| `joseon-cat-sparrows` | 卞相璧《猫雀图》，朝鲜王朝 18 世纪 | 韩国国立中央博物馆 | 绢本设色 | `joseon` | `joseon-tabby` |
| `america-cat-quilt` | 《猫纹贴布被》（Cat quilt），约 1850 | 大都会艺术博物馆 美国馆 | 纺织品 | `america` | `quilt-red` / `quilt-green` |

## 目录

```
web/
  index.html            主应用（app 负责）
  src/core/style.js     共享画风工具：toon 材质、墨线描边、渐变天空、纸纹（已写好，所有人复用，不要改接口）
  src/tour/             沙盘地图、纸面、展厅照片与声音线索
  src/cat/              角色师：程序化猫 + 青铜猫像
  src/worlds/           四个时代场景 + 邀咪来身边时出现的道具
  src/ar/               视觉工程师：相机、物体检测、展品识别、视线停留
  src/chat/             对话（app 负责）
  src/app/              主流程、窗口、沉浸度合成（app 负责）
  public/exhibits/<id>/ 内容编辑：exhibit.json、knowledge.md、图片
  public/models/        MediaPipe 模型（已放好）：efficientdet_lite0.tflite、mobilenet_v3_small.tflite
  public/mediapipe/     MediaPipe wasm（已放好）
  dev/                  各角色自己的调试页（cat.html、world.html、ar.html）
```

开发服务器：`cd web && npm run dev`，端口 5199。调试页地址如 `http://localhost:5199/dev/cat.html`。

## 通用约定

- three.js 0.170，`import * as THREE from 'three'`，插件从 `three/addons/...` 导入。
- 单位米，Y 朝上，地面 y=0。
- 角色和时代场景使用程序化几何与贴图。地图小楼优先用 GLB，加载失败时保留程序化小楼。展厅照片的路径和署名来自房间配置。
- 性能预算（手机和一体机都要能跑）：一个场景 ≤ 250 个 draw call、≤ 30 万三角面，不开阴影贴图，灯光 ≤ 4 个。
- 画风：
  - 江户：浮世绘平涂，`toon()` + `inkAll()` 墨线，天空用 `skyDome()` 的蓝→橙「ぼかし」渐变。
  - 埃及：石灰岩、彩绘、青铜和金，可用 `metal()`；整体比江户更写实一点，但仍然低多边形。
  - 朝鲜：绢本设色，淡彩、留白、柔和的墨线，`paperTexture({base:'#e8dcc0'})` 当绢底。
  - 美国：1850 年代贴布被，红（#b8322f）绿（#3f7a3a）两色布料，白棉底，针脚线。
- 每个模块导出的对象都带 `dispose()`，并在 `update(dt, t)` 里做动画（dt、t 单位秒）。
- 不要运行 git 命令；不要改别人目录里的文件；要改 `src/core/style.js` 的接口先在报告里提出来。

## 接口

### 角色：`src/cat/index.js`

```js
import { createCat, createStatue, CAT_STYLES } from './cat/index.js';

const cat = createCat({ style: 'ukiyo-white', scale: 1 });
// cat.object: THREE.Object3D，原点在四脚中间的地面上，面朝 +Z；成年猫肩高约 0.25 m
cat.setState('idle');   // 'idle' | 'sit' | 'walk' | 'run' | 'sleep' | 'groom' | 'paw' | 'perch' | 'pounce' | 'look'
await cat.walkTo(new THREE.Vector3(1, 0, 2), { speed: 0.6 });   // 走过去，到了 resolve
await cat.jumpTo(new THREE.Vector3(0, 0.45, 1), { height: 0.4, duration: 0.7 }); // 抛物线跳，落地后进入 sit
cat.lookAt(worldPos);   // 头转向
cat.say?.('…');         // 可选，不实现也行（气泡由 app 画）
cat.update(dt, t);
cat.dispose();

const statue = createStatue({ kind: 'gayer-anderson' }); // THREE.Object3D，青铜坐猫像，含金耳环、鼻环、胸前圣甲虫护身符，底座；原像高 42 cm
CAT_STYLES // ['ukiyo-white','bastet-bronze','joseon-tabby','quilt-red','quilt-green']
```

### 场景：`src/worlds/<name>.js`，名字为 edo / egypt / joseon / america

```js
import { buildWorld, buildReleaseProps } from './worlds/edo.js';

const world = buildWorld({ quality: 'high' | 'low' });
// world.group: THREE.Group，整个场景，半径 ≤ 40 m
// world.background: THREE.Color | THREE.Texture | null；world.fog: THREE.Fog | null
// world.spawn: { position: Vector3, target: Vector3 }   观众进场的位置（眼高 1.6）和看向哪里
// world.catSpots: [{ id, label, position: Vector3, state }]  猫可以去的点，state 是它到那里后的动作
// world.hotspots: [{ id, label, position: Vector3 }]         场景里可点的故事点，id 对应 exhibit.json 的 hotspots/sceneOnly
// world.update(dt, t); world.dispose();

const props = buildReleaseProps();
// 「邀咪来身边」时从作品飞进展厅的元素（江户：熊手发簪、萤火；朝鲜：麻雀群；埃及：金色安卡、莲花；美国：布料郁金香、心、鸟）
// props.group: THREE.Group；props.emit(origin: Vector3, dir: Vector3) 从画的位置喷出；props.update(dt, t)；props.dispose()
```

### 视觉：`src/ar/index.js`

```js
import { startCamera, createObjectDetector, createExhibitRecognizer, createGaze } from './ar/index.js';

const cam = await startCamera(videoEl, { facingMode: 'environment' }); // 失败时抛错，app 退回「无相机演示」
const det = await createObjectDetector();       // MediaPipe ObjectDetector，模型 /models/efficientdet_lite0.tflite
det.detect(videoEl, nowMs) → [{ label: 'person', semantic: 'HUMAN', score, box: { x, y, w, h } }] // box 是 0–1 归一化
// COCO → PICO 平面检测语义：person→HUMAN, chair/bench→CHAIR, couch/bed→SOFA, potted plant→PLANT,
// tv/laptop/cell phone→SCREEN, dining table→TABLE, cat→CAT, dog→DOG, book/vase/cup/clock 等→OBJECT
const rec = await createExhibitRecognizer(exhibits); // MediaPipe ImageEmbedder，模型 /models/mobilenet_v3_small.tflite
rec.recognize(videoEl) → { id, score } | null    // 对准真画、印刷品或另一块屏幕上的画都能认
const gaze = createGaze({ dwellMs: 1000 });      // 视线：桌面用鼠标位置，手机用屏幕中心准星
gaze.update(pointer, boxes, dt) → { hover, progress, dwell }   // dwell 触发时返回被盯住的 box
```

### 展品配置：`public/exhibits/<id>/exhibit.json`

网页独立使用。字段沿用原型（`docs/ref/prototype-exhibit-edo.js`），并增加：`kind`（print/statue/painting/textile）、`world`、`cat.style`、`image`（原图文件名）、`credit`、`museum`、`release.props`、`video.slides`、`sources`。`index.json` 列出所有展品 id 和顺序。

## 初版分工记录

| 角色 | 负责 | 交付 |
|---|---|---|
| 主程（app） | 主流程、窗口 UI、对话、沉浸度合成、集成、PRD | `index.html`、`src/app`、`src/chat` |
| 角色师 | 猫和猫像 | `src/cat`、`dev/cat.html` |
| 场景师 A | 江户、朝鲜 | `src/worlds/edo.js`、`src/worlds/joseon.js`、`dev/world.html` |
| 场景师 B | 埃及、美国 | `src/worlds/egypt.js`、`src/worlds/america.js`（共用 `dev/world.html`，由场景师 A 创建；B 若先到可以先建） |
| 视觉工程师 | 相机、检测、识别、视线 | `src/ar`、`dev/ar.html` |
| 内容编辑 | 四件展品的资料、人设、问答、行为台词、图片 | `public/exhibits/*` |
