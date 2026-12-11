# Tripo 资产清单

## 熊手之夜（2026-11-20 起，以这一节为准）

展线改成「熊手之夜」后（总纲见 `docs/展线·熊手之夜.md`），3D 资产都放在仓库根下的 `assets/`，由资产会话负责。每件资产的状态、来源、署名和积分，**最新的都记在 `assets/README.md`**；这一节只列槽位和规格，方便查。下面「四馆寻猫网页版」那几节是旧内容，留作参考。

**规格**（头显和网页共用）：GLB，Y 朝上，单位米。猫面朝 +Z，原点在四脚中间的地面；道具原点在底面中心。面数上限：猫 ≤ 2 万、道具 ≤ 1 万、场景大件 ≤ 3 万；贴图 ≤ 2048。另外每件留一份高精版在 `assets/hd/`，不进应用。

**流程**：先出 2D 给 duami 确认，再生成 3D；保留原作笔触和细节，不重新设计。每次花积分前先问 duami（说明数量和预计积分）。目前用的是 duami 指定的 `Jupitermusic/.env` 旧 v2 key，**多个会话共用**，余额 11-20 傍晚约 6700。

**成品位置**：`assets/models/<槽位>.glb`。头显构建时会把这个目录整个拷进 APK，按槽位名自动换掉占位。

### 猫（都已绑骨，带动作）

动作分身体、头、尾三层，每层同时放一个动作。每只猫旁边有一份 `<槽位>.actions.json`，写了每个动作的层、秒数、是否循环、起止姿势、结束位移、对应剧本里的 id。

| 槽位 | 是什么 | 动作数 | 来源 |
|---|---|---|---|
| `cat.ukiyo-white` | 窗台上的白猫（广重） | 31 | 三视图 → Tripo 建模 → Tripo 四边面重拓扑 → 我们自己在 Blender 搭的骨架 |
| `cat.joseon-tabby` | 首尔爬树的猫（卞相璧），剧本 `climber` | 22（含抱树） | 同上 |
| `cat.joseon-sitter` | 首尔树下蹲着往上看的猫，剧本 `sitter` | 21（含仰头看） | 同上 |
| `cat.quilt-red` | 纽约被面上的红布猫，剧本 `quilt` | 25（含平躺、剥下站起、画心） | 同上；模型有 8 条腿，绑成前后 4 条 |
| `cat.bastet-bronze` | 青铜活猫 | 静态 | 剧本里用的是猫像，这只暂不绑骨 |

Tripo 自带的四足绑骨试过，弃用：它的骨架没有头、下巴、耳朵的骨头，走路动画也不对。工具在 `assets/tools/`：`cat_rig_build.py`、`cat_actions.py`，每只猫的骨架在 `assets/rigs/<槽位>.json`。

### 道具、吉祥物、场景

| 槽位 | 是什么 | 做法 |
|---|---|---|
| `edo.kumade` | 熊手，带挂吉祥物的挂点 `mount.*` | 代码搭 |
| `edo.lattice-window`、`edo.view` | 格子窗、窗外远景 | 代码搭 + 广重原作贴图 |
| `edo.bowl` | 青花漱口碗 | Tripo |
| `joseon.old-tree` | 老树（爬树的猫抱在上面） | Tripo（2D 待确认） |
| `joseon.sparrow` | 落在掌心的麻雀 | Tripo（2D 待确认） |
| `america.quilt-frame`、`america.quilt-top` | 绗缝架、被面 | 代码搭 + 大都会原图 |
| `america.oil-lamp` | 锡镴鲸油灯 | Tripo（2D 待确认） |
| `london.plinth`、`london.glass` | 展台、玻璃罩 | 代码搭 |
| `london.scarab` | 胸口升起的圣甲虫 | Tripo（2D 待确认） |
| `statue.gayer-anderson` | 展柜里的盖尔-安德森猫像 | danielpett 的 Sketchfab 扫描（CC BY 4.0），暂缓 |
| `seoul/newyork/london.backdrop` | 各站背板 | 原作 / 照片贴片 |
| `charm.sparrow-feather`、`charm.red-heart`、`charm.scarab` | 三件吉祥物 | 代码 / 复用圣甲虫，未开始 |

3D 打印：路演用的 1:2 盖尔-安德森猫复制品，脚本已写好（`assets/tools/statue_print.py`），暂缓，等扫描下载。

---

## 四馆寻猫网页版（旧，2026-11-14 前）

网页版现在全部用程序化模型（代码现场生成），每个可替换的东西都有一个**资产槽位**。拿到赛事 Tripo 积分后，按下表生成 GLB，放进 `web/public/models/<槽位>.glb`，代码按槽位换上，不用改别的地方。

生成前先确认：

- 用赛事积分账号（https://developers.tripo3d.ai/zh 注册的那个），不是旧的 v2 key。（熊手之夜改用了 duami 指定的旧 key，见上一节）
- 先出 2D 参考图给 duami 确认，再生成 3D（团队约定，先 2D 后 3D）。
- 面数：猫 ≤ 2 万面、展品 ≤ 3 万面、场景物件 ≤ 1 万面；贴图 ≤ 2048。
- 朝向：猫面朝 +Z，原点在四脚中间的地面上；展品原点在底座底面中心；单位米。

### 优先级 1：主角（路演和评分最看得见）

| 槽位 | 是什么 | 参考 | 生成方式 | 备注 |
|---|---|---|---|---|
| `cat.ukiyo-white` | 歌川广重《浅草田甫酉の町詣》窗边的白猫 | 原作 `public/exhibits/edo-white-cat/art.jpg` 里窗台上的白猫（背影） | 先按原作画法重画一张三视图（正、侧、背），再 multiview_to_model | 需要绑骨骼做 10 个动作：走、跳、趴、坐、摆尾、转圈、睡、钻入、钻出、舔爪 |
| `statue.gayer-anderson` | 大英博物馆盖尔-安德森猫（青铜） | `public/exhibits/egypt-bastet/art.jpg` | image_to_model，保留金耳环、鼻环、胸前荷鲁斯之眼 | 展品体里要能拿在手里翻看，背面和底座也要完整 |
| `cat.bastet-bronze` | 芭丝特化身的活猫（青铜色、金耳环、金项圈） | 同上 | 文生图三视图 → multiview_to_model | 和猫像同一套配色 |

### 优先级 2：另外两只猫

| 槽位 | 是什么 | 参考 | 备注 |
|---|---|---|---|
| `cat.joseon-tabby` | 卞相璧《猫雀图》里的猫：土黄底褐色条纹，绢本淡彩 | `public/exhibits/joseon-cat-sparrows/art.jpg` | 画风要淡，不要卡通高饱和 |
| `cat.quilt-red` / `cat.quilt-green` | 贴布被上剪下来的红、绿布猫，像填充布偶，边缘一圈白针脚 | `public/exhibits/america-cat-quilt/art.jpg` 里的小猫剪影 | 可以先只做一只，另一只换贴图颜色 |

### 优先级 2：四馆寻猫沙盘上的小楼

沙盘地图（`web/src/tour/map.js`，调试页 `web/dev/map.html`）上的四座博物馆。

**2026-11-14 已生成**（duami 确认 2D 后）：`web/public/models/map.{tokyo,seoul,london,newyork}.glb`，Tripo v3.1（`v3.1-20260211`，`geometry_quality: detailed`，face_limit 30000，实际每个 2–3 万面，贴图 4096²）。第一版用 v2.5 / 1 万面，推镜头太糊，已替换。用的是 Jupitermusic/.env 里的 v2 key（不是赛事账号），沙盘一共花了约 490 积分（2D 概念图 50、v2.5 模型 160、v3.1 模型 270、纸面地图重绘 10）。

纸面地图底图也是 Tripo 重绘的：`web/public/tour/map-models/paper.png`（参考图 `paper-ref.png` 由 `dev/map.html?paperRef=1` 截出）；地名、爪印路线、罗盘、标题框仍由代码画在上面。2D 概念图和脚本在 `web/public/tour/map-models/`（`generate.py`、`concepts/`、`log.json`；首尔用 v2，v1 留作对照）。地图启动时自动加载这四个 GLB，缺哪个就用 `map-buildings.js` 里的程序化占位。

| 槽位 | 是什么 | 参考照片 | 要点 |
|---|---|---|---|
| `map.tokyo` | 东京国立博物馆本馆 | `public/tour/photos/tokyo-ext.jpg` | 帝冠样式：米色石墙两层窗、大四坡瓦顶（深红褐）、正中凸出的唐破风门廊；门前左侧水池、右侧修剪的圆灌木 |
| `map.seoul` | 韩国国立中央博物馆 | `public/tour/photos/seoul-ext.jpg` | 极长的白色横向体量，正中挖空的「开放广场」，顶上圆盘，左端蓝玻璃；门前右侧水池和青绿瓦顶的六角亭 |
| `map.london` | 大英博物馆 | `public/tour/photos/london-ext.jpg` | 希腊复兴式：三级台基、通长爱奥尼柱廊、正中八柱门廊和三角山花 |
| `map.newyork` | 大都会艺术博物馆（第五大道立面） | `public/tour/photos/ny-ext.jpg` | 中央三拱门、四对科林斯双柱（柱顶是没雕完的石块）、宽台阶，两翼拱窗 |
| `map.table` | 沙盘底座 | — | 木框 + 纸面地图，可以一直用程序化版本，不必生成 |

- 面数 ≤ 1 万；风格是博物馆里的建筑模型（像纸板或石膏做的），颜色淡、轮廓清楚，不要写实贴图。
- 尺寸和朝向：单位米，宽约 0.2 m（含底板约 0.23 m），正门朝 +Z，原点在占地中心的地面。底板（浅米色薄板）可以一起生成，也可以不要。
- 正门位置要和占位模型一致（门洞中心在正前方居中），推镜头的终点和猫坐的位置按占位模型的门洞算（`map-buildings.js` 里每栋楼返回的 `entrance`）。门的位置差太多就同步改那里的 `entrance`。
- 替换方法（`web/src/tour/map-models.js` 已实现）：`map.buildings` 里每项的 `object` 带 `userData.slot`；加载 GLB 后把它下面名为 `museum:<city>` 的程序化模型组（也就是 `map.buildings[i].model`）换掉，标签 Sprite 和点选用的隐形盒子保留；GLB 缩放到原模型的包围盒里。换完在 `dev/map.html` 里点一下那栋楼，确认推镜头停在门口、猫没有坐进墙里。

### 优先级 3：场景里的大件（可以一直用程序化版本）

| 槽位 | 场景 | 是什么 |
|---|---|---|
| `edo.fuji`、`edo.kumade`、`edo.lattice-window` | 江户 | 富士山、熊手（竹耙子）、格子窗 |
| `egypt.bastet-colossus`、`egypt.offering-table`、`egypt.votive-cat` | 埃及 | 神殿里的大芭丝特像、供桌、小青铜猫还愿像 |
| `joseon.old-tree`、`joseon.hanok`、`joseon.onggi` | 朝鲜 | 老树、韩屋、酱缸 |
| `america.quilt-frame`、`america.stove` | 美国 | 拼布绷架、铸铁火炉 |

场景里的完整槽位以代码为准：在 `web/src/worlds/*.js` 里搜 `userData.slot`。

### 接入步骤（Tripo API 接好以后）

1. 用槽位 id 当文件名生成 GLB，放到 `web/public/models/`。
2. 猫：`createCat({ style, glb: '/models/cat.ukiyo-white.glb' })`；猫像：`createStatue({ kind, glb })`。
3. 场景物件：加载后替换 `userData.slot` 相同的那个程序化物件，位置和缩放沿用原来的包围盒。
4. 在 `dev/cat.html`、`dev/world.html` 里对照新旧模型，确认朝向和尺寸再提交。
