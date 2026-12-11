"""三件吉祥物 → GLB，原点在挂绳顶端（挂点），直接挂到熊手的 mount.* 空节点上。另拼一个「挂满的熊手」给审阅用。

  uv run ... python assets/tools/charms_tex.py      # 先生成形状和贴图
  /Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/charms.py

输出：
  assets/models/charm.red-heart.glb       纽约：被子上的红心，8 cm，微鼓的布垫，贴图是原作的土耳其红布和绗缝针脚
  assets/models/charm.sparrow-feather.glb 首尔：麻雀覆羽，10 cm，羽管朝上
  assets/models/charm.scarab.glb          伦敦：london.scarab 缩到 6 cm，背朝观众、头朝上
  assets/review/edo.kumade-full.glb       熊手 + 三件挂在各自挂点上（只给审阅用，不进应用）
每件都带一段 2 cm 的朱红挂绳。坐标：glTF，Y 上，正面朝 +Z，单位米。
"""
import math
import os
import pathlib
import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = pathlib.Path(os.path.dirname(os.path.abspath(__file__))).parents[1]
C = ROOT / "assets/charms"
M = ROOT / "assets/models"
CORD = 0.02
LIMIT = 9500

bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, tex=None, color=(1, 1, 1), rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    if tex:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(str(C / tex))
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*color, 1)
    return m


CORD_MAT = mat("cord", color=(0.55, 0.06, 0.05), rough=0.8)


def cord(coll):
    """挂绳：从原点往下 2 cm 的细绳，顶上一个小环。Blender 坐标（Z 上）。"""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.0012, radius2=0.0012, depth=CORD)
    bmesh.ops.translate(bm, vec=Vector((0, 0, -CORD / 2)), verts=bm.verts)
    ring = bmesh.ops.create_circle(bm, cap_ends=False, segments=12, radius=0.003)
    bmesh.ops.rotate(bm, verts=ring["verts"], cent=Vector(), matrix=Matrix.Rotation(math.pi / 2, 3, "X"))
    bmesh.ops.translate(bm, vec=Vector((0, 0, 0.0005)), verts=ring["verts"])
    me = bpy.data.meshes.new("cord")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(CORD_MAT)
    ob = bpy.data.objects.new("cord", me)
    coll.objects.link(ob)
    return ob


def decimate(ob, target):
    cur = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if cur > target:
        d = ob.modifiers.new("d", "DECIMATE")
        d.ratio = target / cur
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier="d")


def finish(coll, name):
    bpy.ops.object.select_all(action="DESELECT")
    objs = [o for o in coll.all_objects if o.type == "MESH"]
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    bpy.ops.object.shade_smooth()
    path = M / f"{name}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True, export_yup=True, export_apply=True)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    zs = [v.co.z for v in ob.data.vertices]
    xs = [v.co.x for v in ob.data.vertices]
    print(f"[charm] {name}  {tris} 面  宽 {max(xs) - min(xs):.3f}  高 {max(zs) - min(zs):.3f} m  {os.path.getsize(path) / 1e3:.0f} KB")
    return ob


def import_obj(path):
    before = set(bpy.data.objects)
    bpy.ops.wm.obj_import(filepath=str(path), forward_axis="NEGATIVE_Z", up_axis="Y")
    return [o for o in bpy.data.objects if o not in before][0]


made = {}
for name, obj, tex, rough in (("charm.red-heart", "heart.obj", "heart.png", 0.95),
                              ("charm.sparrow-feather", "feather.obj", "feather.png", 0.85)):
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    ob = import_obj(C / obj)
    for c in ob.users_collection:
        c.objects.unlink(ob)
    coll.objects.link(ob)
    ob.data.materials.clear()
    ob.data.materials.append(mat(name, tex, rough=rough))
    decimate(ob, LIMIT - 300)
    # 挂在绳子下面
    ob.location.z -= CORD
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.ops.object.transform_apply(location=True)
    cord(coll)
    made[name] = finish(coll, name)

# 圣甲虫：用 london.scarab（6.4 cm，头朝 +Z、平放）缩到 6 cm，立起来背朝观众、头朝上
coll = bpy.data.collections.new("charm.scarab")
bpy.context.scene.collection.children.link(coll)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(M / "london.scarab.glb"))
parts = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
for o in parts:
    for c in o.users_collection:
        c.objects.unlink(o)
    coll.objects.link(o)
    o.matrix_world = (Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Rotation(math.radians(-90), 4, "X") @ Matrix.Scale(0.060 / 0.064, 4)) @ o.matrix_world
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# 头（原 glTF +Z = Blender -Y）转 -90° 绕 X 后朝上；把顶端挪到绳子下端
top = max(v.co.z for o in parts for v in o.data.vertices)
cy = sum(v.co.y for o in parts for v in o.data.vertices) / sum(len(o.data.vertices) for o in parts)
for o in parts:
    o.data.transform(Matrix.Translation(Vector((0, -cy, -top - CORD))))
for o in [o for o in bpy.data.objects if o not in before and o.type != "MESH"]:
    bpy.data.objects.remove(o)
cord(coll)
made["charm.scarab"] = finish(coll, "charm.scarab")

# ============ 审阅用：挂满的熊手 ============
bpy.ops.object.select_all(action="DESELECT")
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(M / "edo.kumade.glb"))
mounts = {o.name: o.matrix_world.translation.copy() for o in bpy.data.objects if o not in before and o.name.startswith("mount.")}
print("挂点", {k: tuple(round(x, 3) for x in v) for k, v in mounts.items()})
keep = [o for o in bpy.data.objects if o not in before]
for mount, charm in (("mount.sparrow-feather", "charm.sparrow-feather"), ("mount.red-heart", "charm.red-heart"), ("mount.scarab", "charm.scarab")):
    src = made[charm]
    dup = src.copy()
    dup.data = src.data.copy()
    bpy.context.scene.collection.objects.link(dup)
    dup.location = mounts[mount]
    keep.append(dup)
bpy.ops.object.select_all(action="DESELECT")
for o in keep:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(ROOT / "assets/review/edo.kumade-full.glb"), export_format="GLB", use_selection=True, export_yup=True, export_apply=True)
print("[charm] assets/review/edo.kumade-full.glb")
