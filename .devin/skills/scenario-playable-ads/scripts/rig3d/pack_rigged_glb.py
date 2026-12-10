"""Pack one rigged GLB plus animation-clip GLBs into one JS include for a three.js playable (scripts/rig3d).

Usage:
  python3 pack_rigged_glb.py --base glb/runner_rig.glb --name runner --out rig/runner_rig.js \
      --clip run=glb/runner_run.glb --clip attack=glb/runner_attack.glb --clip "death=glb/runner_death.glb#0" \
      [--height 1.0] [--yaw 0] [--tex 256] [--fps 18] [--in-place all|none|run,attack] [--trim run=0.4:1.2]
      [--loop run,idle] [--base-clips] [--rename "Take 001=idle"] [--normals] [--jpeg-q 82]

Why: a playable must not load files, and three.js's GLTFLoader pulls in fetch(). `pack_glb.py` packs one static
mesh, so this writes the mesh, the skeleton and the clips as quantized base64 that scripts/rig3d/rig3d.js turns
into a THREE.SkinnedMesh with an AnimationMixer, with no loader.

What it does:
  - Mesh: every skinned primitive of the base GLB (plus rigid meshes parented to a bone, as weight-1 skins) merged
    into one geometry in its bind pose. Positions int16 over the bounding box, UVs uint16, indices uint16/uint32,
    skin indices uint8 x4, skin weights uint8 x4 (top 4 influences, renormalized to 255). Normals only with --normals.
  - Space: yawed by --yaw degrees about +Y, scaled to --height (bind-pose bounding-box height), feet at y = 0,
    centred on x and z. glTF convention kept: +Y up, the character faces +Z (check the contact sheet; pass --yaw).
    Centimetre rigs and rotated armature nodes are baked away: bones carry no scale.
  - Skeleton: bone names (sanitized for three.js PropertyBinding), parent indices, rest translation and quaternion
    per bone (the bind pose), inverse bind matrices (float32). Bones with no weight below them are pruned.
  - Clips: each clip GLB may carry its own copy of the mesh and skeleton; its tracks map to the base skeleton by bone
    name, with a world-space rest-delta retarget (exact when the clip shares the base skeleton). Resampled at --fps,
    quaternion tracks int16 x4, position tracks only for the hips (and the root bone if it moves), uint16 over the
    clip's range. Tracks that never leave the rest pose are dropped. --in-place strips the hips' horizontal travel
    (linear trend from the first to the last frame), keeping the bob and sway.
  - Texture: the base-colour texture of the first textured material, downscaled to --tex, as a JPEG data URI.
    Without a texture, baseColorFactor and COLOR_0 become vertex colours.
Prints the size of each part. Load it after three.rig.min.js and rig3d.js; see references/rigged-3d.md.
"""
import argparse
import base64
import io
import json
import math
import os
import re
import struct
import sys
from pathlib import Path
from urllib.parse import unquote

import numpy as np
from PIL import Image

np.seterr(all="ignore")  # some numpy/BLAS builds on macOS warn spuriously in matmul

ONCE_WORDS = re.compile(r"death|die|dead|fall|collapse|hit|attack|slam|stagger|punch|swing|strike|jump|land|hurt", re.I)
HIPS_WORDS = re.compile(r"hips|pelvis", re.I)

# ---------------------------------------------------------------- GLB reading


class GLB:
    def __init__(self, path):
        self.path = Path(path)
        b = self.path.read_bytes()
        if b[:4] != b"glTF":
            sys.exit(f"{path}: not a binary glTF (.glb). Download the GLB (asset_download format=glb) or convert it.")
        jl = struct.unpack("<I", b[12:16])[0]
        self.j = json.loads(b[20:20 + jl])
        self.bin = b[20 + jl + 8:] if len(b) > 20 + jl else b""
        ext = set(self.j.get("extensionsUsed", []))
        bad = ext & {"KHR_draco_mesh_compression", "EXT_meshopt_compression"}
        if bad:
            sys.exit(f"{path}: compressed geometry ({', '.join(bad)}) is not supported; export it uncompressed.")
        self.nodes = self.j.get("nodes", [])
        self.parent = [-1] * len(self.nodes)
        for i, n in enumerate(self.nodes):
            for c in n.get("children", []):
                self.parent[c] = i
        self.order = []  # parents before children
        seen = set()

        def visit(i):
            if i in seen:
                return
            if self.parent[i] >= 0:
                visit(self.parent[i])
            seen.add(i)
            self.order.append(i)
        for i in range(len(self.nodes)):
            visit(i)

    def acc(self, i):
        x = self.j["accessors"][i]
        n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[x["type"]]
        dt = {5126: np.float32, 5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32}[x["componentType"]]
        if x.get("sparse"):
            sys.exit(f"{self.path}: sparse accessors are not supported")
        if "bufferView" not in x:
            arr = np.zeros((x["count"], n), dt)
        else:
            bv = self.j["bufferViews"][x["bufferView"]]
            off = bv.get("byteOffset", 0) + x.get("byteOffset", 0)
            item = np.dtype(dt).itemsize * n
            stride = bv.get("byteStride", 0) or item
            if stride != item:
                raw = np.frombuffer(self.bin, np.uint8, stride * (x["count"] - 1) + item, off)
                arr = np.stack([np.frombuffer(raw[k * stride:k * stride + item].tobytes(), dt) for k in range(x["count"])])
            else:
                arr = np.frombuffer(self.bin, dt, x["count"] * n, off).reshape(-1, n)
        if x.get("normalized") and dt != np.float32:
            info = np.iinfo(dt)
            arr = arr.astype(np.float64) / info.max
            if info.min < 0:
                arr = np.maximum(arr, -1.0)
        return arr if n > 1 else arr.reshape(-1)

    def local_trs(self, i):
        n = self.nodes[i]
        if "matrix" in n:
            M = np.array(n["matrix"], np.float64).reshape(4, 4).T
            return decompose(M)
        return (np.array(n.get("translation", [0, 0, 0]), np.float64),
                np.array(n.get("rotation", [0, 0, 0, 1]), np.float64),
                np.array(n.get("scale", [1, 1, 1]), np.float64))

    def worlds(self, override=None):
        """World matrices of every node; override = {node: (t, q, s)} for animated frames."""
        W = [None] * len(self.nodes)
        for i in self.order:
            t, q, s = override[i] if override and i in override else self.local_trs(i)
            L = compose(t, q, s)
            W[i] = L if self.parent[i] < 0 else W[self.parent[i]] @ L
        return W

    def image_bytes(self, img_index):
        img = self.j["images"][img_index]
        if "bufferView" in img:
            bv = self.j["bufferViews"][img["bufferView"]]
            o = bv.get("byteOffset", 0)
            return self.bin[o:o + bv["byteLength"]]
        uri = img.get("uri", "")
        if uri.startswith("data:"):
            return base64.b64decode(uri.split(",", 1)[1])
        # an external texture must sit inside the model's folder: a model file is untrusted input, and
        # whatever is read here ends up embedded in the shipped ad
        base = self.path.parent.resolve()
        p = (base / unquote(uri)).resolve()
        if not p.is_relative_to(base):
            print(f"{self.path}: texture '{uri}' is outside the model's folder, skipped", file=sys.stderr)
            return None
        return p.read_bytes() if p.is_file() else None

    def texture_of(self, mat_index):
        if mat_index is None:
            return None
        m = self.j.get("materials", [])[mat_index]
        bct = m.get("pbrMetallicRoughness", {}).get("baseColorTexture")
        if not bct:
            return None
        tex = self.j["textures"][bct["index"]]
        src = tex.get("source")
        for e in tex.get("extensions", {}).values():
            if "source" in e:
                src = e["source"]
        return src

    def color_of(self, mat_index):
        if mat_index is None:
            return np.ones(4)
        m = self.j.get("materials", [])[mat_index]
        return np.array(m.get("pbrMetallicRoughness", {}).get("baseColorFactor", [1, 1, 1, 1]), np.float64)


# ---------------------------------------------------------------- math


def q2m(q):
    x, y, z, w = q / (np.linalg.norm(q) or 1)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def m2q(R):
    t = np.trace(R)
    if t > 0:
        s = math.sqrt(t + 1.0) * 2
        q = [(R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s, 0.25 * s]
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = math.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2
        q = [0.25 * s, (R[0, 1] + R[1, 0]) / s, (R[0, 2] + R[2, 0]) / s, (R[2, 1] - R[1, 2]) / s]
    elif R[1, 1] > R[2, 2]:
        s = math.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2
        q = [(R[0, 1] + R[1, 0]) / s, 0.25 * s, (R[1, 2] + R[2, 1]) / s, (R[0, 2] - R[2, 0]) / s]
    else:
        s = math.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2
        q = [(R[0, 2] + R[2, 0]) / s, (R[1, 2] + R[2, 1]) / s, 0.25 * s, (R[1, 0] - R[0, 1]) / s]
    q = np.array(q)
    return q / np.linalg.norm(q)


def compose(t, q, s):
    M = np.eye(4)
    M[:3, :3] = q2m(np.asarray(q, np.float64)) * np.asarray(s, np.float64)
    M[:3, 3] = t
    return M


def decompose(M):
    t = M[:3, 3].copy()
    s = np.linalg.norm(M[:3, :3], axis=0)
    R = M[:3, :3] / np.where(s == 0, 1, s)
    if np.linalg.det(R) < 0:
        s[0] = -s[0]
        R[:, 0] = -R[:, 0]
    return t, m2q(R), s


def rigid(M):
    """Strip scale: (rotation, translation) of a similarity matrix, rotation orthonormalized."""
    U, _, Vt = np.linalg.svd(M[:3, :3])
    R = U @ Vt
    if np.linalg.det(R) < 0:
        U[:, -1] = -U[:, -1]
        R = U @ Vt
    return R, M[:3, 3].copy()


def slerp(a, b, f):
    d = float(np.dot(a, b))
    if d < 0:
        b, d = -b, -d
    if d > 0.9995:
        r = a + f * (b - a)
        return r / np.linalg.norm(r)
    th = math.acos(min(1.0, d))
    return (math.sin((1 - f) * th) * a + math.sin(f * th) * b) / math.sin(th)


def sample(times, vals, interp, t, path):
    """Sample one glTF animation sampler at time t."""
    n = len(times)
    if interp == "CUBICSPLINE":
        vals = vals.reshape(n, 3, -1)
    if t <= times[0]:
        v = vals[0, 1] if interp == "CUBICSPLINE" else vals[0]
        return v / np.linalg.norm(v) if path == "rotation" else v
    if t >= times[-1]:
        v = vals[-1, 1] if interp == "CUBICSPLINE" else vals[-1]
        return v / np.linalg.norm(v) if path == "rotation" else v
    k = int(np.searchsorted(times, t, side="right") - 1)
    t0, t1 = times[k], times[k + 1]
    f = (t - t0) / (t1 - t0) if t1 > t0 else 0.0
    if interp == "STEP":
        return vals[k]
    if interp == "CUBICSPLINE":
        dt = t1 - t0
        p0, m0 = vals[k, 1], vals[k, 2] * dt
        p1, m1 = vals[k + 1, 1], vals[k + 1, 0] * dt
        f2, f3 = f * f, f * f * f
        v = (2 * f3 - 3 * f2 + 1) * p0 + (f3 - 2 * f2 + f) * m0 + (-2 * f3 + 3 * f2) * p1 + (f3 - f2) * m1
        return v / np.linalg.norm(v) if path == "rotation" else v
    if path == "rotation":
        return slerp(vals[k], vals[k + 1], f)
    return vals[k] * (1 - f) + vals[k + 1] * f


def sanitize(name, used):
    s = re.sub(r"[\[\]\.:/\\\s]+", "_", name or "bone").strip("_") or "bone"
    base, k = s, 2
    while s in used:
        s = f"{base}_{k}"
        k += 1
    used.add(s)
    return s


def side_of(name):
    n = name.lower()
    if "left" in n or re.search(r"(^|[_.\s:-])l($|[_.\s:-])", n):
        return "L"
    if "right" in n or re.search(r"(^|[_.\s:-])r($|[_.\s:-])", n):
        return "R"
    return ""


def canon_names(g, joints):
    """Structural bone names (hips, spine1.., neck1, head, L.arm1..4, L.thumb1.., L.leg1..4) so a clip whose rig names
    its bones differently (pelvis/spine1/left_shoulder versus Hips/Spine/LeftArm) still maps onto the base skeleton."""
    js = set(joints)
    par = {}
    for j in joints:
        p = g.parent[j]
        while p >= 0 and p not in js:
            p = g.parent[p]
        par[j] = p
    kids = {j: [c for c in joints if par[c] == j] for j in joints}
    nm = lambda j: g.nodes[j].get("name", "")
    hips = next((j for j in joints if HIPS_WORDS.search(nm(j))), None)
    if hips is None:
        hips = next(j for j in joints if par[j] < 0)
    out = {hips: "hips"}

    def walk(c, label):
        d = 1
        while c is not None:
            out[c] = f"{label}{d}"
            k = kids[c]
            if len(k) != 1:
                return c
            c, d = k[0], d + 1
        return None
    sided = [c for c in kids[hips] if side_of(nm(c))]
    for c in sided:
        walk(c, side_of(nm(c)) + ".leg")
    spine = [c for c in kids[hips] if not side_of(nm(c))]
    cur, d, chest = (spine[0] if spine else None), 1, None
    while cur is not None:
        out[cur] = f"spine{d}"
        ch = kids[cur]
        if len([c for c in ch if side_of(nm(c))]) >= 2:
            chest = cur
            break
        ns = [c for c in ch if not side_of(nm(c))]
        cur, d = (ns[0] if len(ns) == 1 else None), d + 1
    if chest is not None:
        for c in kids[chest]:
            sd = side_of(nm(c))
            if not sd:
                end = walk(c, "neck")
                if end is not None:
                    out[end] = "head"
                continue
            hand = walk(c, sd + ".arm")
            if hand is not None:
                for f in kids[hand]:
                    fn = next((w for w in ("thumb", "index", "middle", "ring", "pinky", "little") if w in nm(f).lower()), None)
                    if fn:
                        walk(f, f"{sd}.{'pinky' if fn == 'little' else fn}")
    for j, c in list(out.items()):  # the head is named "head" whatever its depth
        if "head" in nm(j).lower() and c.startswith("neck") and not kids[j]:
            out[j] = "head"
    return out


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode("ascii")


# ---------------------------------------------------------------- arguments

ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
ap.add_argument("--base", required=True, help="rigged GLB (mesh + skin) that defines the mesh and skeleton")
ap.add_argument("--clip", action="append", default=[], help="name=path.glb[#animIndex]; repeat. Without name=, the GLB's animation names are used")
ap.add_argument("--name", required=True, help="character name: the include defines RIG3D_DATA[name]")
ap.add_argument("--out", required=True, help="output JS file, e.g. rig/runner_rig.js")
ap.add_argument("--height", type=float, default=1.0, help="bind-pose height in scene units (default 1.0)")
ap.add_argument("--yaw", type=float, default=0.0, help="degrees about +Y applied to the whole character")
ap.add_argument("--tex", type=int, default=256, help="texture size in px (longest side), default 256")
ap.add_argument("--jpeg-q", type=int, default=82)
ap.add_argument("--fps", type=float, default=15.0, help="clip resample rate, default 15")
ap.add_argument("--influences", type=int, default=4, choices=(1, 2, 3, 4), help="bone influences kept per vertex (default 4)")
ap.add_argument("--in-place", default="all", help="clips whose hips travel is stripped: all, none, or a comma list")
ap.add_argument("--trim", action="append", default=[], help="name=start:end seconds, e.g. run=0.5:1.3; repeat")
ap.add_argument("--loop", default=None, help="comma list of looping clips (default: names without attack/death/hit/... words)")
ap.add_argument("--cycle", default="auto",
                help="loop clips cut to their shortest clean cycle: auto (every loop clip whose pose repeats), none, or a comma list")
ap.add_argument("--cycle-tol", type=float, default=8.0,
                help="largest mean local bone error (degrees) accepted for a loop cut")
ap.add_argument("--skip-rest-frame", default="auto", choices=["auto", "none"],
                help="auto: drop key 0 when it is the bind pose and the motion starts at key 1")
ap.add_argument("--hold-trim", type=float, default=0.25,
                help="once clips ending in a still hold keep this many seconds of it (0 keeps everything)")
ap.add_argument("--rename", action="append", default=[], help="old=new clip name; repeat")
ap.add_argument("--base-clips", action="store_true", help="also pack the animations stored in the base GLB")
ap.add_argument("--normals", action="store_true", help="pack vertex normals (int8 x3) for a rim or toon pass")
ap.add_argument("--keep-weights", action="store_true",
                help="keep every skin weight as is (default: drop weights to bones far from the vertex, an auto-rig defect)")
ap.add_argument("--rot-tol", type=float, default=0.25, help="degrees; a rotation track within this of rest is dropped")
a = ap.parse_args()

base = GLB(a.base)
J = base.j

# ---------------------------------------------------------------- mesh

skinned_nodes = [i for i, n in enumerate(base.nodes) if "mesh" in n and "skin" in n]
if not skinned_nodes:
    sys.exit(f"{a.base}: no skinned mesh (no node with both mesh and skin). Rig it first.")
skins = J["skins"]
joint_nodes = []
ibm_by_node = {}
W_node_rest = base.worlds()


def skin_ref(g, sk, W, ibm):
    """The skin matrix at rest (W_joint_rest @ IBM): where the raw bind-pose vertices sit in the node world.
    Equal for every joint when the node rest pose is the bind pose; taken at the root joint otherwise."""
    js = sk["joints"]
    root = next((k for k, jn in enumerate(js) if not any(jn in g.nodes[o].get("children", []) for o in js)), 0)
    return W[js[root]] @ ibm[root]


mref_by_skin = {}
for ni in skinned_nodes:
    si_ = base.nodes[ni]["skin"]
    sk = skins[si_]
    ibm = base.acc(sk["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(np.float64) \
        if "inverseBindMatrices" in sk else np.tile(np.eye(4), (len(sk["joints"]), 1, 1))
    mref_by_skin[si_] = skin_ref(base, sk, W_node_rest, ibm)
    for k, jn in enumerate(sk["joints"]):
        if jn not in ibm_by_node:
            joint_nodes.append(jn)
            ibm_by_node[jn] = mref_by_skin[si_] @ np.linalg.inv(ibm[k])  # bone bind matrix in the node world
jset = set(joint_nodes)


def joint_ancestor(i):
    p = base.parent[i]
    while p >= 0 and p not in jset:
        p = base.parent[p]
    return p


P, UV, SI, SW, NR, COL, IDX = [], [], [], [], [], [], []
tex_src, warn = None, []
vbase = 0
rigid_nodes = [i for i, n in enumerate(base.nodes) if "mesh" in n and "skin" not in n]
for ni in skinned_nodes + rigid_nodes:
    node = base.nodes[ni]
    attach = None
    if "skin" not in node:
        attach = joint_ancestor(ni)
        if attach < 0:
            warn.append(f"mesh node '{node.get('name', ni)}' is neither skinned nor under a bone: skipped")
            continue
    joints_of_skin = skins[node["skin"]]["joints"] if "skin" in node else None
    for prim in J["meshes"][node["mesh"]]["primitives"]:
        if prim.get("mode", 4) != 4:
            continue
        at = prim["attributes"]
        p = base.acc(at["POSITION"]).astype(np.float64)
        n = len(p)
        nr = base.acc(at["NORMAL"]).astype(np.float64) if "NORMAL" in at else np.zeros((n, 3))
        if attach is not None:  # rigid mesh under a bone: bake its node transform, weight 1 to that bone
            M = W_node_rest[ni]
            p = p @ M[:3, :3].T + M[:3, 3]
            nr = nr @ M[:3, :3].T
            si = np.zeros((n, 4), np.int64)
            si[:, 0] = joint_nodes.index(attach)
            sw = np.zeros((n, 4))
            sw[:, 0] = 1
        else:  # skinned: raw positions are the bind pose; place them in the node world with the skin's rest matrix
            M = mref_by_skin[node["skin"]]
            p = p @ M[:3, :3].T + M[:3, 3]
            nr = nr @ M[:3, :3].T
            jl, wl = [], []
            for s in range(4):
                if f"JOINTS_{s}" not in at:
                    break
                jl.append(base.acc(at[f"JOINTS_{s}"]).astype(np.int64))
                wl.append(base.acc(at[f"WEIGHTS_{s}"]).astype(np.float64))
            jj, ww = np.concatenate(jl, 1), np.concatenate(wl, 1)
            gmap = np.array([joint_nodes.index(x) for x in joints_of_skin])
            jj = gmap[np.clip(jj, 0, len(gmap) - 1)]
            order = np.argsort(-ww, axis=1)[:, :4]
            si = np.take_along_axis(jj, order, 1)
            sw = np.take_along_axis(ww, order, 1)
        uv = base.acc(at["TEXCOORD_0"]).astype(np.float64) if "TEXCOORD_0" in at else np.zeros((n, 2))
        src = base.texture_of(prim.get("material"))
        if src is not None and tex_src is None:
            tex_src = src
        elif src is not None and src != tex_src:
            warn.append("several textures: only the first is packed (the other primitives reuse it)")
        col = np.tile(base.color_of(prim.get("material"))[:3], (n, 1))
        if "COLOR_0" in at:
            c0 = base.acc(at["COLOR_0"]).astype(np.float64)
            col = col * c0[:, :3]
        idx = base.acc(prim["indices"]).astype(np.int64) if "indices" in prim else np.arange(n)
        P.append(p); NR.append(nr); UV.append(uv); SI.append(si); SW.append(sw); COL.append(col)
        IDX.append(idx + vbase)
        vbase += n
pos = np.concatenate(P)
nrm = np.concatenate(NR)
uv = np.concatenate(UV)
si = np.concatenate(SI)
sw = np.concatenate(SW)
col = np.concatenate(COL)
idx = np.concatenate(IDX)

# weight sanity: an auto-rig sometimes weights a few vertices to a far bone (forearm vertices to the head), which
# shows as long spikes when that bone moves. Drop any weight whose bone segment lies far from the vertex in the bind
# pose (over 20% of the height and over 3x the nearest bone), renormalize; nothing left: weight 1 to the nearest bone.
jpar0 = [joint_nodes.index(joint_ancestor(n)) if joint_ancestor(n) >= 0 else -1 for n in joint_nodes]
cleaned = 0
if not a.keep_weights:
    jp = np.array([ibm_by_node[n][:3, 3] for n in joint_nodes])
    segs = [(k, c) for c in range(len(joint_nodes)) for k in [jpar0[c]] if k >= 0]
    segs += [(k, k) for k in range(len(joint_nodes)) if k not in {s_[0] for s_ in segs}]
    sa, sb = jp[[x[0] for x in segs]], jp[[x[1] for x in segs]]
    d = np.full((len(pos), len(joint_nodes)), np.inf)
    ab = sb - sa
    L2 = np.maximum((ab * ab).sum(1), 1e-12)
    for k_, (j0, _) in enumerate(segs):
        tt = np.clip(((pos - sa[k_]) @ ab[k_]) / L2[k_], 0, 1)
        dd = np.linalg.norm(pos - (sa[k_] + tt[:, None] * ab[k_]), axis=1)
        d[:, j0] = np.minimum(d[:, j0], dd)
    Hm = pos[:, 1].max() - pos[:, 1].min()
    dmin = d.min(1)
    dv = np.take_along_axis(d, si, 1)
    far = (sw > 1e-4) & (dv > np.maximum(0.2 * Hm, 3 * dmin[:, None]))
    rows = far.any(1)
    cleaned = int(rows.sum())
    sw = np.where(far, 0.0, sw)
    empty = sw.sum(1) <= 1e-6
    si[empty, 0] = d[empty].argmin(1)
    sw[empty, 0] = 1.0
    sw = sw / sw.sum(1, keepdims=True)
    order = np.argsort(-sw, axis=1)
    si = np.take_along_axis(si, order, 1)
    sw = np.take_along_axis(sw, order, 1)

# prune bones with no weight at or below them
used = np.zeros(len(joint_nodes), bool)
used[np.unique(si[sw > 1e-4])] = True
jpar = jpar0
keep = used.copy()
for k in range(len(joint_nodes)):
    if used[k]:
        p = jpar[k]
        while p >= 0:
            keep[p] = True
            p = jpar[p]
old2new = -np.ones(len(joint_nodes), np.int64)
kept = [k for k in range(len(joint_nodes)) if keep[k]]
# order bones parents-first
kept.sort(key=lambda k: base.order.index(joint_nodes[k]))
for nk, k in enumerate(kept):
    old2new[k] = nk
if len(kept) > 255:
    sys.exit(f"{len(kept)} bones: uint8 skin indices hold 255 at most")
bone_nodes = [joint_nodes[k] for k in kept]
si = np.where(sw > 1e-4, old2new[si], 0)
si = np.maximum(si, 0)
parents = []
for k in kept:
    p = jpar[k]
    while p >= 0 and not keep[p]:
        p = jpar[p]
    parents.append(int(old2new[p]) if p >= 0 else -1)
used_names = set()
names = [sanitize(base.nodes[n].get("name", f"bone{n}"), used_names) for n in bone_nodes]
raw_names = [base.nodes[n].get("name", f"bone{n}") for n in bone_nodes]
NB = len(bone_nodes)
base_canon = canon_names(base, joint_nodes)

# ---------------------------------------------------------------- space: yaw, scale to height, feet at 0

yaw = math.radians(a.yaw)
Ry = np.array([[math.cos(yaw), 0, math.sin(yaw)], [0, 1, 0], [-math.sin(yaw), 0, math.cos(yaw)]])
pr = pos @ Ry.T
h_src = pr[:, 1].max() - pr[:, 1].min()
if h_src <= 0:
    sys.exit("degenerate mesh height")
s_g = a.height / h_src
pr *= s_g
off = np.array([-(pr[:, 0].max() + pr[:, 0].min()) / 2, -pr[:, 1].min(), -(pr[:, 2].max() + pr[:, 2].min()) / 2])
G = np.eye(4)
G[:3, :3] = Ry * s_g
G[:3, 3] = off
pos_f = pr + off
nrm_f = nrm @ Ry.T
nl = np.linalg.norm(nrm_f, axis=1, keepdims=True)
nrm_f = nrm_f / np.where(nl == 0, 1, nl)


def bbox(points):
    return points.min(0), points.max(0)


# bind pose of each bone: inverse(IBM) in the base world, then G, scale stripped
B_bind = []
for n in bone_nodes:
    R, t = rigid(G @ ibm_by_node[n])
    B_bind.append((R, t))
rest_t, rest_q = [], []
for b in range(NB):
    R, t = B_bind[b]
    if parents[b] >= 0:
        Rp, tp = B_bind[parents[b]]
        Rl, tl = Rp.T @ R, Rp.T @ (t - tp)
    else:
        Rl, tl = R, t
    rest_t.append(tl)
    rest_q.append(m2q(Rl))
ibm_out = np.zeros((NB, 4, 4), np.float32)
for b in range(NB):
    R, t = B_bind[b]
    M = np.eye(4)
    M[:3, :3], M[:3, 3] = R, t
    ibm_out[b] = np.linalg.inv(M)

# does the node rest pose match the bind pose? (informational)
dev = 0.0
for b, n in enumerate(bone_nodes):
    R1, t1 = rigid(G @ W_node_rest[n])
    dev = max(dev, float(np.linalg.norm(t1 - B_bind[b][1])))
hips = next((b for b in range(NB) if HIPS_WORDS.search(raw_names[b])), None)
if hips is None:
    hips = next(b for b in range(NB) if parents[b] < 0)
roots = [b for b in range(NB) if parents[b] < 0]
tbones = sorted(set([hips] + roots))  # bones that may carry a position track

# ---------------------------------------------------------------- clips


def parse_clip(spec):
    if "=" in spec and not Path(spec).exists():
        name, path = spec.split("=", 1)
    else:
        name, path = None, spec
    ai = None
    if "#" in path:
        path, ai = path.rsplit("#", 1)
        ai = int(ai)
    return name, path, ai


renames = dict(r.split("=", 1) for r in a.rename)
trims = {}
for t in a.trim:
    k, v = t.split("=", 1)
    s0, s1 = v.split(":")
    trims[k] = (float(s0), float(s1))
specs = [parse_clip(c) for c in a.clip]
if a.base_clips:
    specs = [(None, a.base, None)] + specs

clips_out = {}
clip_report = []
for cname, cpath, ai in specs:
    g = base if Path(cpath).resolve() == Path(a.base).resolve() else GLB(cpath)
    anims = g.j.get("animations", [])
    if not anims:
        warn.append(f"{cpath}: no animation")
        continue
    picks = [ai] if ai is not None else list(range(len(anims)))
    if cname and ai is None and len(anims) > 1:
        # several takes in one file under one name: keep the longest
        lens = []
        for k, an in enumerate(anims):
            mx = max(float(g.acc(an["samplers"][c["sampler"]]["input"]).max()) for c in an["channels"])
            lens.append(mx)
        picks = [int(np.argmax(lens))]
        warn.append(f"{cpath}: {len(anims)} animations, packed the longest (#{picks[0]}) as '{cname}'")
    # clip world -> base world: same character in the same place unless the bind-pose boxes disagree
    C = np.eye(4)
    g_sk = [i for i, n in enumerate(g.nodes) if "mesh" in n and "skin" in n]
    if g is not base and g_sk:
        Wg0 = g.worlds()
        cps = []
        for i in g_sk:
            sk = g.j["skins"][g.nodes[i]["skin"]]
            ib = g.acc(sk["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(np.float64) \
                if "inverseBindMatrices" in sk else np.tile(np.eye(4), (len(sk["joints"]), 1, 1))
            M = skin_ref(g, sk, Wg0, ib)
            for pr_ in g.j["meshes"][g.nodes[i]["mesh"]]["primitives"]:
                cps.append(g.acc(pr_["attributes"]["POSITION"]).astype(np.float64) @ M[:3, :3].T + M[:3, 3])
        cp = np.concatenate(cps)
        b0, b1 = bbox(pos)
        c0, c1 = bbox(cp)
        hb, hc = b1[1] - b0[1], c1[1] - c0[1]
        cen_b, cen_c = (b0 + b1) / 2, (c0 + c1) / 2
        if abs(hc / hb - 1) > 0.03 or np.linalg.norm(cen_b - cen_c) > 0.03 * hb:
            k = hb / hc
            C[:3, :3] *= k
            C[:3, 3] = cen_b - k * cen_c
            C[1, 3] = b0[1] - k * c0[1]
            warn.append(f"{cpath}: bind pose differs from the base (height x{k:.3f}); aligned by bounding box")
    Gc = G @ C
    # clip bones by name, with their bind rotation (IBM if the clip has a skin, else its node rest)
    gname = {}
    for i, n in enumerate(g.nodes):
        gname.setdefault(n.get("name", f"bone{i}"), i)
    c_ibm = {}  # clip bone bind matrices in the clip's node world
    Wg_rest = g.worlds()
    for sk in g.j.get("skins", []):
        if "inverseBindMatrices" in sk:
            m = g.acc(sk["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(np.float64)
            M = skin_ref(g, sk, Wg_rest, m)
            for k, jn in enumerate(sk["joints"]):
                c_ibm.setdefault(jn, M @ np.linalg.inv(m[k]))
    cmap = [gname.get(rn) for rn in raw_names]
    by_name = sum(c is not None for c in cmap)
    if by_name < NB:  # rigs that name bones differently: map by structure
        cj = sorted({jn for sk in g.j.get("skins", []) for jn in sk["joints"]}) or list(range(len(g.nodes)))
        cc = {v: k for k, v in canon_names(g, cj).items()}
        for b in range(NB):
            if cmap[b] is None:
                cmap[b] = cc.get(base_canon.get(bone_nodes[b]))
        if sum(c is not None for c in cmap) > by_name:
            warn.append(f"{Path(cpath).name}: {by_name} of {NB} bones matched by name, "
                        f"{sum(c is not None for c in cmap) - by_name} more by skeleton structure")
    c_bindR = []
    for b in range(NB):
        ci = cmap[b]
        if ci is None:
            c_bindR.append(None)
            continue
        Mb = c_ibm[ci] if ci in c_ibm else Wg_rest[ci]
        c_bindR.append(rigid(Gc @ Mb)[0])
    missing = [raw_names[b] for b in range(NB) if cmap[b] is None]
    mism = max([0.0] + [math.degrees(math.acos(min(1, (np.trace(c_bindR[b].T @ B_bind[b][0]) - 1) / 2)))
                        for b in range(NB) if c_bindR[b] is not None])
    for an_i in picks:
        an = anims[an_i]
        nm = cname or an.get("name") or f"{Path(cpath).stem}_{an_i}"
        nm = renames.get(nm, nm)
        nm = re.sub(r"[^A-Za-z0-9_]+", "_", nm).strip("_") or f"clip{len(clips_out)}"
        chans = []
        dur = 0.0
        for c in an["channels"]:
            tgt = c["target"]
            if "node" not in tgt or tgt["path"] not in ("translation", "rotation", "scale"):
                continue
            smp = an["samplers"][c["sampler"]]
            ti = g.acc(smp["input"]).astype(np.float64).reshape(-1)
            vo = g.acc(smp["output"]).astype(np.float64)
            chans.append((tgt["node"], tgt["path"], ti, vo, smp.get("interpolation", "LINEAR")))
            dur = max(dur, float(ti.max()))
        t0, t1 = trims.get(nm, (0.0, dur))
        rest_note = ""
        if a.skip_rest_frame == "auto" and nm not in trims:
            # Some motion models store the bind pose as key 0, then the motion from key 1: a one-frame pop on play
            k0a, k01, steps = [], [], []
            for node, path, ti, vo, interp in chans:
                if path != "rotation" or len(ti) < 6:
                    continue
                rq0 = np.array(g.local_trs(node)[1], dtype=np.float64)
                angq = lambda q1, q2: math.degrees(2 * math.acos(min(1.0, abs(float(np.dot(q1, q2)) / (np.linalg.norm(q1) * np.linalg.norm(q2) + 1e-12)))))
                k0a.append(angq(vo[0], rq0))
                k01.append(angq(vo[0], vo[1]))
                steps.append(np.median([angq(vo[i], vo[i + 1]) for i in range(1, min(len(vo) - 1, 12))]))
            if k0a and np.mean(k0a) < 0.5 and np.mean(k01) > max(4 * np.mean(steps), 3.0):
                t0 = float(chans[0][2][1])
                rest_note = f", bind-pose key 0 dropped (start {t0:.3f} s)"
        t1 = min(t1, dur)
        n_fr = max(2, int(round((t1 - t0) * a.fps)) + 1)
        times = np.linspace(t0, t1, n_fr)
        # per frame: clip worlds -> base bone worlds (rest-delta retarget) -> locals
        Rw = np.zeros((n_fr, NB, 3, 3))
        Pw = np.zeros((n_fr, NB, 3))
        for f, t in enumerate(times):
            ov = {}
            for node, path, ti, vo, interp in chans:
                cur = ov.get(node) or list(g.local_trs(node))
                v = sample(ti, vo, interp, t, path)
                cur[{"translation": 0, "rotation": 1, "scale": 2}[path]] = v
                ov[node] = cur
            Wg = g.worlds({k: tuple(v) for k, v in ov.items()})
            for b in range(NB):
                ci, p = cmap[b], parents[b]
                if ci is not None:
                    Rc, tc = rigid(Gc @ Wg[ci])
                    Rw[f, b] = Rc @ c_bindR[b].T @ B_bind[b][0]
                else:
                    Rw[f, b] = (Rw[f, p] if p >= 0 else np.eye(3)) @ q2m(rest_q[b])
                if b in tbones and ci is not None:
                    Pw[f, b] = tc
                else:
                    Pw[f, b] = (Pw[f, p] + Rw[f, p] @ rest_t[b]) if p >= 0 else rest_t[b]
        loop = (nm in a.loop.split(",")) if a.loop is not None else not ONCE_WORDS.search(nm)
        inplace = a.in_place == "all" or nm in a.in_place.split(",")
        if inplace:
            d = Pw[-1, hips] - Pw[0, hips]
            for f in range(n_fr):
                k = f / (n_fr - 1)
                for b in tbones:
                    Pw[f, b, 0] -= d[0] * k
                    Pw[f, b, 2] -= d[2] * k
            # also recentre the hips over the origin at frame 0 (x, z), as the rest pose is
            dx = Pw[0, hips].copy() - (np.array(B_bind[hips][1]))
            for b in tbones:
                Pw[:, b, 0] -= dx[0]
                Pw[:, b, 2] -= dx[2]
        cyc_note = ""
        want_cycle = (a.cycle == "auto" and loop) or nm in a.cycle.split(",")
        if want_cycle and nm not in trims and n_fr > int(a.fps):
            # the cleanest loop inside the take: frames s < k whose local pose (and the next frame's) match, so a
            # 3 to 8 s take with drifting cycles becomes one seamless loop
            Ql = np.zeros((n_fr, NB, 4))
            for f in range(n_fr):
                for bb in range(NB):
                    pp = parents[bb]
                    Ql[f, bb] = m2q((Rw[f, pp].T @ Rw[f, bb]) if pp >= 0 else Rw[f, bb])
            hy = Pw[:, hips, 1]
            def perr(i, j):
                d = np.abs(np.sum(Ql[i] * Ql[j], axis=1))
                return float(np.mean(np.degrees(2 * np.arccos(np.clip(d, 0, 1))))) + 100 * abs(hy[i] - hy[j]) / a.height
            kmin = max(3, int(round(0.5 * a.fps)))
            best = None
            for s0 in range(0, min(n_fr - kmin - 2, int(round(1.2 * a.fps)))):
                far = [perr(s0, j) for j in range(n_fr)]
                for k in range(s0 + kmin, n_fr - 1):
                    e = 0.5 * (perr(s0, k) + perr(s0 + 1, k + 1))
                    if max(far[s0:k + 1]) < max(4 * e, 3.0):
                        continue  # the pose barely left the start: a twitch, not a cycle
                    score = e + 0.4 * (k - s0) / a.fps  # prefer the shorter of two equally clean loops
                    if best is None or score < best[0]:
                        best = (score, e, s0, k)
            if best is not None and best[1] < a.cycle_tol:
                _, e, s0, k = best
                Rw, Pw, times = Rw[s0:k + 1].copy(), Pw[s0:k + 1].copy(), times[s0:k + 1]
                n_fr = k - s0 + 1
                if inplace:  # residual travel inside the loop
                    d = Pw[-1, hips] - Pw[0, hips]
                    for f in range(n_fr):
                        for bb in tbones:
                            Pw[f, bb, 0] -= d[0] * f / (n_fr - 1)
                            Pw[f, bb, 2] -= d[2] * f / (n_fr - 1)
                    Pw[-1] = Pw[0]
                else:
                    Pw[-1, :, 1] = Pw[0, :, 1]
                Rw[-1] = Rw[0]  # close the loop exactly
                t0, t1 = times[0], times[-1]
                cyc_note = f", loop cut {t0:.2f} to {t1:.2f} s (pose error {e:.1f} deg)"
            elif best is not None:
                cyc_note = f", no clean loop (best pose error {best[1]:.1f} deg), kept whole"
        if not loop and a.hold_trim > 0 and nm not in trims and n_fr > 8:
            # a once clip that ends in a long still hold (lying on the ground): keep a.hold_trim s of it, clamp does the rest
            def step(i):
                return float(np.mean([math.degrees(math.acos(min(1.0, max(-1.0, (np.trace(Rw[i, bb].T @ Rw[i + 1, bb]) - 1) / 2))))
                                      for bb in range(NB)]) + 100 * np.linalg.norm(Pw[i + 1, hips] - Pw[i, hips]) / a.height)
            last = n_fr - 1
            while last > 4 and step(last - 1) < 0.35:
                last -= 1
            keep = min(n_fr, last + 1 + int(round(a.hold_trim * a.fps)))
            if keep < n_fr - 1:
                cyc_note += f", still hold trimmed after {times[keep - 1] - t0:.2f} s"
                Rw, Pw, times, n_fr = Rw[:keep], Pw[:keep], times[:keep], keep
                t1 = times[-1]
        qtr, ptr = [], []
        for b in range(NB):
            p = parents[b]
            Q = np.zeros((n_fr, 4))
            for f in range(n_fr):
                Rl = (Rw[f, p].T @ Rw[f, b]) if p >= 0 else Rw[f, b]
                q = m2q(Rl)
                if f and np.dot(q, Q[f - 1]) < 0:
                    q = -q
                elif not f and np.dot(q, rest_q[b]) < 0:
                    q = -q
                Q[f] = q
            ang = np.degrees(2 * np.arccos(np.clip(np.abs(Q @ rest_q[b]), 0, 1)))
            if ang.max() > a.rot_tol:
                Qh = Q * np.where(Q[:, 3:4] < 0, -1, 1)  # w >= 0: store x, y, z only, the runtime rebuilds w
                qtr.append([b, b64(np.round(np.clip(Qh[:, :3], -1, 1) * 32767).astype(np.int16))])
            if b in tbones and cmap[b] is not None:
                T = np.zeros((n_fr, 3))
                for f in range(n_fr):
                    T[f] = (Rw[f, p].T @ (Pw[f, b] - Pw[f, p])) if p >= 0 else Pw[f, b]
                if np.abs(T - rest_t[b]).max() > 1e-4 * a.height:
                    lo, hi = T.min(0), T.max(0)
                    rng = np.where(hi - lo < 1e-9, 1e-9, hi - lo)
                    qv = np.round((T - lo) / rng * 65535).astype(np.uint16)
                    ptr.append([b, b64(qv), [round(float(x), 6) for x in lo], [round(float(x), 7) for x in rng / 65535]])
        clips_out[nm] = {"d": round(float(t1 - t0), 4), "n": n_fr, "loop": loop, "q": qtr, "p": ptr}
        clip_report.append((nm, cpath, an_i, t1 - t0, n_fr, len(qtr), len(ptr), loop, inplace, missing, mism, rest_note + cyc_note))

# ---------------------------------------------------------------- texture

tex_uri, tex_info = None, "none"
if tex_src is not None:
    ib = base.image_bytes(tex_src)
    if ib:
        im = Image.open(io.BytesIO(ib)).convert("RGB")
        w0, h0 = im.size
        im.thumbnail((a.tex, a.tex), Image.LANCZOS)
        bio = io.BytesIO()
        im.save(bio, "JPEG", quality=a.jpeg_q, optimize=True)
        tex_uri = "data:image/jpeg;base64," + base64.b64encode(bio.getvalue()).decode("ascii")
        tex_info = f"{w0}x{h0} -> {im.size[0]}x{im.size[1]} JPEG q{a.jpeg_q}"

# ---------------------------------------------------------------- write

lo, hi = pos_f.min(0), pos_f.max(0)
pc, ph = (lo + hi) / 2, np.maximum((hi - lo) / 2, 1e-9)
qpos = np.round((pos_f - pc) / ph * 32767).astype(np.int16)
uvlo, uvhi = uv.min(0), uv.max(0)
if uvlo.min() >= 0 and uvhi.max() <= 1:
    uvlo, uvrng = np.zeros(2), np.ones(2)
else:
    uvrng = np.maximum(uvhi - uvlo, 1e-9)
quv = np.round((uv - uvlo) / uvrng * 65535).astype(np.uint16)
idx32 = len(pos_f) >= 65536
qidx = idx.astype(np.uint32 if idx32 else np.uint16)
NI = a.influences
w = np.clip(sw[:, :NI], 0, None)
w = w / np.where(w.sum(1, keepdims=True) == 0, 1, w.sum(1, keepdims=True))
qw = np.floor(w * 255 + 0.5).astype(np.int64)
fix = 255 - qw.sum(1)
qw[np.arange(len(qw)), np.argmax(qw, 1)] += fix
qsi = np.where(qw > 0, si[:, :NI], 0).astype(np.uint8)
qsw = np.clip(qw[:, :NI - 1], 0, 255).astype(np.uint8)  # the last weight is 255 minus the others

data = {
    "v": 2, "name": a.name, "height": a.height, "verts": int(len(pos_f)), "tris": int(len(idx) // 3),
    "pos": b64(qpos), "pc": [round(float(x), 6) for x in pc], "ph": [round(float(x), 6) for x in ph],
    "uv": b64(quv), "uvo": [float(x) for x in uvlo], "uvs": [float(x) for x in uvrng],
    "idx": b64(qidx), "idx32": bool(idx32),
    "inf": NI, "si": b64(qsi), "sw": b64(qsw),
    "bones": names, "parents": parents, "hips": int(hips),
    "rt": [round(float(x), 6) for t in rest_t for x in t],
    "rq": [round(float(x), 7) for q in rest_q for x in q],
    "ibm": b64(ibm_out.transpose(0, 2, 1).reshape(-1)),  # column-major like THREE.Matrix4.elements
    "tex": tex_uri,
    "clips": clips_out,
}
if a.normals:
    data["nrm"] = b64(np.round(nrm_f * 127).astype(np.int8))
if tex_uri is None:
    data["col"] = b64(np.round(np.clip(col, 0, 1) * 255).astype(np.uint8))

out = Path(a.out)
out.parent.mkdir(parents=True, exist_ok=True)
js = (f"/* {a.name}: generated by scripts/rig3d/pack_rigged_glb.py from {Path(a.base).name}"
      f"{' + ' + ', '.join(Path(c[1]).name for c in specs if c[1] != a.base) if specs else ''}. Do not edit. */\n"
      f"(window.RIG3D_DATA = window.RIG3D_DATA || {{}})[{json.dumps(a.name)}] = "
      + json.dumps(data, separators=(",", ":")) + ";\n")
out.write_text(js)


def kb(s):
    return f"{len(s) / 1024:7.1f} KB"


print(f"{a.name}: {len(pos_f)} verts, {len(idx) // 3} tris, {NB} bones (of {len(joint_nodes)}), hips '{raw_names[hips]}', "
      f"height {a.height}, yaw {a.yaw}, node rest vs bind pose max offset {dev / a.height * 100:.1f}% of height")
print(f"skin weights: {cleaned} vertices had a weight to a far bone, dropped" if cleaned else "skin weights: clean")
print("parts (base64 in the JS):")
for k in ("pos", "uv", "idx", "si", "sw", "nrm", "col", "ibm"):
    if k in data:
        print(f"  {k:5s} {kb(data[k])}")
print(f"  rest  {kb(json.dumps(data['rt']) + json.dumps(data['rq']) + json.dumps(names))}  (names, parents, rest t/q)")
print(f"  tex   {kb(tex_uri or '')}  {tex_info}")
for nm, cpath, ai, d, n_fr, nq, np_, loop, inpl, missing, mism, cyc_note in clip_report:
    print(f"  clip {nm:10s} {kb(json.dumps(clips_out[nm]))}  {d:.2f} s, {n_fr} frames, {nq} rot + {np_} pos tracks, "
          f"{'loop' if loop else 'once'}{', in place' if inpl else ''}{cyc_note}  <- {Path(cpath).name}#{ai}"
          + (f"  [bones missing in clip: {len(missing)}]" if missing else "")
          + (f"  [bind rotation mismatch up to {mism:.1f} deg, retargeted]" if mism > 1 else ""))
print(f"total {out}  {len(js) / 1024:.1f} KB")
for m in dict.fromkeys(warn):
    print("warning:", m)
