"""江户站窗外远景：从广重原作（大都会 CC0 高清图）里取窗外的风景，去掉窗格、白猫、题签，切成视差层。

不重画：窗格以外的像素全部是原图；窗格、猫、题签遮住的地方用左右（或上下）相邻的原图纹理补，
风景是横向的带状结构（天空渐变、远山、树林、田圃），横向补最不显眼。

  uv run --no-project --with opencv-python-headless --with numpy --with pillow \
      python assets/tools/edo_view.py [--debug]

输出 assets/edo/view/：
  clean.png      去掉窗格后的整片风景（窗洞范围）
  sky.png        后层：天空、雁群、富士、晚霞、远山（地面以下用地平线颜色延伸，RGBA）
  land.png       前层：树林、酉之市队伍、田圃、近处屋顶（地平线以上透明，RGBA）
  mask-*.png     调试用的遮罩（--debug）
"""
import argparse
import pathlib

import cv2
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "assets/edo/src/hiroshige-DP121510.jpg"
OUT = ROOT / "assets/edo/view"

ap = argparse.ArgumentParser()
ap.add_argument("--debug", action="store_true")
a = ap.parse_args()
OUT.mkdir(parents=True, exist_ok=True)

im = cv2.imread(str(SRC))
H, W = im.shape[:2]
b, g, r = [im[..., i].astype(np.int16) for i in range(3)]

# ---------- 窗洞范围（原图像素，2627×3905）----------
# 左边是窗框立柱（x≈365–403），右边是障子边和最后一根窗格（x≈2150 往右）；上到画面上边框
X0, X1 = 404, 2245
Y0, Y1 = 40, 2560
crop = im[Y0:Y1, X0:X1].copy()
ch, cw = crop.shape[:2]
cb, cg, cr = [crop[..., i].astype(np.int16) for i in range(3)]

# ---------- 遮罩 ----------
# 窗格：桃色（约 237,166,138）。卡得严一点，免得把晚霞的粉色、云的米色也算进去
pm = ((cr > 195) & (cr - cg > 45) & (cr - cg < 110) & (cg - cb > 8) & (cg - cb < 60)).astype(np.uint8)

# 窗台上沿：透视下是一条斜直线。每列从画面 80% 高处往下找第一个「往下 60 px 都是桃色」的位置，
# 再用直线拟合（去掉落在竖窗格上的离群点）
cand = []
for x in range(0, cw, 4):
    col = pm[:, x].astype(np.float32)
    run = np.convolve(col, np.ones(60, np.float32) / 60, "valid")
    ys = np.flatnonzero(run[int(ch * 0.8):] > 0.85)
    if ys.size:
        cand.append((x, int(ch * 0.8) + ys[0]))
cx, cy = np.array(cand).T
# RANSAC：随机取两点定直线，留内点最多的那条
rng = np.random.default_rng(0)
best = (0, 0.0, float(np.median(cy)))
for _ in range(400):
    i, j = rng.choice(len(cx), 2, replace=False)
    if cx[i] == cx[j]:
        continue
    kk = (cy[j] - cy[i]) / (cx[j] - cx[i])
    cc = cy[i] - kk * cx[i]
    n_in = int((np.abs(cy - (kk * cx + cc)) < 12).sum())
    if n_in > best[0]:
        best = (n_in, kk, cc)
_, k, c0 = best
keep = np.abs(cy - (k * cx + c0)) < 12
k, c0 = np.polyfit(cx[keep], cy[keep], 1)
sill = (k * np.arange(cw) + c0).astype(np.int32)
print("窗台上沿", round(c0), "→", round(k * cw + c0))
below = (np.arange(ch)[:, None] >= sill[None, :] - 4)

pm = cv2.morphologyEx(pm, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (15, 15)))
pm[below] = 0
vert = cv2.morphologyEx(pm, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, 201)))
vert = cv2.dilate(vert, cv2.getStructuringElement(cv2.MORPH_RECT, (29, 1)))
# 横格：原作里是两根斜的横木。每列找厚度 25–60 px 的桃色段，取段中心当点，
# 用 RANSAC 拟合两条直线，再沿直线画固定宽度的带子。直接取连通块会把贴着横木的晚霞也带进来。
pts = []
nov = pm & ~cv2.dilate(vert, np.ones((1, 9), np.uint8))
for x in range(0, cw, 3):
    col = np.concatenate([[0], nov[: int(ch * 0.75), x], [0]]).astype(np.int8)
    d = np.flatnonzero(np.diff(col))
    for y0_, y1_ in zip(d[::2], d[1::2]):
        if 25 <= y1_ - y0_ <= 60:
            pts.append((x, (y0_ + y1_) / 2))
pts = np.array(pts, np.float64)
rng = np.random.default_rng(1)
lines = []
for _ in range(2):
    best = (0, None)
    for _ in range(600):
        i, j = rng.choice(len(pts), 2, replace=False)
        if abs(pts[i, 0] - pts[j, 0]) < cw * 0.3:
            continue
        kk = (pts[j, 1] - pts[i, 1]) / (pts[j, 0] - pts[i, 0])
        if abs(kk) > 0.3:
            continue
        cc = pts[i, 1] - kk * pts[i, 0]
        inl = np.abs(pts[:, 1] - (kk * pts[:, 0] + cc)) < 10
        if inl.sum() > best[0]:
            best = (inl.sum(), (kk, cc, inl))
    kk, cc, inl = best[1]
    kk, cc = np.polyfit(pts[inl, 0], pts[inl, 1], 1)
    lines.append((kk, cc))
    pts = pts[np.abs(pts[:, 1] - (kk * pts[:, 0] + cc)) > 40]
print("横格", [(round(k_, 4), round(c_)) for k_, c_ in lines])
horz = np.zeros_like(pm)
for kk, cc in lines:
    for x in range(cw):
        yc = int(kk * x + cc)
        horz[max(0, yc - 34): yc + 35, x] = 1
horz[below] = 0

# 白猫：米白（约 251,231,206），只在窗台上方左下那块；往外扩一点盖住墨线和胡须
hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
white = ((hsv[..., 2] > 215) & (hsv[..., 1] < 75)).astype(np.uint8)
white[: int(ch * 0.7)] = 0
white[:, int(cw * 0.45):] = 0
n, lab, st, _ = cv2.connectedComponentsWithStats(white)
cat = np.zeros_like(white)
if n > 1:
    k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    cat = (lab == k).astype(np.uint8)
    cat = cv2.morphologyEx(cat, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (51, 51)))
    cat = cv2.dilate(cat, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61)))
cat[below] = 0

# 题签：原图 x≈1945 往右、y≈135–545（量过的），只能从左边的天空抄
title = np.zeros_like(pm)
title[135 - Y0: 548 - Y0, 1835 - X0:] = 1  # 连同题签左边那根竖格一起


def fill_h(img, mask, avoid=None):
    """逐行：每段被遮住的 [a, b)，左半边抄左边宽度相同的一段，右半边抄右边，中间羽化。"""
    out = img.copy()
    for y in range(img.shape[0]):
        m = mask[y]
        if not m.any():
            continue
        xs = np.flatnonzero(np.diff(np.concatenate([[0], m.astype(np.int8), [0]])))
        for a_, b_ in zip(xs[::2], xs[1::2]):
            gw = b_ - a_
            for x in range(a_, b_):
                t = (x - a_ + 0.5) / gw
                lx, rx = x - gw, x + gw
                okL = lx >= 0 and not (avoid is not None and avoid[y, lx])
                okR = rx < img.shape[1] and not mask[y, rx] and not (avoid is not None and avoid[y, rx])
                L = out[y, lx].astype(np.float32) if okL else None
                R = img[y, rx].astype(np.float32) if okR else None
                if L is None and R is None:
                    continue
                L = R if L is None else L
                R = L if R is None else R
                w_r = np.clip((t - 0.35) / 0.3, 0, 1)
                out[y, x] = (L * (1 - w_r) + R * w_r).astype(np.uint8)
    return out


def fill_interp(img, mask, grain=9):
    """逐行：缺口 [a, b) 用两端（各取 6 px 中值）的颜色线性插值；只有一端时用那一端。
    纸纹：从缺口左边同宽的一段取高频（限幅 ±grain），墨线不会被带过来。"""
    out = img.astype(np.float32).copy()
    hp = img.astype(np.float32) - cv2.GaussianBlur(img, (0, 0), 2).astype(np.float32)
    hp = np.clip(hp, -grain, grain)
    W_ = img.shape[1]
    soft = cv2.GaussianBlur(img, (1, 0) if False else (0, 0), sigmaX=1.5, sigmaY=9)
    for y in np.flatnonzero(mask.any(1)):
        m = mask[y]
        xs = np.flatnonzero(np.diff(np.concatenate([[0], m.astype(np.int8), [0]])))
        for a_, b_ in zip(xs[::2], xs[1::2]):
            L = np.median(soft[y, max(0, a_ - 8): a_], 0) if a_ > 0 else None
            R = np.median(soft[y, b_: min(W_, b_ + 8)], 0) if b_ < W_ else None
            if L is None and R is None:
                continue
            L = R if L is None else L
            R = L if R is None else R
            t = (np.arange(a_, b_) - a_ + 0.5)[:, None] / (b_ - a_)
            g = hp[y, np.clip(np.arange(a_, b_) - (b_ - a_), 0, W_ - 1)]
            out[y, a_:b_] = L * (1 - t) + R * t + g
    return np.clip(out, 0, 255).astype(np.uint8)


def fill_right(img, mask):
    """猫这种贴着窗台的块：每行从右边抄同宽的一段（右边是干净的田）。"""
    out = img.copy()
    for y in np.flatnonzero(mask.any(1)):
        xs = np.flatnonzero(mask[y])
        a_, b_ = xs[0], xs[-1] + 1
        src = out[y, b_: min(out.shape[1], b_ + (b_ - a_))]
        out[y, a_: a_ + src.shape[0]] = src
    return out


def fill_left(img, mask):
    """题签这种贴着右边的块：每行只从左边抄同宽的一段。"""
    out = img.copy()
    for y in np.flatnonzero(mask.any(1)):
        xs = np.flatnonzero(mask[y])
        a_, b_ = xs[0], xs[-1] + 1
        gw = b_ - a_
        src = out[y, max(0, a_ - gw): a_]
        out[y, b_ - src.shape[0]: b_] = src
    return out


def fill_v(img, mask, avoid=None):
    return np.ascontiguousarray(fill_h(img.transpose(1, 0, 2), mask.T, None if avoid is None else avoid.T).transpose(1, 0, 2))


# 地平线（树林的上沿）：每列从 35% 高度往下，找第一段连续 25 px 的「地面色」（偏暗、低饱和），
# 被遮住的列用左右插值
hsv0 = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
occl = (vert | horz | cat | title).astype(bool)
ground0 = (hsv0[..., 2] < 150) & (hsv0[..., 1] < 90) & ~occl
hz = np.full(cw, -1, np.int32)
st0 = int(ch * 0.35)
for x in range(cw):
    run = np.convolve(ground0[st0:, x].astype(np.int8), np.ones(25, np.int8), "valid")
    hit = np.flatnonzero(run >= 23)
    if hit.size and not occl[st0 + hit[0], x]:
        hz[x] = st0 + hit[0]
barcols = cv2.dilate(vert, np.ones((1, 41), np.uint8))[: int(ch * 0.5)].any(0) | title.any(0)
good = (hz >= 0) & ~barcols
hz = np.interp(np.arange(cw), np.flatnonzero(good), hz[good]).astype(np.int32)
hz = np.array([int(np.median(hz[max(0, i - 40): i + 41])) for i in range(cw)])  # 宽中值：压掉窗格边上的尖刺
skyzone = np.arange(ch)[:, None] < (hz[None, :] - 10)

# 天空区（含富士、晚霞、雁群）：逐行在缺口两端之间线性插值，再叠一点纸纹
fill_sky = occl & skyzone
clean = fill_interp(crop, fill_sky)
# 地面区：竖格和猫用左右的原图纹理补
clean = fill_h(clean, vert.astype(bool) & ~cat.astype(bool) & ~skyzone & ~title.astype(bool), avoid=fill_sky)
clean = fill_right(clean, cat.astype(bool) & ~skyzone)
cv2.imwrite(str(OUT / "clean.png"), clean)

# ---------- 分层：天空（含富士、晚霞、远山）/ 地面 ----------
horizon = hz
yy = np.arange(ch)[:, None]
land_a = ((yy >= horizon[None, :] - 6) & ~below).astype(np.float32)
land_a = cv2.GaussianBlur(land_a, (0, 0), 3)
land = np.dstack([clean, (land_a * 255).astype(np.uint8)])
cv2.imwrite(str(OUT / "land.png"), land)

# 天空层：地平线以下用地平线上方 12 px 那一行的颜色往下延伸（被前层挡住，只在视差错开时露出一点）
sky = clean.copy()
for x in range(cw):
    hy = max(1, horizon[x] - 12)
    sky[hy:, x] = clean[hy - 1, x]
cv2.imwrite(str(OUT / "sky.png"), np.dstack([sky, np.full((ch, cw), 255, np.uint8)]))

if a.debug:
    dbg = crop.copy()
    dbg[vert > 0] = (0, 0, 255)
    dbg[horz > 0] = (255, 0, 0)
    dbg[cat > 0] = (0, 255, 0)
    dbg[title > 0] = (255, 0, 255)
    for x in range(0, cw, 2):
        cv2.circle(dbg, (x, int(sill[x])), 2, (255, 255, 0), -1)
    for x in range(0, cw, 2):
        cv2.circle(dbg, (x, int(horizon[x])), 2, (0, 255, 255), -1)
    cv2.imwrite(str(OUT / "mask-debug.jpg"), dbg)
print("完成", OUT, clean.shape)

# ---------- 给 3D 用的贴图（assets/edo/tex/）----------
# 远景两层左右各镜像补 25%（观众走动时从窗边斜着看也不露底），再缩到 ≤ 2048
TEX = ROOT / "assets/edo/tex"
TEX.mkdir(parents=True, exist_ok=True)


def pad_mirror(img, frac=0.25, feather=40):
    w = img.shape[1]
    p = int(w * frac)
    left = img[:, 1:p + 1][:, ::-1]
    right = img[:, w - p - 1:w - 1][:, ::-1]
    return np.concatenate([left, img, right], 1)


def fit(img, m=2048):
    k = m / max(img.shape[:2])
    return cv2.resize(img, (round(img.shape[1] * k), round(img.shape[0] * k)), interpolation=cv2.INTER_AREA) if k < 1 else img


cv2.imwrite(str(TEX / "view-sky.jpg"), fit(pad_mirror(sky[..., :3] if sky.ndim == 3 and sky.shape[2] == 4 else sky)), [cv2.IMWRITE_JPEG_QUALITY, 90])
# 地面层只留地平线以上 40 px 到窗台这一段（上面全透明，不要白占贴图）
L0, L1 = max(0, int(horizon.min()) - 40), int(min(ch, sill.max()))
cv2.imwrite(str(TEX / "view-land.png"), fit(pad_mirror(land[L0:L1])), [cv2.IMWRITE_PNG_COMPRESSION, 9])
# 地平线在图里的高度（占比），3D 里用来摆位置
(TEX / "view.json").write_text(__import__("json").dumps({
    "horizon_frac": float(np.median(horizon)) / ch, "sill_frac_mid": float(sill[cw // 2]) / ch,
    "pad_frac": 0.25, "src_w": cw, "src_h": ch, "land_rows": [L0 / ch, L1 / ch]}))

# 窗户各部分的贴图：直接从原作裁（原图坐标）
parts = {
    "bar-front": (632, 657, 120, 1000),     # 竖格正面（桃色那条）
    "bar-side": (665, 686, 120, 1000),      # 竖格侧面（偏橙那条）
    "sill-top": (950, 1300, 2455, 2545),    # 窗台面（纯桃色那一块）
    "shoji": (2318, 2600, 820, 2560),       # 右边障子（上面红色的系列题签不要）
    "pillar": (30, 205, 120, 3800),         # 左边灰色暗纹柱
    "below": (250, 1500, 2880, 3330),       # 窗台下的深蓝墙（白色纹样）
}
for k_, (x0, x1, y0, y1) in parts.items():
    cv2.imwrite(str(TEX / f"{k_}.jpg"), fit(im[y0:y1, x0:x1], 1024), [cv2.IMWRITE_JPEG_QUALITY, 90])
# 窗台前沿的三道刻线：原作里是斜的（透视），先转平再裁
ang = np.degrees(np.arctan2(2700 - 2560, 1400 - 900))   # 刻线的斜率，量过的
M = cv2.getRotationMatrix2D((1150, 2640), ang, 1.0)
rot = cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_CUBIC)
band = rot[2640 - 45: 2640 + 45, 1000:1650]
cv2.imwrite(str(TEX / "sill-edge.jpg"), fit(band, 1024), [cv2.IMWRITE_JPEG_QUALITY, 90])
print("贴图", TEX)
