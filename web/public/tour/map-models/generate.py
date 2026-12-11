#!/usr/bin/env python3
"""沙盘四座馆的 Tripo 资产：外观照片 → 2D 建筑模型概念图 →（确认后）3D GLB。

  python3 generate.py --env ../../../../../Jupitermusic/.env              # 只看计划
  python3 generate.py --env … --yes --steps concept                        # 出 2D 概念图（每张 5–10 积分）
  python3 generate.py --env … --yes --steps model --cities tokyo,seoul     # 2D 确认后出 GLB

输出：concepts/<city>.png；GLB 写到 web/public/models/map.<city>.glb（按 docs/Tripo资产清单.md 的槽位命名）。
接口：Tripo v2 开放接口（和 cat-sheets/generate.py 一致）。
"""
import argparse, json, os, pathlib, secrets, subprocess, sys, tempfile, time, urllib.error, urllib.request

HERE = pathlib.Path(__file__).resolve().parent
WEB = HERE.parents[2]
BASE = os.environ.get("TRIPO_API_BASE", "https://api.tripo3d.ai/v2/openapi")
IMAGE_MODEL = os.environ.get("TRIPO_IMAGE_MODEL", "gemini_3_pro_image_preview")
UA = "curl/8.7.1"

STYLE = ("Hand-crafted architectural scale model of the building, like a model displayed in a museum: "
         "matte painted resin and plaster, soft warm colors, crisp clean edges, fine hand-painted details "
         "(window frames, roof tiles, column fluting), gentle studio light. "
         "Three-quarter front view from slightly above (about 30 degrees), the whole building visible, centered, "
         "standing on a thin plain cream rectangular base plate. Isolated on a flat plain light gray background. "
         "No people, no cars, no flags, no banners, no text, no street, no sky, no trees in front of the facade.")

CITIES = {
    "tokyo": ("tokyo-ext.jpg",
              "Based on this photo of the Tokyo National Museum Honkan (Imperial Crown style, 1938). "
              "Keep its defining features: a long two-storey beige stone building with rows of tall shuttered windows, "
              "a huge low hipped roof of dark reddish-brown Japanese tiles with a ridge, and the projecting central "
              "entrance porch with its own curved Japanese gabled roof, white gable board and square stone pillars, "
              "wide low steps in front. "),
    "seoul": ("seoul-ext.jpg",
              "Based on this photo of the National Museum of Korea in Seoul. Keep its defining features: a very long, "
              "low, horizontal white stone building like a fortress wall, with a large rectangular open void cut "
              "through the middle (the open plaza) under a thin roof slab, a flat round disc on the roof above the void, "
              "a blue-green glass section at the left end, and subtle horizontal panel lines on the facade. "
              "Just in front of the right end of the building, add a small traditional Korean hexagonal pavilion "
              "with a green tiled roof on red columns. The base plate is a simple rectangle only slightly larger "
              "than the building and pavilion, no ramps, no extra terrain. "),
    "london": ("london-ext.jpg",
               "Based on this photo of the British Museum (Greek Revival, Robert Smirke). Keep its defining features: "
               "a pale Portland-stone building on a stepped podium, a long continuous colonnade of Ionic columns along "
               "the front, the projecting central portico with eight columns and a triangular pediment with a sculpted "
               "frieze, and two slightly projecting side wings with columns. "),
    "newyork": ("ny-ext.jpg",
                "Based on this photo of the Metropolitan Museum of Art's Fifth Avenue facade (Beaux-Arts). Keep its "
                "defining features: the tall central block with three large round-arched entrances, four pairs of "
                "Corinthian columns in front topped by uncarved rough stone blocks, a heavy cornice, wide grand stairs "
                "across the front, and lower side wings with tall arched windows, warm limestone color. "),
}


PAPER_PROMPT = (
    "Repaint this circular map as a beautiful antique hand-painted map on aged cream paper, viewed straight from above. "
    "Keep every coastline, island and the circular edge exactly where they are, with the same shapes and positions; "
    "do not move, add or remove any land. Land: soft watercolor washes in warm ochre and pale sage green with delicate "
    "hand-drawn hills, small clusters of trees and thin rivers, lighter toward the middle of each landmass. Sea: pale "
    "celadon blue-green with fine engraved wave lines and gentle water-lining parallel to the coasts. Thin sepia ink "
    "coastlines, subtle paper grain and faint age stains. No text, no letters, no labels, no compass, no ships, no sea "
    "monsters, no cartouche, nothing outside the circle, flat top-down view, no perspective, no shadows.")


def call(method, path, body=None, upload=None):
    headers = {"Authorization": f"Bearer {os.environ['TRIPO_API_KEY']}", "User-Agent": UA}
    data = None
    if upload:
        name, content, ctype = upload
        b = "----map" + secrets.token_hex(8)
        data = (f"--{b}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\n"
                f"Content-Type: {ctype}\r\n\r\n").encode() + content + f"\r\n--{b}--\r\n".encode()
        headers["Content-Type"] = f"multipart/form-data; boundary={b}"
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    for k in range(4):
        try:
            req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=180) as res:
                out = json.loads(res.read())
            if out.get("code") not in (0, None):
                raise RuntimeError(f"Tripo: {out.get('message', out)}")
            return out
        except urllib.error.HTTPError as err:
            msg = f"Tripo {err.code}: {err.read()[:300].decode(errors='ignore')}"
            if err.code not in (429, 502, 503, 504) or k == 3:
                raise RuntimeError(msg) from None
        except (urllib.error.URLError, TimeoutError):
            if k == 3:
                raise
        time.sleep(8 * (k + 1))


def find_url(obj, keys):
    if isinstance(obj, dict):
        for k in keys:
            if isinstance(obj.get(k), str) and obj[k].startswith("http"):
                return obj[k]
        for v in obj.values():
            u = find_url(v, keys)
            if u:
                return u
    return None


def run_task(body, keys, timeout=900):
    task = call("POST", "/task", body)["data"]["task_id"]
    print("  task", task, flush=True)
    deadline = time.time() + timeout
    while time.time() < deadline:
        time.sleep(5)
        info = call("GET", f"/task/{task}")["data"]
        st = info.get("status")
        if st == "success":
            url = find_url(info.get("output", {}), keys) or find_url(info, keys)
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=300) as res:
                return res.read(), task
        if st in ("failed", "cancelled", "banned", "expired", "unknown"):
            raise RuntimeError(f"任务 {task} {st}: {json.dumps(info)[:300]}")
    raise TimeoutError(f"任务 {task} 超时")


def upload(path):
    ext = path.suffix.lower().lstrip(".")
    ctype = "image/jpeg" if ext in ("jpg", "jpeg") else "image/png"
    return call("POST", "/upload", upload=(path.name, path.read_bytes(), ctype))["data"]["image_token"], ("jpg" if ctype == "image/jpeg" else "png")


def to_png(data):
    with tempfile.TemporaryDirectory() as d:
        src, dst = pathlib.Path(d) / "in", pathlib.Path(d) / "out.png"
        src.write_bytes(data)
        subprocess.run(["sips", "-s", "format", "png", str(src), "--out", str(dst)], capture_output=True, check=True)
        return dst.read_bytes()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--yes", action="store_true")
    ap.add_argument("--steps", default="concept", help="concept,model,paper")
    ap.add_argument("--cities", default="", help="逗号分隔，默认全部")
    ap.add_argument("--env", default="")
    ap.add_argument("--faces", type=int, default=10000)
    ap.add_argument("--model-version", default="v2.5-20250123")
    ap.add_argument("--geometry", default="standard", help="standard / detailed（v3 起支持）")
    ap.add_argument("--suffix", default="", help="输出文件名后缀，试新参数时用，例如 .v31")
    a = ap.parse_args()
    cities = [c for c in CITIES if not a.cities or c in a.cities.split(",")]
    steps = a.steps.split(",")
    print("计划：", steps, cities)
    if not a.yes:
        print("没带 --yes，不调用 Tripo。"); return
    if a.env and not os.environ.get("TRIPO_API_KEY"):
        for line in pathlib.Path(a.env).read_text().splitlines():
            if line.startswith("TRIPO_API_KEY="):
                os.environ["TRIPO_API_KEY"] = line.split("=", 1)[1].strip().strip('"')
    if not os.environ.get("TRIPO_API_KEY"):
        sys.exit("没有 TRIPO_API_KEY")
    log_path = HERE / "log.json"
    log = json.loads(log_path.read_text()) if log_path.exists() else []
    print("余额（开始）", call("GET", "/user/balance")["data"], flush=True)
    (HERE / "concepts").mkdir(exist_ok=True)
    if "paper" in steps:
        # 纸面地图：先用 dev/map.html?paperRef=1 截出 paper-ref.png（海陆底图），再让 Tripo 按它重绘
        print("paper", flush=True)
        tok, ft = upload(HERE / "paper-ref.png")
        data, task = run_task({"type": "generate_image", "prompt": PAPER_PROMPT, "model_version": IMAGE_MODEL,
                               "file": {"type": ft, "file_token": tok}}, ["image_url", "generated_image", "url"])
        (HERE / "paper.png").write_bytes(to_png(data))
        log.append({"step": "paper", "task": task, "prompt": PAPER_PROMPT, "at": time.strftime("%F %T")})
        log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))
        cities = []
    for c in cities:
        photo, desc = CITIES[c]
        if "concept" in steps:
            print(c, "concept", flush=True)
            tok, ft = upload(WEB / "public/tour/photos" / photo)
            prompt = (desc + STYLE)[:1024]
            data, task = run_task({"type": "generate_image", "prompt": prompt, "model_version": IMAGE_MODEL,
                                   "file": {"type": ft, "file_token": tok}}, ["image_url", "generated_image", "url"])
            (HERE / "concepts" / f"{c}.png").write_bytes(to_png(data))
            log.append({"city": c, "step": "concept", "task": task, "prompt": prompt, "at": time.strftime("%F %T")})
        if "model" in steps:
            print(c, "model", flush=True)
            tok, ft = upload(HERE / "concepts" / f"{c}.png")
            body = {"type": "image_to_model", "file": {"type": ft, "file_token": tok},
                    "model_version": a.model_version, "texture": True, "pbr": False, "texture_quality": "detailed",
                    "face_limit": a.faces, "auto_size": False}
            if a.geometry != "standard":
                body["geometry_quality"] = a.geometry
            data, task = run_task(body,
                                  ["pbr_model", "model", "base_model"], timeout=1500)
            out = WEB / "public/models" / f"map.{c}{a.suffix}.glb"
            out.parent.mkdir(exist_ok=True)
            out.write_bytes(data)
            log.append({"city": c, "step": "model", "task": task, "faces": a.faces, "model_version": a.model_version,
                        "geometry": a.geometry, "file": out.name, "at": time.strftime("%F %T")})
        log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))
    print("余额（结束）", call("GET", "/user/balance")["data"])


if __name__ == "__main__":
    main()
