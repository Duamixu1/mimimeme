"""生成 完整展线 平面图 SVG。单位：米，1 m = 40 px。"""
import sys

S = 40
OX, OY = 70, 80
def X(m): return OX + m * S
def Y(m): return OY + m * S

FONT = "PingFang SC, Noto Sans SC, Microsoft YaHei, sans-serif"
out = []
a = out.append

W, H = 940, 690
a(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="{FONT}">')
a(f'<rect width="{W}" height="{H}" fill="#ffffff"/>')
a('''<defs>
<pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
<line x1="0" y1="0" x2="0" y2="8" stroke="#cfc6b6" stroke-width="2"/></pattern>
<marker id="arr" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
<path d="M0,0 L10,5 L0,10 z" fill="#c0392b"/></marker>
</defs>''')
a(f'<text x="{X(0)}" y="30" font-size="20" font-weight="700" fill="#2b2622">《跟着咪去看展》· 白猫的夜行记 / 布展草图</text>')
a(f'<text x="{X(20)}" y="30" font-size="12" fill="#7a7068" text-anchor="end">2026-11-20 草稿 v1 · 场地 20 m × 12 m = 240 m²</text>')

def rect(x0, y0, x1, y1, fill, stroke="none", sw=0, extra=""):
    a(f'<rect x="{X(x0)}" y="{Y(y0)}" width="{(x1-x0)*S}" height="{(y1-y0)*S}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>')

def text(x, y, s, size=12, fill="#2b2622", anchor="middle", weight="400", extra=""):
    a(f'<text x="{X(x)}" y="{Y(y)}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}" {extra}>{s}</text>')

# ---- 区域底色
rect(0, 0, 5, 12, "#eef2f4")            # 前厅
rect(5, 7, 10, 12, "#f6e3c8")           # 0 江户
rect(10, 7, 15, 12, "#e3ead9")          # 1 首尔
rect(15, 6, 20, 12, "#f3dcd8")          # 2 纽约
rect(15, 0, 20, 6, "#dde3ee")           # 3 伦敦
rect(10, 0, 15, 5, "#f4efe3")           # 回程廊
rect(5, 0, 10, 5, "#f6e3c8")            # 4 窗边
rect(5, 5, 15, 7, "url(#hatch)")        # 员工通道

# ---- 墙
WALL = "#3a3530"
def wall(x0, y0, x1, y1, w=3):
    a(f'<line x1="{X(x0)}" y1="{Y(y0)}" x2="{X(x1)}" y2="{Y(y1)}" stroke="{WALL}" stroke-width="{w}" stroke-linecap="square"/>')

# 外墙（西墙留入口 y9.5–11、出口 y1–2.5）
wall(0, 0, 20, 0, 5); wall(20, 0, 20, 12, 5); wall(0, 12, 20, 12, 5)
wall(0, 0, 0, 1, 5); wall(0, 2.5, 0, 9.5, 5); wall(0, 11, 0, 12, 5)
# 前厅 | 体验区（x=5），门：B1 y9–10.5，T1 出口 y2–3.5
wall(5, 0, 5, 2); wall(5, 3.5, 5, 9); wall(5, 10.5, 5, 12)
# 员工通道
wall(5, 5, 15, 5); wall(5, 7, 15, 7); wall(15, 5, 15, 7)
# 纽约 | 伦敦：y=6，东侧留 1.5 m 通道
wall(15, 6, 18.5, 6)
# x=10、x=15 两道隔墙，各留画框门
wall(10, 7, 10, 9); wall(10, 10.5, 10, 12)
wall(15, 7, 15, 9); wall(15, 10.5, 15, 12)
wall(10, 0, 10, 1.5); wall(10, 3, 10, 5)
wall(15, 0, 15, 1.5); wall(15, 3, 15, 5)

# 画框门（金色画框）
GOLD = "#b8892e"
def frame_door_v(x, y0, y1):
    a(f'<rect x="{X(x)-5}" y="{Y(y0)}" width="10" height="{(y1-y0)*S}" fill="none" stroke="{GOLD}" stroke-width="3"/>')
for (x, y0, y1) in [(10, 9, 10.5), (15, 9, 10.5), (15, 1.5, 3), (10, 1.5, 3), (5, 9, 10.5), (5, 2, 3.5)]:
    frame_door_v(x, y0, y1)
# 员工门（虚线）
for (x0, x1, y) in [(7.8, 8.6, 7), (12.1, 12.9, 7), (7.8, 8.6, 5), (12.1, 12.9, 5)]:
    a(f'<line x1="{X(x0)}" y1="{Y(y)}" x2="{X(x1)}" y2="{Y(y)}" stroke="#ffffff" stroke-width="4"/>')
    a(f'<line x1="{X(x0)}" y1="{Y(y)}" x2="{X(x1)}" y2="{Y(y)}" stroke="{WALL}" stroke-width="1.5" stroke-dasharray="3 3"/>')

WOOD = "#8a5a35"
# ---- 0 江户窗（南墙，x6.3–8.7）+ 窗台
def window_h(x0, x1, y, inward):
    t = 0.25 * inward
    yy0, yy1 = sorted([y, y - t])
    rect(x0, yy0, x1, yy1, "#e9d3b0", WOOD, 1.5)
    n = 10
    for i in range(n + 1):
        xx = x0 + (x1 - x0) * i / n
        a(f'<line x1="{X(xx)}" y1="{Y(y)-3}" x2="{X(xx)}" y2="{Y(y)+3}" stroke="{WOOD}" stroke-width="1.5"/>')
    a(f'<line x1="{X(x0)}" y1="{Y(y)}" x2="{X(x1)}" y2="{Y(y)}" stroke="{WOOD}" stroke-width="4"/>')
window_h(6.3, 8.7, 12, 1)
window_h(6.3, 8.7, 0, -1)

def feet(pts):
    for (x, y) in pts:
        a(f'<circle cx="{X(x)}" cy="{Y(y)}" r="5" fill="#ffffff" stroke="#2b2622" stroke-width="1.2"/>')
feet([(6.75, 11.0), (7.25, 11.0), (7.75, 11.0), (8.25, 11.0)])
feet([(6.75, 1.0), (7.25, 1.0), (7.75, 1.0), (8.25, 1.0)])

# ---- 1 首尔树干
a(f'<circle cx="{X(12.5)}" cy="{Y(9.0)}" r="9" fill="{WOOD}" stroke="#5c3a20" stroke-width="2"/>')
feet([(11.5, 10.3), (12.1, 10.7), (12.9, 10.7), (13.5, 10.3)])

# ---- 2 纽约绗缝架
rect(16.4, 8.6, 18.6, 10.2, "#fbf5ea", WOOD, 2)
for i in range(6):
    xx = 16.6 + i * 0.36
    a(f'<rect x="{X(xx)}" y="{Y(9.1)}" width="8" height="8" fill="#c23b2e" transform="rotate(8 {X(xx)+4} {Y(9.1)+4})"/>')
    a(f'<rect x="{X(xx+0.12)}" y="{Y(9.6)}" width="8" height="8" fill="#3f7d4a"/>')
feet([(16.9, 8.1), (18.1, 8.1), (16.9, 10.7), (18.1, 10.7)])

# ---- 3 伦敦展柜（四面各站一人）
rect(17.2, 2.5, 17.8, 3.1, "#cfd9e8", "#4c6a92", 2)
a(f'<circle cx="{X(17.5)}" cy="{Y(2.8)}" r="4" fill="#8a6d3b"/>')
feet([(17.5, 1.9), (16.6, 2.8), (18.4, 2.8), (17.5, 3.7)])

# ---- 4 三个画框（员工通道墙上）
for xx in (6.0, 7.2, 8.4):
    rect(xx, 4.75, xx + 0.6, 5.0, "#ffffff", GOLD, 2)

# ---- 前厅设施
def box(x0, y0, x1, y1, label, size=10):
    rect(x0, y0, x1, y1, "#ffffff", "#6b7b86", 1.2)
    text((x0 + x1) / 2, (y0 + y1) / 2 + 0.1, label, size, "#3b4a55")
# 排队栏杆（之字）
for i, yy in enumerate([8.0, 8.8, 9.6]):
    a(f'<line x1="{X(0.4)}" y1="{Y(yy)}" x2="{X(2.2)}" y2="{Y(yy)}" stroke="#9aa7b0" stroke-width="1.5" stroke-dasharray="5 3"/>')
text(1.3, 11.75, "排队（下一批 4 人）", 10, "#3b4a55")
box(2.5, 8.2, 3.1, 11.2, "", 10)
a(f'<text x="{X(2.8)}" y="{Y(9.7)}" font-size="10" fill="#3b4a55" text-anchor="middle" writing-mode="tb">检票·领纸熊手</text>')
box(3.4, 10.9, 4.8, 11.5, "穿戴凳", 10)
box(3.4, 7.6, 4.8, 8.4, "头显发放", 10)
box(0.1, 5.2, 0.6, 7.6, "", 10)
a(f'<text x="{X(0.35)}" y="{Y(6.4)}" font-size="10" fill="#3b4a55" text-anchor="middle" writing-mode="tb">存包柜</text>')
box(1.0, 5.4, 3.0, 6.0, "安全须知屏 1 分钟", 10)
box(2.6, 0.6, 3.4, 4.2, "", 10)
a(f'<text x="{X(3.0)}" y="{Y(2.4)}" font-size="10" fill="#3b4a55" text-anchor="middle" writing-mode="tb">归还·消毒</text>')
box(0.4, 3.6, 2.0, 4.4, "充电柜 + UVC 柜", 9)
box(3.8, 0.4, 4.8, 1.2, "盖第五章·合影", 9)
text(0.15, 9.3, "入口", 12, "#2b2622", "start", "700")
text(0.15, 3.0, "出口", 12, "#2b2622", "start", "700")

# ---- 中控
box(10.7, 5.5, 13.3, 6.5, "中控 · 备用头显 · 急救", 10)
text(7.9, 6.15, "员工通道：补位、盖章、扶人", 10, "#6b5f50")

# ---- 站名
def station(cx, cy, num, name, line2, line3):
    a(f'<circle cx="{X(cx)-58}" cy="{Y(cy)-5}" r="11" fill="#2b2622"/>')
    a(f'<text x="{X(cx)-58}" y="{Y(cy)-1}" font-size="12" fill="#fff" text-anchor="middle" font-weight="700">{num}</text>')
    text(cx - 1.15, cy, name, 14, "#2b2622", "start", "700")
    text(cx - 1.45, cy + 0.45, line2, 11, "#4a423b", "start")
    text(cx - 1.45, cy + 0.85, line3, 11, "#4a423b", "start")

station(7.5, 7.6, "0", "江户 · 窗边", "25 m² · 4 分钟 · 4 人", "伸手出窗，猫来蹭")
station(12.5, 7.6, "1", "首尔 · 老树", "25 m² · 4 分钟 · 4 人", "摊掌接麻雀 · 雀羽")
station(17.5, 6.6, "2", "纽约 · 绗缝架", "30 m² · 4 分钟 · 4 人", "描针脚 · 红心")
station(17.5, 0.6, "3", "伦敦 · 玻璃展柜", "30 m² · 4 分钟 · 4 人", "轻触展柜、托猫像 · 晨光")
station(7.5, 3.3, "4", "回到窗边", "25 m² · 4 分钟 · 4 人", "举熊手、拍手、望向富士山")
text(12.5, 2.0, "黎明回廊", 14, "#2b2622", "middle", "700")
text(12.5, 2.45, "25 m² · 走过约 30 秒", 11, "#4a423b")
text(12.5, 2.85, "（45 分钟版的预留站）", 11, "#4a423b")
text(2.5, 6.9, "前厅 60 m²", 14, "#2b2622", "middle", "700")

# ---- 动线
route = [(0.2, 10.25), (1.3, 10.25), (2.3, 10.0), (3.25, 10.0), (4.1, 10.2), (5.0, 9.75), (6.2, 10.0), (7.5, 10.4),
         (10, 9.75), (12.5, 9.9), (15, 9.75), (17.5, 11.25), (19.25, 9.5), (19.25, 5.0), (18.4, 4.3),
         (16.2, 4.1), (15, 2.25), (12.5, 3.9), (10, 2.25), (7.5, 1.7), (5.7, 1.9), (5, 2.75), (4.2, 2.6), (3.5, 2.4),
         (2.2, 2.0), (0.2, 1.75)]
pts = " ".join(f"{X(x):.0f},{Y(y):.0f}" for x, y in route)
a(f'<polyline points="{pts}" fill="none" stroke="#c0392b" stroke-width="2.5" stroke-dasharray="8 5" stroke-linejoin="round" marker-end="url(#arr)"/>')
for i in (5, 8, 10, 13, 16, 18, 21):
    (x0, y0), (x1, y1) = route[i - 1], route[i]
    a(f'<line x1="{X(x0)}" y1="{Y(y0)}" x2="{X((x0+x1)/2)}" y2="{Y((y0+y1)/2)}" stroke="none" marker-end="url(#arr)"/>')

# ---- 尺寸线
DIM = "#7a7068"
def dim_h(x0, x1, y, label):
    a(f'<line x1="{X(x0)}" y1="{y}" x2="{X(x1)}" y2="{y}" stroke="{DIM}" stroke-width="1"/>')
    for xx in (x0, x1):
        a(f'<line x1="{X(xx)}" y1="{y-5}" x2="{X(xx)}" y2="{y+5}" stroke="{DIM}" stroke-width="1"/>')
    a(f'<text x="{(X(x0)+X(x1))/2}" y="{y-4}" font-size="11" fill="{DIM}" text-anchor="middle">{label}</text>')
def dim_v(y0, y1, x, label):
    a(f'<line x1="{x}" y1="{Y(y0)}" x2="{x}" y2="{Y(y1)}" stroke="{DIM}" stroke-width="1"/>')
    for yy in (y0, y1):
        a(f'<line x1="{x-5}" y1="{Y(yy)}" x2="{x+5}" y2="{Y(yy)}" stroke="{DIM}" stroke-width="1"/>')
    cy = (Y(y0) + Y(y1)) / 2
    a(f'<text x="{x-6}" y="{cy}" font-size="11" fill="{DIM}" text-anchor="middle" transform="rotate(-90 {x-6} {cy})">{label}</text>')
for x0, x1 in [(0, 5), (5, 10), (10, 15), (15, 20)]:
    dim_h(x0, x1, OY - 12, "5 m")
dim_h(0, 20, OY - 32, "20 m")
for y0, y1, l in [(0, 5, "5 m"), (5, 7, "2 m"), (7, 12, "5 m")]:
    dim_v(y0, y1, OX - 14, l)
dim_v(0, 12, OX - 36, "12 m")
dim_h(18.5, 20, Y(6) + 14, "1.5 m")
dim_h(6.3, 8.7, Y(12) + 16, "窗宽 2.4 m")

# ---- 图例 + 比例尺
ly = Y(12) + 48
a(f'<line x1="{X(0)}" y1="{ly}" x2="{X(0)+40}" y2="{ly}" stroke="#c0392b" stroke-width="2.5" stroke-dasharray="8 5"/>')
a(f'<text x="{X(0)+48}" y="{ly+4}" font-size="11" fill="#2b2622">观众动线（每 4 分钟放一批 4 人）</text>')
a(f'<rect x="{X(5.6)}" y="{ly-8}" width="10" height="16" fill="none" stroke="{GOLD}" stroke-width="3"/>')
a(f'<text x="{X(5.6)+18}" y="{ly+4}" font-size="11" fill="#2b2622">画框门 1.5 m 宽（下一站空出来才亮）</text>')
a(f'<rect x="{X(11.3)}" y="{ly-6}" width="16" height="12" fill="#e9d3b0" stroke="{WOOD}" stroke-width="1.5"/>')
a(f'<text x="{X(11.3)+22}" y="{ly+4}" font-size="11" fill="#2b2622">实物布景</text>')
a(f'<circle cx="{X(13.6)}" cy="{ly}" r="5" fill="#fff" stroke="#2b2622" stroke-width="1.2"/>')
a(f'<text x="{X(13.6)+10}" y="{ly+4}" font-size="11" fill="#2b2622">站位（地贴爪印）</text>')
a(f'<rect x="{X(16.4)}" y="{ly-7}" width="18" height="14" fill="url(#hatch)" stroke="#cfc6b6"/>')
a(f'<text x="{X(16.4)+24}" y="{ly+4}" font-size="11" fill="#2b2622">员工区</text>')
sy = ly + 30
a(f'<rect x="{X(0)}" y="{sy}" width="{2.5*S}" height="6" fill="#2b2622"/>')
a(f'<rect x="{X(2.5)}" y="{sy}" width="{2.5*S}" height="6" fill="#ffffff" stroke="#2b2622"/>')
for xx, l in [(0, "0"), (2.5, "2.5"), (5, "5 m")]:
    a(f'<text x="{X(xx)}" y="{sy+20}" font-size="10" fill="#2b2622" text-anchor="middle">{l}</text>')
a(f'<text x="{X(6)}" y="{sy+8}" font-size="11" fill="#7a7068">1 m = 40 px。隔墙高 2.4 m；墙面要有图案（头显靠墙面纹理定位，别用纯白墙）。</text>')
a(f'<text x="{X(6)}" y="{sy+24}" font-size="11" fill="#7a7068">0 站和 4 站是同一间屋的两扇窗：VR 里看是同一扇，实物做两套，前后两批人不会撞在一起。</text>')

a('</svg>')
open(sys.argv[1], "w", encoding="utf-8", newline="\n").write("\n".join(out))
