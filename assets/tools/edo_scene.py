"""江户站的窗户和窗外远景，按广重原作的比例用代码搭，贴图全部从原作裁（assets/edo/tex/，由 edo_view.py 生成）。

  /Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/edo_scene.py

输出：
  assets/models/edo.lattice-window.glb   窗：左灰柱、竖格 6 根、横格 2 根、窗框、窗台、窗台下深蓝墙、右障子
  assets/models/edo.view.glb             窗外：天空层（远）+ 地面层（近，带透明），两层错开做视差

坐标（导出后，glTF）：Y 朝上，观众在 +Z，单位米，原点在窗台正下方的地面。
尺寸对齐头显占位（pico/.../stage/Props.kt 的 edo()）：总高 1.90 m（ModelSlots 按 1.9 m 缩放），窗台面 0.92 m，
窗洞宽 1.10 m、高到 1.80 m。原作的窗洞更高（宽高比约 1 : 1.2），为了和占位、白猫的位置一致做了压低。
远景两层的原点也在窗台正下方地面，直接和窗户放在同一个位置。
"""
import json
import math
import os
import pathlib
import bmesh
import bpy
from mathutils import Vector

ROOT = pathlib.Path(bpy.path.abspath("//")) if bpy.data.filepath else pathlib.Path(__file__).resolve().parents[2]
ROOT = pathlib.Path(os.path.dirname(os.path.abspath(__file__))).parents[1]
TEX = ROOT / "assets/edo/tex"
OUT = ROOT / "assets/models"

# ---- 尺寸（米）。Blender 里 Z 朝上，观众在 -Y（导出后 = glTF +Z）----
W = 1.10            # 窗洞宽
SILL = 0.92         # 窗台面高
TOP = 1.80          # 窗洞上沿
H = 1.90            # 总高
BAR = 0.036         # 竖格截面
# 竖格在原作窗洞里的横向位置（窗洞宽 1841 px 内的中心，量过的）
BAR_X = [240, 545, 850, 1150, 1460, 1765]
# 横格：原作里在窗洞高度 44% / 51% 处（从上往下量）；两根都在竖格后面
HBAR_Z = [TOP - 0.44 * (TOP - SILL), TOP - 0.51 * (TOP - SILL)]

bpy.ops.wm.read_factory_settings(use_empty=True)
mats = {}


def mat(name, tex=None, color=None, alpha=False, unlit=True):
    key = (name, tex)
    if key in mats:
        return mats[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.9
    if tex:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(str(TEX / tex))
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha:
            nt.links.new(tn.outputs["Alpha"], bsdf.inputs["Alpha"])
            m.blend_method = "BLEND" if hasattr(m, "blend_method") else None
    elif color:
        bsdf.inputs["Base Color"].default_value = (*color, 1)
    if unlit:
        # glTF 导出会把「只有 Emission / Background」的材质识别成 KHR_materials_unlit：远景不受光
        out = nt.nodes["Material Output"]
        nt.nodes.remove(bsdf)
        bg = nt.nodes.new("ShaderNodeBackground")
        if tex:
            nt.links.new(tn.outputs["Color"], bg.inputs["Color"])
        else:
            bg.inputs["Color"].default_value = (*color, 1)
        if alpha:
            mix = nt.nodes.new("ShaderNodeMixShader")
            tr = nt.nodes.new("ShaderNodeBsdfTransparent")
            nt.links.new(tn.outputs["Alpha"], mix.inputs["Fac"])
            nt.links.new(tr.outputs["BSDF"], mix.inputs[1])
            nt.links.new(bg.outputs["Background"], mix.inputs[2])
            nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
        else:
            nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    mats[key] = m
    return m


def box(name, size, center, faces, coll):
    """长方体。faces: {'front','back','left','right','top','bottom'} → 材质；缺省用 faces['*']。
    每个面的 UV 铺满 [0,1]（贴图是按面的长宽比裁的），竖面 V 朝上。"""
    sx, sy, sz = size
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    uv = bm.loops.layers.uv.new("UVMap")
    order = []
    for f in bm.faces:
        n = f.normal
        if n.z > 0.9: k, ax = "top", (0, 1)
        elif n.z < -0.9: k, ax = "bottom", (0, 1)
        elif n.y < -0.9: k, ax = "front", (0, 2)
        elif n.y > 0.9: k, ax = "back", (0, 2)
        elif n.x < -0.9: k, ax = "left", (1, 2)
        else: k, ax = "right", (1, 2)
        m = faces.get(k, faces.get("*"))
        if m.name not in [x.name for x in order]:
            order.append(m)
        f.material_index = [x.name for x in order].index(m.name)
        cs = [l.vert.co for l in f.loops]
        lo = [min(c[i] for c in cs) for i in ax]
        hi = [max(c[i] for c in cs) for i in ax]
        flip = k in ("back", "left")  # 从外面看时 U 朝右
        for l in f.loops:
            u = (l.vert.co[ax[0]] - lo[0]) / max(1e-6, hi[0] - lo[0])
            v = (l.vert.co[ax[1]] - lo[1]) / max(1e-6, hi[1] - lo[1])
            l[uv].uv = (1 - u if flip else u, v)
    bm.to_mesh(me)
    bm.free()
    for m in order:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def collection(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


def export(coll, path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in coll.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                              export_image_format="AUTO", export_yup=True, export_apply=True)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in coll.objects)
    print(f"[edo] {path.name}  {tris} 面  {os.path.getsize(path) / 1e6:.2f} MB")
    return tris


# ================= 窗户 =================
win = collection("edo.lattice-window")
front_bar, side_bar = mat("bar-front", "bar-front.jpg"), mat("bar-side", "bar-side.jpg")
wood_dark = mat("wood-dark", color=(0.12, 0.08, 0.06))
# 窗台：前沿是原作里那几道刻线，台面是桃色
box("sill", (W + 0.40, 0.30, 0.06), (0, -0.10, SILL - 0.03),
    {"top": mat("sill-top", "sill-top.jpg"), "front": mat("sill-edge", "sill-edge.jpg"), "*": mat("sill-top", "sill-top.jpg")}, win)
# 窗台下：深蓝墙，白色纹样（原作窗台下那一片）
box("below", (W + 0.40, 0.04, SILL - 0.06), (0, 0.02, (SILL - 0.06) / 2),
    {"front": mat("below", "below.jpg"), "*": wood_dark}, win)
# 窗框：左右立框（侧面橙、正面桃）、上框
for sx in (-1, 1):
    box(f"jamb.{'L' if sx < 0 else 'R'}", (0.05, 0.08, TOP - SILL), (sx * (W / 2 + 0.025), 0, (SILL + TOP) / 2),
        {"front": front_bar, "*": side_bar}, win)
box("head", (W + 0.10, 0.08, H - TOP), (0, 0, (TOP + H) / 2), {"front": front_bar, "*": side_bar}, win)
# 竖格：正面桃色、侧面橙色（原作里一根格子就是这样两条色）
for i, px in enumerate(BAR_X):
    x = (px / 1841 - 0.5) * W
    box(f"bar.v{i}", (BAR, BAR, TOP - SILL), (x, 0, (SILL + TOP) / 2), {"front": front_bar, "back": front_bar, "*": side_bar}, win)
# 横格：在竖格后面
for j, z in enumerate(HBAR_Z):
    box(f"bar.h{j}", (W, BAR * 0.8, BAR * 0.8), (0, BAR, z), {"front": front_bar, "back": front_bar, "*": side_bar}, win)
# 右边障子、左边灰色暗纹柱（从地面到顶）
box("shoji", (0.30, 0.05, H), (W / 2 + 0.07 + 0.15, 0.03, H / 2), {"front": mat("shoji", "shoji.jpg"), "*": mat("shoji", "shoji.jpg")}, win)
box("pillar", (0.16, 0.12, H), (-(W / 2 + 0.07 + 0.08), 0.0, H / 2), {"front": mat("pillar", "pillar.jpg"), "*": mat("pillar", "pillar.jpg")}, win)
win_tris = export(win, OUT / "edo.lattice-window.glb")

# ================= 窗外远景 =================
# 两层竖着的平面。原点在窗台正下方的地面，平面在窗户后面（glTF 的 -Z）。
# 地面层近（窗后 0.6 m），天空层远（窗后 1.6 m），观众左右走时两层错开。
# 地平线放在 1.45 m（站着的人眼略低处、窗洞中上），和原作里地平线在窗洞里的位置差不多。
view = collection("edo.view")
info = json.loads((TEX / "view.json").read_text())
hf, pad = info["horizon_frac"], info["pad_frac"]
aspect = info["src_h"] / info["src_w"]            # 原图窗洞部分的高宽比
HORIZON_Z = 1.45


def plane(name, img, mat_, dist, width_core, rows=(0.0, 1.0)):
    """width_core：原图窗洞那部分在这一层上的宽度；左右各多出 pad（镜像补的）。
    rows：这张贴图是原图的哪几行（占比），地面层只裁了地平线到窗台那一段。"""
    w_total = width_core * (1 + 2 * pad)
    full_h = width_core * aspect
    full_top = HORIZON_Z + hf * full_h
    top = full_top - rows[0] * full_h
    h = (rows[1] - rows[0]) * full_h
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    vs = [bm.verts.new((x, dist, z)) for x, z in ((-w_total / 2, top - h), (w_total / 2, top - h), (w_total / 2, top), (-w_total / 2, top))]
    f = bm.faces.new(vs)
    uv = bm.loops.layers.uv.new("UVMap")
    for l, (u, v) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        l[uv].uv = (u, v)
    # 法线朝观众（-Y）
    if f.normal.y > 0:
        f.normal_flip()
        for l in f.loops:
            pass
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat_)
    ob = bpy.data.objects.new(name, me)
    view.objects.link(ob)
    return ob


# 宽度按「从窗前 0.8 m 看过窗洞能看到多宽」放大，保证窗洞里看到的构图和原作差不多
EYE = 0.8
plane("view.sky", "view-sky.jpg", mat("view-sky", "view-sky.jpg", unlit=True), 1.6, W * (EYE + 1.6) / EYE)
plane("view.land", "view-land.png", mat("view-land", "view-land.png", alpha=True, unlit=True), 0.6, W * (EYE + 0.6) / EYE, info["land_rows"])
view_tris = export(view, OUT / "edo.view.glb")

(ROOT / "assets/reports").mkdir(exist_ok=True)
(ROOT / "assets/reports/edo.scene.json").write_text(json.dumps({
    "edo.lattice-window": {"tris": win_tris, "height_m": H, "sill_m": SILL, "opening": [W, TOP - SILL]},
    "edo.view": {"tris": view_tris, "layers": {"sky": {"behind_window_m": 1.6}, "land": {"behind_window_m": 0.6}}, "horizon_m": HORIZON_Z},
}, ensure_ascii=False, indent=1))

# Blender 不给不受光材质写 alphaMode，导出后补上（远景地面层上沿是透明的）
import subprocess  # noqa: E402
subprocess.run(["python3", str(ROOT / "assets/tools/gltf_alpha.py"), str(OUT / "edo.view.glb"), "view-land=BLEND"], check=False)
