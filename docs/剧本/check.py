"""检查 script.json：能解析、节拍引用都存在、每个等待都有超时兜底、id 都在清单里。

用法：python3 docs/剧本/check.py
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).parent
STATION_CAT = {
    "edo": "white-cat", "seoul": "seoul-climber", "newyork": "quilt-cat",
    "london": "bastet", "home": "white-cat",
}
GESTURES = {"reach", "reach:high", "palm-up", "trace:outline", "trace:heart",
            "press-glass", "clap", "clap:first"}
ITEMS = {"sparrow-feather", "red-heart", "scarab"}

errors = []
data = json.loads((HERE / "script.json").read_text(encoding="utf-8"))
listed = set(re.findall(r"`([a-z]+(?::[a-z-]+)?|[a-z]+(?:-[a-z]+)+)`",
                        (HERE / "动作与音效清单.md").read_text(encoding="utf-8")))

beats = {}
for st in data["stations"]:
    for b in st["beats"]:
        if b["id"] in beats:
            errors.append(f"重复的节拍 id：{b['id']}")
        beats[b["id"]] = (st["id"], b)

station_ids = [st["id"] for st in data["stations"]]
for st in data["stations"]:
    sid = st["id"]
    cat = STATION_CAT.get(sid)
    if not cat or not any(b["speaker"] == cat for b in st["beats"]):
        errors.append(f"{sid}: 缺少本站猫的台词，请核对 STATION_CAT")
    if st.get("next") is not None and st["next"] not in station_ids:
        errors.append(f"{sid}: next 站 {st['next']} 不存在")
    ex = st.get("exhibit") or {}
    for key in ("id", "title", "artist", "date", "museum", "credit", "image"):
        if not ex.get(key):
            errors.append(f"{sid}: exhibit 缺 {key}")
    if ex.get("id") and not (HERE.parent.parent / "web/public/exhibits" / ex["id"] / "exhibit.json").exists():
        errors.append(f"{sid}: exhibit {ex['id']} 在 web/public/exhibits 里找不到")
    for key in ("ambience", "stamp"):
        if st.get(key) and st[key] not in listed:
            errors.append(f"{sid}: {key} {st[key]} 不在清单里")
    enters = [b for b in st["beats"] if b["trigger"] == "enter"]
    if len(enters) != 1:
        errors.append(f"{sid}: 应该正好一个 enter 节拍，现在 {len(enters)} 个")

    for b in st["beats"]:
        bid, trig = b["id"], b["trigger"]
        if b["speaker"] not in ("narrator", cat):
            errors.append(f"{bid}: 本站只允许旁白和 {cat}，发现 {b['speaker']}")
        for key in ("anim", "sfx"):
            if b.get(key) and b[key] not in listed:
                errors.append(f"{bid}: {key} {b[key]} 不在清单里")
        nxt = b.get("next")
        if nxt is not None:
            if nxt not in beats:
                errors.append(f"{bid}: next {nxt} 不存在")
            elif beats[nxt][0] != sid:
                errors.append(f"{bid}: next {nxt} 在别的站")
        kind, _, arg = trig.partition(":")
        if kind == "after":
            if arg not in beats:
                errors.append(f"{bid}: after:{arg} 不存在")
            elif beats[arg][1].get("next") != bid:
                errors.append(f"{bid}: after:{arg}，但 {arg} 的 next 不是它")
        elif kind == "gesture":
            if arg not in GESTURES:
                errors.append(f"{bid}: 手势 {arg} 不合法")
        elif kind == "item":
            if arg not in ITEMS:
                errors.append(f"{bid}: 吉祥物 {arg} 不合法")
        elif kind == "timer":
            if not arg.isdigit():
                errors.append(f"{bid}: timer 秒数不合法")
            w = b.get("waits")
            if w not in beats or beats[w][1]["trigger"].split(":")[0] not in ("gesture", "item"):
                errors.append(f"{bid}: waits {w} 不是本表里的手势/吉祥物节拍")
            if b.get("force") and nxt != w:
                errors.append(f"{bid}: force 超时的 next 应该等于 waits")
        elif kind != "enter":
            errors.append(f"{bid}: trigger {trig} 不合法")

        if kind in ("gesture", "item"):
            if not any(p[1].get("next") == bid and not p[1]["trigger"].startswith("timer:")
                       for p in beats.values()):
                errors.append(f"{bid}: 没有提示节拍指向它")
            forced = [h for _, h in beats.values() if h.get("waits") == bid and h.get("force")]
            if not forced:
                errors.append(f"{bid}: 没有 force 超时兜底，会卡住")

    # 从 enter 沿 next 走，必须能走到 next 为 null，且不绕圈
    seen, cur = set(), enters[0]["id"] if enters else None
    while cur:
        if cur in seen:
            errors.append(f"{sid}: 节拍链在 {cur} 绕圈")
            break
        seen.add(cur)
        cur = beats[cur][1].get("next") if cur in beats else None
    main = {b["id"] for b in st["beats"] if not b["trigger"].startswith("timer:")}
    if main - seen:
        errors.append(f"{sid}: 这些节拍从 enter 走不到：{sorted(main - seen)}")

if errors:
    print("\n".join(errors))
    sys.exit(1)
n = sum(len(st["beats"]) for st in data["stations"])
print(f"OK：{len(data['stations'])} 站，{n} 个节拍，引用和超时兜底都齐。")
