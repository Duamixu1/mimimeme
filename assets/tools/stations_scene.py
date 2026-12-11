"""首尔、纽约、伦敦三站的布景（代码搭，不花积分），贴图来自 stations_tex.py。

  /Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/stations_scene.py

输出 assets/models/：
  america.quilt-frame.glb  绗缝架：两个支架、两根长杆（上面卷着被子）、两根带木销的横撑；高 0.95 m（头显按 0.95 加载）
  america.quilt-top.glb    绷在架子上的被面：1.40 × 0.92 m，大都会《猫纹贴布被》正中一段；原点在被面中心底面
  london.plinth.glb        展台：白色台座 + 黑色底板 + 波浪形木座（照片 london-cat.jpg），木座顶面 0.95 m = 猫像的位置
  london.glass.glb         玻璃罩 0.50 × 0.55 × 0.50 m + 金属顶边；单独一个文件，头显让它「消失」时整体隐藏
  seoul.backdrop.glb       画框底 2.0 × 2.3 m：绢底 + 原作款印（不受光）
  newyork.backdrop.glb     画框底 2.2 × 1.6 m：深夜的墙上挂着整张原作被子（不受光）
  london.backdrop.glb      画框底 2.2 × 1.8 m：大英博物馆 Room 4，压成黎明前的冷光（不受光）
坐标：glTF，Y 朝上，观众在 +Z，单位米；原点都在底面中心（画框底是竖着的板，原点在下沿中点）。
"""
import json
import math
import os
import pathlib
import bmesh
import bpy
from mathutils import Vector

ROOT = pathlib.Path(os.path.dirname(os.path.abspath(__file__))).parents[1]
A = ROOT / "assets"
OUT = A / "models"
bpy.ops.wm.read_factory_settings(use_empty=True)
_mats = {}


def mat(name, tex=None, color=(1, 1, 1), unlit=False, rough=0.8, alpha=None, metal=0.0):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    out = nt.nodes["Material Output"]
    src = None
    if tex:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(str(A / tex))
        src = tn.outputs["Color"]
    if unlit:
        nt.nodes.remove(bsdf)
        bg = nt.nodes.new("ShaderNodeBackground")
        if src:
            nt.links.new(src, bg.inputs["Color"])
        else:
            bg.inputs["Color"].default_value = (*color, 1)
        nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    else:
        if src:
            nt.links.new(src, bsdf.inputs["Base Color"])
        else:
            bsdf.inputs["Base Color"].default_value = (*color, 1)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if alpha is not None:
            bsdf.inputs["Alpha"].default_value = alpha
            for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
                if hasattr(m, attr):
                    try:
                        setattr(m, attr, val)
                    except Exception:  # noqa: BLE001
                        pass
    _mats[name] = m
    return m


def obj_from_bm(name, bm, mats, coll):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def box(name, size, center, m, coll, uv_scale=None):
    """长方体，每个面 UV 铺满；uv_scale=(米/贴图一格) 时按米平铺（木纹用）。Blender 坐标：Z 上，观众在 -Y。"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        ax = (0, 1) if abs(n.z) > 0.9 else ((0, 2) if abs(n.y) > 0.9 else (1, 2))
        # 长边当 U（木纹顺着长边）
        cs = [l.vert.co for l in f.loops]
        ext = [max(c[i] for c in cs) - min(c[i] for c in cs) for i in ax]
        if ext[1] > ext[0]:
            ax = (ax[1], ax[0])
        lo = [min(c[i] for c in cs) for i in ax]
        hi = [max(c[i] for c in cs) for i in ax]
        for l in f.loops:
            if uv_scale:
                u = (l.vert.co[ax[0]] - lo[0]) / uv_scale[0]
                v = (l.vert.co[ax[1]] - lo[1]) / uv_scale[1]
            else:
                u = (l.vert.co[ax[0]] - lo[0]) / max(1e-6, hi[0] - lo[0])
                v = (l.vert.co[ax[1]] - lo[1]) / max(1e-6, hi[1] - lo[1])
            l[uv].uv = (u, v)
    return obj_from_bm(name, bm, [m], coll)


def cyl(name, r, p0, p1, m, coll, seg=16, uv_u=1.0, uv_v=1.0):
    """沿 p0→p1 的圆柱。U 绕一圈（0..uv_u），V 沿长度（0..uv_v）。"""
    p0, p1 = Vector(p0), Vector(p1)
    axis = (p1 - p0)
    L = axis.length
    d = axis.normalized()
    a = d.orthogonal().normalized()
    b = d.cross(a)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rings = []
    for e in (0, 1):
        c = p0 + axis * e
        rings.append([bm.verts.new(c + (a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * r) for k in range(seg)])
    for k in range(seg):
        k2 = (k + 1) % seg
        f = bm.faces.new((rings[0][k], rings[0][k2], rings[1][k2], rings[1][k]))
        for l, (u, v) in zip(f.loops, ((k / seg, 0), ((k + 1) / seg, 0), ((k + 1) / seg, 1), (k / seg, 1))):
            l[uv].uv = (u * uv_u, v * uv_v)
    for ring in (rings[0][::-1], rings[1]):
        f = bm.faces.new(ring)
        for l in f.loops:
            l[uv].uv = (0.5, 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(name, bm, [m], coll)


def panel(name, w, h, m, coll, y=0.0, z0=0.0):
    """竖着的板（朝观众 -Y），原点在下沿中点。"""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    vs = [bm.verts.new(v) for v in ((-w / 2, y, z0), (w / 2, y, z0), (w / 2, y, z0 + h), (-w / 2, y, z0 + h))]
    f = bm.faces.new(vs)
    for l, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        l[uv].uv = t
    if f.normal.y > 0:
        bmesh.ops.reverse_faces(bm, faces=[f])
    return obj_from_bm(name, bm, [m], coll)


def collection(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


report = {}


def export(coll):
    bpy.ops.object.select_all(action="DESELECT")
    for o in coll.all_objects:
        o.select_set(True)
    path = OUT / f"{coll.name}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                              export_image_format="AUTO", export_yup=True, export_apply=True)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in coll.all_objects if o.type == "MESH")
    zs = [(o.matrix_world @ v.co).z for o in coll.all_objects if o.type == "MESH" for v in o.data.vertices]
    report[coll.name] = {"tris": tris, "height_m": round(max(zs) - min(zs), 3), "bytes": os.path.getsize(path)}
    print(f"[scene] {path.name}  {tris} 面  高 {max(zs) - min(zs):.3f} m  {os.path.getsize(path) / 1e6:.2f} MB")


# ===================== 纽约：绗缝架 =====================
# 参考：威尔士国家博物馆 1887 年 Mari Lewis 的绗缝架——两根长杆 + 两根短横撑，横撑上开孔、用木销卡住长杆，可以调宽窄；
# 架子搁在两个支架上。被子两头卷在长杆上，中间绷平。
qf = collection("america.quilt-frame")
wood = mat("wood", "newyork/tex/wood.jpg", rough=0.75)
roll = mat("quilt-roll", "newyork/tex/quilt-roll.jpg", rough=0.95)
RAIL_Z, RAIL_Y, RAIL_L = 0.895, 0.48, 1.90   # 长杆高度、前后位置（Blender 的 ±Y）、长度
for sy in (-1, 1):
    cyl(f"rail.{'F' if sy < 0 else 'B'}", 0.028, (-RAIL_L / 2, sy * RAIL_Y, RAIL_Z), (RAIL_L / 2, sy * RAIL_Y, RAIL_Z), wood, qf, seg=12, uv_v=6)
    # 卷在杆上的被子：比杆粗，比被面略宽
    cyl(f"roll.{'F' if sy < 0 else 'B'}", 0.055, (-0.72, sy * RAIL_Y, RAIL_Z), (0.72, sy * RAIL_Y, RAIL_Z), roll, qf, seg=20, uv_u=1.0, uv_v=1.0)
for sx in (-1, 1):
    x = sx * 0.80
    # 横撑：扁木条，两头各一个木销
    box(f"stretcher.{sx}", (0.05, 1.18, 0.024), (x, 0, RAIL_Z - 0.04), wood, qf, uv_scale=(0.6, 0.15))
    for sy in (-1, 1):
        cyl(f"peg.{sx}.{sy}", 0.008, (x, sy * (RAIL_Y + 0.05), RAIL_Z - 0.07), (x, sy * (RAIL_Y + 0.05), RAIL_Z + 0.02), wood, qf, seg=8)
    # 支架：从侧面看是 A 字形（两条腿往前后张开）+ 顶上一根横木 + 腿间一根拉撑
    top_z = RAIL_Z - 0.052
    box(f"trestle.top.{sx}", (0.06, 1.10, 0.04), (x, 0, top_z - 0.02), wood, qf, uv_scale=(0.6, 0.15))
    for sy in (-1, 1):
        cyl(f"trestle.leg.{sx}.{sy}", 0.018, (x, sy * 0.30, top_z - 0.03), (x, sy * 0.46, 0.0), wood, qf, seg=8, uv_v=3)
    cyl(f"trestle.brace.{sx}", 0.012, (x, -0.38, 0.18), (x, 0.38, 0.18), wood, qf, seg=8, uv_v=3)
export(qf)

# 被面：绷在两根卷布之间（头显把它放在 quilt 组里，y=0.9、往观众倾斜 15°）
qt = collection("america.quilt-top")
qtop = mat("quilt-top", "newyork/tex/quilt-top.jpg", rough=0.95)
box("quilt.top", (1.40, 0.92, 0.006), (0, 0, 0.003), qtop, qt)
export(qt)

# ===================== 伦敦：展台、玻璃罩 =====================
pl = collection("london.plinth")
white = mat("plinth-white", color=(0.86, 0.85, 0.82), rough=0.6)
black = mat("base-black", color=(0.03, 0.03, 0.035), rough=0.35)
walnut = mat("walnut", "newyork/tex/wood.jpg", rough=0.5)
box("plinth", (0.55, 0.55, 0.83), (0, 0, 0.415), white, pl)
box("base", (0.42, 0.30, 0.05), (0, 0, 0.855), black, pl)
# 波浪形木座：顶面轮廓前沿是一个 S 形起伏（照片里木座正面是波浪），挤出 7 cm
bm = bmesh.new()
uvl = bm.loops.layers.uv.new("UVMap")
W_, D_, H_ = 0.34, 0.22, 0.07
outline = []
N = 24
for k in range(N + 1):                       # 前沿（-Y），从左到右，S 形
    x = -W_ / 2 + W_ * k / N
    outline.append((x, -D_ / 2 + 0.025 * math.sin(2 * math.pi * k / N)))
outline += [(W_ / 2, D_ / 2), (-W_ / 2, D_ / 2)]
bot = [bm.verts.new((x, y, 0.88)) for x, y in outline]
top = [bm.verts.new((x, y, 0.88 + H_)) for x, y in outline]
bm.faces.new(bot[::-1])
bm.faces.new(top)
for i in range(len(outline)):
    j = (i + 1) % len(outline)
    bm.faces.new((bot[i], bot[j], top[j], top[i]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
for f in bm.faces:
    for l in f.loops:
        co = l.vert.co
        l[uvl].uv = ((co.x + co.y) / 0.6, co.z / 0.15) if abs(f.normal.z) < 0.5 else (co.x / 0.6, co.y / 0.15)
obj_from_bm("stand", bm, [walnut], pl)
# 展签：台座正面一块米色小牌（字由头显用 UI 写，这里只给牌子）
box("label", (0.20, 0.006, 0.07), (0, -0.278, 0.72), mat("label", color=(0.91, 0.89, 0.83), rough=0.7), pl)
export(pl)

gl = collection("london.glass")
glass = mat("glass", color=(0.85, 0.93, 0.95), rough=0.05, alpha=0.12)
steel = mat("steel", color=(0.62, 0.64, 0.66), rough=0.35, metal=0.9)
GW, GH = 0.50, 0.55
for name, size, c in (("glass.F", (GW, 0.008, GH), (0, -GW / 2, GH / 2)), ("glass.B", (GW, 0.008, GH), (0, GW / 2, GH / 2)),
                      ("glass.L", (0.008, GW, GH), (-GW / 2, 0, GH / 2)), ("glass.R", (0.008, GW, GH), (GW / 2, 0, GH / 2)),
                      ("glass.T", (GW, GW, 0.008), (0, 0, GH))):
    box(name, size, c, glass, gl)
for name, size, c in (("rim.F", (GW + 0.01, 0.012, 0.012), (0, -GW / 2, GH)), ("rim.B", (GW + 0.01, 0.012, 0.012), (0, GW / 2, GH)),
                      ("rim.L", (0.012, GW + 0.01, 0.012), (-GW / 2, 0, GH)), ("rim.R", (0.012, GW + 0.01, 0.012), (GW / 2, 0, GH))):
    box(name, size, c, steel, gl)
export(gl)

# ===================== 三个画框底 =====================
for name, tex, w, h in (("seoul.backdrop", "seoul/tex/silk.jpg", 2.0, 2.3),
                        ("newyork.backdrop", "newyork/tex/backdrop.jpg", 2.2, 1.6),
                        ("london.backdrop", "london/tex/room4.jpg", 2.2, 1.8)):
    c = collection(name)
    panel(name, w, h, mat(name, tex, unlit=True), c)
    export(c)

(A / "reports/stations.scene.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
