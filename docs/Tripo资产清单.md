# Tripo 资产清单

网页版现在全部用程序化模型（代码现场生成），每个可替换的东西都有一个**资产槽位**。拿到赛事 Tripo 积分后，按下表生成 GLB，放进 `web/public/models/<槽位>.glb`，代码按槽位换上，不用改别的地方。

生成前先确认：

- 用赛事积分账号（https://developers.tripo3d.ai/zh 注册的那个），不是旧的 v2 key。
- 先出 2D 参考图给 duami 确认，再生成 3D（团队约定，先 2D 后 3D）。
- 面数：猫 ≤ 2 万面、展品 ≤ 3 万面、场景物件 ≤ 1 万面；贴图 ≤ 2048。
- 朝向：猫面朝 +Z，原点在四脚中间的地面上；展品原点在底座底面中心；单位米。

## 优先级 1：主角（路演和评分最看得见）

| 槽位 | 是什么 | 参考 | 生成方式 | 备注 |
|---|---|---|---|---|
| `cat.ukiyo-white` | 歌川广重《浅草田甫酉の町詣》窗边的白猫 | 原作 `public/exhibits/edo-white-cat/art.jpg` 里窗台上的白猫（背影） | 先按原作画法重画一张三视图（正、侧、背），再 multiview_to_model | 需要绑骨骼做 10 个动作：走、跳、趴、坐、摆尾、转圈、睡、钻入、钻出、舔爪 |
| `statue.gayer-anderson` | 大英博物馆盖尔-安德森猫（青铜） | `public/exhibits/egypt-bastet/art.jpg` | image_to_model，保留金耳环、鼻环、胸前荷鲁斯之眼 | 展品体里要能拿在手里翻看，背面和底座也要完整 |
| `cat.bastet-bronze` | 芭丝特化身的活猫（青铜色、金耳环、金项圈） | 同上 | 文生图三视图 → multiview_to_model | 和猫像同一套配色 |

## 优先级 2：另外两只猫

| 槽位 | 是什么 | 参考 | 备注 |
|---|---|---|---|
| `cat.joseon-tabby` | 卞相璧《猫雀图》里的猫：土黄底褐色条纹，绢本淡彩 | `public/exhibits/joseon-cat-sparrows/art.jpg` | 画风要淡，不要卡通高饱和 |
| `cat.quilt-red` / `cat.quilt-green` | 贴布被上剪下来的红、绿布猫，像填充布偶，边缘一圈白针脚 | `public/exhibits/america-cat-quilt/art.jpg` 里的小猫剪影 | 可以先只做一只，另一只换贴图颜色 |

## 优先级 3：场景里的大件（可以一直用程序化版本）

| 槽位 | 场景 | 是什么 |
|---|---|---|
| `edo.fuji`、`edo.kumade`、`edo.lattice-window` | 江户 | 富士山、熊手（竹耙子）、格子窗 |
| `egypt.bastet-colossus`、`egypt.offering-table`、`egypt.votive-cat` | 埃及 | 神殿里的大芭丝特像、供桌、小青铜猫还愿像 |
| `joseon.old-tree`、`joseon.hanok`、`joseon.onggi` | 朝鲜 | 老树、韩屋、酱缸 |
| `america.quilt-frame`、`america.stove` | 美国 | 拼布绷架、铸铁火炉 |

场景里的完整槽位以代码为准：在 `web/src/worlds/*.js` 里搜 `userData.slot`。

## 接入步骤（Tripo API 接好以后）

1. 用槽位 id 当文件名生成 GLB，放到 `web/public/models/`。
2. 猫：`createCat({ style, glb: '/models/cat.ukiyo-white.glb' })`；猫像：`createStatue({ kind, glb })`。
3. 场景物件：加载后替换 `userData.slot` 相同的那个程序化物件，位置和缩放沿用原来的包围盒。
4. 在 `dev/cat.html`、`dev/world.html` 里对照新旧模型，确认朝向和尺寸再提交。
