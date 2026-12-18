# 跟着咪去看展 · 3D 资产

这里收录[白猫的夜行记](../docs/展线·白猫的夜行记.md)等场景使用的模型、制作记录和检查工具。PICO 构建从 `assets/models/` 复制模型。网页地图的小楼在 `web/public/models/`，四位向导和时代场景由网页端绘制。

## 规格（头显和网页共用）

- GLB，Y 朝上，单位米。
- 猫面朝 +Z，原点在四只脚中间的地面上；道具和场景大件的原点在底面中心。
- 三角面上限：猫 ≤ 2 万，道具 ≤ 1 万，场景大件 ≤ 3 万。贴图 ≤ 2048²。
- 每件资产另留一份高精版在 `hd/`（朝向、缩放、原点相同，不减面，原贴图），不进应用。

## 目录

| 路径 | 内容 |
|---|---|
| `models/<槽位>.glb` | 给应用用的成品 |
| `hd/<槽位>.glb` | 高精版（几十 MB，留给 3D 打印、特写、重新减面；不进应用） |
| `reports/<槽位>.json` | 每次减面的报告：面数、尺寸、贴图、文件大小、是否在规格内 |
| `review/viewer.html` | 查看器：网格、原点（红点）、+Z 箭头（蓝）、面数和贴图检查、脸和尾巴特写按钮、线框 |
| `review/shots/` | 检查时的截图 |
| `tools/lod.py` | 可复用的减面脚本（Blender 后台运行） |
| `tools/views.py` | 六视图接触表（Blender 后台运行） |
| `tools/cat_views.py` | 重画没画正的三视图（Tripo generate_image，每张约 10 积分） |
| `tools/cat_model.py` | 三视图 → Tripo multiview_to_model（每只约 60 积分），高模放 `cats/<槽位>/model.glb` |
| `tools/sheet.py` | 把几张图拼成对照表 |
| `cats/<槽位>/` | 猫的三视图：`*-v1.png` 第一版（猫设定图会话），`*-v2.png` 重画版；确认后的定稿叫 `front/side/back.png` |
| `tools/prop_model.py` | 道具：一张确认过的 2D → Tripo image_to_model（约 60 积分），高模放 `props/<名字>/model.glb` |
| `tools/edo_view.py`、`tools/edo_scene.py`、`tools/kumade.py` | 江户站：窗外远景切层、窗户、熊手（都不花积分） |
| `tools/stations_tex.py`、`tools/stations_scene.py` | 首尔 / 纽约 / 伦敦的布景贴图和模型（不花积分） |
| `tools/props_2d.py` | 各站道具的 2D 参考图（每张约 10 积分） |
| `review/stations.html` | 三站拼站预览（`?st=seoul|newyork|london`） |
| `tools/gltf_alpha.py` | 给 GLB 材质补 `alphaMode`（Blender 导出不受光材质时不写透明度）；`edo_scene.py`、`edo_smalls.py` 导出后自动调用 |
| `tools/review_page.py` | 把 GLB 嵌进 viewer.html，生成单文件审阅页（≤ 16 MB，可以发布成 Artifact） |

四只猫的 2D 素材（裁图、三视图、提示词）仍在 `web/public/tour/cat-sheets/`（猫设定图会话做的），Tripo 原始高模在那边的 `out/<槽位>/model.glb`。

## 做法

```bash
# 在 huozhan/ 下。Blender 路径：/Applications/Blender.app/Contents/MacOS/Blender（5.2）
B=/Applications/Blender.app/Contents/MacOS/Blender

# 1. 减面、转正、缩放、定原点；同时导出高精版和报告
$B -b --python assets/tools/lod.py -- <Tripo 原始.glb> assets/models/<槽位>.glb \
   --kind cat --yaw -90 --height 0.32 --hd assets/hd/<槽位>.glb --report assets/reports/<槽位>.json

# 2. 六视图接触表（「正」= 从 +Z 往回看）
$B -b --python assets/tools/views.py -- assets/models/<槽位>.glb assets/review/shots/<槽位>.views.png

# 3. 浏览器里看：viewer.html?src=<glb>[,<glb2>]&kind=cat&v=three|front|side|back|face|tail
```

`lod.py` 参数：
- `--kind cat|prop|scene`：决定面数上限（目标取上限的 95%）和原点算法（猫取四脚中点，其余取底面中心）。
- `--yaw`：绕竖轴转多少度，让正面朝 +Z。Tripo 多视图生成的猫一般头朝 +X，用 `-90`。
- `--height` / `--length`：缩放到真实尺寸（米）。
- 贴图：默认保留原 UV（减面时不越过 UV 接缝），贴图缩到 `--tex`。`--rebake` 重新展 UV、从高模烘焙颜色（加 `--normal` 再烘法线），面数很低、原 UV 拉花时用。金属度和粗糙度取原 ORM 贴图的平均值。
- `--keep-pbr`：保留法线和 ORM 贴图（青铜等金属用）。

注意：开发服务器（vite）读不到 `assets/`。要在浏览器里看，临时把文件复制到 `web/public/models/_review/`，看完删掉。也可以用 `review_page.py` 生成单文件页，但内置浏览器只能打开很小的本地文件，大的页面要先发布成 Artifact。

## 资产状态

积分单位是 Tripo 积分。状态：✅ 已完成并检查 / 🟡 进行中 / ⏳ 等 duami 确认 / ⬜ 未开始。

### 猫

| 槽位 | 是什么 | 状态 | 规格 | 来源 | 积分 |
|---|---|---|---|---|---|
| `cat.ukiyo-white` | 窗台上的白猫（广重《浅草田甫酉の町詣》） | ✅ 11-20 已绑骨，31 个动作片段，覆盖剧本里白猫的全部动作 | 19,492 三角面（Tripo 四边面重拓扑）；2048² 颜色 + 法线贴图；高 0.32 m × 长 0.37 m × 宽 0.13 m；3.0 MB；27 根骨头；动作清单 `cat.ukiyo-white.actions.json`。高精版：199 万面，4096² PBR，61 MB（静态） | 三视图 → Tripo multiview_to_model，任务 `91c6286d…`；重拓扑 `32ad10ed…`；骨架和动作是我们自己的 Blender 脚本 | 建模 60 + 重拓扑 30 + Tripo 绑骨/走路试用 35 |
| `cat.joseon-tabby` | 爬树回头的猫（卞相璧《猫雀图》） | ✅ 11-20 已绑骨，22 个动作片段（通用 18 + 抱树 4） | 19,496 三角面（Tripo 四边面重拓扑）；2048² 颜色 + 法线；高 0.30 × 长 0.51（含尾）× 宽 0.14 m；3.5 MB；28 根骨头（尾巴 4 节）；动作清单 `cat.joseon-tabby.actions.json`。高精版（静态）在 `hd/` | 正、背重画版 + 侧第一版 → multiview_to_model `9f81ef09…`；重拓扑 `4b480ae8…`；骨架 `rigs/cat.joseon-tabby.json` | 2D 重画 20 + 建模 60 + 重拓扑 30 |
| `cat.joseon-sitter` | 树下蹲着、扭头往上看的猫（卞相璧《猫雀图》，剧本里的 `seoul-sitter`） | ✅ 11-20 建模、重拓扑、绑骨，21 个动作片段（通用 18 + 树下猫 3） | 19,499 三角面；2048² 颜色 + 法线；高 0.30 × 长 0.42 × 宽 0.15 m；3.2 MB；28 根骨头（尾巴 4 节）；动作清单 `cat.joseon-sitter.actions.json` | 侧面从原作裁图出，正、背从侧面出 → multiview_to_model `7d5603ff…`；重拓扑 `65efcadc…`；骨架 `rigs/cat.joseon-sitter.json` | 2D 30 + 建模 60 + 重拓扑 30 |
| `cat.quilt-red` | 贴布被上的红布猫 | ✅ 11-20 已绑骨，25 个动作片段（通用 18 + 布猫 7） | 19,499 三角面；2048² 颜色 + 法线；高 0.28 × 长 0.28 × 宽 0.10 m；3.3 MB；27 根骨头；动作清单 `cat.quilt-red.actions.json`。**模型有 8 条腿**（Tripo 把侧面 4 条腿和正面 2 条腿合成了 4 个前后位置 × 左右各一），骨架按前后位置绑 4 条腿，左右两片一起动：侧面看是原作那样 4 条腿交替，正面看是 2 条腿 | 正、背、侧重画版 → multiview_to_model `f1424ab0…`（第一版 `63fcec3a…` 双脸）；重拓扑 `18ca3d7a…`；骨架 `rigs/cat.quilt-red.json` | 2D 重画 30 + 建模 120 + 重拓扑 30 |
| `cat.bastet-bronze` | 青铜活猫（盖尔-安德森配色） | ✅ 11-20 建模、减面、检查 | 19,000 面；颜色 + 法线 + 金属粗糙度贴图各 2048²（`--keep-pbr`）；高 0.34 × 长 0.41 × 宽 0.18 m；1.0 MB。高精版 189 万面，57 MB | 正、侧用第一版，背用重画版，任务 `d483bc8c…` | 2D 重画 10 + 建模 60 |

白猫说明：
- Tripo 原模型头朝 +X，用 `--yaw -90` 转到 +Z。高度按站立的成年家猫定为 0.32 m（含耳朵），应用里还可以再缩放。
- 比较了两种贴图做法（截图在 `review/shots/`）：保留原 UV 比重新烘焙的脸部墨线（眉、眼线、鼻子、胡须）更清楚，文件也小一半，所以用它。墨线脸和短尾毛球都保住了；和高精版并排几乎看不出差别。
- 原材质金属度约 0.04、粗糙度约 0.84。没有保留法线和 ORM 贴图（减面后用不上），材质用常量：金属度 0.04、粗糙度 0.84。
- 姿势是四脚站立，和原三视图一致。

另外三只（11-20）：
- Tripo 出的模型同样头朝 +X，都用 `--yaw -90`。高度：虎斑 0.30 m、红布猫 0.28 m（布偶比真猫小一点）、青铜猫 0.34 m（埃及猫腿长、耳朵大）。
- 虎斑：黄橙圆眼、条纹、白下巴白爪都保住了。
- 青铜猫：金鼻环、金耳环、荷鲁斯之眼方牌、额头圣甲虫都在。原 ORM 的粗糙度只有 0.07，看上去像抛光的深色漆，比原作的铜锈亮；要哑一点可以在应用里把 roughness 调到 0.4 左右，或者重导时改。
- 红布猫：第一版头左侧也印了一张脸（侧面图照原作画成脸朝前）。重画侧面（头也画成侧面、只露一只眼）后重建，只剩正面一张脸。

### 绑骨和动画（11-20）

**白猫：已绑骨、带动作**（`models/cat.ukiyo-white.glb`，2.5 MB）。用的是我们自己搭的骨架，不用 Tripo 的。

做法：
1. Tripo 重拓扑成四边面（`highpoly_to_lowpoly`，quad，30 积分），关节弯的时候不会皱；再在 Blender 里轻微减到 19,492 三角面。
2. Tripo 绑骨 + 走路（35 积分）试过后**弃用**：它的「头」骨其实在肩膀上，头里没有骨头，也没有下巴和耳朵，两条前腿挂在同一根骨头上；duami 也判断它的走路是错的。文件留在 `cats/cat.ukiyo-white/rigged.fbx`、`walk.glb`，只作对照。
3. 在 Blender 里自己搭骨架（`tools/cat_rig_build.py` + `rigs/cat.ukiyo-white.json`），27 根骨头：
   `root → pelvis → spine1 → spine2 → chest → neck → head（→ jaw、ear.L/R）`；`pelvis → tail1 → tail2`；
   前腿 `chest → scapula → upperarm → forearm → fpaw`；后腿 `pelvis → thigh → shin → hpaw`。权重用热扩散自动刷。
4. 动作用脚本写（`tools/cat_actions.py`），分三层。**每层各放一个动作，三层同时播放**（three.js：每层一个 AnimationAction，权重都是 1）：

| 层 | 骨头 | 动作 |
|---|---|---|
| 身体 | root、脊柱、脖子、tail1、四条腿 | 站：`idle`、`walk`、`stretch`、`rub-hand`、`hang-item`；坐：`sit`、`sit-idle`、`stand`、`bow`、`paw-glass`、`lick-paw`；立起来：`raise-paws`、`raise-paws-idle`、`clap-paws`；跳：`jump-frame`、`land`、`jump-up`、`jump-down` |
| 头 | head、jaw、两只耳朵 | `head-idle`、`look-back`、`look-around`、`look-up`、`look-down`、`look-hairpins`、`ears-down`、`ears-forward`、`rub-head`、`bite-release`、`lick` |
| 尾 | tail2 | `tail-idle`、`tail-flick` |

**动作清单 `models/cat.ukiyo-white.actions.json`**（脚本自动生成）：每个动作的层、秒数、是否循环、起止姿势（站 / 坐 / 立起 / 空中）、结束时的位移 `move`、对应剧本里的 id、用法说明。要点：
- 剧本 id → 动作：`cat:sit-window` = `sit-idle`；`cat:stand` = `stand` 接 `stretch`；`cat:walk-to-hand` = `walk`；`cat:walk-to-visitor` = `jump-down` 接 `walk`；`cat:land-window` = `land`；`cat:rub-hand` = 身体 `rub-hand` + 头 `rub-head`（配 `purr`）；`cat:hang-item` = 身体 `hang-item` + 头 `bite-release`，吉祥物在 38%–72% 挂在 jaw 骨末端（嘴）；`cats:clap-paws` = `raise-paws` 接 `clap-paws`，第 0 帧就是第一下，和 `tejime-ippon` 同时开始。
- 带位移的：`jump-frame` 结束在前方 0.42 m、离地 0.10 m 的空中（钻进画框）；`land` 从后方 0.30 m、高 0.14 m 落到原点；`jump-down` 落到前方 0.34 m、低 0.40 m 处（按窗台高 0.40 m 做，JSON 里 `sill_drop` 可改）。播完要把整只猫挪到终点，再播下一个。
- 舔毛：身体 `lick-paw` + 头 `lick`（坐着抬左前爪到嘴边，头一点一点地舔）。

- `walk` 是猫的对侧步态：左后 → 左前 → 右后 → 右前，各差四分之一拍，一秒一个循环；每只爪着地约 62% 的时间。肘往后弯、膝往前折；腿用平面 IK 解算，爪子能踩实地面。**原地走**：应用要让整只猫以 **0.16 m/s**（JSON 里的 `speed`）往前移，否则爪子会打滑。
- 每帧都有关键帧，30 fps，线性插值（不依赖 glTF 的 CUBICSPLINE）。
- 粗糙度用常量 0.84，不带金属度贴图（粗糙度贴图会被导出成 metallicRoughness，猫会变成镀铬的）。
- 怎么看：浏览器打开 `viewer.html?src=…&anim=walk,head-idle,tail-idle`，底部的按钮分层切换动作。截图在 `review/shots/cat.ukiyo-white.rig-*.jpg`。
- 旧的静态减面版留在 `cats/cat.ukiyo-white/static-lod.glb`。

剧本里白猫的 21 个动作都有对应了（31 个动作片段）。检查图：`review/shots/cat.ukiyo-white.rig-jumps.png`（四种跳，每行 5 帧）、`rig-poses.png`（伸懒腰、行礼、按玻璃、立起、拍爪、舔爪、蹭手、叼东西）。

**虎斑、布猫（11-20）**：同样的做法，各自一份骨架 JSON（`rigs/`），动作按「套」选：
- 通用（三只都有，18 个）：`idle`、`walk`、`sit`、`sit-idle`、`stand`、`stretch`、`raise-paws`、`raise-paws-idle`、`clap-paws`（结尾三只猫一起拍爪）、头 `head-idle/look-back/look-around/look-up/look-down/ears-down/ears-forward`、尾 `tail-idle/tail-flick`。
- 白猫专用（13 个）：跳、行礼、按玻璃、舔爪、蹭手、叼东西等，见上。
- 虎斑 `climber`：`cling`（抱着树干：身子竖起、肚皮贴树、头扭回来往下看；循环）、`climb-step`（往上挪 4 cm）、`swat-branch`（右前爪去扒拉树枝）、头 `cling-look`（再往下看）。树干位置：glTF 坐标里树干前表面是 z = 0 平面，树干中轴在 z = +半径，猫的胯离地约 6 cm。
- 布猫 `quilt`：`flat`（缝在被面上平躺，左侧朝上；被面就是 y = 0 平面）、`wiggle`（平着扭）、`peel-off`（从被面剥下来站起，最后抖一抖）、`point-hearts`（用前爪指被面上的心，左中右三下）、`draw-heart`（立起来用前爪在空中画心，约 10 cm 宽）、`guide-hand`（同一条路径，更慢、爪子更靠前，贴着观众指尖）、`wave`（挥爪）。布猫的手部动作用最前面那条腿（JSON 里 `"paw": "FL"`）。
- 长尾巴：尾巴层的动作会沿各节逐渐衰减地传下去，像鞭子一样卷。
- 两只的静态减面版被带骨架的版本替换了（高精版还在 `hd/`，要静态版可以用 `lod.py` 重出）。
- 检查图：`review/shots/cat.joseon-tabby.rig-*`、`cat.quilt-red.rig-*`。

- 树下的猫 `sitter`（11-20）：头 `gaze-up`（仰头往上看爬树的猫，原画姿势，循环）、`look-visitor`（转头看观众再看回去）、尾 `tail-curl`（尾巴尖卷一下）。剧本 `sitter:look-up` = 身体 `sit-idle` + 头 `gaze-up`；`sitter:tail-curl`、`sitter:look-visitor` 同名。检查图 `review/shots/cat.joseon-sitter.rig-*`。

**青铜猫**：剧本里用的是猫像（不绑骨），走路的青铜活猫暂不绑骨。

动作清单对资产的影响：

| 对象 | 动作要点 | 需要 |
|---|---|---|
| 白猫 `cat` | 21 个动作，最多。原画姿势是背对观众坐窗台（`sit-window`），也是待机 | 完整骨架 + 坐姿、跳、耳朵 |
| 首尔爬树的猫 `climber` | 四爪抓树干、身子朝上、扭头往下看 | 虎斑竖过来贴树，腿和头摆姿势 |
| 首尔树下的猫 `sitter` | 蹲着扭头往上看、卷尾巴、看观众 | **还没有这只猫的模型**（原作树下那只，裁图在 `cat-sheets/crops/joseon-tabby-companion.png`） |
| 布猫 `quilt` | 扁扁地扭、从被面剥下来站起、挥爪、在空中画心 | 骨架简单（四条腿 + 尾巴），主要是整体变形 |
| 青铜猫 `bastet` | 剧本里是**猫像**：浮起来、落在观众手里转一圈、胸口发光 | 用 `statue.gayer-anderson`（坐姿雕像，不绑骨）；**走路的青铜活猫剧本里用不上**，可以不绑骨 |
| 麻雀 `sparrow` | 落在掌心跳两下、抖翅飞走 | 新道具，带简单骨架或程序动画 |

### 吉祥物和道具总表（11-20 汇总；各站细节见下面「各站场景」，由「模型与道具资产 (fork)」会话在做）

| 槽位 | 是什么 | 状态 | 做法 | 积分 |
|---|---|---|---|---|
| `edo.kumade` | 熊手，带三个挂点 `mount.*` | ✅ | 代码搭 | 0（2D 试过 10，作废） |
| `edo.lattice-window`、`edo.view` | 格子窗、窗外远景 | ✅ | 代码搭 + 原作贴图 | 0 |
| `edo.bowl` | 青花漱口碗 | ✅ | Tripo | 70 |
| `edo.towel`、`edo.hairpins` | 手巾（搭在窗台前沿垂下）、纸上的熊手形发簪 | ✅ 11-20，拼进江户站检查过 | 代码 + 原作贴图（`tools/edo_smalls_tex.py`、`edo_smalls.py`） | 0 |
| `joseon.old-tree` | 老树（爬树的猫抱在上面） | ✅ 2.5 m，28,500 面，树干前表面对上爬树猫 | Tripo（2D v2） | 20 + 60 |
| `joseon.sparrow` | 落在掌心的麻雀 | ✅ 14 cm，栖点要换成新树上量的四个点 | Tripo；飞由头显程序做 | 10 + 60 |
| `america.quilt-frame`、`america.quilt-top` | 绗缝架、被面 | ✅ | 代码搭 + 大都会原图 | 0 |
| `america.oil-lamp` | 锡镴鲸油灯 | ✅ 25.4 cm，锡镴 PBR | Tripo | 10 + 60 |
| `america.candlestand` | 放油灯的三脚小几 | ✅ 11-20 代码搭，拼站检查过：1,468 面，62 KB，高 0.72 m；桌面顶面 0.723 m，油灯直接放 (0, 0.723, 0) | 代码搭（`tools/candlestand.py`），照大都会 Candlestand 约 1800（object 1172，CC0，`newyork/src/candlestand-1172.jpg`）：八角桌面、车削瓶形立柱、三条蜘蛛腿，桃花心木色 | 0 |
| `london.plinth`、`london.glass` | 展台、玻璃罩 | ✅ | 代码搭 | 0 |
| `london.scarab` | 圣甲虫（胸口升起的那只） | ✅ 6.4 cm | Tripo；头显给发光材质 | 10 + 60 |
| 各站背板 | 首尔绢底、纽约墙、伦敦 Room 4 | ✅ | 原作 / 照片贴片 | 0 |
| `charm.sparrow-feather` | 吉祥物：雀羽 | ✅ 10 cm，羽管朝上，原点在挂绳顶端 | 代码：微弯薄羽片 + 照原作麻雀羽色画的贴图 | 0 |
| `charm.red-heart` | 吉祥物：红布心，白针脚 | ✅ 8 cm，原点在挂绳顶端 | 代码：从大都会被子高清图抠出的心形，挤成微鼓布垫，贴图是原图的红布、绗缝线和针脚 | 0 |
| `charm.scarab` | 吉祥物：光做的圣甲虫 | ✅ 6 cm，立起来背朝观众，原点在挂绳顶端；发光由头显叠材质 | 复用 `london.scarab` | 0 |
| `statue.gayer-anderson` | 展柜里的猫像（剧本里的青铜猫） | ⏸ 暂缓（和 3D 打印同一份扫描）。脚本已写好并试跑通过（`tools/statue_print.py`） | 扫描 → 转正、按实物 42 cm 缩放 → 道具规格 ≤ 1 万面，重新展 UV 烘颜色 + 法线 2048 | 0 |

上面这些 Tripo 件 11-20 都已建好（共花 2D 50 + 3D 240）。挂满吉祥物的熊手：`review/edo.kumade-full.glb`、截图 `review/shots/edo-kumade-full.jpg`。

### 各站场景（提案，11-20，等 duami）

现在每站的场景是 `pico/.../stage/Props.kt` 里用方块、圆锥、球拼的（富士山是一个圆锥）。新做法：
**原作里有的，从原作里取；原作没有的才生成；每件都要有参考图。**
- 远景（天空、富士、田圃、绢底、被面）：把原作切成 3–4 层贴片，做视差。不花积分，笔触 100% 保留。富士山在原作里离得远、是平的，不需要 3D 模型。
- 简单结构（窗、窗台、绗缝架、展柜）：按原作比例用代码搭，贴图从原作或照片上裁。不花积分。
- 有体积的近景物件（碗、熊手、老树、麻雀、油灯、圣甲虫）：参考裁图 → Tripo 整理一张 2D（约 10）→ duami 确认 → image_to_model（约 60）。

| 站 | 物件 | 参考 | 做法 | 预计积分 |
|---|---|---|---|---|
| 0 江户 | 窗外远景：天空渐变、雁群、富士、田圃、酉之市队伍、屋顶 | 广重原作（大都会，CC0） | 切 3–4 层视差贴片。现在的 art.jpg 只有 1345 px 宽，要用大都会的高清图 | 0 |
| 0 江户 | 格子窗、窗台、右边障子、左边深色柱、深蓝花纹地板 | 同上 | 按原作比例用代码搭 + 从原作裁贴图 | 0 |
| 0 江户 | 漱口碗（青花） | 原作右下 | Tripo | 约 70 |
| 0 江户 | 搭在窗台上的手巾 | 同上 | 代码做布片 + 原作纹样 | 0 |
| 0 江户 | 纸上的熊手形发簪 | 原作左下 | 原作裁图贴在一张纸上（先做平的） | 0 |
| 0 江户 | 熊手（主道具：空耙子，之后挂吉祥物） | 真实酉之市熊手照片 + 原作里发簪的形状 | Tripo（先出浮世绘画风的 2D） | 约 80 |
| 1 首尔 | 老树（树干 + 枝；爬树的猫抱在上面） | 卞相璧原作里的树 | Tripo（2D：抠出树、去掉猫） | 约 70 |
| 1 首尔 | 麻雀（落到手掌上） | 原作里的麻雀 | Tripo；飞的动作由代码做 | 约 70 |
| 1 首尔 | **树下的猫**（`seoul-sitter`，黑白花，剧本里有台词） | 原作下方那只 | 三视图 + 建模，和其他猫一样 | 约 90 |
| 1 首尔 | 绢底背景 | 原作 | 原作去掉猫，做成贴片 | 0 |
| 2 纽约 | 绗缝架 | 威尔士国家博物馆 1887 年的绗缝架（两根长杆 + 两根横撑） | 代码搭 | 0 |
| 2 纽约 | 被面 | 大都会《猫纹贴布被》（CC0） | 原作图直接当贴图；要大都会高清图 | 0 |
| 2 纽约 | 油灯（光源） | 大都会约 1830 年的 Sinumbra 灯（开放获取） | Tripo | 约 70 |
| 3 伦敦 | 玻璃展柜：白色展台、黑底座、波浪形木座、玻璃 | 现场照片 `tour/photos/london-cat.jpg` | 代码搭 | 0 |
| 3 伦敦 | 盖尔-安德森猫像 | danielpett 的扫描（CC BY 4.0） | 扫描减面；和 3D 打印用同一份文件 | 0 |
| 3 伦敦 | 展厅远景 | `london-room4.jpg`（APK，CC BY 4.0） | 照片贴片 | 0 |
| 4 回到窗边 | 同江户，远景换日出色调 | — | — | 0 |
| 吉祥物 | 雀羽 | 原作里的麻雀 | 平面羽毛 + 画上去的贴图 | 0 |
| 吉祥物 | 红心 | 被面上的心 | 代码挤出 + 红布贴图 | 0 |
| 吉祥物 | 圣甲虫 | 猫像胸前的圣甲虫 + 博物馆圣甲虫护身符照片 | Tripo | 约 70 |

合计约 520 积分（旧 key 余额 8400）。下载大都会高清图（广重、被面、油灯）要 duami 同意。
建议顺序：先江户（入口站，路演现场要用），再首尔、纽约、伦敦。

#### 江户站进度（11-20）

| 槽位 | 状态 | 规格 | 做法 / 来源 | 积分 |
|---|---|---|---|---|
| `edo.view` | ✅ 做好，浏览器里拼站检查过 | 4 面（两层平面），3.8 MB；天空层在窗后 1.6 m（jpg），地面层在窗后 0.6 m（带透明 png），不受光 | `tools/edo_view.py`：从广重原作高清图（大都会 DP121510，CC0，`edo/src/`）取窗外风景，去掉窗格、白猫、题签（窗格外全是原图像素；天空区逐行插值 + 纸纹，地面区用左右原图纹理补），按地平线分两层，左右各镜像补 25% | 0 |
| `edo.lattice-window` | ✅ 做好，检查过 | 180 面，0.26 MB；总高 1.90 m、窗台面 0.92 m、窗洞 1.10 × 0.88 m（对齐头显占位），不受光 | `tools/edo_scene.py`：按原作比例搭——左灰暗纹柱、6 根竖格（正面桃色 / 侧面橙色，和原作一样）、2 根横格在竖格后面、窗台前沿刻线、窗台下深蓝白纹墙、右障子；贴图全部从原作裁 | 0 |
| `edo.bowl` | ✅ 11-20 建模、减面，放在窗台上检查过 | 9,500 面，一张 2048² 颜色贴图，不受光；口径 12.2 cm、高 7.5 cm；0.8 MB。高精版 188 万面，58 MB | 原作右下的青花漱口碗 → Tripo 补全 2D（`edo/2d/bowl-v1.png`）→ `tools/prop_model.py` image_to_model（v3.1 detailed，任务记在 `props/edo.bowl/log.json`）→ `lod.py --kind prop --height 0.075 --unlit`。原作里它在窗台右端、半个藏在右窗框后面（预览放在 x 0.44） | 2D 10 + 3D 60 |
| `edo.kumade` | ✅ 11-20 改用代码搭，浏览器里检查过 | 5,080 面，267 KB，高 0.80 m，原点在竹柄底端；挂点空节点 `mount.sparrow-feather` / `mount.red-heart` / `mount.scarab` | `tools/kumade.py`：竹柄 3 节 + 17 根扁竹齿扇形展开、齿尖向前弯钩 + 两道弧形横撑 + 朱红绑绳；平涂不受光 + 墨线外壳（背面外扩）。Tripo 2D 第一版画成两头耙，作废（`edo/2d/kumade-v1.png`）。选代码而不是 Tripo：细密的竹齿是 Tripo 的弱项（容易粘成一片或断掉），挂点也要精确 | 2D 10（作废） |
| `edo.towel` | ✅ 11-20 代码搭，拼站检查过 | 1,440 面，462 KB，宽 9 cm、垂 26 cm，不受光 | 原作窗台上那条手巾（浅蓝、白锯齿边、深蓝白点带、白布头），贴图从原图裁；平铺 7 cm → 绕窗台前沿折下 → 垂下，下半截有竖褶。**原点 = 窗台前沿上的折点**（窗台前沿在 z=+0.25、y=0.92） | 0 |
| `edo.hairpins` | ✅ 11-20 代码搭，拼站检查过 | 4 面，2.3 MB，约 22 × 25 cm，平放，不受光、alpha MASK | 原作左下角榻榻米上那张纸和一排熊手形发簪，抠掉榻榻米绿。节点 `pin.pulled` 是「被抽出来看过的那一支」单独一层（高 2 mm），剧本 edo-05 让它单独亮。原点在纸中心底面；预览放在 (−0.62, 0, 0.55) 地上 | 0 |

- 对照图：`review/shots/edo-view.before-after.jpg`（原作 / 去窗格后）、`edo-station.front.jpg`、`edo-station.right.jpg`（往右站时的视差）、`edo-props-2d.png`。
- 拼站预览页：`review/station-edo.html`（窗、远景、白猫按头显的位置摆；要复制到 `web/public/models/_review/` 才能在 vite 里开）。
- 给头显会话：`edo.view` 和窗户原点相同（窗台正下方地面）；装上它就可以关掉 `Props.kt` 里的 `view.sky / view.field / view.fuji / view.fujicap` 占位。远景材质是 unlit。
- 原作窗洞比例更高（约 1 : 1.2），为了和占位、白猫位置一致压成了 1.10 × 0.88 m。竖格空档约 15 cm，手能伸出去。

#### 首尔、纽约、伦敦进度（11-20）

不花积分、已做好并在浏览器里按头显的摆法拼站检查过（`review/stations.html?st=seoul|newyork|london`，截图 `review/shots/<站>-station.jpg`）：

| 槽位 | 规格 | 做法 / 来源 |
|---|---|---|
| `america.quilt-frame` | 568 面，0.24 MB，高 0.95 m | `tools/stations_scene.py`。参考威尔士国家博物馆 1887 年的绗缝架（两根长杆 + 两根带木销的横撑，搁在两个 A 字支架上）；长杆上卷着被子（贴图取原作被子边缘） |
| `america.quilt-top` | 12 面，0.65 MB，1.40 × 0.92 m | 大都会《猫纹贴布被》高清图（DP-18742-001，CC0，`newyork/src/`）正中一段，按被子实际尺寸 197.5 × 227.3 cm 换算露出来的范围 |
| `newyork.backdrop` | 2 面，2.2 × 1.6 m，不受光 | 画框底：深夜的墙上挂着整张原作被子，下亮上暗（灯在下面） |
| `london.plinth` | 140 面，木座顶面 0.95 m | 照片 `tour/photos/london-cat.jpg`：白色台座 + 黑色底板 + 正面 S 形起伏的胡桃木座；台座正面留一块空展签 |
| `london.glass` | 108 面，0.50 × 0.55 × 0.50 m | 半透明玻璃（alpha 0.12）+ 钢色顶边；单独一个文件，头显「玻璃消失」时整个隐藏 |
| `london.backdrop` | 2 面，2.2 × 1.8 m，不受光 | Room 4 照片（APK，CC BY 4.0，署名见 `london/tex/room4.credit.json`），压暗去饱和偏冷 = 黎明前没开馆。照片里有观众，压暗后不抢眼；要完全去掉可以用 Tripo 修图（约 10 积分） |
| `seoul.backdrop` | 2 面，2.0 × 2.3 m，不受光 | 卞相璧原作里没画东西的绢底拼大 + 原作款印（正片叠底，不留方块） |

画框底的原点在下沿中点；头显里画框中心见 `Props.kt` 的 `frame(...)`，背板放在中心下方 h/2、往后 2 cm。

道具（2D → `tools/prop_model.py` image_to_model v3.1 detailed → `lod.py --kind prop`），对照图 `review/shots/stations-props-2d.png`、`seoul-tree-2d.png`：

| 槽位 | 状态 | 规格 | 参考 / 说明 | 积分 |
|---|---|---|---|---|
| `america.oil-lamp` | ✅ 11-20 建模、减面，放进纽约站检查过 | 9,499 面，颜色 + 法线 + 金属粗糙度各 2048²（`--keep-pbr`，锡镴）；高 25.4 cm（大都会记录的尺寸），两根灯芯管朝 +Z 排开；0.64 MB | 大都会锡镴鲸油灯 4714（1830–38，CC0）。火焰和光由头显做。放在 `america.candlestand` 桌面上；预览里小几在绗缝架右边 (1.3, 0, 0.25)，再近会碰到长杆的端头 | 2D 10 + 3D 60 |
| `london.scarab` | ✅ 11-20 建模、减面 | 9,500 面，2048² 颜色；长 6.4 cm（实物尺寸），头朝 +Z；0.70 MB | 大都会绿色蛇纹石心形圣甲虫 10.130.1654（CC0）。剧本里它是「一团光」，头显可以叠发光材质 | 2D 10 + 3D 60 |
| `joseon.sparrow` | ✅ 11-20 建模、减面，停在新树上检查过 | 9,500 面，2048² 颜色；身长 14 cm（树麻雀），头朝 +Z，原点在两脚中间；0.60 MB | 卞相璧原作右上那只。飞行动作由头显程序做（没有骨骼）。**栖点要换**：`Props.kt` 的 `perches` 是给占位树的，在新树上会悬空；从新树树枝上量的栖点（站内坐标，树在 z=−0.1）：(0.68, 1.71, −0.09)、(0.54, 2.32, −0.11)、(0.40, 1.87, 0.09)、(−0.35, 2.02, 0.01) | 2D 10 + 3D 60 |
| `joseon.old-tree` | ✅ 11-20 建模、减面，拼进首尔站检查过 | 28,500 面（场景大件上限 3 万），2048² 颜色；高 2.50 m（头显按 2.5 m 加载）、宽 1.51 m、前后 0.94 m；1.28 MB。高精版 192 万面，60 MB | 2D v2（粗树干、几乎直立、顶上才分枝；v1 像盆景作废）→ image_to_model → `lod.py --kind scene --yaw -90 --height 2.5`。树干在 1.05 m 高处宽约 30 cm、x 中心约 0，**朝观众那面在 z = +0.137**：头显把树放在 z = −0.1，树干前表面就在 z ≈ 0.04，正好是爬树的猫 `climberAt` 的 z = 0.045。树顶是平截面（2.5 m 高，原作树干也出画） | 2D 20 + 3D 60 |

注意：原来计划用的大都会 Sinumbra 灯（906181）**不是公有领域**，换成了锡镴灯 4714。

### 3D 打印件

| 件 | 状态 | 来源和署名 |
|---|---|---|
| 盖尔-安德森猫复制品（P1S） | ⏸ 11-20 duami 说先跳过。处理脚本已写好，用青铜猫高精版试跑通过（水密、分段、销孔都对）；以后下载扫描就能直接跑 | Sketchfab：danielpett「The Gayer-Anderson cat」https://sketchfab.com/3d-models/the-gayer-anderson-cat-0caec73829904e5986e31ae377d1bb60 ，CC BY 4.0，50 万面摄影测量。署名和修改说明见 `print/gayer-anderson/ATTRIBUTION.md`（展签用语也在里面） |

**下载**：登录 Sketchfab，打开上面的链接 → Download 3D Model → 选 glTF（或原始格式，zip 也行）→ 把下载的文件原样放进 `assets/print/gayer-anderson/src/`。
（同名的「The Gayer-Anderson Cat - Restoration」是 Marius Ciulei 在商店卖的修补版，付费，不用。）

**处理**（一条命令，约 3 分钟）：
```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/statue_print.py -- assets/print/gayer-anderson/src/
```
产出：
- 应用用：`models/statue.gayer-anderson.glb`（≤ 1 万面，颜色 + 法线 2048）、`hd/statue.gayer-anderson.glb`。
- 打印用（`print/gayer-anderson/out/`，单位 mm）：
  - `gayer-anderson-1to2.stl`：1:2，约 21 cm 高 + 4 mm 底座，一体打（路演小布景用，布展会话要的就是这个尺寸）。
  - `gayer-anderson-1to1-bottom.stl`、`-top.stl`：1:1，42 cm 高，P1S 打不下一体，从 45% 高处横切成两段；切面上各有两个 Ø5.4 × 10 mm 的定位销孔，`pin.stl`（Ø5 × 18 mm）打 4 根（含备用），胶合。上段切面朝下摆放，免支撑。
  - 底座底面反刻署名（从下面看是正的）。
  - `report.json`：尺寸、面数、是否水密（非流形边 = 0）、是否放得进 P1S（含转 45° 摆放）。`preview.png`：预览。
- 打印建议（Bambu Studio）：PLA 0.12–0.16 mm 层高、2–3 层墙、10–15% 填充；1:2 版耳朵和尾巴尖要开支撑（树状支撑），底座不用；想要青铜感可以用 PLA 青铜色 / 金属丝（会更重），或打完刷古铜漆。

## 待定

- 青铜活猫暂不绑骨。

## 积分账

| 日期 | 做什么 | 积分 | 账号 |
|---|---|---|---|
| 11-14 | 白猫 multiview_to_model（猫设定图会话） | 60 | Jupitermusic/.env 里的旧 v2 key |
| 11-20 | 白猫减面、转正、压贴图（本地 Blender） | 0 | — |
| 11-20 | 首尔老树 image_to_model | 60（6555 → 6495） | Jupitermusic/.env 旧 v2 key |
| 11-20 | 油灯、圣甲虫、麻雀 image_to_model（三个并行）+ 老树 2D 重画 | 180 + 10（6745 → 6555 → 6545；同期余额还被别的会话动过，以各自 log.json 的 consumed_credit 为准） | Jupitermusic/.env 旧 v2 key |
| 11-20 | 首尔 / 纽约 / 伦敦道具 2D 四张（老树、麻雀、油灯、圣甲虫；`tools/props_2d.py`）。开始时余额 6785，比江户站碗做完时的 8185 少了 1400，是别的会话用同一个 key 花的 | 40（6785 → 6745） | Jupitermusic/.env 旧 v2 key |
| 11-20 | 江户站漱口碗 image_to_model（`tools/prop_model.py`） | 60（8245 → 8185） | Jupitermusic/.env 旧 v2 key |
| 11-20 | 江户站 2D：漱口碗、熊手（`tools/edo_props_2d.py`，记录在 `edo/2d/log.json`）。开始时余额已是 8265，比上次结束的 8400 少 135，是别的会话用同一个 key 花的 | 20（8265 → 8245） | Jupitermusic/.env 旧 v2 key |
| 11-20 | 三只猫 multiview_to_model（`tools/cat_model.py`，v3.1 detailed，记录在 `cats/model-log.json`） | 180（余额 8580 → 8400） | Jupitermusic/.env 旧 v2 key（duami 指定） |
| 11-20 | 首尔树下的猫建模（60，`7d5603ff…`）+ 重拓扑（30，`65efcadc…`）。开始建模时余额已是 6875，比上次结束的 7945 少 1070；重拓扑期间又有 40 是别的会话花的（余额 6815 → 6745） | 90 | Jupitermusic/.env 旧 v2 key |
| 11-20 | 首尔树下的猫三视图（侧面从原作出，正背从侧面出，3 张，任务 `b152ce12…`、`188c311b…`、`5799586c…`）。同一时间别的会话用同一个 key 批量出了 14 张图（140），所以余额 8125 → 7945 | 30 | Jupitermusic/.env 旧 v2 key |
| 11-20 | 虎斑、布猫重拓扑（`tools/cat_rig.py --steps retopo`）。开始时余额 8185，比上次结束的 8265 少 80，是别的会话用同一个 key 花的 | 60（8185 → 8125） | Jupitermusic/.env 旧 v2 key |
| 11-20 | 白猫重拓扑（30）+ Tripo 绑骨（25）+ 走路（10）；绑骨和走路最后弃用。江户站那条记录里「少的 135」就是这一条加上红布猫那条（70） | 65（余额 8330 → 8265） | 同上 |
| 11-20 | 红布猫重画侧面（10）+ 重建（60） | 70（余额 8400 → 8330） | 同上 |
| 11-20 | 重画三只猫的 5 张三视图（`tools/cat_views.py`，参考图用第一版里画得好的那张；记录在 `cats/log.json`） | 50（余额 8630 → 8580） | Jupitermusic/.env 旧 v2 key（duami 指定） |

（四只猫三视图的 2D 花费 40 + 160 是猫设定图会话花的，记在 `web/public/tour/cat-sheets/out/log.json`。）

## 提交前注意

`hd/cat.ukiyo-white.glb` 有 61 MB，超过 GitHub 50 MB 的警告线。提交前要定 `hd/` 走 Git LFS 还是放进 `.gitignore`（主会话决定）。
