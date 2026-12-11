"""首尔、纽约、伦敦三站布景的贴图（不花积分）：从原作或开放获取照片上裁，写到 assets/<站>/tex/。

  uv run --no-project --with opencv-python-headless --with numpy python assets/tools/stations_tex.py

纽约  quilt-top.jpg   被面：大都会《猫纹贴布被》高清图（CC0）正中一段，长宽比按绗缝架上露出来的 1.40 × 0.92 m
      quilt-roll.jpg  卷在绗缝架长杆上的那部分被子（取被子边缘一条，做成卷布的贴图）
      wood.jpg        绗缝架木头（程序生成的木纹，偏胡桃色）
伦敦  room4.jpg       画框里的远景：大英博物馆 Room 4 照片（APK，CC BY 4.0，见 web/public/tour/rooms/london-room4/room.json）
首尔  silk.jpg        画框底：卞相璧原作里没有画东西的绢底，镜像拼大，右下角留原作的款印
"""
import json
import pathlib

import cv2
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
A = ROOT / "assets"
rng = np.random.default_rng(7)


def fit(img, m=2048):
    k = m / max(img.shape[:2])
    return cv2.resize(img, (round(img.shape[1] * k), round(img.shape[0] * k)), interpolation=cv2.INTER_AREA) if k < 1 else img


def save(path, img, q=90):
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(path), img, [cv2.IMWRITE_JPEG_QUALITY, q])
    print(path.relative_to(ROOT), img.shape[1], "×", img.shape[0])


# ---------------- 纽约 ----------------
q = cv2.imread(str(A / "newyork/src/quilt-DP-18742-001.jpg"))
H, W = q.shape[:2]
# 照片四周有灰底，先找被面范围（米白底，亮）
gray = cv2.cvtColor(q, cv2.COLOR_BGR2GRAY)
m = gray > 150
ys, xs = np.where(m[:, :])
rows = np.flatnonzero(m.mean(1) > 0.5)
cols = np.flatnonzero(m.mean(0) > 0.5)
y0, y1, x0, x1 = rows[0], rows[-1], cols[0], cols[-1]
quilt = q[y0:y1, x0:x1]
qh, qw = quilt.shape[:2]
# 绗缝架上露出来的是被子正中一段（1.40 × 0.92 m）。被子实际 197.5 × 227.3 cm，
# 按这个比例算露出来的那段在图里的像素
px_per_m = qw / 1.975
cw_, ch_ = int(1.40 * px_per_m), int(0.92 * px_per_m)
cx, cy = qw // 2, qh // 2
top = quilt[cy - ch_ // 2: cy + ch_ // 2, cx - cw_ // 2: cx + cw_ // 2]
save(A / "newyork/tex/quilt-top.jpg", fit(top))
# 卷布：被子最外一圈的边（藤蔓和郁金香），横着取一条
roll = quilt[int(qh * 0.86): int(qh * 0.98), int(qw * 0.02): int(qw * 0.98)]
save(A / "newyork/tex/quilt-roll.jpg", fit(roll, 2048))
# 木纹：胡桃色，沿 U 方向的长纹
w_, h_ = 1024, 256
base = np.array([62, 92, 128], np.float32)  # BGR
noise = cv2.resize(rng.normal(0, 1, (h_ // 8, w_ // 64)).astype(np.float32), (w_, h_), interpolation=cv2.INTER_CUBIC)
fine = cv2.GaussianBlur(rng.normal(0, 1, (h_, w_)).astype(np.float32), (0, 0), sigmaX=12, sigmaY=0.8)
grain = 0.6 * noise + 0.8 * fine
wood = np.clip(base[None, None, :] * (1 + 0.16 * grain[..., None]), 0, 255).astype(np.uint8)
save(A / "newyork/tex/wood.jpg", wood)

# ---------------- 伦敦 ----------------
room = cv2.imread(str(ROOT / "web/public/tour/rooms/london-room4/photo.jpg"))
# 黎明前、还没开馆：压暗、去饱和、偏冷，让照片里的观众不抢眼（剧本：天窗透进灰蓝的光）
f = room.astype(np.float32) / 255
lum = f @ np.array([0.114, 0.587, 0.299], np.float32)
f = 0.35 * f + 0.65 * lum[..., None]
f = f * np.array([1.10, 0.96, 0.86], np.float32) * 0.62
save(A / "london/tex/room4.jpg", fit(np.clip(f * 255, 0, 255).astype(np.uint8)))
credit = json.loads((ROOT / "web/public/tour/rooms/london-room4/room.json").read_text()).get("credit")
(A / "london/tex/room4.credit.json").write_text(json.dumps(credit, ensure_ascii=False, indent=1))

# ---------------- 首尔 ----------------
p = cv2.imread(str(A / "seoul/src/byeon-cat-sparrows.jpg"))
patch = p[860:1300, 660:830]                    # 没画东西的绢底（量过的：避开树枝、猫尾巴和款印）
seal = p[670:850, 820:905]                      # 右边的款印
ph, pw = patch.shape[:2]
# 画框里 2.0 × 2.3 m；按 1024 × 1178 拼
TW, TH = 1024, 1178
tile = np.zeros((TH, TW, 3), np.uint8)
for y in range(0, TH, ph):
    for x in range(0, TW, pw):
        t = patch
        if (x // pw) % 2:
            t = t[:, ::-1]
        if (y // ph) % 2:
            t = t[::-1]
        hh, ww = min(ph, TH - y), min(pw, TW - x)
        tile[y:y + hh, x:x + ww] = t[:hh, :ww]
# 拼缝：整体轻微模糊颜色、保留纹理（低频换成均匀色、叠回高频）
low = cv2.GaussianBlur(tile, (0, 0), 40).astype(np.float32)
hi = tile.astype(np.float32) - cv2.GaussianBlur(tile, (0, 0), 3).astype(np.float32)
mean = patch.reshape(-1, 3).mean(0)
silk = np.clip(mean[None, None, :] * 0.5 + low * 0.5 + hi, 0, 255).astype(np.uint8)
# 款印放在右边中间偏上，和原作位置一样
sh, sw = seal.shape[:2]
k = 1.6
seal_s = cv2.resize(seal, (int(sw * k), int(sh * k)))
sy, sx = int(TH * 0.36), int(TW * 0.86)
# 正片叠底：只把墨色叠上去，款印那块的绢色不带过来（否则看得出一个方块）
reg = silk[sy:sy + seal_s.shape[0], sx:sx + seal_s.shape[1]].astype(np.float32)
ink = seal_s[: reg.shape[0], : reg.shape[1]].astype(np.float32) / np.median(seal_s.reshape(-1, 3), 0)[None, None, :]
silk[sy:sy + reg.shape[0], sx:sx + reg.shape[1]] = np.clip(reg * np.minimum(ink, 1.0), 0, 255).astype(np.uint8)
save(A / "seoul/tex/silk.jpg", silk)

# 纽约画框里：深夜的墙，正中挂整张原作被子（画框 2.2 × 1.6 m）
TW, TH = 2048, int(2048 * 1.6 / 2.2)
wall = np.zeros((TH, TW, 3), np.float32)
wall[:] = np.array([38, 46, 58], np.float32)        # 深暖褐（BGR）
grain = cv2.GaussianBlur(rng.normal(0, 1, (TH, TW)).astype(np.float32), (0, 0), 2)
wall *= (1 + 0.05 * grain[..., None])
qk = TH * 0.9 / qh
qs = cv2.resize(quilt, (int(qw * qk), int(qh * qk)), interpolation=cv2.INTER_AREA).astype(np.float32)
# 灯在下面：被子往上渐暗
grad = np.linspace(0.55, 0.95, qs.shape[0])[:, None, None]
qs *= grad
oy, ox = (TH - qs.shape[0]) // 2, (TW - qs.shape[1]) // 2
wall[oy:oy + qs.shape[0], ox:ox + qs.shape[1]] = qs
save(A / "newyork/tex/backdrop.jpg", np.clip(wall, 0, 255).astype(np.uint8))
