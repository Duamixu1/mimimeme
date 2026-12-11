#!/usr/bin/env python3
"""三视图 → 3D：Tripo multiview_to_model（高清，带 PBR 贴图），结果放 out/<槽位>/model.glb。

11-14 duami 说三视图「先这样，进 3D」。花积分前仍要先问；不带 --yes 只打印计划。
每只预计约 60 积分（Jupitermusic 实测高清建模的额度）。只建模，不绑骨、不减面：
绑骨（四足只有走路预设）和减到 ≤ 2 万面、+Z 朝向、放进 public/models/ 由主会话接着做。

  python3 model.py                                   # 只看计划
  python3 model.py --yes --cats cat.ukiyo-white      # 先做一只
  python3 model.py --yes                             # 全部

视图顺序按 Tripo 的 [front, left, back, right]：side.png 是头朝画面左的侧面，即猫的左侧，放 left；right 留空。
"""
import argparse
import json
import os
import pathlib
import sys
import time
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import generate as g  # 复用 call() / UA / 读 key 的方式

HERE = g.HERE
MODEL_VERSION = os.environ.get("TRIPO_MODEL_VERSION", "v3.1-20260211")
PARAMS = {"model_version": MODEL_VERSION, "texture": True, "pbr": True,
          "texture_quality": "detailed", "geometry_quality": "detailed"}
CREDITS_PER_MODEL = 60


def token(path):
    return g.call("POST", "/upload", upload=(path.name, path.read_bytes()))["data"]["image_token"]


def model_url(out):
    for k in ("pbr_model", "model", "base_model"):
        v = out.get(k)
        if v:
            return v.get("url") if isinstance(v, dict) else v
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--yes", action="store_true")
    ap.add_argument("--cats", default="")
    ap.add_argument("--env", default="")
    a = ap.parse_args()

    spec = json.loads((HERE / "prompts.json").read_text())
    cats = [c for c in spec["cats"] if not a.cats or c["slot"] in a.cats.split(",")]
    print(f"计划：{len(cats)} 个模型，预计约 {len(cats) * CREDITS_PER_MODEL} 积分")
    for c in cats:
        print("  ", c["slot"])
    if not a.yes:
        print("没带 --yes，不调用 Tripo。")
        return
    if a.env and not os.environ.get("TRIPO_API_KEY"):
        for line in pathlib.Path(a.env).read_text().splitlines():
            if line.startswith("TRIPO_API_KEY="):
                os.environ["TRIPO_API_KEY"] = line.split("=", 1)[1].strip().strip('"')

    log_path = HERE / "out" / "model-log.json"
    log = json.loads(log_path.read_text()) if log_path.exists() else []
    for c in cats:
        d = HERE / "out" / c["slot"]
        files = [{"type": "png", "file_token": token(d / f"{v}.png")} for v in ("front", "side", "back")]
        body = {"type": "multiview_to_model", "files": [files[0], files[1], files[2], {}], **PARAMS}
        print(f"  建模 {c['slot']} …", flush=True)
        try:
            task = g.call("POST", "/task", body)["data"]["task_id"]
            deadline = time.time() + 30 * 60
            while True:
                time.sleep(6)
                info = g.call("GET", f"/task/{task}")["data"]
                if info.get("status") == "success":
                    break
                if info.get("status") in ("failed", "cancelled", "banned", "expired", "unknown"):
                    raise RuntimeError(f"任务 {task} {info.get('status')}")
                if time.time() > deadline:
                    raise TimeoutError(f"任务 {task} 超过 30 分钟")
            req = urllib.request.Request(model_url(info.get("output", {})), headers={"User-Agent": g.UA})
            with urllib.request.urlopen(req, timeout=600) as res:
                (d / "model.glb").write_bytes(res.read())
            log.append({"slot": c["slot"], "task": task, "credit": info.get("consumed_credit"), "at": time.strftime("%F %T")})
            print(f"    完成，用了 {info.get('consumed_credit')} 积分")
        except Exception as err:  # noqa: BLE001
            print(f"    失败：{err}")
            log.append({"slot": c["slot"], "error": str(err), "at": time.strftime("%F %T")})
        log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
