"""纸熊手 A4 打印页。单位 mm。"""
import math, sys
FONT = "PingFang SC, Noto Sans SC, Microsoft YaHei, sans-serif"
o = []; a = o.append
a(f'<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297" font-family="{FONT}">')
a('<rect width="210" height="297" fill="#fff"/>')

F = 126          # 折线 y
CX = 105
RED = "#b8322a"; INK = "#2b2622"; BAMBOO = "#c9a679"

# ---------- 熊手外形（正面，折线以上）
ecx, ecy, rx, ry = 105, 56, 90, 46
N = 12
pts = []
for i in range(N + 1):
    t = math.pi - math.pi * i / N
    pts.append((ecx + rx * math.cos(t), ecy - ry * math.sin(t)))
def scallop():
    d = ""
    for i in range(N):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        # 往外推一点，再往左勾：像竹耙的爪尖
        vx, vy = mx - ecx, my - ecy
        L = math.hypot(vx, vy)
        cx_, cy_ = mx + vx / L * 6, my + vy / L * 6
        d += f" Q{cx_:.2f},{cy_:.2f} {x1:.2f},{y1:.2f}"
    return d
head = (f"M72,{F} C40,{F-2} 16,{F-20} 16,{F-42} L{pts[0][0]:.2f},{pts[0][1]:.2f}"
        + scallop()
        + f" L194,{F-42} C194,{F-20} 170,{F-2} 138,{F} Z")
a(f'<defs><clipPath id="headclip"><path d="{head}"/></clipPath>'
  f'<clipPath id="headclipB"><path d="{head}" transform="rotate(180 105 {F})"/></clipPath></defs>')

# ---------- 小猫图标（10 × 10 盒子）
CATS = {
    # 白猫：广重画里背对我们坐着
    "white": ('<path d="M3,10 C2,8 2.4,5.6 3.5,4.7 L3,1.4 L4.7,2.9 Q5,2.8 5.3,2.9 L7,1.4 L6.5,4.7 C7.6,5.6 8,8 7,10 Z" fill="#fff" stroke="#2b2622" stroke-width="0.45"/>'
              '<path d="M7,9.6 C9,9.7 9.7,8 8.7,6.9" fill="none" stroke="#2b2622" stroke-width="0.45" stroke-linecap="round"/>'),
    # 朝鲜猫：土黄底褐条纹，回头看
    "joseon": ('<path d="M2,10 C1.5,8 2,6 3.5,5.5 L3.6,3.2 L3,1.6 L4.3,2.6 L5.4,2.6 L6.3,1.6 L6.2,3.4 C6.6,4.4 6.2,5.2 5.6,5.4 C7.5,6 8.5,8 8,10 Z" fill="#d8b46a" stroke="#6b4a24" stroke-width="0.4"/>'
               '<path d="M3,7 L4.6,6.6 M2.6,8.4 L4.8,8 M6.2,6.8 L7.4,7.4 M6.4,8.4 L7.8,8.8" stroke="#6b4a24" stroke-width="0.45" stroke-linecap="round"/>'
               '<path d="M8,9.8 C9.6,9.6 9.9,8 9,7" fill="none" stroke="#6b4a24" stroke-width="0.45" stroke-linecap="round"/>'),
    # 布猫：红布剪影 + 白针脚
    "quilt": ('<path d="M1.2,6.2 C1,4.6 2,4.1 3,4.1 L6.9,4.1 L7.4,2.5 L8,3.5 L8.7,2.5 L8.9,4.2 C9.7,4.6 9.6,5.6 8.8,5.9 L8.1,6.1 L8.1,9 L7.2,9 L7,6.5 L3.5,6.5 L3.1,9 L2.2,9 L2,6.5 Z" fill="#b8322a"/>'
              '<path d="M1.6,6 C1.5,4.9 2.2,4.6 3,4.6 L7.2,4.6 L7.5,3.6 L8,4.3 L8.4,3.6 L8.5,4.6" fill="none" stroke="#fff" stroke-width="0.25" stroke-dasharray="0.5 0.4"/>'
              '<path d="M1.3,5.2 C0.2,4.2 0.4,2.7 1.5,2.3" fill="none" stroke="#b8322a" stroke-width="0.55" stroke-linecap="round"/>'),
    # 青铜猫：埃及坐像，金耳环
    "bronze": ('<path d="M3.9,10 L4.1,6.2 C3.9,5 4.2,3.9 4.5,3.4 L4.3,0.9 L5.3,2.3 L6,2.3 L6.9,0.9 L6.7,3.4 C7.1,3.9 7.2,4.9 7,5.5 C7.6,6.6 7.8,8.5 7.6,10 Z" fill="#6b5a35" stroke="#3d321c" stroke-width="0.35"/>'
               '<circle cx="4.6" cy="3.9" r="0.45" fill="none" stroke="#d4a937" stroke-width="0.35"/>'
               '<path d="M5.1,5.6 L6.3,5.6" stroke="#d4a937" stroke-width="0.35"/>'),
}
def cat(kind, x, y, s=1.1):
    a(f'<g transform="translate({x},{y}) scale({s})">{CATS[kind]}</g>')

def paw(cx, cy, s, col):
    a(f'<g fill="{col}" transform="translate({cx},{cy}) scale({s})">'
      '<ellipse cx="0" cy="1" rx="2.4" ry="1.9"/><circle cx="-2.4" cy="-1.6" r="0.9"/><circle cx="-0.8" cy="-2.7" r="0.9"/>'
      '<circle cx="0.8" cy="-2.7" r="0.9"/><circle cx="2.4" cy="-1.6" r="0.9"/></g>')

def tines(clip, op=1):
    a(f'<g clip-path="url(#{clip})" stroke="{BAMBOO}" stroke-width="0.6" fill="none" opacity="{op}">')
    fx, fy = CX, 175
    for i in range(N + 1):
        x, y = pts[i]
        a(f'<line x1="{fx}" y1="{fy}" x2="{x:.2f}" y2="{y:.2f}"/>')
    a(f'<path d="M14,{F-30} Q105,{F-50} 196,{F-30}" stroke-width="1.6"/>')
    a('</g>')

# ================= 正面 =================
a(f'<path d="{head}" fill="#fbf6ec"/>')
tines("headclip")
# 题字牌
a(f'<rect x="70" y="17" width="70" height="16" rx="1.5" fill="{RED}"/>')
a(f'<rect x="71.2" y="18.2" width="67.6" height="13.6" rx="1" fill="none" stroke="#e9c07a" stroke-width="0.35"/>')
a(f'<text x="105" y="29" font-size="8" font-weight="700" fill="#fff" text-anchor="middle" letter-spacing="0.7">跟着咪去看展</text>')

# 五个盖章位
R_ = 13.5
slots = [
    (48, 64, "0 江户 · 窗边", "白猫爪印", "white"),
    (86, 60, "1 首尔 · 老树", "雀羽", "joseon"),
    (124, 60, "2 纽约 · 绗缝架", "红心", "quilt"),
    (162, 64, "3 伦敦 · 展柜", "圣甲虫", "bronze"),
    (105, 100, "4 回到窗边", "挂满", None),
]
for cx, cy, label, item, kind in slots:
    a(f'<circle cx="{cx}" cy="{cy}" r="{R_}" fill="#fff" stroke="{INK}" stroke-width="0.35" stroke-dasharray="1.2 0.8"/>')
    a(f'<text x="{cx}" y="{cy+1.2}" font-size="3" fill="#c9c2b8" text-anchor="middle">{item}</text>')
    a(f'<text x="{cx}" y="{cy+R_+4.6}" font-size="3.4" fill="{INK}" text-anchor="middle" font-weight="600" stroke="#fbf6ec" stroke-width="1.2" paint-order="stroke">{label}</text>')
    if kind:
        cat(kind, cx + 3, cy - R_ - 9.2)
# 第五格旁：四只猫一起
for i, k in enumerate(["white", "joseon", "quilt", "bronze"]):
    side = -1 if i < 2 else 1
    off = 17 + (i % 2) * 11 if side < 0 else 17 + ((i - 2) % 2) * 11
    x = 105 + side * off - (11 if side < 0 else 0)
    cat(k, x, 92, 1.0)
a(f'<text x="105" y="{F-2.7}" font-size="2.65" fill="#6b5140" text-anchor="middle" stroke="#fbf6ec" stroke-width="1.2" paint-order="stroke">你负责找咪，咪负责带路。</text>')

# 正面外形线（剪这条）
a(f'<path d="{head}" fill="none" stroke="{INK}" stroke-width="0.4"/>')

# ================= 背面（旋转 180°，折过去后正着读） =================
a(f'<g transform="rotate(180 105 {F})">')
a(f'<path d="{head}" fill="#fbf6ec"/>')
tines("headclip", 0.3)
a(f'<text x="105" y="34" font-size="6" font-weight="700" fill="{RED}" text-anchor="middle">白猫的夜行记 · 五站</text>')
lines = ["窗边的咪托你捎三份祝福。", "麻雀抖落一根羽毛，布猫陪你描一颗心，",
         "青铜猫把第一束晨光送给你。", "等你回到那扇窗前，咪轻轻碰了碰你的手。", "“瞧，咱们看到同一座富士山了。”"]
for i, s in enumerate(lines):
    a(f'<text x="105" y="{44 + i*5.2}" font-size="3.5" fill="{INK}" text-anchor="middle">{s}</text>')
# 小路线
stops = [("江户", "white"), ("首尔", "joseon"), ("纽约", "quilt"), ("伦敦", "bronze"), ("窗边", None)]
xs = [37, 70, 105, 140, 173]
yy = 82
a(f'<path d="M{xs[0]},{yy} L{xs[-1]},{yy}" stroke="{RED}" stroke-width="0.5" stroke-dasharray="1.6 1"/>')
a(f'<path d="M{xs[-1]},{yy} C{xs[-1]+6},{yy+14} {xs[0]-6},{yy+14} {xs[0]},{yy}" stroke="{RED}" stroke-width="0.4" stroke-dasharray="1.6 1" fill="none"/>')
for (name, k), x in zip(stops, xs):
    a(f'<circle cx="{x}" cy="{yy}" r="5.5" fill="#fff" stroke="{INK}" stroke-width="0.35"/>')
    if k:
        cat(k, x - 4.4, yy - 4.6, 0.85)
    else:
        paw(x, yy, 1.0, RED)
    a(f'<text x="{x}" y="{yy-7.5}" font-size="3" fill="{INK}" text-anchor="middle">{name}</text>')
credits = ["歌川广重《浅草田圃酉之町诣》1857 · 大都会艺术博物馆",
           "卞相璧《猫雀图》18 世纪 · 韩国国立中央博物馆",
           "《猫纹贴布被》约 1850 · 大都会艺术博物馆",
           "盖尔-安德森猫 · 大英博物馆 EA 64391"]
for i, s in enumerate(credits):
    a(f'<text x="105" y="{100 + i*3.6}" font-size="2.5" fill="#6b625a" text-anchor="middle">{s}</text>')
a(f'<path d="{head}" fill="none" stroke="#9a9086" stroke-width="0.3" stroke-dasharray="1.5 1"/>')
a('</g>')

# 折线 + 柄口
a(f'<line x1="72" y1="{F}" x2="99.5" y2="{F}" stroke="{INK}" stroke-width="0.35" stroke-dasharray="2 1.2"/>')
a(f'<line x1="110.5" y1="{F}" x2="138" y2="{F}" stroke="{INK}" stroke-width="0.35" stroke-dasharray="2 1.2"/>')
a(f'<line x1="99.5" y1="{F}" x2="110.5" y2="{F}" stroke="{RED}" stroke-width="0.8"/>')
a(f'<text x="164" y="{F-0.6}" font-size="2.8" fill="{INK}">← 虚线向后对折</text>')
a(f'<text x="164" y="{F+3.8}" font-size="2.8" fill="{RED}">红线剪开 1.1 cm，插柄</text>')

# ================= 柄条 =================
hx0, hx1, hy = 10, 200, 249
a(f'<rect x="{hx0}" y="{hy}" width="{hx1-hx0}" height="24" fill="#e6cf9e" stroke="{INK}" stroke-width="0.4"/>')
a(f'<rect x="{hx0}" y="{hy+24}" width="{hx1-hx0}" height="6" fill="#fff" stroke="{INK}" stroke-width="0.4"/>')
for yy_ in (hy + 8, hy + 16, hy + 24):
    a(f'<line x1="{hx0}" y1="{yy_}" x2="{hx1}" y2="{yy_}" stroke="#8a7f72" stroke-width="0.3" stroke-dasharray="2 1.2"/>')
for xn in (55, 100, 145, 190):   # 竹节
    a(f'<line x1="{xn}" y1="{hy}" x2="{xn}" y2="{hy+24}" stroke="#a88a52" stroke-width="0.7"/>')
a(f'<text x="{hx0+3}" y="{hy+13.2}" font-size="3.4" fill="#5c4a2a" font-weight="700">柄 · 沿虚线折成三棱柱</text>')
a(f'<text x="{hx0+3}" y="{hy+28.2}" font-size="2.6" fill="#6b625a">涂胶</text>')
a(f'<text x="{hx1-3}" y="{hy+13.2}" font-size="2.8" fill="#5c4a2a" text-anchor="end">这一头插进熊手 4 cm</text>')
a(f'<text x="{hx0+62}" y="{hy+13.2}" font-size="2.8" fill="#5c4a2a">（也可以不用纸柄，换一根一次性竹筷）</text>')

# ================= 做法 =================
steps = ["做法　① 200–250 g 卡纸，按 100% 打印（不要选「适合页面」）　② 沿灰色外框粗剪熊手，剪下柄条　③ 剪开折线中间的红线",
         "④ 柄条折成三棱柱粘好，或用一根竹筷　⑤ 熊手向后对折，内面涂满胶，柄从小口插进 4 cm，压平　⑥ 干后沿正面黑实线两层一起精剪",
         "每站结束时盖一个章，回到窗边盖最后一个。带回家。"]
for i, s_ in enumerate(steps):
    a(f'<text x="10" y="{284.5 + i*3.9}" font-size="2.6" fill="#5c544c">{s_}</text>')

a('</svg>')
open(sys.argv[1], "w", encoding="utf-8", newline="\n").write("\n".join(o))
