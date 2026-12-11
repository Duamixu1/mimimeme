#!/usr/bin/env python3
"""重画猫设定图里没画正的视图（第二版），结果放 assets/cats/<槽位>/<视图>.png。

第一版（web/public/tour/cat-sheets/out/）的问题：正面 / 背面常画成 3/4，红布猫背面没头。
这一版改两处：
  1. 参考图用第一版里画得好的那张视图（侧面或正面），不再用原作裁图：同一只猫已经是四足站姿、
     画法也定了，模型只需要换机位，不用再从原作的爬树 / 坐姿里猜。
  2. 提示词把机位写死：正对 / 正后方、左右对称、看不到身体侧面。

花积分前要先问 duami；不带 --yes 只打印计划。每张约 10 积分。
key：环境变量 TRIPO_API_KEY，或 --env 指向 .env 文件（只读 TRIPO_API_KEY 一行，不打印）。

  python3 assets/tools/cat_views.py                 # 看计划
  python3 assets/tools/cat_views.py --yes --env <.env>
"""
import argparse
import json
import os
import pathlib
import shutil
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parents[2]          # huozhan/
SHEETS = ROOT / "web/public/tour/cat-sheets"
OUT = ROOT / "assets/cats"
sys.path.insert(0, str(SHEETS))
import generate as g  # noqa: E402  复用 call() / generate() / to_png()

CREDITS_PER_IMAGE = 10

FRONT = ("Draw the exact same cat from the reference image, unchanged in design, colors, markings and brushwork, "
         "but seen in a strict FRONT ELEVATION: the camera is directly in front of the cat's face at shoulder height, "
         "the cat looks straight into the camera, the head, chest and both front legs are perfectly centered and left-right "
         "symmetrical, both eyes and both ears equally visible, the body extends straight away from the viewer so its side "
         "is NOT visible (strong foreshortening, only the chest, front legs and a hint of the hind paws between them). "
         "Not a three-quarter view, not turned. {extra}"
         "Standing on all four legs, legs straight, head level, ears up. Orthographic. Flat solid gray (#c8c8c8) background, "
         "one cat, whole body, no shadow, no text, no border.")
BACK = ("Draw the exact same cat from the reference image, unchanged in design, colors, markings and brushwork, "
        "but seen in a strict REAR ELEVATION: the camera is directly behind the cat at shoulder height, we see the rump, "
        "both hind legs and the tail centered and left-right symmetrical, the back of the head with both ears visible above "
        "the shoulders, the face is NOT visible, the body extends straight away from the viewer so its side is NOT visible. "
        "Not a three-quarter view, not turned. {extra}"
        "Standing on all four legs, legs straight, head level, ears up. Orthographic. Flat solid gray (#c8c8c8) background, "
        "one cat, whole body, no shadow, no text, no border.")

SIDE = ("Draw the exact same cat from the reference image, unchanged in design, colors, markings and brushwork, "
        "but as a strict LEFT PROFILE: the camera is exactly at the cat's left side at shoulder height, the body AND THE HEAD "
        "are both in pure profile facing left, so the face is seen edge-on, not facing the viewer. {extra}"
        "Standing on all four legs, legs straight, head level, ears up. Orthographic. Flat solid gray (#c8c8c8) background, "
        "one cat, whole body, no shadow, no text, no border.")

# (槽位, 视图, 参考图 = 第一版里画得好的那张, 补充说明)
JOBS = [
    ("cat.joseon-tabby", "front", "side",
     "Keep the fine individual ink hair strokes on warm aged-silk tone, the wide round yellow-orange eyes, the small ink "
     "crosses in the ears, the white chin, chest and paws, the dark brown stripes. "),
    ("cat.joseon-tabby", "back", "side",
     "Keep the fine individual ink hair strokes on warm aged-silk tone, the dark brown stripes running down from the spine, "
     "the long ringed tail held out behind and slightly to one side so it does not hide the legs. "),
    ("cat.quilt-red", "front", "side",
     "It is a slightly padded flat cloth appliqué cat in crimson turkey-red cotton; from the front it is a narrow padded "
     "shape. Keep the embroidered face exactly: wide-set yellow-ringed eyes with dark centers, the blue-black vertical "
     "stitched nose stripe, the dark brown bow-tie mouth and whisker stitch; same small hand stitches along the edges. "),
    ("cat.quilt-red", "back", "side",
     "It is a slightly padded flat cloth appliqué cat in crimson turkey-red cotton with small hand stitches along the edges. "
     "The head with two pointed cloth ears must be visible above the body; the padded cloth tail curves up from the rump. "),
    ("cat.quilt-red", "side", "side",
     "It is a slightly padded cloth appliqué cat in crimson turkey-red cotton with small hand stitches along the edges, "
     "same body silhouette and tail as the reference. The embroidered face is on the FRONT of the head only: from this side "
     "we see just ONE yellow-ringed eye near the front edge of the head, the blue-black nose stripe and the brown bow-tie "
     "mouth only as a thin edge at the very front of the muzzle. The side of the head is plain red cloth. Do NOT draw a "
     "front-facing face, do NOT draw two eyes. "),
    # 首尔树下的猫（11-20 新增）：先从原作裁图出侧面，再拿侧面出正、背（直接从裁图出正背容易画成 3/4）
    ("cat.joseon-sitter", "side", "crops/joseon-tabby-companion.png",
     "This is the cat sitting UNDER the tree in Byeon Sang-byeok's 18th-century Joseon silk painting: draw only this cat, ignore the tree, "
     "grass and silk ground. Keep its exact markings and brushwork: fine individual ink hair strokes, a bicolor cat with a dark grey-brown back, "
     "flanks and tail covered in darker brown-black tabby stripes, a dark cap over the top of the head, ears and back of the neck, pure white muzzle, "
     "chin, throat, chest, front legs and front paws, a white patch on the hind leg, a long dark ringed tail, amber-yellow eyes, warm aged-silk "
     "colour, low saturation. Not a cartoon, not a modern illustration. "),
    ("cat.joseon-sitter", "front", "out:side",
     "Keep the fine individual ink hair strokes on warm aged-silk tone: dark cap over the head and ears, white muzzle, chin, throat, chest and "
     "front legs, dark striped flanks, amber-yellow eyes. "),
    ("cat.joseon-sitter", "back", "out:side",
     "Keep the fine individual ink hair strokes on warm aged-silk tone: dark cap over the head, ears and back of the neck, dark grey-brown back "
     "with brown-black tabby stripes, long dark ringed tail held out behind and slightly to one side so it does not hide the legs. "),
    ("cat.bastet-bronze", "back", "front",
     "Same realistic patinated bronze as the reference: dark green with reddish-brown mottling and polished highlights, "
     "the incised broad collar seen from behind, the gold hoop earring visible on its left ear, the long slender tail "
     "curving out behind. "),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--yes", action="store_true")
    ap.add_argument("--env", default="")
    ap.add_argument("--only", default="", help="只做这些，形如 cat.quilt-red:back,cat.joseon-tabby:front")
    a = ap.parse_args()
    jobs = [j for j in JOBS if not a.only or f"{j[0]}:{j[1]}" in a.only.split(",")]
    print(f"计划：{len(jobs)} 张，预计 ≤ {len(jobs) * CREDITS_PER_IMAGE} 积分")
    for slot, view, ref, _ in jobs:
        print(f"  {slot:20s} {view:5s} 参考 {ref}")
    if not a.yes:
        print("没带 --yes，不调用 Tripo。")
        return
    if a.env and not os.environ.get("TRIPO_API_KEY"):
        for line in pathlib.Path(a.env).read_text().splitlines():
            if line.startswith("TRIPO_API_KEY="):
                os.environ["TRIPO_API_KEY"] = line.split("=", 1)[1].strip().strip('"')
    if not os.environ.get("TRIPO_API_KEY"):
        sys.exit("没有 TRIPO_API_KEY")

    log_path = OUT / "log.json"
    log = json.loads(log_path.read_text()) if log_path.exists() else []
    before = g.call("GET", "/user/balance")["data"]
    print("余额（开始）", before.get("balance"))
    for slot, view, ref, extra in jobs:
        d = OUT / slot
        d.mkdir(parents=True, exist_ok=True)
        # 第一版三张先原样存一份，方便对照（新猫没有第一版）
        for v in ("front", "side", "back"):
            if not (d / f"{v}-v1.png").exists() and (SHEETS / "out" / slot / f"{v}.png").exists():
                shutil.copy(SHEETS / "out" / slot / f"{v}.png", d / f"{v}-v1.png")
        prompt = {"front": FRONT, "back": BACK, "side": SIDE}[view].format(extra=extra)
        print(f"  生成 {slot} {view} …", flush=True)
        try:
            # 参考图：第一版视图名；"crops/…" = 原作裁图；"out:side" = 本目录里刚出的那张（取最新版本）
            if ref.startswith("crops/"):
                ref_path = SHEETS / ref
            elif ref.startswith("out:"):
                ref_path = sorted(d.glob(f"{ref[4:]}-v*.png"))[-1]
            else:
                ref_path = SHEETS / "out" / slot / f"{ref}.png"
            img, task = g.generate(prompt, ref_path.read_bytes())
        except Exception as err:  # noqa: BLE001
            print("    失败：", err)
            log.append({"slot": slot, "view": view, "error": str(err), "at": time.strftime("%F %T")})
            continue
        name = f"{view}-v2.png"
        n = 2
        while (d / name).exists():
            n += 1
            name = f"{view}-v{n}.png"
        (d / name).write_bytes(g.to_png(img))
        log.append({"slot": slot, "view": view, "ref": ref, "file": name, "task": task, "prompt": prompt,
                    "at": time.strftime("%F %T")})
        log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))
    after = g.call("GET", "/user/balance")["data"]
    spent = before.get("balance", 0) - after.get("balance", 0)
    print("余额（结束）", after.get("balance"), "花了", spent)
    log.append({"balance_before": before.get("balance"), "balance_after": after.get("balance"), "spent": spent,
                "at": time.strftime("%F %T")})
    log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
