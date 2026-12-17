"""Cat action library (used by cat_rig_build.py; that script passes Q / apply_pose / key_pose in).

Q(x, y, z): rotation relative to the parent bone, in degrees, along the rest armature-space axes.
  The cat faces -Y. Horizontal bones (spine, neck, head): +x = nose down, +z = turn left (cat's left), +y = tilt.
  Legs (pointing down): +x = foot swings back. Ears (pointing up): -x = ear goes back.

Three layers; each action keys only its own layer's bones, so the app can play one per layer at the same time
(three.js: one AnimationAction per layer, all weights 1):
  body  root, pelvis, spine1, spine2, chest, neck, tail1, the four legs    —— posture, walk, sit, jump
  head  head, jaw, ear.L, ear.R                                             —— look back, look around, ears
  tail  tail2                                                               —— idle sway, flick
The body layer keys neck so the head stays level in every posture; the head layer then turns the head.

Walk is in place: the root doesn't move forward; the app moves the whole cat forward at spec['speed'] m/s (feet don't slide).
"""
import math

FPS = 30
BODY = ['root', 'pelvis', 'spine1', 'spine2', 'chest', 'neck', 'tail1',
        'scapula.L', 'upperarm.L', 'forearm.L', 'fpaw.L', 'scapula.R', 'upperarm.R', 'forearm.R', 'fpaw.R',
        'thigh.L', 'shin.L', 'hpaw.L', 'thigh.R', 'shin.R', 'hpaw.R']
HEAD = ['head', 'jaw', 'ear.L', 'ear.R']
TAIL = ['tail2']


def test_poses(spec, Q):
    """Poses for checking weights."""
    return {
        'rest': ({}, None),
        'look-left': ({'neck': Q(z=30), 'head': Q(z=45)}, None),
        'head-down': ({'neck': Q(x=35), 'head': Q(x=30)}, None),
        'ears-back-jaw': ({'ear.L': Q(x=-45, y=20), 'ear.R': Q(x=-45, y=-20), 'jaw': Q(x=22)}, None),
        'legs': ({'upperarm.L': Q(x=-35), 'forearm.L': Q(x=40), 'fpaw.L': Q(x=30),
                  'thigh.R': Q(x=35), 'shin.R': Q(x=-25), 'hpaw.R': Q(x=20),
                  'tail1': Q(x=35), 'tail2': Q(x=25)}, None),
    }


# ---------- helpers ----------
def ang(dy, dz):
    """Pitch angle (degrees) of a direction in the YZ plane: straight down = 0, toward the back (+Y) is positive."""
    return math.degrees(math.atan2(dy, -dz))


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


class Rig:
    LEGS = {  # name: (pivot parent's accumulated pitch source, upper, lower, end, bend direction +1 elbow back / -1 knee forward)
        'FL': ('scapula.L', 'upperarm.L', 'forearm.L', 'fpaw.L', +1),
        'FR': ('scapula.R', 'upperarm.R', 'forearm.R', 'fpaw.R', +1),
        'HL': (None, 'thigh.L', 'shin.L', 'hpaw.L', -1),
        'HR': (None, 'thigh.R', 'shin.R', 'hpaw.R', -1),
    }

    def __init__(self, ao, Q, apply_pose):
        import bpy
        self.bpy, self.ao, self.Q, self.apply_pose = bpy, ao, Q, apply_pose
        b = ao.data.bones
        self.rest = {n: (b[n].head_local.copy(), b[n].tail_local.copy()) for n in b.keys()}
        self.rest_ang = {n: ang(*(t - h)[1:]) for n, (h, t) in self.rest.items()}
        # Proportion factor: the distances in the actions were measured on the white cat (hip height 0.19 m); other cats scale by their own hip height
        self.P0 = self.rest['pelvis'][0].copy()
        self.paw = 'FR'          # the front leg used for pointing / waving / drawing; the cloth cat changes it in its JSON (legs in a line, the front-most one is easiest to see)
        self.K = self.P0.z / 0.19

    def leg_rest(self, leg):
        _, up, lo, end, _ = self.LEGS[leg]
        return self.rest[up][0], self.rest[lo][0], self.rest[end][0], self.rest[end][1]

    def pose(self, body, loc=None, head=None, tail=None, legs=None, frame=None, keys=None):
        """body: {bone: (x, y, z)} relative rotation in degrees (legs here are FK; legs listed in `legs` are solved by IK).
        legs: {leg: (target (y, z), end bone absolute pitch)}; front-leg target is the wrist, hind-leg target is the hock.
        Accumulated pitch only adds up the x components (body roll/yaw must stay small for the leg IK)."""
        Q = self.Q
        rel = {n: Q(*v) for n, v in body.items()}
        rel.update({n: Q(*v) for n, v in (head or {}).items()})
        rel.update({n: Q(*v) for n, v in (tail or {}).items()})
        self.apply_pose(self.ao, rel, loc)
        if legs:
            self.bpy.context.view_layer.update()
            pb = self.ao.pose.bones
            chain = {'pelvis': ['root', 'pelvis'], 'chest': ['root', 'pelvis', 'spine1', 'spine2', 'chest']}
            acc_pelvis = sum(body.get(n, (0, 0, 0))[0] for n in chain['pelvis'])
            acc_chest = sum(body.get(n, (0, 0, 0))[0] for n in chain['chest'])
            for leg, spec_ in legs.items():
                target, end_abs = spec_[0], spec_[1]
                abd = spec_[2] if len(spec_) > 2 else 0.0   # degrees toward the midline (front paws together for clapping)
                sc, up, lo, end, bend = self.LEGS[leg]
                acc = (acc_chest + body.get(sc, (0, 0, 0))[0]) if sc else acc_pelvis
                S = pb[up].head  # posed position, armature space
                h0, e0, w0, _ = self.leg_rest(leg)
                a = math.hypot(*(e0 - h0)[1:])
                b = math.hypot(*(w0 - e0)[1:])
                dy, dz = target[0] - S.y, target[1] - S.z
                d = min(max(math.hypot(dy, dz), abs(a - b) + 1e-4), a + b - 1e-4)
                phi = ang(dy, dz)
                alpha = math.degrees(math.acos((a * a + d * d - b * b) / (2 * a * d)))
                a_up = phi + bend * alpha
                ey = S.y + a * math.sin(math.radians(a_up))
                ez = S.z - a * math.cos(math.radians(a_up))
                a_lo = ang(target[0] - ey, target[1] - ez)
                r_up = a_up - self.rest_ang[up] - acc
                r_lo = a_lo - self.rest_ang[lo] - (acc + r_up)
                r_end = end_abs - self.rest_ang[end] - (acc + r_up + r_lo)
                q_up = Q(x=r_up)
                if abd:
                    # Rotate about the axis "leg direction × direction toward the midline" (parent frame), so the leg moves inward whether it hangs down or is raised forward
                    from mathutils import Quaternion, Vector
                    h, t = self.rest[up]
                    u = q_up @ (t - h).normalized()
                    mid = Vector((-1, 0, 0)) if leg[1] == 'L' else Vector((1, 0, 0))
                    axis = u.cross(mid)
                    if axis.length > 1e-6:
                        q_up = Quaternion(axis.normalized(), math.radians(abd)) @ q_up
                rel[up], rel[lo], rel[end] = q_up, Q(x=r_lo), Q(x=r_end)
                body[up], body[lo], body[end] = (r_up, 0, 0), (r_lo, 0, 0), (r_end, 0, 0)
            self.apply_pose(self.ao, rel, loc)
        if frame is not None:
            for n in keys:
                p = self.ao.pose.bones[n]
                p.keyframe_insert('rotation_quaternion', frame=frame)
                if n == 'root':
                    p.keyframe_insert('location', frame=frame)


def new_action(ao, name):
    import bpy
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    if not ao.animation_data:
        ao.animation_data_create()
    ao.animation_data.action = act
    return act


# ---------- postures (functions returning body, loc, legs) ----------
def stand(rig, t=0.0, breathe=0.0):
    """Standing: legs IK-pinned to their rest positions. breathe: 0..1 phase."""
    b = math.sin(breathe * 2 * math.pi)
    body = {'spine2': (0.6 * b, 0, 0), 'chest': (-0.6 * b, 0, 0), 'neck': (0, 0, 0), 'tail1': (0, 0, 0)}
    loc = {'root': (0, 0, 0.0008 * b)}
    legs = {}
    for leg in ('FL', 'FR', 'HL', 'HR'):
        h0, e0, w0, t0 = rig.leg_rest(leg)
        legs[leg] = ((w0.y, w0.z), rig.rest_ang[rig.LEGS[leg][3]])
    return body, loc, legs


def sit(rig, s, breathe=0.0):
    """s = 0 standing → 1 sitting. Pelvis pitches nose-up 35°, rump sits down to the ground; front paws stay put, hind legs fold onto the hocks."""
    b = math.sin(breathe * 2 * math.pi) * s
    e = smooth(s)
    body = {'pelvis': (-35 * e, 0, 0), 'spine1': (0.5 * b, 0, 0), 'spine2': (-4 * e, 0, 0), 'chest': (-3 * e - 0.5 * b, 0, 0),
            'neck': (30 * e, 0, 0), 'tail1': (30 * e, 0, 0)}
    K = rig.K
    loc = {'root': (0, -0.004 * K * e, (0.072 * K - rig.P0.z) * e)}
    legs = {}
    for leg in ('FL', 'FR'):
        h0, e0, w0, t0 = rig.leg_rest(leg)
        legs[leg] = ((w0.y, w0.z), rig.rest_ang[rig.LEGS[leg][3]])
    for leg in ('HL', 'HR'):
        h0, e0, w0, t0 = rig.leg_rest(leg)
        # standing hock → sitting hock (on the ground, behind and below the hip); foot lies flat pointing forward
        hy = lerp(w0.y, rig.P0.y + 0.007 * K, e)
        hz = lerp(w0.z, 0.016 * K, e)
        legs[leg] = ((hy, hz), lerp(rig.rest_ang[rig.LEGS[leg][3]], -88, e))
    return body, loc, legs


# ---------- actions ----------
def act_walk(rig, spec, name='walk'):
    """Lateral-sequence walk: left hind → left front → right hind → right front, a quarter cycle apart; each paw is on the ground about 62% of the cycle.
    In place: during stance a paw slides backward at the walking speed; the app moves the cat forward at the same speed, so the paw stays put on the ground."""
    T = FPS                                   # 1 second per cycle
    stride = spec['speed'] * T / FPS          # distance covered per cycle
    duty = 0.62
    phase = {'HL': 0.0, 'FL': 0.25, 'HR': 0.5, 'FR': 0.75}
    lift = {'F': 0.026 * rig.K, 'H': 0.03 * rig.K}
    hind_toe = (rig.leg_rest('HL')[3].y + rig.leg_rest('HR')[3].y) / 2
    new_action(rig.ao, name)
    for f in range(T + 1):
        p = f / T
        body = {'neck': (2.5 * math.sin(4 * math.pi * p), 0, 0), 'tail1': (-3 * math.sin(2 * math.pi * p), 0, 0),
                'spine2': (0, 0, 0), 'chest': (0, 0, 0)}
        # body bobs twice per cycle (each time a hind leg lands)
        loc = {'root': (0, 0, -0.003 * (0.5 + 0.5 * math.cos(4 * math.pi * p)))}
        # the scapula swings with the front leg (cat shoulders slide a lot when walking)
        legs = {}
        for leg, ph in phase.items():
            q = (p - ph) % 1.0
            h0, e0, w0, t0 = rig.leg_rest(leg)
            front = leg[0] == 'F'
            y_mid = w0.y if front else (hind_toe + (w0.y - t0.y))   # hind legs: both use the same standing position (the model's hind legs are staggered)
            if q < duty:
                k = q / duty
                y = y_mid - stride / 2 + stride * k          # stance: from front (-Y) slide back (+Y)
                z = w0.z
                end = rig.rest_ang[rig.LEGS[leg][3]]
            else:
                k = (q - duty) / (1 - duty)
                y = y_mid + stride / 2 - stride * smooth(k)
                z = w0.z + lift[leg[0]] * math.sin(math.pi * k)
                curl = math.sin(math.pi * k)
                end = rig.rest_ang[rig.LEGS[leg][3]] + (45 if front else -25) * curl
            if front:
                body['scapula' + leg_side(leg)] = (12 * ((q / duty) - 0.5) if q < duty else 12 * (0.5 - smooth((q - duty) / (1 - duty))), 0, 0)
            legs[leg] = ((y, z), end)
        rig.pose(body, loc, legs=legs, frame=f, keys=BODY)
    return name


def leg_side(leg):
    return '.L' if leg[1] == 'L' else '.R'


def act_posture(rig, name, fn, frames, loop=False):
    new_action(rig.ao, name)
    for f in range(frames + 1):
        body, loc, legs = fn(f / frames)
        rig.pose(body, loc, legs=legs, frame=f, keys=BODY)
    return name


def act_head(rig, name, keys, frames):
    """keys: [(t 0..1, {bone: (x, y, z)})], smooth interpolation between keys."""
    new_action(rig.ao, name)
    for f in range(frames + 1):
        t = f / frames
        i = max(j for j in range(len(keys)) if keys[j][0] <= t + 1e-9)
        t0, p0 = keys[i]
        t1, p1 = keys[min(i + 1, len(keys) - 1)]
        k = 0 if t1 == t0 else smooth((t - t0) / (t1 - t0))
        head = {}
        for n in set(p0) | set(p1):
            a, b = p0.get(n, (0, 0, 0)), p1.get(n, (0, 0, 0))
            head[n] = tuple(lerp(a[i], b[i], k) for i in range(3))
        if name.startswith('tail-') and 'tail2' in head:
            # long tail: the rotation is spread along the following sections, each decaying a bit, so it curls like a whip
            base = head.pop('tail2')
            for i, n in enumerate(TAIL):
                f = 1.0 if len(TAIL) == 1 else 0.6 * (0.8 ** i) * (1 + 0.5 * math.sin(2 * math.pi * t - i))
                head[n] = tuple(c * f for c in base)
        rig.apply_pose(rig.ao, {n: rig.Q(*v) for n, v in head.items()})
        for n in (TAIL if name.startswith('tail-') else HEAD):
            rig.ao.pose.bones[n].keyframe_insert('rotation_quaternion', frame=f)
    return name


# ---------- keyframe-pose framework ----------
# A key pose P = {'body': {bone: (x, y, z)}, 'loc': (x, y, z), 'legs': {leg: ((y, z), end pitch, adduction)}, 'rel': set of legs}
# Legs in 'rel' are relative to root (in the air, the legs move with the body); the rest are world positions (paws pinned to the ground).
def P_from(body, loc, legs, rel=()):
    return {'body': dict(body), 'loc': tuple(loc['root'] if isinstance(loc, dict) else loc),
            'legs': {k: (tuple(v[0]), v[1], v[2] if len(v) > 2 else 0.0) for k, v in legs.items()}, 'rel': set(rel)}


def P_stand(rig):
    return P_from(*stand(rig))


def P_sit(rig):
    return P_from(*sit(rig, 1.0))


def mod(P, body=None, loc=None, legs=None, rel=None, dloc=None):
    """Copy P with changes. legs: {leg: (target, end[, adduction])}; rel: legs whose target is relative to root."""
    Q = {'body': dict(P['body']), 'loc': P['loc'], 'legs': dict(P['legs']), 'rel': set(P['rel'])}
    for k, v in (body or {}).items():
        Q['body'][k] = v
    if loc is not None:
        Q['loc'] = tuple(loc)
    if dloc is not None:
        Q['loc'] = tuple(a + b for a, b in zip(Q['loc'], dloc))
    for k, v in (legs or {}).items():
        Q['legs'][k] = (tuple(v[0]), v[1], v[2] if len(v) > 2 else 0.0)
    if rel is not None:
        Q['rel'] = set(rel)
    return Q


def shift(P, dy, dz):
    """Translate the whole pose (root + pinned paws) by (dy, dz)."""
    legs = {k: (v if k in P['rel'] else ((v[0][0] + dy, v[0][1] + dz), v[1], v[2])) for k, v in P['legs'].items()}
    return mod(P, legs=legs, dloc=(0, dy, dz))


def rel_legs(rig, P, offsets):
    """Leg targets relative to root: rest position + offset (dy, dz). offsets: {leg: (dy, dz, end, adduction)}."""
    legs = {}
    for leg, (dy, dz, end, *ad) in offsets.items():
        w0 = rig.leg_rest(leg)[2]
        legs[leg] = ((w0.y + dy, w0.z + dz), end, ad[0] if ad else 0.0)
    return mod(P, legs=legs, rel=set(P['rel']) | set(offsets))


def blend(A, B, k, root, arc=0.0, u=0.0):
    """Interpolate between two key poses. root: this frame's root position (already interpolated); legs in 'rel' are converted to world first."""
    out = {'body': {}, 'legs': {}}
    for n in set(A['body']) | set(B['body']):
        a, b = A['body'].get(n, (0, 0, 0)), B['body'].get(n, (0, 0, 0))
        out['body'][n] = tuple(lerp(a[i], b[i], k) for i in range(3))
    for leg in set(A['legs']) | set(B['legs']):
        va, vb = A['legs'].get(leg, B['legs'].get(leg)), B['legs'].get(leg, A['legs'].get(leg))
        ta = (va[0][0] + root[1], va[0][1] + root[2]) if leg in A['rel'] else va[0]
        tb = (vb[0][0] + root[1], vb[0][1] + root[2]) if leg in B['rel'] else vb[0]
        out['legs'][leg] = ((lerp(ta[0], tb[0], k), lerp(ta[1], tb[1], k)), lerp(va[1], vb[1], k), lerp(va[2], vb[2], k))
    return out


def act_keys(rig, name, keys, frames, keyset=None, extra=None):
    """keys: [(t 0..1, P, segment option)]; segment option is the interpolation from the previous key to this one:
    'ease' (default, slow at both ends), 'lin' (constant speed, for flight), or a number = flight arc height (m, linear + parabola, root path only).
    extra(t, out): per-frame hook for adding things (breathing, clap rhythm, etc.)."""
    new_action(rig.ao, name)
    for f in range(frames + 1):
        t = f / frames
        i = max(j for j in range(len(keys)) if keys[j][0] <= t + 1e-9)
        j = min(i + 1, len(keys) - 1)
        (t0, A, _), (t1, B, opt) = keys[i][:2] + (None,), keys[j][:2] + (keys[j][2] if len(keys[j]) > 2 else 'ease',)
        u = 0.0 if t1 == t0 else (t - t0) / (t1 - t0)
        k = u if opt == 'lin' or isinstance(opt, (int, float)) else smooth(u)
        root = [lerp(A['loc'][c], B['loc'][c], k) for c in range(3)]
        if isinstance(opt, (int, float)):
            root[2] += opt * 4 * u * (1 - u)
        out = blend(A, B, k, root)
        if extra:
            extra(t, out)
        rig.pose(out['body'], {'root': tuple(root)}, legs=out['legs'], frame=f, keys=keyset or BODY)
    return name


def W(rig, leg):
    """A leg's rest target position (wrist / hock) and end-bone pitch."""
    w0 = rig.leg_rest(leg)[2]
    return (w0.y, w0.z), rig.rest_ang[rig.LEGS[leg][3]]


# ---------- remaining white-cat actions ----------
def act_jump_frame(rig):
    """cat:jump-frame — crouch, push off, leap forward; ends 0.42 m ahead and 0.10 m up, still in the air (it has entered the frame)."""
    S = P_stand(rig)
    crouch = mod(S, body={'neck': (-10, 0, 0), 'tail1': (12, 0, 0)}, loc=(0, 0.01, -0.035))
    push = rel_legs(rig, mod(crouch, body={'pelvis': (-14, 0, 0), 'neck': (2, 0, 0)}, loc=(0, -0.05, 0.0)),
                    {'FL': (-0.02, 0.05, -40), 'FR': (-0.03, 0.045, -40)})
    fly = rel_legs(rig, mod(push, body={'pelvis': (-4, 0, 0), 'neck': (8, 0, 0), 'tail1': (-10, 0, 0)}, loc=(0, -0.24, 0.10)),
                   {'FL': (-0.075, 0.03, -75), 'FR': (-0.07, 0.035, -75), 'HL': (0.075, 0.04, 50), 'HR': (0.07, 0.045, 50)})
    end = mod(fly, loc=(0, -0.42, 0.10))
    return act_keys(rig, 'jump-frame', [(0, S), (0.3, crouch), (0.42, push), (0.7, fly, 0.06), (1.0, end, 'lin')], int(1.3 * FPS))


def act_land(rig):
    """cat:land-window — come in from 0.30 m behind and 0.14 m up, front paws touch down first, then the hind paws; absorb and stand still."""
    S = P_stand(rig)
    air = rel_legs(rig, mod(S, body={'pelvis': (8, 0, 0), 'neck': (-12, 0, 0), 'tail1': (-15, 0, 0)}, loc=(0, 0.30, 0.14)),
                   {'FL': (-0.05, -0.0, -50), 'FR': (-0.045, 0.005, -50), 'HL': (0.03, 0.06, 30), 'HR': (0.035, 0.055, 30)})
    front = rel_legs(rig, mod(S, body={'pelvis': (10, 0, 0), 'neck': (-14, 0, 0)}, loc=(0, 0.05, 0.02)),
                     {'HL': (0.02, 0.05, 20), 'HR': (0.025, 0.045, 20)})
    crouch = mod(S, body={'neck': (-6, 0, 0), 'tail1': (8, 0, 0)}, loc=(0, 0.0, -0.04))
    return act_keys(rig, 'land', [(0, air), (0.35, front, 0.03), (0.55, crouch), (1.0, S)], int(1.2 * FPS))


def act_jump_up(rig):
    """cat:jump-up — crouch, jump straight up 0.30 m, body rears up and front paws reach above the head (to hang the kumade on the window frame), land back in place."""
    S = P_stand(rig)
    crouch = mod(S, body={'neck': (-15, 0, 0)}, loc=(0, 0.0, -0.035))
    up = rel_legs(rig, mod(S, body={'pelvis': (-55, 0, 0), 'neck': (25, 0, 0), 'tail1': (40, 0, 0)}, loc=(0, 0.03, 0.26)),
                  {'FL': (-0.10, 0.26, -170, 6), 'FR': (-0.10, 0.27, -170, 6), 'HL': (0.03, -0.01, 15), 'HR': (0.03, -0.01, 15)})
    down = rel_legs(rig, mod(S, body={'pelvis': (-8, 0, 0)}, loc=(0, 0.01, 0.05)),
                    {'FL': (-0.02, 0.01, -20), 'FR': (-0.02, 0.01, -20), 'HL': (0.01, 0.02, 0), 'HR': (0.01, 0.02, 0)})
    land = mod(S, body={'neck': (-6, 0, 0)}, loc=(0, 0.0, -0.035))
    return act_keys(rig, 'jump-up', [(0, S), (0.22, crouch), (0.48, up, 'ease'), (0.62, up), (0.82, down, 'lin'), (0.9, land), (1.0, S)],
                    int(1.8 * FPS))


def act_jump_down(rig, drop=0.40):
    """Part of cat:walk-to-visitor — jump down from the windowsill: ends 0.34 m ahead and drop m lower (default 0.40), standing still. Follow it with walk."""
    S = P_stand(rig)
    lean = mod(S, body={'pelvis': (15, 0, 0), 'neck': (-25, 0, 0)}, loc=(0, -0.02, -0.03))
    take = rel_legs(rig, mod(lean, body={'pelvis': (22, 0, 0), 'neck': (-28, 0, 0)}, loc=(0, -0.10, -0.03)),
                    {'FL': (-0.04, -0.02, -40), 'FR': (-0.035, -0.02, -40)})
    end = shift(S, -0.34, -drop)
    touch = rel_legs(rig, mod(shift(S, -0.30, -drop), body={'pelvis': (14, 0, 0), 'neck': (-18, 0, 0)}, dloc=(0, 0, 0.05)),
                     {'HL': (0.03, 0.05, 25), 'HR': (0.03, 0.05, 25)})
    absorb = mod(end, dloc=(0, 0, -0.03))
    return act_keys(rig, 'jump-down', [(0, S), (0.25, lean), (0.4, take), (0.72, touch, 0.04), (0.85, absorb), (1.0, end)], int(1.3 * FPS))


def act_stretch(rig):
    """The stretch in cat:stand — front paws slide forward, chest presses down, rump stays up, head up; hold and come back."""
    S = P_stand(rig)
    fl, fr = W(rig, 'FL'), W(rig, 'FR')
    st = mod(S, body={'pelvis': (14, 0, 0), 'spine2': (6, 0, 0), 'chest': (6, 0, 0), 'neck': (-40, 0, 0), 'tail1': (-25, 0, 0)},
             loc=(0, 0.0, -0.01 * rig.K),
             legs={'FL': ((fl[0][0] - 0.085 * rig.K, fl[0][1] - 0.012 * rig.K), -80), 'FR': ((fr[0][0] - 0.08 * rig.K, fr[0][1] - 0.012 * rig.K), -80)})
    return act_keys(rig, 'stretch', [(0, S), (0.35, st), (0.75, st), (1.0, S)], int(2.4 * FPS))


def act_bow(rig):
    """cat:bow — while sitting, bring the front paws together and lower the head to bow, then sit back up."""
    T = P_sit(rig)
    legs = {k: v for k, v in T['legs'].items() if k[0] == 'F'}
    b = mod(T, body={'spine2': (2, 0, 0), 'chest': (8, 0, 0), 'neck': (55, 0, 0)},
            legs={k: (v[0], v[1], 5) for k, v in legs.items()})
    return act_keys(rig, 'bow', [(0, T), (0.3, b), (0.7, b), (1.0, T)], int(2.4 * FPS))


def act_paw_glass(rig):
    """cat:paw-glass — while sitting, raise the right front paw and press it on the glass ahead (about 6 cm in front of the chest, 17 cm off the ground), hold, put it down."""
    T = P_sit(rig)
    (wy, wz), _ = W(rig, 'FR')
    up = mod(T, body={'chest': (-4, 0, 0)}, legs={'FR': ((wy - 0.075 * rig.K, 0.17 * rig.K), -95)})
    return act_keys(rig, 'paw-glass', [(0, T), (0.25, up), (0.8, up), (1.0, T)], int(3 * FPS))


def P_beg(rig):
    """Sit up on the hind legs with both front paws raised in front of the chest (ready to clap)."""
    T = P_sit(rig)
    K = rig.K
    (fy, fz), _ = W(rig, 'FL')
    return mod(T, body={'pelvis': (-68, 0, 0), 'spine2': (-4, 0, 0), 'chest': (-2, 0, 0), 'neck': (62, 0, 0), 'tail1': (62, 0, 0)},
               loc=(0, 0.01 * K, 0.065 * K - rig.P0.z),
               legs={'FL': ((fy + 0.024 * K, fz + 0.185 * K), -150, 8), 'FR': ((fy + 0.024 * K, fz + 0.185 * K), -150, 8)})


def act_raise_paws(rig):
    """cat:raise-paws — from sitting to sitting up straight with both front paws raised; ends in that pose (follow with clap-paws)."""
    return act_keys(rig, 'raise-paws', [(0, P_sit(rig)), (1.0, P_beg(rig))], int(1.0 * FPS))


CLAPS = [0.0, 0.4, 0.8, 1.6, 2.0, 2.4, 3.2, 3.6, 4.0, 4.8]   # ippon-jime 3·3·3·1, in seconds; the first clap is at the start of the clip


def act_clap(rig):
    """cats:clap-paws — in the raised-paw pose, clap 3·3·3·1 in time with the tejime-ippon sound (the paws meet at each beat)."""
    B = P_beg(rig)
    dur = 5.4

    def extra(t, out):
        sec = t * dur
        k = max(max(0.0, 1 - abs(sec - c) / 0.12) for c in CLAPS)
        for leg in ('FL', 'FR'):
            tg, end, ad = out['legs'][leg]
            out['legs'][leg] = ((tg[0] - 0.01 * k, tg[1] + 0.008 * k), end, ad + 17 * k)
        out['body']['neck'] = (out['body']['neck'][0] - 4 * k, 0, 0)
    return act_keys(rig, 'clap-paws', [(0, B), (1.0, B)], int(dur * FPS), extra=extra)


def act_lick(rig):
    """Lick a paw: while sitting, lift the left front paw to the mouth, head down; pair with the head layer's lick for the licking."""
    T = P_sit(rig)
    (fy, fz), _ = W(rig, 'FL')
    up = mod(T, body={'neck': (48, 0, 0), 'chest': (4, 0, 0)}, legs={'FL': ((fy - 0.041 * rig.K, fz + 0.155 * rig.K), -140, 4)})
    return act_keys(rig, 'lick-paw', [(0, T), (0.18, up), (0.85, up), (1.0, T)], int(4 * FPS))


def act_rub(rig):
    """cat:rub-hand (body part) — while standing, rub the side of the head and neck against the visitor's hand, twice; pair with the head layer's rub-head."""
    S = P_stand(rig)
    a = mod(S, body={'neck': (12, 0, 28), 'chest': (0, 6, 4), 'spine1': (0, 0, 3)}, loc=(0, -0.01, 0))
    b = mod(S, body={'neck': (8, 0, -8), 'chest': (0, -4, -2)}, loc=(0, -0.005, 0))
    return act_keys(rig, 'rub-hand', [(0, S), (0.2, a), (0.42, b), (0.64, a), (0.85, b), (1.0, S)], int(3 * FPS))


def act_hang_item(rig):
    """cat:hang-item (body part) — reach the head down to the visitor's hand to pick up the charm, then stand up straight and stretch the neck up (to the kumade on the window frame).
    Pair with the head layer's bite-release (mouth opens / bites / opens to let go). Attach the charm to the jaw bone's tail end (the mouth) from 38% to 72% of the clip."""
    S = P_stand(rig)
    down = mod(S, body={'neck': (45, 0, 0), 'chest': (8, 0, 0), 'spine2': (4, 0, 0)}, loc=(0, -0.01, -0.012))
    up = mod(S, body={'pelvis': (-20, 0, 0), 'neck': (-10, 0, 0), 'tail1': (15, 0, 0)}, loc=(0, 0.005, -0.01))
    return act_keys(rig, 'hang-item', [(0, S), (0.22, down), (0.4, down), (0.62, up), (0.8, up), (1.0, S)], int(3.2 * FPS))


# ---------- Seoul climbing cat (climber) ----------
# The whole cat is turned nose-up 90° to cling to a vertical trunk: belly toward the trunk, head up, then the neck turns it to look down and back.
# Trunk: in glTF coordinates the front surface is the plane z = 0 (the cat on the -z side, facing +z), the trunk axis at z = +radius; the cat's hips are about 0.06 m off the ground.
def P_cling(rig, lift=0.0):
    K = rig.K
    p0 = rig.P0
    belly = 0.085 * K                                   # spine to belly surface
    dy0 = -(p0.y - belly)                               # move the trunk plane to y = 0
    dz0 = 0.06 * K + 0.0 - p0.z + lift                  # hips about 6 cm off the ground
    # Seen from the right of the trunk. Keep the near cheek clear of the bark.
    body = {'pelvis': (-90, 0, 0), 'spine2': (-3, 0, 0), 'neck': (0, -12, 76), 'tail1': (24, 0, -35)}

    def rot(pt):                                        # rotate a rest point 90° nose-up about the hip, then translate
        dy, dz = pt.y - p0.y, pt.z - p0.z
        return (p0.y + dz + dy0, p0.z - dy + dz0)
    legs = {}
    for leg in ('FL', 'FR', 'HL', 'HR'):
        h0, e0, w0, t0 = rig.leg_rest(leg)
        jy, jz = rot(h0)                                # shoulder / hip joint after rotating
        if leg[0] == 'F':
            # front paws reach up the trunk: wrist on the trunk surface, a bit above the shoulder; FL slightly higher than FR (one paw ahead of the other when climbing)
            legs[leg] = ((0.004 * K, jz + (0.055 if leg == 'FL' else 0.035) * K), -172)
        else:
            legs[leg] = ((0.006 * K, jz - (0.085 if leg == 'HL' else 0.07) * K), 178)
    return {'body': body, 'loc': (0, dy0, dz0), 'legs': {k: (v[0], v[1], 0.0) for k, v in legs.items()}, 'rel': set()}


def act_cling(rig):
    """climber:cling (idle loop) — clings to the trunk, breathing, with the body rising and falling slightly."""
    A = P_cling(rig)
    B = mod(P_cling(rig, lift=0.003 * rig.K), body={'spine2': (-4.5, 0, 0)})
    return act_keys(rig, 'cling', [(0, A), (0.5, B), (1.0, A)], 4 * FPS)


def act_climb_step(rig):
    """The climber's "now and then it shifts up a little" — front paws reach up one after the other, then the body and hind paws follow, ending 0.04 m higher (move)."""
    K = rig.K
    A = P_cling(rig)
    up = 0.04 * K
    B = P_cling(rig, lift=up)
    f1 = mod(A, legs={'FL': ((A['legs']['FL'][0][0] - 0.012 * K, A['legs']['FL'][0][1] + up), -172)})
    f2 = mod(f1, legs={'FR': ((A['legs']['FR'][0][0] - 0.012 * K, A['legs']['FR'][0][1] + up), -172)})
    mid = mod(B, legs={'HL': A['legs']['HL'], 'HR': A['legs']['HR']})
    return act_keys(rig, 'climb-step', [(0, A), (0.25, f1), (0.45, f2), (0.7, mid), (1.0, B)], int(1.4 * FPS))


def act_swat(rig):
    """climber:swat-branch — the right front paw lets go and swats at a branch to the upper right twice, then grips the trunk again."""
    K = rig.K
    A = P_cling(rig)
    (y, z), e, _ = A['legs']['FR']
    out1 = mod(A, legs={'FR': ((y - 0.07 * K, z + 0.03 * K), -120, -25)}, body={'neck': (-18, -12, 70)})
    out2 = mod(A, legs={'FR': ((y - 0.05 * K, z + 0.06 * K), -150, -10)}, body={'neck': (-12, -8, 72)})
    return act_keys(rig, 'swat-branch', [(0, A), (0.2, out1), (0.35, out2), (0.5, out1), (0.65, out2), (1.0, A)], int(1.8 * FPS))


# ---------- New York cloth cat (quilt) ----------
# The cloth cat is first sewn onto the quilt top: lying on its right side with its left side up (root rolled 90°); the quilting frame is horizontal, so the top surface is the ground plane z = 0.
# In the lying poses the legs don't use IK (they stay straight in rest pose, like a cloth cut-out); standing back up = rest pose, so no IK is needed for that either.
def P_flat(rig, roll=90.0, lift=0.0):
    K = rig.K
    half = 0.05 * K                       # half the body width: lift it so the side rests on the quilt top
    cz = 0.15 * K                         # body centre height when standing; after rolling, move it back to the origin
    k = math.sin(math.radians(roll))
    return {'body': {'root': (0, roll, 0)}, 'loc': (-cz * k, 0, half * k + lift), 'legs': {}, 'rel': set()}


def act_flat(rig):
    """quilt:flat (pose loop) — sewn onto the quilt top, lying flat and still."""
    A = P_flat(rig)
    return act_keys(rig, 'flat', [(0, A), (1.0, A)], 2 * FPS)


def act_wiggle(rig):
    """quilt:wiggle — still sewn onto the quilt top, wriggles flat (body sways side to side in the quilt plane, tail sweeps)."""
    A = P_flat(rig)

    def bend(a):
        return mod(A, body={'root': (0, 90, 0), 'spine1': (0, 0, 7 * a), 'spine2': (0, 0, -7 * a), 'neck': (0, 0, 12 * a),
                            'tail1': (0, 0, -20 * a), 'upperarm.L': (8 * a, 0, 0), 'thigh.L': (-8 * a, 0, 0)})
    return act_keys(rig, 'wiggle', [(0, A), (0.25, bend(1)), (0.5, bend(-1)), (0.75, bend(1)), (1.0, A)], int(1.6 * FPS))


def act_peel(rig):
    """quilt:peel-off — peels away from the quilt top: the edge lifts first, then it rolls up and stands, and gives itself a shake. Ends standing at the origin."""
    A = P_flat(rig)
    edge = mod(P_flat(rig, roll=75, lift=0.01 * rig.K), body={'root': (0, 75, 0), 'neck': (0, 0, 15), 'spine2': (0, 0, -6)})
    half = mod(P_flat(rig, roll=35, lift=0.02 * rig.K), body={'root': (0, 35, 0), 'neck': (-10, 0, 8)})
    S = {'body': {}, 'loc': (0, 0, 0), 'legs': {}, 'rel': set()}
    shake1 = mod(S, body={'chest': (0, 8, 0), 'pelvis': (0, -5, 0), 'neck': (0, -10, 0)})
    shake2 = mod(S, body={'chest': (0, -8, 0), 'pelvis': (0, 5, 0), 'neck': (0, 10, 0)})
    return act_keys(rig, 'peel-off', [(0, A), (0.25, edge), (0.5, half), (0.7, S), (0.8, shake1), (0.9, shake2), (1.0, S)], int(2.6 * FPS))


def act_point_hearts(rig):
    """quilt:point-hearts — standing, points its right front paw at the hearts on the quilt top three times (left, middle, right); the body turns a little each time."""
    K = rig.K
    S = P_stand(rig)
    (y, z), _ = W(rig, rig.paw)

    def pt(yaw):
        return mod(S, body={'chest': (0, 0, yaw), 'neck': (12, 0, yaw * 0.6)}, legs={rig.paw: ((y - 0.07 * K, z + 0.045 * K), -100)})
    return act_keys(rig, 'point-hearts', [(0, S), (0.18, pt(18)), (0.36, pt(18)), (0.5, pt(0)), (0.62, pt(0)), (0.76, pt(-18)),
                                          (0.88, pt(-18)), (1.0, S)], int(3.6 * FPS))


def heart(u):
    """Heart curve, u in 0..1, returns (x, z) normalised to about ±1."""
    t = u * 2 * math.pi
    x = 16 * math.sin(t) ** 3
    z = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
    return x / 16, z / 16


def act_draw_heart(rig, name='draw-heart', dur=3.0, reach=0.0):
    """quilt:draw-heart — sitting up, draws a heart in the air with the right front paw (about 10 cm across, in the plane in front of the chest).
    guide-hand uses the same path, slower and with the paw further forward (pressed against the visitor's fingertip)."""
    K = rig.K
    B = P_beg(rig)
    (y, z), e, ad = B['legs'][rig.paw]

    def extra(t, out):
        u = min(max((t - 0.12) / 0.76, 0.0), 1.0)
        hx, hz = heart(u)
        w = smooth(min(t / 0.12, 1.0)) * smooth(min((1 - t) / 0.12, 1.0))
        tg, end, a0 = out['legs'][rig.paw]
        out['legs'][rig.paw] = ((tg[0] - (0.03 + reach) * K * w, tg[1] + (0.03 + 0.04 * hz) * K * w), end + 30 * w, a0 - 22 * hx * w)
        out['body']['neck'] = (out['body']['neck'][0] + 8 * w, 0, -6 * hx * w)
    return act_keys(rig, name, [(0, B), (1.0, B)], int(dur * FPS), extra=extra)


def act_wave(rig):
    """quilt:wave — standing, raises the right front paw and waves it side to side three times."""
    K = rig.K
    S = P_stand(rig)
    (y, z), _ = W(rig, rig.paw)
    up = mod(S, body={'chest': (-4, 0, 0)}, legs={rig.paw: ((y - 0.06 * K, z + 0.14 * K), -150, 0)})

    def extra(t, out):
        if 0.2 < t < 0.85:
            k = math.sin((t - 0.2) / 0.65 * 3 * 2 * math.pi)
            tg, end, a0 = out['legs'][rig.paw]
            out['legs'][rig.paw] = (tg, end, a0 + 18 * k)
    return act_keys(rig, 'wave', [(0, S), (0.2, up), (0.85, up), (1.0, S)], int(2.4 * FPS), extra=extra)


# Action list (written next to the model as <slot>.actions.json for the headset / web apps)
# loop: whether it loops; from/to: start / end posture (stand / sit / beg / air); move: root displacement at the end of the clip (m, glTF axes: +z forward, +y up),
# the app should move the whole cat by this amount and reset root when the clip ends; script: the matching id in docs/剧本/动作与音效清单.md
META = {
    'idle':          dict(layer='body', loop=True,  frm='stand', to='stand', script=['cat:idle']),
    'walk':          dict(layer='body', loop=True,  frm='stand', to='stand', script=['cat:walk-to-hand', 'cat:walk-to-visitor'],
                          note='Walks in place; the app moves the cat forward at speed m/s'),
    'sit':           dict(layer='body', loop=False, frm='stand', to='sit',   script=['cat:sit']),
    'sit-idle':      dict(layer='body', loop=True,  frm='sit',   to='sit',   script=['cat:sit-window'], note='sit-window is this pose placed facing the window'),
    'stand':         dict(layer='body', loop=False, frm='sit',   to='stand', script=['cat:stand'], note='cat:stand = stand + stretch'),
    'stretch':       dict(layer='body', loop=False, frm='stand', to='stand', script=['cat:stand']),
    'jump-frame':    dict(layer='body', loop=False, frm='stand', to='air',   move=[0, 0.10, 0.42], script=['cat:jump-frame'],
                          note='Ends in the air, 0.42 m forward; the app hides the cat / plays the frame ripple'),
    'land':          dict(layer='body', loop=False, frm='air',   to='stand', move=[0, 0, 0], script=['cat:land-window'],
                          note='Starts 0.30 m behind and 0.14 m up, lands at the origin'),
    'jump-up':       dict(layer='body', loop=False, frm='stand', to='stand', script=['cat:jump-up'], note='Highest point is at about 55% of the clip; the front paws reach about 0.55 m'),
    'jump-down':     dict(layer='body', loop=False, frm='stand', to='stand', move=[0, -0.40, 0.34], script=['cat:walk-to-visitor'],
                          note='Jumps down from a 0.40 m windowsill, then plays walk'),
    'bow':           dict(layer='body', loop=False, frm='sit',   to='sit',   script=['cat:bow']),
    'paw-glass':     dict(layer='body', loop=False, frm='sit',   to='sit',   script=['cat:paw-glass'], note='Right front paw presses about 7 cm in front of the chest and 17 cm off the ground; held from 25% to 80% of the clip'),
    'raise-paws':    dict(layer='body', loop=False, frm='sit',   to='beg',   script=['cat:raise-paws']),
    'raise-paws-idle': dict(layer='body', loop=True, frm='beg',  to='beg',   script=['cat:raise-paws']),
    'clap-paws':     dict(layer='body', loop=False, frm='beg',   to='beg',   script=['cats:clap-paws'],
                          note='3·3·3·1, paws meet at ' + ', '.join(f'{c:g}' for c in CLAPS) + ' s; the first clap is at frame 0, start together with tejime-ippon'),
    'lick-paw':      dict(layer='body', loop=False, frm='sit',   to='sit',   script=[], note='Play with the head layer lick (licking fur / paw)'),
    'rub-hand':      dict(layer='body', loop=False, frm='stand', to='stand', script=['cat:rub-hand'], note='Play with the head layer rub-head; play the sound purr'),
    'hang-item':     dict(layer='body', loop=False, frm='stand', to='stand', script=['cat:hang-item'],
                          note='Play with the head layer bite-release; attach the charm to the end of the jaw bone from 38% to 72% of the clip'),
    'cling':         dict(layer='body', loop=True,  frm='cling', to='cling', script=['climber:cling'],
                          note='Clinging to the trunk: in glTF the trunk front surface is the plane z = 0, the trunk axis at z = +radius; hips about 6 cm (×body scale) off the ground'),
    'climb-step':    dict(layer='body', loop=False, frm='cling', to='cling', move=[0, 0.04, 0], script=['climber:cling'], note='Shifts up a little'),
    'swat-branch':   dict(layer='body', loop=False, frm='cling', to='cling', script=['climber:swat-branch']),
    'flat':          dict(layer='body', loop=True,  frm='flat',  to='flat',  script=['quilt:show-stitches', 'quilt:glow-path'],
                          note='Sewn onto the quilt top, lying flat (left side up); the quilt top is the y = 0 plane'),
    'wiggle':        dict(layer='body', loop=False, frm='flat',  to='flat',  script=['quilt:wiggle']),
    'peel-off':      dict(layer='body', loop=False, frm='flat',  to='stand', script=['quilt:peel-off']),
    'point-hearts':  dict(layer='body', loop=False, frm='stand', to='stand', script=['quilt:point-hearts']),
    'draw-heart':    dict(layer='body', loop=False, frm='beg',   to='beg',   script=['quilt:draw-heart'], note='Starts from raise-paws; the paw traces the heart from 12% to 88% of the clip'),
    'guide-hand':    dict(layer='body', loop=False, frm='beg',   to='beg',   script=['quilt:guide-hand'], note='Same path as draw-heart, slower, paw further forward'),
    'wave':          dict(layer='body', loop=False, frm='stand', to='stand', script=['quilt:wave']),
    'gaze-up':       dict(layer='head', loop=True,  script=['sitter:look-up'],
                          note='Paired with the body sit-idle: crouches, head tilted far up and turned slightly toward the climbing cat (the pose in the original painting); breathing and small ear movements'),
    'look-visitor':  dict(layer='head', loop=False, script=['sitter:look-visitor'], note='From gaze-up, turns the head toward the visitor (down and to the right), holds, then looks back up'),
    'tail-curl':     dict(layer='tail', loop=False, script=['sitter:tail-curl'], note='The tail tip curls once'),
    'cling-look':    dict(layer='head', loop=False, script=['climber:look-back'], note='While clinging, looks further down (at the cat below the tree / the visitor)'),
    'head-idle':     dict(layer='head', loop=True,  script=[]),
    'look-back':     dict(layer='head', loop=False, script=['cat:look-back']),
    'look-around':   dict(layer='head', loop=False, script=['cat:look-around']),
    'look-up':       dict(layer='head', loop=False, script=['cat:look-up']),
    'look-down':     dict(layer='head', loop=False, script=['cat:look-sill']),
    'look-hairpins': dict(layer='head', loop=False, script=['cat:look-hairpins'], note='Down to the left (the cat\'s left)'),
    'ears-down':     dict(layer='head', loop=False, script=['cat:ears-down']),
    'ears-forward':  dict(layer='head', loop=False, script=['cat:ears-forward']),
    'rub-head':      dict(layer='head', loop=False, script=['cat:rub-hand']),
    'bite-release':  dict(layer='head', loop=False, script=['cat:hang-item']),
    'lick':          dict(layer='head', loop=False, script=[]),
    'tail-idle':     dict(layer='tail', loop=True,  script=[]),
    'tail-flick':    dict(layer='tail', loop=False, script=['cat:tail-flick']),
}


def manifest(spec, slot):
    import bpy
    out = {'slot': slot, 'fps': FPS, 'speed': spec['speed'],
           'layers': {'body': BODY, 'head': HEAD, 'tail': TAIL},
           'how': 'Play one action per layer at the same time (three.js: one AnimationAction per layer, weight 1). '
                  'Each action only animates its own layer\'s bones. For body actions with move, when the clip ends move the cat by move (glTF axes) and switch to the next one.',
           'attach': {'mouth': 'jaw (bone tail)', 'head': 'head'},
           'actions': {}}
    for name, m in META.items():
        act = bpy.data.actions.get(name)
        if not act:
            continue
        f0, f1 = act.frame_range
        e = {'layer': m['layer'], 'seconds': round((f1 - f0) / FPS, 3), 'loop': m['loop'], 'script': m['script']}
        if 'frm' in m:
            e['from'], e['to'] = m['frm'], m['to']
        if 'move' in m:
            e['move'] = m['move']
        if 'note' in m:
            e['note'] = m['note'].replace('speed', str(spec['speed']))
        out['actions'][name] = e
    return out


# Action sets: each cat's JSON uses "sets" to pick which ones it gets
SETS = {
    'common': ['idle', 'walk', 'sit', 'sit-idle', 'stand', 'stretch', 'raise-paws', 'raise-paws-idle', 'clap-paws',
               'head-idle', 'look-back', 'look-around', 'look-up', 'look-down', 'ears-down', 'ears-forward', 'tail-idle', 'tail-flick'],
    'white': ['jump-frame', 'land', 'jump-up', 'jump-down', 'bow', 'paw-glass', 'lick-paw', 'rub-hand', 'hang-item',
              'look-hairpins', 'rub-head', 'bite-release', 'lick'],
    'climber': ['cling', 'climb-step', 'swat-branch', 'cling-look'],
    'sitter': ['gaze-up', 'look-visitor', 'tail-curl'],
    'quilt': ['flat', 'wiggle', 'peel-off', 'point-hearts', 'draw-heart', 'guide-hand', 'wave'],
}


def build_actions(ao, spec, apply_pose, key_pose, ids, Q):
    import bpy
    bpy.context.scene.render.fps = FPS
    # every frame is keyed; linear interpolation is enough, and the headset engine doesn't necessarily support glTF CUBICSPLINE
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    rig = Rig(ao, Q, apply_pose)
    rig.paw = spec.get('paw', 'FR')
    # Layers follow this cat's skeleton: tail2 and every tail bone after it go in the tail layer (the tabby's tail has 4 sections)
    global BODY, TAIL
    names = [b.name for b in ao.data.bones]
    TAIL = [n for n in names if n.startswith('tail') and n != 'tail1']
    BODY = [n for n in names if n not in HEAD and n not in TAIL]
    made = []
    R = {}
    # ---- body ----
    R['idle'] = lambda: act_posture(rig, 'idle', lambda t: stand(rig, t, breathe=t * 2), 4 * FPS)
    R['walk'] = lambda: act_walk(rig, spec)
    R['sit'] = lambda: act_posture(rig, 'sit', lambda t: sit(rig, t), int(1.1 * FPS))
    R['sit-idle'] = lambda: act_posture(rig, 'sit-idle', lambda t: sit(rig, 1.0, breathe=t * 2), 4 * FPS)
    R['stand'] = lambda: act_posture(rig, 'stand', lambda t: sit(rig, 1 - t), int(0.9 * FPS))
    R['jump-frame'] = lambda: act_jump_frame(rig)
    R['land'] = lambda: act_land(rig)
    R['jump-up'] = lambda: act_jump_up(rig)
    R['jump-down'] = lambda: act_jump_down(rig, spec.get('sill_drop', 0.40))
    R['stretch'] = lambda: act_stretch(rig)
    R['bow'] = lambda: act_bow(rig)
    R['paw-glass'] = lambda: act_paw_glass(rig)
    R['raise-paws'] = lambda: act_raise_paws(rig)
    R['raise-paws-idle'] = lambda: act_keys(rig, 'raise-paws-idle', [(0, P_beg(rig)), (0.5, mod(P_beg(rig), dloc=(0, 0, 0.002))), (1.0, P_beg(rig))], 2 * FPS)
    R['clap-paws'] = lambda: act_clap(rig)
    R['lick-paw'] = lambda: act_lick(rig)
    R['rub-hand'] = lambda: act_rub(rig)
    R['hang-item'] = lambda: act_hang_item(rig)
    # ---- head (head / jaw / ears) ----
    R['head-idle'] = lambda: act_head(rig, 'head-idle', [
        (0, {}), (0.3, {'head': (-3, 0, 6), 'ear.L': (-6, 0, 0)}), (0.55, {'head': (2, 0, -4), 'ear.R': (-8, 0, 0)}),
        (0.8, {'head': (0, 0, 2)}), (1, {})], 6 * FPS)
    R['look-back'] = lambda: act_head(rig, 'look-back', [
        (0, {}), (0.3, {'head': (-5, -12, 80)}), (0.75, {'head': (-5, -12, 80)}), (1, {})], int(2.6 * FPS))
    R['look-around'] = lambda: act_head(rig, 'look-around', [
        (0, {}), (0.2, {'head': (-4, 0, 45)}), (0.4, {'head': (-4, 0, 45)}), (0.65, {'head': (-4, 0, -45)}),
        (0.85, {'head': (-4, 0, -45)}), (1, {})], 3 * FPS)
    R['look-up'] = lambda: act_head(rig, 'look-up', [
        (0, {}), (0.3, {'head': (-40, 0, 0), 'ear.L': (8, 0, 0), 'ear.R': (8, 0, 0)}),
        (0.75, {'head': (-40, 0, 0), 'ear.L': (8, 0, 0), 'ear.R': (8, 0, 0)}), (1, {})], int(2.4 * FPS))
    R['look-down'] = lambda: act_head(rig, 'look-down', [
        (0, {}), (0.3, {'head': (40, 0, 0)}), (0.75, {'head': (40, 0, 0)}), (1, {})], int(2.4 * FPS))
    R['ears-down'] = lambda: act_head(rig, 'ears-down', [
        (0, {}), (0.25, {'head': (12, 0, 0), 'ear.L': (-50, 25, 0), 'ear.R': (-50, -25, 0)}),
        (0.8, {'head': (12, 0, 0), 'ear.L': (-50, 25, 0), 'ear.R': (-50, -25, 0)}), (1, {})], int(2.4 * FPS))
    R['ears-forward'] = lambda: act_head(rig, 'ears-forward', [
        (0, {}), (0.2, {'head': (-6, 0, 0), 'ear.L': (18, -8, 0), 'ear.R': (18, 8, 0)}),
        (0.8, {'head': (-6, 0, 0), 'ear.L': (18, -8, 0), 'ear.R': (18, 8, 0)}), (1, {})], 2 * FPS)
    R['look-hairpins'] = lambda: act_head(rig, 'look-hairpins', [
        (0, {}), (0.3, {'head': (35, 0, 50)}), (0.75, {'head': (35, 0, 50)}), (1, {})], int(2.6 * FPS))
    R['rub-head'] = lambda: act_head(rig, 'rub-head', [
        (0, {}), (0.2, {'head': (5, 22, 15), 'ear.L': (-20, 0, 0)}), (0.42, {'head': (3, -8, -5)}),
        (0.64, {'head': (5, 22, 15), 'ear.L': (-20, 0, 0)}), (0.85, {'head': (3, -8, -5)}), (1, {})], int(3 * FPS))
    R['bite-release'] = lambda: act_head(rig, 'bite-release', [
        (0, {}), (0.15, {'head': (10, 0, 0)}), (0.3, {'head': (12, 0, 0), 'jaw': (22, 0, 0)}), (0.38, {'head': (10, 0, 0), 'jaw': (3, 0, 0)}),
        (0.62, {'head': (-10, 0, 0), 'jaw': (3, 0, 0)}), (0.72, {'head': (-12, 0, 0), 'jaw': (20, 0, 0)}), (0.85, {'jaw': (2, 0, 0)}), (1, {})],
        int(3.2 * FPS))
    R['lick'] = lambda: act_head(rig, 'lick', [
        (0, {}), (0.18, {'head': (18, 10, 0)}),
        *[(0.22 + 0.15 * i + d, {'head': (18 + 10 * w, 10, 0), 'jaw': (10 * w, 0, 0)}) for i in range(4) for d, w in ((0, 0), (0.07, 1))],
        (0.85, {'head': (18, 10, 0)}), (1, {})], int(4 * FPS))
    # ---- tail ----
    R['tail-idle'] = lambda: act_head(rig, 'tail-idle', [
        (0, {}), (0.25, {'tail2': (0, 0, 14)}), (0.5, {}), (0.75, {'tail2': (0, 0, -14)}), (1, {})], 3 * FPS)
    R['tail-flick'] = lambda: act_head(rig, 'tail-flick', [
        (0, {}), (0.2, {'tail2': (-25, 0, 30)}), (0.45, {'tail2': (10, 0, -25)}), (0.7, {'tail2': (-10, 0, 10)}), (1, {})], int(1.2 * FPS))
    R['cling'] = lambda: act_cling(rig)
    R['climb-step'] = lambda: act_climb_step(rig)
    R['swat-branch'] = lambda: act_swat(rig)
    R['cling-look'] = lambda: act_head(rig, 'cling-look', [
        (0, {}), (0.09, {'ear.L': (-18, 0, 12)}),
        (0.23, {'head': (-10, -6, 41), 'ear.L': (-12, 0, 5)}),
        (0.38, {'head': (-30, -16, 94), 'ear.R': (6, 0, 0)}),
        (0.72, {'head': (-28, -14, 90)}),
        (0.84, {'head': (-20, -8, 65), 'ear.R': (-11, 0, 0)}), (1, {})], int(2.6 * FPS))
    UP = {'head': (-50, 6, 22), 'ear.L': (6, 0, 0), 'ear.R': (6, 0, 0)}
    R['gaze-up'] = lambda: act_head(rig, 'gaze-up', [
        (0, UP), (0.35, {'head': (-53, 6, 25), 'ear.L': (0, 0, 0), 'ear.R': (8, 0, 0)}), (0.7, {'head': (-48, 5, 20), 'ear.L': (8, 0, 0), 'ear.R': (4, 0, 0)}),
        (1, UP)], 5 * FPS)
    R['look-visitor'] = lambda: act_head(rig, 'look-visitor', [
        (0, UP), (0.3, {'head': (8, -6, -35)}), (0.7, {'head': (8, -6, -35), 'ear.L': (10, 0, 0), 'ear.R': (10, 0, 0)}), (1, UP)], int(3.2 * FPS))
    R['tail-curl'] = lambda: act_head(rig, 'tail-curl', [
        (0, {}), (0.35, {'tail3': (0, 0, 30), 'tail4': (-20, 0, 70)}), (0.6, {'tail3': (0, 0, 35), 'tail4': (-25, 0, 80)}), (1, {})], int(1.8 * FPS))
    R['flat'] = lambda: act_flat(rig)
    R['wiggle'] = lambda: act_wiggle(rig)
    R['peel-off'] = lambda: act_peel(rig)
    R['point-hearts'] = lambda: act_point_hearts(rig)
    R['draw-heart'] = lambda: act_draw_heart(rig)
    R['guide-hand'] = lambda: act_draw_heart(rig, 'guide-hand', 5.0, reach=0.03)
    R['wave'] = lambda: act_wave(rig)
    wanted = set()
    for st in spec.get('sets', ['common', 'white']):
        wanted |= set(SETS[st])
    for k, fn in R.items():
        if k in wanted and (ids is None or k in ids):
            made.append(fn())
    for act in bpy.data.actions:
        for fc in fcurves(act):
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
    ao.animation_data.action = None
    return made


def fcurves(act):
    # Blender 4.4+ layered actions: layers → strips → channelbags → fcurves; older versions use act.fcurves directly
    out = []
    for layer in getattr(act, 'layers', []):
        for strip in layer.strips:
            for cb in getattr(strip, 'channelbags', []):
                out.extend(cb.fcurves)
    if not out and hasattr(act, 'fcurves'):
        out = list(act.fcurves)
    return out
