#!/usr/bin/env python3
"""道具：一张确认过的 2D → Tripo image_to_model（v3.1，detailed，带贴图），原始高模放 assets/props/<名字>/model.glb。
做完接着跑 lod.py --kind prop 减面、缩放（原始高模同时当高精版）。

花积分前要先问 duami；不带 --yes 只打印计划。每件约 60 积分。
  python3 assets/tools/prop_model.py edo.bowl assets/edo/2d/bowl-v1.png --yes --env <.env>
"""
import argparse, json, os, pathlib, sys, time, urllib.request
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "web/public/tour/cat-sheets"))
import generate as g  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("name")
ap.add_argument("image")
ap.add_argument("--yes", action="store_true")
ap.add_argument("--env", default="")
ap.add_argument("--pbr", action="store_true", help="要 PBR 贴图（金属物件）；默认只要颜色贴图，配合不受光的画风")
a = ap.parse_args()
print(f"计划：{a.name} ← {a.image}，image_to_model v3.1 detailed，预计约 60 积分")
if not a.yes:
    sys.exit("没带 --yes，不调用 Tripo。")
if a.env and not os.environ.get("TRIPO_API_KEY"):
    for line in pathlib.Path(a.env).read_text().splitlines():
        if line.startswith("TRIPO_API_KEY="):
            os.environ["TRIPO_API_KEY"] = line.split("=", 1)[1].strip().strip('"')
out = ROOT / "assets/props" / a.name
out.mkdir(parents=True, exist_ok=True)
img = pathlib.Path(a.image)
before = g.call("GET", "/user/balance")["data"].get("balance")
tok = g.call("POST", "/upload", upload=(img.name, img.read_bytes()))["data"]["image_token"]
body = {"type": "image_to_model", "file": {"type": "png", "file_token": tok},
        "model_version": os.environ.get("TRIPO_MODEL_VERSION", "v3.1-20260211"), "texture": True, "pbr": a.pbr,
        "texture_quality": "detailed", "geometry_quality": "detailed", "auto_size": False}
task = g.call("POST", "/task", body)["data"]["task_id"]
print("提交", task, flush=True)
deadline = time.time() + 30 * 60
while True:
    time.sleep(8)
    info = g.call("GET", f"/task/{task}")["data"]
    if info.get("status") == "success":
        break
    if info.get("status") in ("failed", "cancelled", "banned", "expired", "unknown") or time.time() > deadline:
        sys.exit(f"任务 {task} {info.get('status')}")
o = info.get("output", {})
url = next((o[k].get("url") if isinstance(o[k], dict) else o[k]) for k in ("pbr_model", "model", "base_model") if o.get(k))
req = urllib.request.Request(url, headers={"User-Agent": g.UA})
with urllib.request.urlopen(req, timeout=600) as r:
    (out / "model.glb").write_bytes(r.read())
after = g.call("GET", "/user/balance")["data"].get("balance")
log_path = out / "log.json"
log = json.loads(log_path.read_text()) if log_path.exists() else []
log.append({"task": task, "image": str(img), "credit": info.get("consumed_credit"), "balance": [before, after], "at": time.strftime("%F %T")})
log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))
print(f"完成 {out / 'model.glb'}，任务记账 {info.get('consumed_credit')} 积分，余额 {before} → {after}")
