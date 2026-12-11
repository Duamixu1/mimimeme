#!/usr/bin/env python3
"""Get a cat ready to move: Tripo retopology (quad faces) → quadruped rig → walk animation. Results go in assets/cats/<slot>/.

Why retopologize: with plain decimation (lod.py) the triangles are scattered, and when a joint bends the mesh wrinkles and tears.
Tripo's retopology turns it into clean quad faces (bake=True projects the high-poly texture onto it), which deform properly
when bones bend.

Steps and credits (Tripo price list, 2026-11):
  retopo   highpoly_to_lowpoly  quad=True face_limit=9000 (≈18k triangles)   30
  rig      animate_rig  rig_type=quadruped                                  25
  walk     animate_retarget  preset:quadruped:walk (the only quadruped preset) 10
The free rig check (animate_prerigcheck) has already been run on the white cat: riggable, quadruped.

Ask duami before spending credits; without --yes it only prints the plan.
  python3 assets/tools/cat_rig.py --cats cat.ukiyo-white --model-task 91c6286d-d85d-4a86-a38a-86c047f46ee5
  python3 assets/tools/cat_rig.py --yes --env <.env> --cats ... --model-task ...
Outputs: retopo.glb, rigged.glb, walk.glb; task ids are recorded in assets/cats/rig-log.json, so steps already done are skipped next run.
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

RIG_MODEL = os.environ.get("TRIPO_RIG_MODEL", "v2.5-20260210")
STEPS = [
    ("retopo", 30, lambda src: {"type": "highpoly_to_lowpoly", "original_model_task_id": src,
                                "face_limit": 9000, "quad": True, "bake": True}),
    ("rig", 25, lambda src: {"type": "animate_rig", "original_model_task_id": src, "rig_type": "quadruped",
                             "model_version": RIG_MODEL, "out_format": "glb"}),
    ("walk", 10, lambda src: {"type": "animate_retarget", "original_model_task_id": src,
                              "animation": "preset:quadruped:walk", "out_format": "glb", "animate_in_place": True}),
]


def model_url(out):
    for k in ("model", "pbr_model", "base_model", "model_url"):
        v = out.get(k)
        if v:
            return v.get("url") if isinstance(v, dict) else v
    return None


FILES = {"retopo": "retopo", "rig": "rigged", "walk": "walk"}


def fetch(info, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(model_url(info.get("output", {})), headers={"User-Agent": g.UA})
    with urllib.request.urlopen(req, timeout=600) as res:
        data = res.read()
    # Tripo 的重拓扑和绑骨有时回 FBX（不管 out_format），按文件头改后缀
    if data[:4] == b"Kayd":
        path = path.with_suffix(".fbx")
    path.write_bytes(data)


def run(body):
    task = g.call("POST", "/task", body)["data"]["task_id"]
    deadline = time.time() + 30 * 60
    while time.time() < deadline:
        time.sleep(8)
        info = g.call("GET", f"/task/{task}")["data"]
        if info.get("status") == "success":
            return task, info
        if info.get("status") in ("failed", "cancelled", "banned", "expired", "unknown"):
            raise RuntimeError(f"task {task} {info.get('status')}")
    raise TimeoutError(task)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--yes", action="store_true")
    ap.add_argument("--env", default="")
    ap.add_argument("--cats", required=True, help="comma-separated")
    ap.add_argument("--model-task", required=True, help="comma-separated, same order as --cats: the multiview_to_model task id")
    ap.add_argument("--steps", default="retopo,rig,walk")
    a = ap.parse_args()
    cats, srcs = a.cats.split(","), a.model_task.split(",")
    steps = [s for s in STEPS if s[0] in a.steps.split(",")]
    log_path = OUT / "rig-log.json"
    log = json.loads(log_path.read_text()) if log_path.exists() else {}
    total = 0
    for c in cats:
        done = log.get(c, {})
        todo = [s[0] for s in steps if s[0] not in done]
        cost = sum(s[1] for s in steps if s[0] in todo)
        total += cost
        print(f"  {c:20s} to do {todo or 'none'}  ≈ {cost} credits")
    print(f"Plan: ≈ {total} credits")
    if not a.yes:
        print("No --yes given; Tripo not called.")
        return
    if a.env and not os.environ.get("TRIPO_API_KEY"):
        for line in pathlib.Path(a.env).read_text().splitlines():
            if line.startswith("TRIPO_API_KEY="):
                os.environ["TRIPO_API_KEY"] = line.split("=", 1)[1].strip().strip('"')
    before = g.call("GET", "/user/balance")["data"].get("balance")
    print("Balance (start)", before, flush=True)
    for c, src in zip(cats, srcs):
        done = log.setdefault(c, {})
        prev = src
        for name, _, body in steps:
            if name in done:
                prev = done[name]["task"]
                continue
            print(f"  {c} {name} …", flush=True)
            try:
                task, info = run(body(prev))
            except Exception as err:  # noqa: BLE001
                print("    failed:", err)
                done[f"{name}_error"] = str(err)
                break
            # 先记账再下载：下载出错也不会丢任务 id（丢了就得重花积分）
            done[name] = {"task": task, "credit": info.get("consumed_credit"), "at": time.strftime("%F %T")}
            log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))
            print(f"    任务 {task}", flush=True)
            fetch(info, OUT / c / f"{FILES[name]}.glb")
            print(f"    done, {info.get('consumed_credit')} credits", flush=True)
            prev = task
            log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))
    after = g.call("GET", "/user/balance")["data"].get("balance")
    print("Balance (end)", after, "spent", before - after)
    log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
