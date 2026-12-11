"""吉祥物的形状和贴图（不花积分），写到 assets/charms/：
  heart.png / heart-mask.png   红心：大都会《猫纹贴布被》（CC0）右下那颗竖着的心（连通块 #429，原图 x 2079, y 3360, 237×207），
                               抠出轮廓和原图贴图（土耳其红布纹、边上的针脚都是原图的）
  feather.png / feather-mask.png  雀羽：照卞相璧《猫雀图》里麻雀翅膀的颜色画一根覆羽——黑褐色羽轴带、栗色、米黄羽缘，斜的羽枝纹

  uv run --no-project --with opencv-python-headless --with numpy python assets/tools/charms_tex.py
"""
import json
import pathlib

import cv2
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "assets/charms"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(3)
N = 96  # 网格分辨率（形状）；贴图另存 512

# ---------------- 红心 ----------------
q = cv2.imread(str(ROOT / "assets/newyork/src/quilt-DP-18742-001.jpg"))
x, y, w, h = 2079, 3360, 237, 207
pad = 14
crop = q[y - pad: y + h + pad, x - pad: x + w + pad]
b, g, r = [crop[..., i].astype(int) for i in range(3)]
red = ((r > 140) & (r - g > 60) & (r - b > 50)).astype(np.uint8)
red = cv2.morphologyEx(red, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(red)
k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
m = (lab == k).astype(np.uint8)
# 填洞（针脚、布纹里的浅点），轮廓稍微平滑；底下尖角接着的绿茎不要
cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
m = np.zeros_like(m)
cv2.drawContours(m, cnts, -1, 1, -1)
m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 2) > 0.5
m = m.astype(np.uint8)
# 心里面的颜色贴图：轮廓外用红布色往外扩一点，免得边上露白
tex = crop.copy()
inside = m.astype(bool)
mean_red = crop[inside].mean(0)
tex[~inside] = mean_red
ys, xs = np.where(inside)
y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
side = max(y1 - y0, x1 - x0)
cy, cx = (y0 + y1) // 2, (x0 + x1) // 2
P = side  # 四周先补边，取正方形时不会越界
tex = cv2.copyMakeBorder(tex, P, P, P, P, cv2.BORDER_REPLICATE)
m = cv2.copyMakeBorder(m, P, P, P, P, cv2.BORDER_CONSTANT, value=0)
cy, cx = cy + P, cx + P
side = int(side * 1.04)
sq = lambda a: a[cy - side // 2: cy + side // 2, cx - side // 2: cx + side // 2]
cv2.imwrite(str(OUT / "heart.png"), cv2.resize(sq(tex), (512, 512), interpolation=cv2.INTER_CUBIC))
cv2.imwrite(str(OUT / "heart-mask.png"), cv2.resize(sq(m) * 255, (N, N), interpolation=cv2.INTER_AREA))

# ---------------- 雀羽 ----------------
# 长条贴图：u 沿羽轴（0 = 羽根，1 = 羽尖），v 跨羽片（0..1，羽轴在 0.45 处，略偏一侧——覆羽是不对称的）
TW, TH = 512, 160
u = np.linspace(0, 1, TW)[None, :]
v = np.linspace(0, 1, TH)[:, None]
axis = 0.45 + 0.04 * np.sin(u * np.pi)                    # 羽轴微微弯
half_w = np.where(v < axis, 0.36, 0.48) * (np.sin(np.clip(u, 0, 1) ** 0.75 * np.pi) ** 0.55)
half_w = np.where(u < 0.08, half_w * (u / 0.08), half_w)  # 羽根收窄
d = np.abs(v - axis) / np.maximum(half_w, 1e-3)          # 0 在羽轴、1 在羽缘
inside = (d < 1) & (u > 0.02) & (u < 0.995)
# 颜色（BGR）：羽轴带黑褐、中间栗色、羽缘米黄；羽根一截绒毛偏灰
dark = np.array([30, 38, 52], np.float32)
chest = np.array([52, 92, 150], np.float32)
buff = np.array([150, 190, 215], np.float32)
t1 = np.clip((d - 0.18) / 0.25, 0, 1)[..., None]
t2 = np.clip((d - 0.68) / 0.22, 0, 1)[..., None]
col = dark * (1 - t1) + chest * t1
col = col * (1 - t2) + buff * t2
down = np.clip((0.22 - u) / 0.14, 0, 1)[..., None]
col = col * (1 - down) + np.array([150, 160, 170], np.float32) * down
# 羽枝：斜向的细纹（从羽轴往羽尖方向斜出去），再加一点水墨的颗粒
ang = np.where(v < axis, 1, -1)
barbs = 0.5 + 0.5 * np.sin((u * 140 + ang * (v - axis) * 160))
col *= (0.86 + 0.14 * barbs[..., None])
col *= (1 + 0.06 * cv2.GaussianBlur(rng.normal(0, 1, (TH, TW)).astype(np.float32), (0, 0), 1.2)[..., None])
# 羽轴本身：一条浅色细线
shaft = np.abs(v - axis) < 0.012
col[shaft & (u > 0.0)] = np.array([120, 150, 175], np.float32)
img = np.clip(col, 0, 255).astype(np.uint8)
img[~inside] = img[inside].mean(0).astype(np.uint8)
cv2.imwrite(str(OUT / "feather.png"), img)
# 形状网格：羽片 + 羽根下面露出一小截羽管
mask = inside.copy()
mask |= (np.abs(v - axis) < 0.03) & (u <= 0.1)
cv2.imwrite(str(OUT / "feather-mask.png"), cv2.resize(mask.astype(np.uint8) * 255, (N * 2, N // 2 + 8), interpolation=cv2.INTER_AREA))

(OUT / "charms.json").write_text(json.dumps({
    "heart": {"src": "The Met 2020.69 Cat quilt, DP-18742-001 (CC0), component #429 at x 2079 y 3360 (237×207 px)", "size_m": 0.080},
    "feather": {"src": "procedural, colors after the sparrows in Byeon Sang-byeok's Cat and Sparrows", "size_m": 0.100},
}, indent=1))
print("ok", OUT)


# ---------------- 形状 → OBJ（鼓起来的薄片：正反两面 + 侧边），原点在挂点 ----------------
def puff_obj(mask, size_m, thick_m, path, hang="top", bend=0.0, img_w=None):
    """mask: 0/1 网格；size_m: 网格长边对应的米数；thick_m: 中心最厚处单面厚度。
    UV 按网格坐标铺到贴图上（贴图和网格同一取景）。挂点：hang='top' 顶边中点；'left' 左端中点（羽毛的羽管）。"""
    H_, W_ = mask.shape
    px = size_m / max(H_, W_)
    dist = cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 5)
    dmax = max(dist.max(), 1)
    z = thick_m * np.sqrt(np.clip(dist / dmax, 0, 1))
    if hang == "top":
        col = mask[:, W_ // 2]
        y_top = np.flatnonzero(col)[0] if col.any() else 0
        ox, oy = W_ / 2, y_top
        pos = lambda x, y: ((x - ox) * px, (oy - y) * px)          # 图的 y 向下 → 3D 的 Y 向下为负
    else:
        rows = np.flatnonzero(mask[:, 0:4].any(1))
        ox, oy = 0, rows.mean() if rows.size else H_ / 2
        pos = lambda x, y: ((y - oy) * px, -(x - ox) * px)          # 羽管朝上：图的 x（羽根→羽尖）→ 3D 的 -Y
    idx = -np.ones((H_, W_), int)
    V, VT = [], []
    for y in range(H_):
        for x in range(W_):
            if mask[y, x]:
                idx[y, x] = len(V)
                X, Y = pos(x + 0.5, y + 0.5)
                b_ = bend * np.sin(np.pi * x / W_) if hang == "left" else 0
                V.append((X, Y, z[y, x] + b_))
                VT.append(((x + 0.5) / W_, 1 - (y + 0.5) / H_))
    n = len(V)
    # 背面：每个正面顶点往 -Z 推两倍厚度（弯曲的羽毛也跟着弯）
    V += [None] * n
    for i in range(n):
        x_, y_, zf = V[i]
        yy, xx = np.argwhere(idx == i)[0]
        V[n + i] = (x_, y_, zf - 2 * z[yy, xx])
    F = []
    edge_count = {}
    for y in range(H_ - 1):
        for x in range(W_ - 1):
            a, b, c, d = idx[y, x], idx[y, x + 1], idx[y + 1, x + 1], idx[y + 1, x]
            if min(a, b, c, d) < 0:
                continue
            F.append((a, d, c, b))                       # 正面（朝 +Z）
            F.append((a + n, b + n, c + n, d + n))       # 背面
            for e in ((a, b), (b, c), (c, d), (d, a)):
                k_ = tuple(sorted(e))
                edge_count[k_] = edge_count.get(k_, 0) + 1
    # 侧边：只属于一个格子的边，正反面连起来
    for y in range(H_ - 1):
        for x in range(W_ - 1):
            a, b, c, d = idx[y, x], idx[y, x + 1], idx[y + 1, x + 1], idx[y + 1, x]
            if min(a, b, c, d) < 0:
                continue
            for e0, e1 in ((a, b), (b, c), (c, d), (d, a)):
                if edge_count[tuple(sorted((e0, e1)))] == 1:
                    F.append((e0, e1, e1 + n, e0 + n))
    with open(path, "w") as f:
        for v_ in V:
            f.write("v %.6f %.6f %.6f\n" % v_)
        for t in VT + VT:
            f.write("vt %.5f %.5f\n" % t)
        for fc in F:
            f.write("f " + " ".join(f"{i + 1}/{i + 1}" for i in fc) + "\n")
    print(path.name, len(V), "顶点", len(F), "面")


hm = cv2.imread(str(OUT / "heart-mask.png"), 0) > 127
puff_obj(hm.astype(np.uint8), 0.080, 0.005, OUT / "heart.obj", hang="top")
fm = cv2.imread(str(OUT / "feather-mask.png"), 0) > 127
# 羽毛贴图（512×160）和形状网格取景一样，UV 直接对上
puff_obj(fm.astype(np.uint8), 0.100, 0.0008, OUT / "feather.obj", hang="left", bend=0.004)
