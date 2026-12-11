"""江户窗台和屋角的小物贴图（广重原作 DP121510 上直接裁，不花积分）→ assets/edo/tex/

  uv run --no-project --with opencv-python-headless --with numpy python assets/tools/edo_smalls_tex.py

  towel.png        手巾垂下来那一段：浅蓝底、上面白色锯齿边、中间深蓝带白点、下面白色布头（原图 x 1725–1840, y 2800–3200）
  hairpins.png     一张纸 + 上面一排熊手形发簪（带透明，榻榻米的绿色抠掉；原图 x 242–650, y 3255–3610）
  hairpin-pulled.png  「被抽出来看过的那一支」单独一层（同一取景，只留这支簪子），头显可以让它单独亮
"""
import pathlib

import cv2
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
im = cv2.imread(str(ROOT / "assets/edo/src/hiroshige-DP121510.jpg"))
OUT = ROOT / "assets/edo/tex"

# ---------- 手巾 ----------
towel = im[2800:3200, 1725:1840]
cv2.imwrite(str(OUT / "towel.png"), cv2.resize(towel, (256, 890), interpolation=cv2.INTER_CUBIC))

# ---------- 纸和发簪 ----------
X0, Y0, X1, Y1 = 242, 3255, 650, 3610
c = im[Y0:Y1, X0:X1]
b, g, r = [c[..., i].astype(int) for i in range(3)]
tatami = (g > r + 15) & (g > b + 20)     # 榻榻米的绿；簪子上的蓝绿流苏 b≈g，不算
alpha = (~tatami).astype(np.uint8)
alpha = cv2.morphologyEx(alpha, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(alpha)
keep = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))            # 纸和簪子连成一块，小的杂点不要
alpha = (lab == keep).astype(np.uint8) * 255
alpha = cv2.GaussianBlur(alpha, (3, 3), 0)
rgba = np.dstack([c, alpha])
cv2.imwrite(str(OUT / "hairpins.png"), cv2.resize(rgba, (rgba.shape[1] * 2, rgba.shape[0] * 2), interpolation=cv2.INTER_CUBIC))

# 抽出来的那一支：簪杆从纸左边斜着伸到右上，头上是红绿白的熊手饰、垂一条红带（原图坐标的多边形，量过的）
poly = np.array([(242, 3372), (470, 3318), (470, 3262), (585, 3262), (585, 3348), (545, 3350), (542, 3398),
                 (492, 3398), (488, 3345), (242, 3405)], np.int32) - np.array([X0, Y0])
pm = np.zeros(c.shape[:2], np.uint8)
cv2.fillPoly(pm, [poly], 255)
cream = (r > 215) & (g > 200) & (b > 165) & (r - b < 60)
pin = ((pm > 0) & ~cream & ~tatami).astype(np.uint8)
pin = cv2.dilate(pin, np.ones((3, 3), np.uint8)) * 255
cv2.imwrite(str(OUT / "hairpin-pulled.png"), cv2.resize(np.dstack([c, pin]), (rgba.shape[1] * 2, rgba.shape[0] * 2), interpolation=cv2.INTER_CUBIC))
print("ok", c.shape[1], "×", c.shape[0])
