"""Rig a cat in Blender ourselves: Tripo retopology mesh + skeleton from assets/rigs/<slot>.json + auto weights + actions → GLB.

Why we don't use Tripo's rig: its "head" bones are actually at the shoulders, there's no bone in the head, no jaw or ears,
and the front legs hang off the same bone; its walk cycle is also wrong. Here we build our own skeleton by cat anatomy:
  root → pelvis → spine1 → spine2 → chest → neck → head (→ jaw, ear.L/R)
  pelvis → tail1 → tail2;  chest → scapula → upperarm → forearm → fpaw (front legs);  pelvis → thigh → shin → hpaw (hind legs)
Weights come from Blender's heat-diffusion auto weights (the mesh must be closed; Tripo's retopology is closed).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --python assets/tools/cat_rig_build.py -- --spec assets/rigs/cat.ukiyo-white.json --measure          # print profile for picking joint positions
  $B -b --python assets/tools/cat_rig_build.py -- --spec ... --poses assets/review/shots/rig                 # render test poses
  $B -b --python assets/tools/cat_rig_build.py -- --spec ... --out assets/models/cat.ukiyo-white.glb [--hd ...]

Actions are in cat_actions.py (same folder). The exported glTF: Y up, cat faces +Z, origin on the ground between the feet; animations named by action id.
"""
import sys
import os
import json
import math
import argparse
import importlib
import bpy
import numpy as np
from mathutils import Matrix, Vector, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--spec', required=True)
ap.add_argument('--measure', action='store_true')
ap.add_argument('--poses', default='', help='folder for test-pose renders')
ap.add_argument('--out', default='')
ap.add_argument('--hd', default='', help='also export a high-detail version (4096 textures) with the same skeleton and actions')
ap.add_argument('--tex', type=int, default=2048)
ap.add_argument('--actions', default='all', help='comma-separated action ids, or all')
ap.add_argument('--preview', default='', help='render action frames: walk:0,8,15,23;sit:0,33  (semicolon between actions)')
ap.add_argument('--preview-dir', default='')
ap.add_argument('--blend', default='', help='also save a .blend for manual tweaking')
a = ap.parse_args(argv)
spec = json.load(open(a.spec))


# ---------- mesh: import, orient, scale ----------
def load_mesh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    src = os.path.join(ROOT, spec['source'])
    (bpy.ops.import_scene.fbx if src.lower().endswith('.fbx') else bpy.ops.import_scene.gltf)(filepath=src)
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.parent = None
    o.data.transform(o.matrix_world)
    o.matrix_world = Matrix()
    for g in list(o.vertex_groups):
        o.vertex_groups.remove(g)
    me = o.data
    P = np.array([v.co[:] for v in me.vertices])
    ext = P.max(0) - P.min(0)
    ax = 0 if ext[0] > ext[1] else 1
    top = P[P[:, 2] > P[:, 2].min() + 0.85 * ext[2]]          # ears are at the front
    sign = 1 if top[:, ax].mean() > P[:, ax].mean() else -1
    ang = {(0, 1): -math.pi / 2, (0, -1): math.pi / 2, (1, 1): math.pi, (1, -1): 0}[(ax, sign)]
    me.transform(Matrix.Rotation(ang, 4, 'Z'))
    P = np.array([v.co[:] for v in me.vertices])
    k = spec['height'] / (P[:, 2].max() - P[:, 2].min())
    me.transform(Matrix.Scale(k, 4))
    P = np.array([v.co[:] for v in me.vertices])
    feet = P[P[:, 2] < P[:, 2].min() + spec['height'] * 0.04]
    c = (feet.min(0) + feet.max(0)) / 2
    me.transform(Matrix.Translation(Vector((-c[0], -c[1], -P[:, 2].min()))))
    me.update()
    o.name = os.path.splitext(os.path.basename(a.spec))[0]
    # 面数上限（猫 2 万三角面）：Tripo 重拓扑出来略超时，轻微塌陷减面
    limit = spec.get('max_tris', 19500)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if tris > limit:
        bpy.context.view_layer.objects.active = o
        d = o.modifiers.new('dec', 'DECIMATE')
        d.decimate_type = 'COLLAPSE'
        d.ratio = limit / tris
        bpy.ops.object.modifier_apply(modifier='dec')
        print('[mesh] 减面', tris, '→', sum(len(p.vertices) - 2 for p in me.polygons))
    return o


def setup_material(o, tex):
    imgs = {im.name.lower(): im for im in bpy.data.images}

    def find(key):
        return next((im for n, im in imgs.items() if key in n), None)
    base, nrm, rough = find('basecolor'), find('normal'), find('roughness')
    mat = bpy.data.materials.new(o.name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    # roughness uses a constant: a roughness map gets packed by the glTF exporter into a metallicRoughness texture, the blue channel is read as metalness, and the cat turns chrome
    bsdf.inputs['Roughness'].default_value = spec.get('roughness', 0.84)
    for im, sock, cs in ((base, 'Base Color', 'sRGB'), (nrm, 'Normal', 'Non-Color')):
        if not im:
            continue
        # Scale the original image in place (the exporter uses the scaled pixels; copy() / images.new() in background mode gives empty pixels).
        # Names can't contain dots: the exporter cuts at the dot, the two textures become the same "cat", and the base color gets replaced by the normal map.
        w, h = im.size
        k = min(1.0, tex / max(w, h))
        if k < 1:
            im.scale(max(1, round(w * k)), max(1, round(h * k)))
        # Write the scaled pixels to a new file, then load it back as a fresh image and pack it: FBX textures are embedded originals,
        # and renaming or saving in place still leaves the 4096 original bytes in the export. Names can't contain dots (the exporter cuts at the dot, both textures become "cat").
        import tempfile
        name = f'{o.name.replace(".", "-")}-{sock.lower().replace(" ", "")}'
        path = os.path.join(tempfile.gettempdir(), name + '.jpg')
        im.save(filepath=path, quality=92)
        im = bpy.data.images.load(path)
        im.name = name
        im.colorspace_settings.name = cs
        im.pack()
        tn = nt.nodes.new('ShaderNodeTexImage')
        tn.image = im
        if sock == 'Normal':
            nm = nt.nodes.new('ShaderNodeNormalMap')
            nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
            nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
        elif sock == 'Roughness':
            sep = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(tn.outputs['Color'], sep.inputs['Color'])
            nt.links.new(sep.outputs['Red'], bsdf.inputs['Roughness'])
        else:
            nt.links.new(tn.outputs['Color'], bsdf.inputs[sock])
    bsdf.inputs['Metallic'].default_value = 0.0
    o.data.materials.clear()
    o.data.materials.append(mat)


# ---------- skeleton ----------
def bone_list():
    out = []
    names = {b[0] for b in spec['bones']}
    for name, h, t, parent, deform in spec['bones']:
        out.append((name, h, t, parent, deform))
        if name.endswith('.L') and name[:-2] + '.R' not in names:
            mir = lambda p: [-p[0], p[1], p[2]]
            par = parent[:-2] + '.R' if parent and parent.endswith('.L') else parent
            out.append((name[:-2] + '.R', mir(h), mir(t), par, deform))
    return out


def build_armature(mesh):
    arm = bpy.data.armatures.new('rig')
    ao = bpy.data.objects.new('rig', arm)
    bpy.context.collection.objects.link(ao)
    bpy.context.view_layer.objects.active = ao
    bpy.ops.object.mode_set(mode='EDIT')
    for name, h, t, parent, deform in bone_list():
        eb = arm.edit_bones.new(name)
        eb.head, eb.tail = Vector(h), Vector(t)
        eb.roll = 0
        eb.use_deform = deform
        if parent:
            eb.parent = arm.edit_bones[parent]
            eb.use_connect = (Vector(arm.edit_bones[parent].tail) - eb.head).length < 1e-4
    bpy.ops.object.mode_set(mode='OBJECT')
    # heat-diffusion auto weights
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    ao.select_set(True)
    bpy.context.view_layer.objects.active = ao
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    # Heat diffusion sometimes leaves a few vertices unassigned (whiskers, embroidered eyes, small pieces that don't touch the body); they'd stay put and get stretched. Give them to the nearest deform bone.
    segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm.bones if b.use_deform]

    def nearest(co):
        best, bd = None, 1e9
        for n, h, t in segs:
            d = t - h
            u = max(0.0, min(1.0, (co - h).dot(d) / max(d.length_squared, 1e-12)))
            dist = (co - (h + d * u)).length
            if dist < bd:
                best, bd = n, dist
        return best
    fixed = 0
    for v in mesh.data.vertices:
        if sum(g.weight for g in v.groups) < 1e-4:
            n = nearest(v.co)
            vg = mesh.vertex_groups.get(n) or mesh.vertex_groups.new(name=n)
            vg.add([v.index], 1.0, 'REPLACE')
            fixed += 1
    if fixed:
        print('[rig] vertices with no weight, assigned to nearest bone:', fixed)
    counts = {g.name: 0 for g in mesh.vertex_groups}
    empty = 0
    for v in mesh.data.vertices:
        ws = [(mesh.vertex_groups[g.group].name, g.weight) for g in v.groups if g.weight > 0.01]
        if not ws:
            empty += 1
        for n, w in ws:
            if w > 0.5:
                counts[n] += 1
    print('[rig] vertices mainly controlled by each bone:', counts, 'vertices with no weight:', empty)
    return ao


# ---------- pose tools ----------
# rel[bone] = rotation applied to the bone relative to its parent, expressed in rest armature-space axes (X pitch, Z yaw, Y roll).
# The cat faces -Y: +X rotation on a horizontal bone = nose down; on a leg (pointing down) = foot swings back. +Z = turn left (toward +X).
def Q(x=0.0, y=0.0, z=0.0):
    """Degrees, applied in Z·Y·X order (pitch, then roll, then yaw)."""
    return (Quaternion((0, 0, 1), math.radians(z)) @ Quaternion((0, 1, 0), math.radians(y))
            @ Quaternion((1, 0, 0), math.radians(x)))


def apply_pose(ao, rel, loc=None):
    """rel: {bone: Quaternion}; unlisted bones return to rest. loc: {bone: Vector} translation in armature space (root/pelvis)."""
    for pb in ao.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        B = pb.bone.matrix_local.to_quaternion()
        q = rel.get(pb.name, Quaternion())
        pb.rotation_quaternion = B.inverted() @ q @ B
        pb.location = (0, 0, 0)
    for n, v in (loc or {}).items():
        pb = ao.pose.bones[n]
        pb.location = pb.bone.matrix_local.to_3x3().inverted() @ Vector(v)


def key_pose(ao, frame):
    for pb in ao.pose.bones:
        pb.keyframe_insert('rotation_quaternion', frame=frame)
        pb.keyframe_insert('location', frame=frame)


# ---------- render test poses ----------
def render(path, views=('34', 'side', 'front'), size=480, center=None, scale=0.46):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x = sc.render.resolution_y = size
    cam = sc.camera or bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    if not sc.camera:
        sc.collection.objects.link(cam)
        sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = scale
    c = Vector((0, -0.02, 0.15)) + (center or Vector())
    dirs = {'34': (0.9, -1, 0.5), 'side': (1, 0, 0.05), 'front': (0, -1, 0.1), 'back': (0, 1, 0.2), 'top': (0, 0, 1)}
    tiles = []
    for v in views:
        d = Vector(dirs[v]).normalized()
        cam.location = c + d * 2
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = path + f'_{v}.png'
        bpy.ops.render.render(write_still=True)
        tiles.append(sc.render.filepath)
    return tiles


def main():
    mesh = load_mesh()
    if a.measure:
        P = np.array([v.co[:] for v in mesh.data.vertices])
        for y in np.arange(P[:, 1].min(), P[:, 1].max() + 0.01, 0.01):
            s = P[(P[:, 1] >= y) & (P[:, 1] < y + 0.01)]
            if len(s):
                print(f'y={y:+.3f} z[{s[:, 2].min():.3f},{s[:, 2].max():.3f}] x[{s[:, 0].min():+.3f},{s[:, 0].max():+.3f}]')
        return
    setup_material(mesh, a.tex)
    ao = build_armature(mesh)
    import cat_actions
    importlib.reload(cat_actions)
    if a.poses:
        os.makedirs(a.poses, exist_ok=True)
        for name, (rel, loc) in cat_actions.test_poses(spec, Q).items():
            apply_pose(ao, rel, loc)
            bpy.context.view_layer.update()
            render(os.path.join(a.poses, name))
            print('[pose]', name)
        apply_pose(ao, {})
    if a.out:
        ids = None if a.actions == 'all' else a.actions.split(',')
        made = cat_actions.build_actions(ao, spec, apply_pose, key_pose, ids, Q)
        print('[actions]', made)
        if a.preview:
            os.makedirs(a.preview_dir, exist_ok=True)
            for item in a.preview.split(';'):
                name, frames = item.split(':')
                ao.animation_data.action = bpy.data.actions[name]
                for f in frames.split(','):
                    bpy.context.scene.frame_set(int(f))
                    # Frame by the posed mesh's bounding box (jumps, climbing the tree, lying flat all leave the standing position)
                    ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
                    pts = [ev.matrix_world @ v.co for v in ev.data.vertices]
                    lo = Vector([min(p[i] for p in pts) for i in range(3)])
                    hi = Vector([max(p[i] for p in pts) for i in range(3)])
                    c = (lo + hi) / 2
                    render(os.path.join(a.preview_dir, f'{name}-{int(f):03d}'), views=('side', '34'), center=Vector((0, c.y + 0.02, c.z - 0.15)),
                           scale=max(0.46, (hi - lo).length * 1.15))
            ao.animation_data.action = None
        export(ao, mesh, a.out)
        man = cat_actions.manifest(spec, os.path.splitext(os.path.basename(a.out))[0])
        with open(os.path.splitext(a.out)[0] + '.actions.json', 'w') as fh:
            json.dump(man, fh, ensure_ascii=False, indent=1)
        print('[manifest]', len(man['actions']), 'actions')
        if a.blend:
            bpy.ops.wm.save_as_mainfile(filepath=a.blend)


def export(ao, mesh, path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    apply_pose(ao, {})
    ao.animation_data.action = None
    bpy.ops.object.select_all(action='DESELECT')
    ao.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = ao
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                              export_animations=True, export_animation_mode='ACTIONS', export_skins=True,
                              export_def_bones=False, export_image_format='JPEG', export_jpeg_quality=90,
                              export_force_sampling=False, export_frame_step=1, export_optimize_animation_size=False)
    print('[export]', path, os.path.getsize(path))


main()
