#!/usr/bin/env python3
"""各站道具的 2D 参考图（Tripo generate_image，每张约 10 积分）。给 duami 确认后再用 prop_model.py 建 3D。
参考图都是原作裁图或博物馆开放获取照片（见各站 src/）。不带 --yes 只打印计划。

  python3 assets/tools/props_2d.py                      # 看计划
  python3 assets/tools/props_2d.py --yes --env <.env> [--only seoul.old-tree,...]
输出 assets/<站>/2d/<名字>-v<n>.png，记录在同目录 log.json。
"""
import argparse, json, os, pathlib, sys, time
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "web/public/tour/cat-sheets"))
import generate as g  # noqa: E402

BG = "Flat solid gray (#c8c8c8) background, single object, centered, whole object visible, no text, no border, no shadow."
JOBS = {
    # 槽位: (站目录, 参考图, 提示词)
    "joseon.old-tree": ("seoul", "seoul/src/crops/tree.png",
        # v2（11-20）：v1 的树干太细、扭得像盆景；爬树的猫要整个抱在树干上，所以按原作改成粗壮、几乎直立的老树
        "Reference for 3D modeling. From this crop of Byeon Sang-byeok's 18th-century Joseon silk painting, redraw ONLY the old "
        "tree, keeping its exact character: a very THICK, massive, ancient trunk (about a third as wide as it is tall), rising "
        "almost straight up with only a slight lean, its bark deeply scarred with big dark hollow knots and burls exactly like "
        "the painting; the trunk only divides near the top into two or three short crooked limbs with a few thin twigs and "
        "sparse fresh pale-green buds; a few exposed roots at the base on a low mound. Remove both cats and all sparrows and "
        "fill in the bark they covered with the same strokes. Keep the painting's look: broad wet ink strokes, dark ink in the "
        "hollows, warm grey-brown wash, soft aged-silk tone, not a photo, not a bonsai. Whole tree from roots to the top limbs, "
        "front view. " + BG),
    "joseon.sparrow": ("seoul", "seoul/src/crops/sparrow.png",
        "Reference for 3D modeling. Take ONLY one sparrow from this crop of Byeon Sang-byeok's Joseon painting and show it whole: "
        "a perched Eurasian tree sparrow in side view facing left, chestnut-brown cap, white cheek with a black cheek spot, "
        "black bib, streaked brown-and-black back and wings, pale belly, short dark beak, tail slightly raised, small feet "
        "together as if gripping a twig (no branch). Keep the painting's fine ink brushwork and soft colors on aged silk tone, "
        "not a photo, not a cartoon. " + BG),
    "america.oil-lamp": ("newyork", "newyork/src/lamp-4714.jpg",
        "Reference for 3D modeling. Redraw this American pewter whale-oil lamp (The Met, 1830–38) exactly, in color: soft "
        "warm-gray pewter with gentle highlights, same proportions: round stepped foot, turned baluster stem with rings, "
        "conical cup, dome-shaped oil font, two thin wick tubes on top with small capped snuffers on a little chain. "
        "Unlit, no flame, no glass chimney. Slight three-quarter view from a little above, like a museum catalogue photo. " + BG),
    "london.scarab": ("london", "london/src/heart-scarab-574146-top.jpg",
        "Reference for 3D modeling. This is an ancient Egyptian heart scarab amulet of green serpentinite (The Met, 10.130.1654), "
        "seen from above. Show the same scarab whole in a three-quarter view from above and in front, so its shape reads in 3D: "
        "the small head with the notched clypeus, the trapezoid prothorax, the two domed wing cases divided by a center line "
        "and a fine line across, the folded legs carved in low relief along the sides, a flat oval base. Same dark green "
        "speckled stone, smooth worn polish. " + BG),
}

ap = argparse.ArgumentParser()
ap.add_argument("--yes", action="store_true")
ap.add_argument("--env", default="")
ap.add_argument("--only", default="")
a = ap.parse_args()
jobs = {k: v for k, v in JOBS.items() if not a.only or k in a.only.split(",")}
print(f"计划：{len(jobs)} 张，预计 ≤ {len(jobs) * 10} 积分：", ", ".join(jobs))
if not a.yes:
    sys.exit("没带 --yes，不调用 Tripo。")
if a.env and not os.environ.get("TRIPO_API_KEY"):
    for line in pathlib.Path(a.env).read_text().splitlines():
        if line.startswith("TRIPO_API_KEY="):
            os.environ["TRIPO_API_KEY"] = line.split("=", 1)[1].strip().strip('"')
before = g.call("GET", "/user/balance")["data"].get("balance")
for slot, (st, ref, prompt) in jobs.items():
    out = ROOT / "assets" / st / "2d"
    out.mkdir(parents=True, exist_ok=True)
    n = 1
    while (out / f"{slot}-v{n}.png").exists():
        n += 1
    print("  生成", slot, flush=True)
    try:
        img, task = g.generate(prompt, (ROOT / "assets" / ref).read_bytes())
    except Exception as err:  # noqa: BLE001
        print("    失败：", err)
        continue
    (out / f"{slot}-v{n}.png").write_bytes(g.to_png(img))
    lp = out / "log.json"
    log = json.loads(lp.read_text()) if lp.exists() else []
    log.append({"slot": slot, "file": f"{slot}-v{n}.png", "task": task, "ref": ref, "prompt": prompt, "at": time.strftime("%F %T")})
    lp.write_text(json.dumps(log, ensure_ascii=False, indent=1))
after = g.call("GET", "/user/balance")["data"].get("balance")
print("余额", before, "→", after, "花了", before - after)
