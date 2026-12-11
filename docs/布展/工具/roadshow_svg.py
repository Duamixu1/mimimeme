"""路演小布景：俯视图 + 正立面。单位米，1 m = 150 px。"""
import sys
S = 150
FONT = "PingFang SC, Noto Sans SC, Microsoft YaHei, sans-serif"
o = []
a = o.append
W, H = 980, 470
a(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="{FONT}">')
a(f'<rect width="{W}" height="{H}" fill="#fff"/>')
a('<defs><pattern id="mat" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="#efe6c9"/><line x1="0" y1="5" x2="10" y2="5" stroke="#e0d3a8" stroke-width="1"/></pattern></defs>')
a(f'<text x="40" y="34" font-size="20" font-weight="700" fill="#2b2622">路演小布景 · 入口站「江户 · 窗边」草稿</text>')
a(f'<text x="{W-40}" y="34" font-size="12" fill="#7a7068" text-anchor="end">2026-11-20 草稿 v1 · 占地 2 m × 2 m</text>')

WOOD = "#8a5a35"; INK = "#2b2622"; DIM = "#7a7068"
def T(x, y, s, size=11, fill=INK, anchor="middle", weight="400", extra=""):
    a(f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}" {extra}>{s}</text>')
def R(x, y, w, h, fill, stroke="none", sw=0, extra=""):
    a(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>')

# ================= 俯视图 =================
OX, OY = 70, 90
def x(m): return OX + m * S
def y(m): return OY + m * S
T(x(1), OY - 22, "俯视图（观众从下方走来）", 13, INK, "middle", "700")
R(x(0), y(0), 2 * S, 2 * S, "url(#mat)", "#b9a36a", 2)
T(x(1), y(2) - 8, "草席 2 m × 2 m（也是安全边界）", 10, "#7d6a3a")
# 桌子
R(x(0.4), y(0.05), 1.2 * S, 0.6 * S, "#d9d4cc", "#8c857b", 1.5)
T(x(1.0), y(0.12), "折叠桌", 9, "#5b554d")
# 窗：窗面 y=0.40，窗台 y 0.40–0.65，宽 0.72（x 0.64–1.36）
R(x(0.64), y(0.40), 0.72 * S, 0.25 * S, "#e9d3b0", WOOD, 1.5)
a(f'<line x1="{x(0.64)}" y1="{y(0.40)}" x2="{x(1.36)}" y2="{y(0.40)}" stroke="{WOOD}" stroke-width="5"/>')
for i in range(11):
    xx = 0.66 + i * 0.04
    a(f'<line x1="{x(xx)}" y1="{y(0.36)}" x2="{x(xx)}" y2="{y(0.44)}" stroke="{WOOD}" stroke-width="2"/>')
T(x(0.86), y(0.33), "格子（左半扇）", 9, WOOD)
T(x(1.21), y(0.33), "开着的半扇", 9, "#c0392b")
# 窗台小物
a(f'<circle cx="{x(0.74)}" cy="{y(0.53)}" r="9" fill="#5a4a3a" stroke="#2b2622"/>')
R(x(0.82), y(0.47), 0.18 * S, 0.12 * S, "#3d5a80", extra='rx="2"')
T(x(0.80), y(0.75), "碗 · 手巾", 9, "#5b554d")
# 托盘、台灯
R(x(0.43), y(0.12), 0.18 * S, 0.45 * S, "#fff", "#8c857b", 1)
a(f'<text x="{x(0.52)}" y="{y(0.35)}" font-size="9" fill="#5b554d" text-anchor="middle" writing-mode="tb">纸熊手·章</text>')
a(f'<circle cx="{x(1.5)}" cy="{y(0.22)}" r="10" fill="#ffd27a" stroke="#c99a3a"/>')
T(x(1.5), y(0.12), "暖光台灯", 9, "#8a6a1a")
# 行李箱 + 展柜
R(x(1.66), y(0.10), 0.28 * S, 0.48 * S, "#222", "#000", 1)
R(x(1.675), y(0.215), 0.25 * S, 0.25 * S, "#cfd9e8", "#4c6a92", 1.5, 'fill-opacity="0.85"')
a(f'<circle cx="{x(1.8)}" cy="{y(0.34)}" r="7" fill="#8a6d3b"/>')
T(x(1.8), y(0.70), "行李箱立起罩黑布", 9, "#333")
T(x(1.8), y(0.79), "上放亚克力展柜", 9, "#333")
# 评委站位
def paw(cx, cy, col):
    a(f'<ellipse cx="{cx}" cy="{cy+4}" rx="9" ry="7" fill="{col}"/>')
    for dx, dy in [(-9, -6), (-3, -10), (3, -10), (9, -6)]:
        a(f'<circle cx="{cx+dx}" cy="{cy+dy}" r="3.2" fill="{col}"/>')
a(f'<circle cx="{x(1.15)}" cy="{y(1.05)}" r="{0.7*S}" fill="none" stroke="#c0392b" stroke-width="1.2" stroke-dasharray="5 4"/>')
paw(x(1.15), y(1.05), "#c0392b")
T(x(1.15), y(1.30), "评委站这里（地贴爪印）", 10, "#c0392b", "middle", "700")
T(x(1.15), y(1.42), "半径 0.7 m 内不放东西", 9, "#c0392b")
# 手的路线
a(f'<path d="M{x(1.15)},{y(0.92)} L{x(1.2)},{y(0.30)}" stroke="#c0392b" stroke-width="2" marker-end="url(#ah)" fill="none"/>')
a('<defs><marker id="ah" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L10,5L0,10z" fill="#c0392b"/></marker></defs>')
# 工作人员
a(f'<circle cx="{x(1.75)}" cy="{y(1.6)}" r="12" fill="#fff" stroke="#3b4a55" stroke-width="2"/>')
T(x(1.75), y(1.6) + 4, "工", 11, "#3b4a55", "middle", "700")
T(x(1.75), y(1.78), "工作人员", 9, "#3b4a55")
# 投屏
R(x(-0.38), y(1.45), 0.3 * S, 0.2 * S, "#3b4a55", extra='rx="3"')
T(x(-0.23), y(1.80), "投屏电脑", 9, "#3b4a55")
T(x(-0.23), y(1.89), "（草席外）", 9, "#3b4a55")
# 尺寸
def dimh(m0, m1, py, label):
    a(f'<line x1="{x(m0)}" y1="{py}" x2="{x(m1)}" y2="{py}" stroke="{DIM}"/>')
    for m in (m0, m1):
        a(f'<line x1="{x(m)}" y1="{py-4}" x2="{x(m)}" y2="{py+4}" stroke="{DIM}"/>')
    T((x(m0) + x(m1)) / 2, py - 4, label, 10, DIM)
def dimv(m0, m1, px, label):
    a(f'<line x1="{px}" y1="{y(m0)}" x2="{px}" y2="{y(m1)}" stroke="{DIM}"/>')
    for m in (m0, m1):
        a(f'<line x1="{px-4}" y1="{y(m)}" x2="{px+4}" y2="{y(m)}" stroke="{DIM}"/>')
    cy = (y(m0) + y(m1)) / 2
    T(px - 5, cy, label, 10, DIM, extra=f'transform="rotate(-90 {px-5} {cy})"')
dimh(0, 2, y(2) + 20, "2 m")
dimv(0, 2, x(2) + 22, "2 m")
dimh(0.64, 1.36, y(0) - 6, "窗宽 0.72 m")
dimv(0.40, 0.65, x(0) - 10, "窗台 0.25")

# ================= 正立面 =================
EX, EY = 560, 400   # 地面左端
def ex(m): return EX + m * S * 1.05
def ey(m): return EY - m * S * 1.05
T(ex(0.95), 68, "正立面（评委看到的样子）", 13, INK, "middle", "700")
a(f'<line x1="{ex(-0.1)}" y1="{ey(0)}" x2="{ex(2.15)}" y2="{ey(0)}" stroke="{INK}" stroke-width="2"/>')
# 桌
R(ex(0.15), ey(0.75), 1.2 * S * 1.05, 0.03 * S * 1.05, "#bdb6ab", "#8c857b")
for lx in (0.2, 1.3):
    R(ex(lx), ey(0.72), 4, 0.72 * S * 1.05, "#8c857b")
R(ex(0.15), ey(0.75), 1.2 * S * 1.05, 0.5 * S * 1.05, "#f3eee6", "#c9c1b5", 1, 'fill-opacity="0.6"')
T(ex(0.75), ey(0.45), "桌布垂到 0.25 m，遮住桌腿和线", 9, "#7a7068")
# 窗：窗台 0.77，立柱高 0.70 → 顶 1.47
x0, x1 = 0.39, 1.11
R(ex(x0 - 0.02), ey(0.79), (x1 - x0 + 0.04) * S * 1.05, 0.03 * S * 1.05, "#c9a27a", WOOD, 1.5)
R(ex(x0), ey(1.49), 0.04 * S * 1.05, 0.70 * S * 1.05, "#b58456", WOOD, 1)
R(ex(x1 - 0.04), ey(1.49), 0.04 * S * 1.05, 0.70 * S * 1.05, "#b58456", WOOD, 1)
R(ex(x0), ey(1.49), (x1 - x0) * S * 1.05, 0.05 * S * 1.05, "#b58456", WOOD, 1)
# 格子扇：左 0.44 宽
lx0, lx1 = x0 + 0.04, x0 + 0.44
R(ex(lx0), ey(1.44), (lx1 - lx0) * S * 1.05, 0.65 * S * 1.05, "none", WOOD, 2)
n = 9
for i in range(1, n):
    xx = lx0 + (lx1 - lx0) * i / n
    a(f'<line x1="{ex(xx)}" y1="{ey(1.44)}" x2="{ex(xx)}" y2="{ey(0.79)}" stroke="{WOOD}" stroke-width="2.2"/>')
a(f'<line x1="{ex(lx0)}" y1="{ey(1.12)}" x2="{ex(lx1)}" y2="{ey(1.12)}" stroke="{WOOD}" stroke-width="2"/>')
# 碗、手巾
a(f'<path d="M{ex(0.47)},{ey(0.79)} a{0.05*S*1.05},{0.045*S*1.05} 0 0 0 {0.10*S*1.05},0 z" fill="#5a4a3a" transform="translate(0,{-0.045*S*1.05}) scale(1,1)"/>')
R(ex(0.62), ey(0.83), 0.16 * S * 1.05, 0.04 * S * 1.05, "#3d5a80")
T(ex(0.55), ey(0.68), "碗 · 手巾", 9, "#5b554d")
# 开着的半扇
T(ex(0.97), ey(1.13), "手从这里", 10, "#c0392b", "middle", "700")
T(ex(0.97), ey(1.05), "伸过窗台", 10, "#c0392b", "middle", "700")
# 台灯
a(f'<circle cx="{ex(1.22)}" cy="{ey(0.98)}" r="10" fill="#ffd27a" stroke="#c99a3a"/>')
R(ex(1.215), ey(0.96), 3, 0.18 * S * 1.05, "#8a6a1a")
# 行李箱 + 黑布 + 展柜
R(ex(1.55), ey(0.76), 0.48 * S * 1.05, 0.76 * S * 1.05, "#1f1f1f")
T(ex(1.79), ey(0.38), "28 寸行李箱", 9, "#ddd")
T(ex(1.79), ey(0.30), "罩黑绒布", 9, "#ddd")
R(ex(1.665), ey(1.08), 0.25 * S * 1.05, 0.32 * S * 1.05, "#dfe7f2", "#4c6a92", 1.5, 'fill-opacity="0.5"')
# 猫像剪影（坐姿）
cx, base = ex(1.79), ey(0.78)
h = 0.21 * S * 1.05
a(f'<path d="M{cx-14},{base} C{cx-16},{base-h*0.5} {cx-8},{base-h*0.75} {cx-6},{base-h*0.82} L{cx-8},{base-h} L{cx-2},{base-h*0.9} L{cx+2},{base-h*0.9} L{cx+8},{base-h} L{cx+6},{base-h*0.82} C{cx+9},{base-h*0.7} {cx+14},{base-h*0.45} {cx+14},{base} Z" fill="#7b6a3c" stroke="#4a3f22"/>')
T(ex(1.79), ey(1.13), "猫像 1:2，高 21 cm", 9, "#4c6a92")
# 尺寸
def edimv(m0, m1, px, label):
    a(f'<line x1="{px}" y1="{ey(m0)}" x2="{px}" y2="{ey(m1)}" stroke="{DIM}"/>')
    for m in (m0, m1):
        a(f'<line x1="{px-4}" y1="{ey(m)}" x2="{px+4}" y2="{ey(m)}" stroke="{DIM}"/>')
    cy = (ey(m0) + ey(m1)) / 2
    T(px - 5, cy, label, 10, DIM, extra=f'transform="rotate(-90 {px-5} {cy})"')
edimv(0, 0.77, ex(-0.05), "窗台高 0.77 m")
edimv(0.77, 1.49, ex(-0.05), "窗洞 0.70 m")
edimv(0, 1.08, ex(2.16), "展柜顶 1.08 m")

T(40, H - 40, "折叠桌 1.2 × 0.6 m、高 0.75 m。所有木件最长 0.72 m，能平放进 28 寸行李箱（内径约 72 × 45 × 27 cm）。桌子到北京买或用场地的。", 11, DIM, "start")
T(40, H - 20, "窗面向评委；窗后的桌面就是「窗外」，上面别放东西。碗和手巾放格子那一侧，开着的半扇留给手。", 11, DIM, "start")
a('</svg>')
open(sys.argv[1], "w").write("\n".join(o))
