"""Blender 5.2: blender -b -P assets/tools/portrait_rig.py -- --pico cat.noir cat.min"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Vector

ROOT = Path(__file__).resolve().parents[2] / "assets"
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PICO = "--pico" in args
if PICO:
    args.remove("--pico")


def smooth(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def rig(slot):
    white = slot == "cat.min"
    bronze = slot == "cat.bastet-bronze"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "rigs/portraits" / (slot + ".glb")))
    mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    bpy.context.scene.render.fps = 30
    arm = bpy.data.armatures.new(slot)
    actor = bpy.data.objects.new(slot + ".rig", arm)
    bpy.context.collection.objects.link(actor)
    bpy.context.view_layer.objects.active = actor
    bpy.ops.object.mode_set(mode="EDIT")

    # Landmarks in GLB millimeters. All bones point up, with identical roll.
    def bone(name, point, parent=None):
        x, y, z = point
        b = arm.edit_bones.new(name)
        b.head = Vector((x, -z, y)) / 1000
        b.tail = b.head + Vector((0, 0, .02))
        if parent:
            b.parent = arm.edit_bones[parent]

    bone("root", (0, 0, 0))
    bone("chest", (0, 53, 8), "root")
    if bronze:
        bone("head", (4, 234, 133), "chest")
        bone("tail", (0, 111, -148), "root")
        bone("tip", (65, 83, -182), "tail")
        bone("earL", (-22, 306, 145), "head")
        bone("earR", (31, 306, 145), "head")
    else:
        bone("head", (-15, 116, 74) if white else (57, 249, 36), "chest")
        bone("tail", (42, 134, -95) if white else (-67, 18, 61), "root")
        bone("tip", (12, 176, -116) if white else (-28, 47, 85), "tail")
    if not white and not bronze:
        for side, x in (("L", 41), ("R", 84)):
            bone("lid" + side, (x, 299, 83), "head")
            bone("ear" + side, (x + (-19 if side == "L" else 19), 313, 38), "head")
    if white:
        for side, x in (("L", -44), ("R", 39)):
            bone("ear" + side, (x, 145, 105), "head")
    if not bronze:
        for side, x in (("L", -21 if white else 23), ("R", 23 if white else 69)):
            bone("wrist" + side, (x, 36 if white else 68, 91 if white else 47), "root")
    bpy.ops.object.mode_set(mode="OBJECT")
    groups = {b.name: mesh.vertex_groups.new(name=b.name) for b in arm.bones}
    for v in mesh.data.vertices:
        x, depth, y = v.co * 1000
        z = -depth
        if bronze:
            head = smooth(208, 253, y) * smooth(22, 95, z)
            tail = max(smooth(-145, -170, z), smooth(38, 59, x) * smooth(-85, -126, z))
            tip = smooth(39, 101, x)
        elif white:
            head = smooth(43, 132, z) * smooth(50, 128, y)
            tail = smooth(-36, -113, z) * smooth(94, 202, y)
            tip = smooth(153, 222, y)
        else:
            head = smooth(224, 269, y)
            tail = smooth(31, 76, z) * smooth(30, -4, x) * smooth(103, 75, y)
            tip = smooth(-65, -18, x) * smooth(12, 57, y)
        chest = smooth(23, 140 if white else 182, y)
        body = max(0, 1 - head - tail)
        weights = {"root": body * (1 - chest), "chest": body * chest,
                   "tail": tail * (1 - tip), "tip": tail * tip, "head": head}
        if bronze and head:
            ear = smooth(300, 328, y) * smooth(9, 23, abs(x - 4))
            weights["earL" if x < 4 else "earR"] = head * ear
            weights["head"] = head * (1 - ear)
        elif white and head:
            ear = smooth(136, 165, y) * smooth(19, 37, abs(x + 3)) * smooth(62, 108, z)
            weights["earL" if x < -3 else "earR"] = head * ear
            weights["head"] = head * (1 - ear)
        elif not white and head:
            side = "L" if x < 62 else "R"
            dx = abs(x - (41 if side == "L" else 84))
            lid = smooth(19, 11, dx) * smooth(18, 9, abs(y - 300)) * smooth(48, 68, z)
            ear = smooth(307, 334, y) * smooth(25, 51, abs(x - 62))
            weights["lid" + side] = head * lid
            weights["ear" + side] = head * ear * (1 - lid)
            weights["head"] = head * (1 - lid) * (1 - ear)
        if not bronze:
            # Anchor the pads, flex only the near wrist and forearm.
            mid = 0 if white else 46
            paw = smooth(60, 12, y) * smooth(62, 105, z) if white else (
                smooth(126, 28, y) * smooth(10, 43, z) * smooth(49, 32, abs(x - mid)))
            for joint in ("root", "chest"):
                weights[joint] *= 1 - paw
            left = smooth(mid + 6, mid - 6, x)
            weights["wristL"] = body * paw * left
            weights["wristR"] = body * paw * (1 - left)
        active = sorted(weights.items(), key=lambda pair: -pair[1])[:4]
        total = sum(w for _, w in active)
        for name, w in active:
            if w:
                groups[name].add([v.index], w / total, "REPLACE")
    mesh.parent = actor
    mesh.modifiers.new("Portrait", "ARMATURE").object = actor
    actor.animation_data_create()
    actions = {}

    def clip(name, layer, tracks, loop=False):
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        actor.animation_data.action = action
        last = 0
        for joint, keys in tracks.items():
            p = actor.pose.bones[joint]
            # Convert world rotations to rest-bone coordinates.
            basis = p.bone.matrix_local.to_quaternion()
            for frame, pitch, tilt, yaw, *scale in keys:
                rot = Euler(tuple(map(math.radians, (pitch, tilt, yaw)))).to_quaternion()
                p.rotation_quaternion = basis.inverted() @ rot @ basis
                p.scale = (1, scale[0] if scale else 1, 1)
                p.keyframe_insert("rotation_quaternion", frame=frame)
                if scale:
                    p.keyframe_insert("scale", frame=frame)
                last = max(last, frame)
        actions[name] = dict(layer=layer, loop=loop, seconds=last / 30)
        actor.animation_data.action = None
        for p in actor.pose.bones:
            p.matrix_basis.identity()
            p.rotation_quaternion = (1, 0, 0, 0)
            p.scale = (1, 1, 1)

    # Let the ribcage rise first and settle over a longer exhalation. Pads stay rooted.
    breath = [(0, 0, 0, 0, 1), (13, -.45, 0, 0, 1.012),
              (29, -1.4, .45, 0, 1.033 if white else 1.024),
              (39, -1.2, .3, 0, 1.028 if white else 1.021),
              (65, -.12, 0, 0, 1.003), (76, 0, 0, 0, 1)]
    clip("sit-idle", "body", {"chest": breath if not bronze else [
        (0, 0, 0, 0, 1), (33, -1, 0, 0, 1.026), (76, 0, 0, 0, 1)]}, True)
    if not bronze:
        clip("settle", "body", {
            "chest": [(0, -2, 0, 0, 1), (5, 1, -1, 0, .998),
                      (9, 4, -2, 0, .94 if white else .928),
                      (17, -1, .6, 0, 1.014), (26, 0, 0, 0, 1)],
            "wristL": [(0, 18, 0, 0), (4, 0, 0, 0), (8, -2, 0, 0), (14, 0, 0, 0)],
            "wristR": [(0, 23, 0, 0), (3, 15, 0, 0), (6, 0, 0, 0), (10, -2, 0, 0), (16, 0, 0, 0)]})
    else:
        clip("settle", "body", {"chest": [(0, 0, 0, 0), (24, 0, 0, 0)]})
    clip("tail-idle", "tail", {
        "tail": [(0, 0, 0, 0), (17, -3, -5, 5), (38, 0, 0, 0), (66, 2, 4, -3), (90, 0, 0, 0)],
        "tip": [(0, 0, 0, 0), (23, -5, -9, 3), (46, 0, 0, 0), (73, 3, 7, -4), (90, 0, 0, 0)]
    }, True)
    clip("flick", "tail", {"tip": [
        (0, 0, 0, 0), (9, -7, 15, 6), (18, 4, -12, -8), (30, 0, 0, 0)]})
    clip("head-idle", "head", {"head": [
        (0, 0, 0, 0), (35, -4, 3, 4), (68, 2, -4, -5), (108, 0, 0, 0)]}, True)
    for direction, sign in (("left", -1), ("right", 1), ("center", 0)):
        look = {"head": [
            (0, -4, 0, 0), (4, -5, 0, 3 * sign), (13, -13, 8 * (sign or 1), 21 * sign),
            (26, -11, 6 * (sign or 1), 18 * sign), (39, -4, 0, 0)]}
        if not bronze:
            # The near ear finds the movement before the head turns.
            for ear, side in (("earL", -1), ("earR", 1)):
                delay = 0 if side == sign else 3
                look[ear] = [(0, 0, 0, 0), (4 + delay, -7, 4 * side, 8 * sign),
                             (11 + delay, 1, -2 * side, 2 * sign), (22, 0, 0, 0)]
        clip("watch-" + direction, "head", look)

    if bronze:
        still = [(0, 0, 0, 0), (60, 0, 0, 0)]
        for layer, joints in (("body", ["chest"]), ("head", ["head", "earL", "earR"]), ("tail", ["tail", "tip"])):
            clip("still-" + layer, layer, {j: still for j in joints}, True)
        clip("awaken", "head", {
            "earL": [(0, 0, 0, 0), (7, 7, -14, 0), (14, 0, 0, 0)],
            "earR": [(0, 0, 0, 0), (9, 0, 0, 0), (15, 9, 11, 0), (22, 0, 0, 0)],
            "head": [(0, 0, 0, 0), (12, 0, 0, 0), (34, -20, 6, -12),
                     (52, -15, 4, -8), (78, 0, 0, 0)]})
        clip("sunrise", "head", {"head": [
            (0, 0, 0, 0), (32, -23, -5, 24), (68, -26, 2, 19), (99, 0, 0, 0)]})
    elif white:
        clip("tickle", "head", {
            "earR": [(0, 0, 0, 0), (5, 12, 19, -6), (10, -4, -5, 2), (17, 0, 0, 0)],
            "earL": [(0, 0, 0, 0), (7, 0, 0, 0), (11, 7, -14, 3), (19, 0, 0, 0)],
            "head": [(0, -5, 0, 0), (6, -6, 1, 0), (14, -14, -8, 4),
                     (24, -10, 4, -4), (42, 0, 0, 0)]})
    else:
        blink = [(0, 0, 0, 0, 1), (9, 0, 0, 0, .95), (16, 0, 0, 0, .12),
                 (23, 0, 0, 0, .12), (36, 0, 0, 0, 1), (50, 0, 0, 0, 1)]
        clip("trust", "head", {
            "lidL": blink, "lidR": blink,
            "earL": [(0, 0, 0, 0), (25, 0, 0, 0), (30, 8, -12, 0), (39, 0, 0, 0)],
            "head": [(0, -8, 0, 0), (17, 4, 12, -9), (34, -7, -6, 4), (50, -3, 0, 0)]})

    dest = (ROOT.parent / "pico/build/portrait-rigs" if PICO else ROOT / "models") / slot
    dest.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(dest) + ".glb", export_format="GLB",
        export_animations=True, export_animation_mode="ACTIONS", export_skins=True,
        export_force_sampling=False, export_optimize_animation_size=False)
    dest.with_suffix(dest.suffix + ".actions.json").write_text(
        json.dumps({"actions": actions}, indent=2) + "\n")


for name in (args or ("cat.min", "cat.noir", "cat.bastet-bronze")):
    rig(name)

