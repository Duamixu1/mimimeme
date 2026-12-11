#!/usr/bin/env python3
"""江户站道具的 2D 参考图（Tripo generate_image，每张约 10 积分）。给 duami 确认后再 image_to_model。
参考图是广重原作的裁图（assets/edo/src/crops/）。不带 --yes 只打印计划。

  python3 assets/tools/edo_props_2d.py --yes --env <.env>
"""
import argparse, json, os, pathlib, sys, time
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "web/public/tour/cat-sheets"))
import generate as g  # noqa: E402

OUT = ROOT / "assets/edo/2d"
CROPS = ROOT / "assets/edo/src/crops"
JOBS = {
    "bowl": ("bowl-towel.png",
             "Reference for 3D modeling. From this crop of Hiroshige's 1857 woodblock print, take only the small blue-and-white "
             "porcelain rinse bowl on the right (it is cut off by the window frame in the print) and show the whole bowl, "
             "complete and undamaged, seen from a slight three-quarter view above: deep rounded bowl on a short foot ring, "
             "white glaze, cobalt-blue scrolling vine (karakusa) pattern around the outside exactly like the print, plain white "
             "inside, a thin blue line at the rim. Keep the print's look: flat colors, thin dark ink outline, paper grain, no "
             "photographic shading. No towel, no window, no text. Flat solid gray (#c8c8c8) background, single object, centered."),
    "kumade": ("hairpins.png",
               "Reference for 3D modeling. An EMPTY Tori-no-ichi kumade (lucky bamboo rake) as sold at the Edo-period Torinomachi "
               "festival, drawn in the same Hiroshige woodblock style as this print (thin even ink outlines, flat colors, paper grain). "
               "Front view, standing upright: a straight bamboo handle about three times the height of the rake head; the rake head "
               "is a fan of nine thin bamboo tines curving forward at the tips, held by one bamboo crossbar bound with straw cord; "
               "natural pale bamboo color; NO decorations yet (no mask, no coins, no flowers), just the bare rake, because charms will "
               "be hung on it later. Single object, centered, whole object visible, flat solid gray (#c8c8c8) background, no text."),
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
OUT.mkdir(parents=True, exist_ok=True)
log_path = OUT / "log.json"
log = json.loads(log_path.read_text()) if log_path.exists() else []
before = g.call("GET", "/user/balance")["data"].get("balance")
for name, (crop, prompt) in jobs.items():
    n = 1
    while (OUT / f"{name}-v{n}.png").exists():
        n += 1
    print("  生成", name, flush=True)
    img, task = g.generate(prompt, (CROPS / crop).read_bytes())
    (OUT / f"{name}-v{n}.png").write_bytes(g.to_png(img))
    log.append({"name": name, "file": f"{name}-v{n}.png", "task": task, "ref": crop, "prompt": prompt, "at": time.strftime("%F %T")})
after = g.call("GET", "/user/balance")["data"].get("balance")
log.append({"balance_before": before, "balance_after": after, "spent": before - after, "at": time.strftime("%F %T")})
log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))
print("余额", before, "→", after, "花了", before - after)
