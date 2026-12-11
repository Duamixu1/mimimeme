"""由 app/src/main/assets/anim-map.json 和剧本生成 docs/动作音效对照.md。

用法（在 pico/ 下）：python3 tools/anim_table.py
剧本会话改了 anim / sfx 清单后跑一次：没映射的 id 会列在文件开头。
"""
import json
import re
from pathlib import Path

PICO = Path(__file__).resolve().parent.parent
REPO = PICO.parent
amap = json.loads((PICO / "app/src/main/assets/anim-map.json").read_text(encoding="utf-8"))
script = json.loads((REPO / "docs/剧本/script.json").read_text(encoding="utf-8"))
listing = (REPO / "docs/剧本/动作与音效清单.md").read_text(encoding="utf-8")
sfx_dir = REPO / "assets/sfx"

# 清单里每个 id 的中文说明
desc = {m.group(1): m.group(2).strip() for m in re.finditer(r"^\| `([^`]+)` \| (.+?) \|$", listing, re.M)}

beats = [b for st in script["stations"] for b in st["beats"]]
uses = {}
for b in beats:
    for key in ("anim", "sfx"):
        if b.get(key):
            uses.setdefault(b[key], []).append(b["id"])
for st in script["stations"]:
    for key in ("ambience", "stamp"):
        if st.get(key):
            uses.setdefault(st[key], []).append(f"站 {st['id']}")

anims = sorted({b["anim"] for b in beats if b.get("anim")})
sounds = sorted({b["sfx"] for b in beats if b.get("sfx")} | {st["ambience"] for st in script["stations"]} | {st["stamp"] for st in script["stations"]})
LABEL = {"done": "✅ 已实现", "approx": "🟡 近似", "none": "⬜ 占位（不动）"}

missing_a = [a for a in anims if a not in amap["anims"]]
missing_s = [s for s in sounds if s not in amap["sounds"]]

out = ["# 动作 / 音效对照（头显端）", "",
       "由 `tools/anim_table.py` 根据 `app/src/main/assets/anim-map.json` 和 `docs/剧本/script.json` 生成，**别手改**；改映射请改 anim-map.json 后重跑。", "",
       "- ✅ 已实现：在占位几何体上演出了清单描述的动作（换上正式模型和骨骼动画后要重做的，备注里写了）",
       "- 🟡 近似：用一个通用动作顶替（转身、前倾、跳一下、滑近……），意思到了，细节没有",
       "- ⬜ 占位：不动，只换台词",
       "- 声音：现在全部静音。音效文件放到仓库根目录 `assets/sfx/<id>.ogg`（或 .mp3 / .wav）重新构建就会自动播放，不用改代码；ambience 循环、stamp 在每站最后一拍播完时播", ""]
if missing_a or missing_s:
    out += ["## ⚠️ 剧本里有、映射表里没有", "", f"- anim：{', '.join(missing_a) or '无'}", f"- 声音：{', '.join(missing_s) or '无'}", ""]

counts = {k: sum(1 for a in anims if amap["anims"].get(a, {}).get("status") == k) for k in LABEL}
out += [f"## 动作（{len(anims)} 个：已实现 {counts['done']}、近似 {counts['approx']}、占位 {counts['none']}）", "",
        "| anim | 清单说明 | 头显端 | 谁演 | 备注 | 用在 |", "|---|---|---|---|---|---|"]
for a in anims:
    m = amap["anims"].get(a, {"status": "none", "do": "none", "note": "没有映射"})
    who = {"guide": "白猫", "station": "布景"}.get(m["do"].split(":")[0], "—")
    out.append(f"| `{a}` | {desc.get(a, '')} | {LABEL[m['status']]} | {who} `{m['do']}` | {m['note']} | {', '.join(uses.get(a, []))} |")

have = {p.stem for p in sfx_dir.glob("*") if p.suffix in (".ogg", ".mp3", ".wav")} if sfx_dir.is_dir() else set()
out += ["", f"## 声音（{len(sounds)} 个，有文件的 {len(have & set(sounds))} 个）", "",
        "| id | 类别 | 清单说明 | 头显端 | 用在 |", "|---|---|---|---|---|"]
KIND = {"sfx": "音效", "ambience": "环境声（循环）", "stamp": "盖章"}
for s in sounds:
    state = "🔊 有文件" if s in have else "🔇 静音（等文件）"
    out.append(f"| `{s}` | {KIND.get(amap['sounds'].get(s, ''), '？')} | {desc.get(s, '')} | {state} | {', '.join(uses.get(s, []))} |")

(PICO / "docs/动作音效对照.md").write_text("\n".join(out) + "\n", encoding="utf-8")
print(f"写入 docs/动作音效对照.md：anim {len(anims)}（已实现 {counts['done']} / 近似 {counts['approx']} / 占位 {counts['none']}），声音 {len(sounds)}；缺映射 {len(missing_a) + len(missing_s)}")
