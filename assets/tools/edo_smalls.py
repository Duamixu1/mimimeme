"""江户站的手巾和熊手发簪（代码搭，贴图是 edo_smalls_tex.py 从广重原作裁的），不受光，和窗户一个画法。

  /Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/edo_smalls.py

  assets/models/edo.towel.glb     手巾：一截平铺在窗台上，从窗台前沿折下来垂 26 cm，下半截有几道褶。宽 9 cm。
                                  原点 = 窗台前沿上的折点（放在窗台前沿、x 随意；原作里它在白猫和漱口碗之间）。
  assets/models/edo.hairpins.glb  一张纸上的一排熊手形发簪，平放在地上（原作：屋里左下角的榻榻米上），约 22 × 25 cm。
                                  节点 `hairpins.paper`（纸和全部簪子）+ `pin.pulled`（被抽出来看过的那一支，单独一层、高 2 mm），
                                  剧本 edo-05「抽出来的那一支最亮」时头显只让 pin.pulled 亮。原点在纸的中心底面。
坐标：glTF，Y 上，观众在 +Z，单位米。
"""
import math
import os
import pathlib
import bmesh
import bpy
from mathutils import Vector

ROOT = pathlib.Path(os.path.dirname(os.path.abspath(__file__))).parents[1]
TEX = ROOT / "assets/edo/tex"
OUT = ROOT / "assets/models"
bpy.ops.wm.read_factory_settings(use_empty=True)


def unlit(name, tex, alpha=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    out = nt.nodes["Material Output"]
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = bpy.data.images.load(str(TEX / tex))
    bg = nt.nodes.new("ShaderNodeBackground")
    nt.links.new(tn.outputs["Color"], bg.inputs["Color"])
    if alpha:
        mix = nt.nodes.new("ShaderNodeMixShader")
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        nt.links.new(tn.outputs["Alpha"], mix.inputs["Fac"])
        nt.links.new(tr.outputs["BSDF"], mix.inputs[1])
        nt.links.new(bg.outputs["Background"], mix.inputs[2])
        nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
        # 告诉导出器这是透明材质（glTF alphaMode BLEND），同 edo_scene.py 的远景地面层
        for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
            if hasattr(m, attr):
                try:
                    setattr(m, attr, val)
                except Exception:  # noqa: BLE001
                    pass
    else:
        nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    return m


def grid_obj(name, P, UV, nu, nv, mat, coll):
    """P(i, j) → 坐标，UV(i, j) → (u, v)；i 沿宽 0..nu，j 沿长 0..nv。"""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    vs = [[bm.verts.new(P(i, j)) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            f = bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]))
            for l, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                l[uvl].uv = UV(a, b)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def export(coll, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in coll.objects:
        o.select_set(True)
    path = OUT / f"{name}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                              export_image_format="AUTO")
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in coll.objects)
    print(f"[smalls] {name}  {tris} 面  {os.path.getsize(path) / 1e3:.0f} KB")


# ---------------- 手巾 ----------------
# 路径（Blender：Z 上，观众在 -Y）：窗台上平铺 7 cm（从 +Y 往前到折点）→ 绕窗台前沿折下（半径 1.2 cm）→ 垂下 26 cm
W, FLAT, R, HANG = 0.09, 0.07, 0.012, 0.26
L = FLAT + math.pi / 2 * R + HANG
NU, NV = 12, 60


def towel_path(s):
    """s 从 0（窗台上的那一端）到 L（下面的布头）；返回中线上的 (y, z) 和这一点「往下垂」的程度 0..1。"""
    if s <= FLAT:
        return FLAT - s, 0.0015, 0.0
    if s <= FLAT + math.pi / 2 * R:
        a = (s - FLAT) / R
        return -R * math.sin(a), -R * (1 - math.cos(a)) + 0.0015, 0.0
    t = (s - FLAT - math.pi / 2 * R) / HANG
    return -R - 0.012 * math.sin(t * math.pi * 0.8), -R - t * HANG, t


def towel_P(i, j):
    s = L * j / NV
    x = (i / NU - 0.5) * W
    y, z, t = towel_path(s)
    # 垂下的部分：几道竖褶（往前后起伏），越往下越明显；下摆略微张开
    y -= 0.008 * t * math.sin(2 * math.pi * x / 0.045 + 0.6)
    x *= 1 + 0.12 * t
    return (x, y, z)


coll = bpy.data.collections.new("edo.towel")
bpy.context.scene.collection.children.link(coll)
grid_obj("towel", towel_P, lambda i, j: (i / NU, 1 - j / NV), NU, NV, unlit("towel", "towel.png"), coll)
export(coll, "edo.towel")

# ---------------- 发簪 ----------------
# 原图 408 × 355 px；簪子露出来那一截约 185 px ≈ 10 cm → 0.55 mm/px；原作是俯斜着画的，前后方向放大 1.3 补回透视
PX = 0.00055
WX, WY = 408 * PX, 355 * PX * 1.3
coll = bpy.data.collections.new("edo.hairpins")
bpy.context.scene.collection.children.link(coll)


def card(name, tex, z):
    # 图的上边 = 离观众远（+Y）
    return grid_obj(name, lambda i, j: ((i - 0.5) * WX, (j - 0.5) * WY, z), lambda i, j: (i, j), 1, 1, unlit(name, tex, alpha=True), coll)


card("hairpins.paper", "hairpins.png", 0.001)
card("pin.pulled", "hairpin-pulled.png", 0.003)
export(coll, "edo.hairpins")

# Blender 不给不受光材质写 alphaMode，导出后补上（纸和簪子用 MASK：平放在地上，免得透明排序出错）
import subprocess, sys  # noqa: E402
subprocess.run([sys.executable if sys.executable.endswith("python3") else "python3", str(ROOT / "assets/tools/gltf_alpha.py"),
                str(OUT / "edo.hairpins.glb"), "hairpins.paper=MASK:0.5", "pin.pulled=MASK:0.5"], check=False)
