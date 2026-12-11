#!/usr/bin/env python3
"""四只猫 2D 设定图：主图 = 原作裁图本身（不重画），AI 只补正 / 侧 / 背三视图。

只调 Tripo 的 generate_image（每张 5–10 积分），不做任何 3D 生成。
花积分前必须先问 duami；脚本不带 --yes 只打印计划和预计积分。

  python3 generate.py                          # 只看计划（默认三视图，4 只 × 3 张）
  python3 generate.py --yes --cats cat.ukiyo-white   # 先试一只
  python3 generate.py --yes --steps main       # AI 重画主图（11-14 已弃用，留着备查；结果在 out/<槽位>/main-ai-v1.png）

key：环境变量 TRIPO_API_KEY，或 --env 指向一个 .env 文件（只读 TRIPO_API_KEY 一行）。
接口：Tripo v2 开放接口（https://api.tripo3d.ai/v2/openapi），和 Jupitermusic/studio_api.py 一致。
"""
import argparse
import json
import os
import pathlib
import secrets
import sys
import time
import urllib.error
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
BASE = os.environ.get("TRIPO_API_BASE", "https://api.tripo3d.ai/v2/openapi")
IMAGE_MODEL = os.environ.get("TRIPO_IMAGE_MODEL", "gemini_3_pro_image_preview")
STEPS = ["main", "front", "side", "back"]
CREDITS_PER_IMAGE = 10   # Tripo 价目表：Generate Image 5–10 积分，按上限估
UA = "curl/8.7.1"


def call(method, path, body=None, upload=None):
    # 不带 User-Agent 时 Cloudflare 会拦 Python-urllib（403 error code 1010）
    headers = {"Authorization": f"Bearer {os.environ['TRIPO_API_KEY']}", "User-Agent": UA}
    data = None
    if upload:
        name, content = upload
        b = "----cats" + secrets.token_hex(8)
        data = (f"--{b}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\n"
                f"Content-Type: image/png\r\n\r\n").encode() + content + f"\r\n--{b}--\r\n".encode()
        headers["Content-Type"] = f"multipart/form-data; boundary={b}"
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    for k in range(4):
        try:
            req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=120) as res:
                out = json.loads(res.read())
            if out.get("code") not in (0, None):
                raise RuntimeError(f"Tripo: {out.get('message', out)}")
            return out
        except urllib.error.HTTPError as err:
            msg = f"Tripo {err.code}: {err.read()[:200].decode(errors='ignore')}"
            if err.code not in (429, 502, 503, 504) or k == 3:
                raise RuntimeError(msg) from None
        except (urllib.error.URLError, TimeoutError):
            if k == 3:
                raise
        time.sleep(8 * (k + 1))


def first_url(obj):
    if isinstance(obj, str) and obj.startswith("http"):
        return obj
    items = obj.values() if isinstance(obj, dict) else obj if isinstance(obj, list) else []
    for v in items:
        u = first_url(v)
        if u:
            return u
    return None


def generate(prompt, ref_png):
    token = call("POST", "/upload", upload=("ref.png", ref_png))["data"]["image_token"]
    body = {"type": "generate_image", "prompt": prompt[:1024], "model_version": IMAGE_MODEL,
            "file": {"type": "png", "file_token": token}}
    task = call("POST", "/task", body)["data"]["task_id"]
    deadline = time.time() + 600
    while time.time() < deadline:
        time.sleep(4)
        info = call("GET", f"/task/{task}")["data"]
        if info.get("status") == "success":
            req = urllib.request.Request(first_url(info.get("output", {})), headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=300) as res:
                return res.read(), task
        if info.get("status") in ("failed", "cancelled", "banned", "expired", "unknown"):
            raise RuntimeError(f"任务 {task} {info.get('status')}")
    raise TimeoutError(f"任务 {task} 超过 10 分钟")


def to_png(data):
    """Tripo 可能回 jpg / webp；统一用 sips 转 png，审阅页好引用"""
    import subprocess, tempfile
    with tempfile.TemporaryDirectory() as d:
        src, dst = pathlib.Path(d) / "in", pathlib.Path(d) / "out.png"
        src.write_bytes(data)
        subprocess.run(["sips", "-s", "format", "png", str(src), "--out", str(dst)], capture_output=True, check=True)
        return dst.read_bytes()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--yes", action="store_true", help="真的调 Tripo、花积分")
    ap.add_argument("--cats", default="", help="逗号分隔的槽位，默认全部")
    ap.add_argument("--steps", default="front,side,back", help="main,front,side,back 的子集")
    ap.add_argument("--env", default="", help=".env 文件路径（读 TRIPO_API_KEY）")
    a = ap.parse_args()

    spec = json.loads((HERE / "prompts.json").read_text())
    cats = [c for c in spec["cats"] if not a.cats or c["slot"] in a.cats.split(",")]
    steps = [s for s in STEPS if s in a.steps.split(",")]
    jobs = [(c, s) for c in cats for s in steps]
    print(f"计划：{len(jobs)} 张，预计 ≤ {len(jobs) * CREDITS_PER_IMAGE} 积分（每张 5–10）")
    for c, s in jobs:
        print(f"  {c['slot']:20s} {s}")
    if not a.yes:
        print("没带 --yes，不调用 Tripo。")
        return

    if a.env and not os.environ.get("TRIPO_API_KEY"):
        for line in pathlib.Path(a.env).read_text().splitlines():
            if line.startswith("TRIPO_API_KEY="):
                os.environ["TRIPO_API_KEY"] = line.split("=", 1)[1].strip().strip('"')
    if not os.environ.get("TRIPO_API_KEY"):
        sys.exit("没有 TRIPO_API_KEY")

    log_path = HERE / "out" / "log.json"
    log = json.loads(log_path.read_text()) if log_path.exists() else []
    before = call("GET", "/user/balance")["data"]
    print("余额（开始）", before)
    for c, s in jobs:
        out = HERE / "out" / c["slot"]
        out.mkdir(parents=True, exist_ok=True)
        if s == "main":
            prompt, ref = c["main_prompt"], (HERE / c["crop"]).read_bytes()
        else:
            # 11-14 duami 定：主图就是原作裁图本身，三视图直接参照裁图，不经过 AI 重画的主图
            prompt = spec["view_template"].format(style=c["style"], view=spec["views"][s], tail=c["tail"])
            ref = (HERE / c["crop"]).read_bytes()
        print(f"  生成 {c['slot']} {s} …", flush=True)
        try:
            img, task = generate(prompt, ref)
        except Exception as err:  # noqa: BLE001
            print(f"    失败：{err}")
            log.append({"slot": c["slot"], "step": s, "error": str(err), "at": time.strftime("%F %T")})
            continue
        (out / f"{s}.png").write_bytes(to_png(img))
        log.append({"slot": c["slot"], "step": s, "task": task, "prompt": prompt, "at": time.strftime("%F %T")})
        log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))
    after = call("GET", "/user/balance")["data"]
    print("余额（结束）", after, "花了", before.get("balance", 0) - after.get("balance", 0))
    log.append({"balance_before": before, "balance_after": after, "at": time.strftime("%F %T")})
    log_path.write_text(json.dumps(log, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
