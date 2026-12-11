#!/usr/bin/env python3
"""三视图 → 3D：Tripo multiview_to_model，原始高模放 assets/cats/<槽位>/model.glb。

做法同 web/public/tour/cat-sheets/model.py（白猫就是用它做的）：v3.1、detailed、带 PBR 贴图。
三视图读 assets/cats/<槽位>/{front,side,back}.png —— 这是 duami 确认过的那一版（第一版或重画的第二版）。
视图顺序按 Tripo 的 [front, left, back, right]：side 是头朝画面左的侧面，即猫的左侧，放 left；right 留空。

花积分前要先问 duami；不带 --yes 只打印计划。每只约 60 积分。
做完接着跑 assets/tools/lod.py 减面、转正，放进 assets/models/。

  python3 assets/tools/cat_model.py --cats cat.joseon-tabby,cat.quilt-red,cat.bastet-bronze
  python3 assets/tools/cat_model.py --yes --env <.env> --cats ...
"""
import argparse
import json
import os
import pathlib
import sys
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
SHEETS = ROOT / "web/public/tour/cat-sheets"
OUT = ROOT / "assets/cats"
sys.path.insert(0, str(SHEETS))
import generate as g  # noqa: E402

MODEL_VERSION = os.environ.get("TRIPO_MODEL_VERSION", "v3.1-20260211")
PARAMS = {"model_version": MODEL_VERSION, "texture": True, "pbr": True,
          "texture_quality": "detailed", "geometry_quality": "detailed"}
CREDITS_PER_MODEL = 60


def model_url(out):
    for k in ("pbr_model", "model", "base_model"):
        v = out.get(k)
        if v:
            return v.get("url") if isinstance(v, dict) else v
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--yes", action="store_true")
    ap.add_argument("--cats", required=True)
    ap.add_argument("--env", default="")
    a = ap.parse_args()
    cats = a.cats.split(",")
    for c in cats:
        missing = [v for v in ("front", "side", "back") if not (OUT / c / f"{v}.png").exists()]
        if missing:
            sys.exit(f"{c} 缺 {missing}：先把确认过的三视图放成 front.png / side.png / back.png")
    print(f"计划：{len(cats)} 个模型，预计约 {len(cats) * CREDITS_PER_MODEL} 积分")
    if not a.yes:
        print("没带 --yes，不调用 Tripo。")
        return
    if a.env and not os.environ.get("TRIPO_API_KEY"):
        for line in pathlib.Path(a.env).read_text().splitlines():
            if line.startswith("TRIPO_API_KEY="):
                os.environ["TRIPO_API_KEY"] = line.split("=", 1)[1].strip().strip('"')

    log_path = OUT / "model-log.json"
    log = json.loads(log_path.read_text()) if log_path.exists() else []

    def token(p):
        return g.call("POST", "/upload", upload=(p.name, p.read_bytes()))["data"]["image_token"]

    before = g.call("GET", "/user/balance")["data"].get("balance")
    print("余额（开始）", before, flush=True)
    # 先全部提交，再一起等：三只并行，省时间
    tasks = {}
    for c in cats:
        d = OUT / c
        files = [{"type": "png", "file_token": token(d / f"{v}.png")} for v in ("front", "side", "back")]
        body = {"type": "multiview_to_model", "files": [files[0], files[1], files[2], {}], **PARAMS}
        tasks[c] = g.call("POST", "/task", body)["data"]["task_id"]
        print(f"  提交 {c} → {tasks[c]}", flush=True)
    deadline = time.time() + 40 * 60
    while tasks and time.time() < deadline:
        time.sleep(10)
        for c, task in list(tasks.items()):
            info = g.call("GET", f"/task/{task}")["data"]
            st = info.get("status")
            if st == "success":
                req = urllib.request.Request(model_url(info.get("output", {})), headers={"User-Agent": g.UA})
                with urllib.request.urlopen(req, timeout=600) as res:
                    (OUT / c / "model.glb").write_bytes(res.read())
                log.append({"slot": c, "task": task, "credit": info.get("consumed_credit"), "at": time.strftime("%F %T")})
                print(f"  完成 {c}，用了 {info.get('consumed_credit')} 积分", flush=True)
                del tasks[c]
            elif st in ("failed", "cancelled", "banned", "expired", "unknown"):
                log.append({"slot": c, "task": task, "error": st, "at": time.strftime("%F %T")})
                print(f"  失败 {c}：{st}", flush=True)
                del tasks[c]
        log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))
    for c, task in tasks.items():
        print(f"  超时 {c}（任务 {task} 还在跑，可以之后再查）")
    after = g.call("GET", "/user/balance")["data"].get("balance")
    print("余额（结束）", after, "花了", before - after)
    log.append({"balance_before": before, "balance_after": after, "spent": before - after, "at": time.strftime("%F %T")})
    log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
