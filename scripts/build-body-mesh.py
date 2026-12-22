"""Regenerate src/shared/components/bodyMap/bodyMesh.json from the BodyParts3D anatomy scans.

Usage: python scripts/build-body-mesh.py path/to/isa_BP3D_4.0_obj_99.zip [out.json]
Needs: pip install numpy scipy scikit-image fast-simplification
Takes about a minute.

Source (142 MB): https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip
BodyParts3D, (c) The Database Center for Life Science, licensed under CC BY 4.0. Keep the credit.

The scanned skin is made into a plain body, then pulled in onto the muscles. Each point takes the
name of the nearest muscle, the names are smoothed into clean borders, and the triangles are cut
along those borders. The file holds the right half only, in millimetres, and the app mirrors it.

To change the result:
  BIAS         how eagerly each muscle takes area from its neighbours
  LATS, label  areas drawn by hand, where the scan has no usable muscle
  FAN, AXIS    the direction of the muscle fibres
  cut(21000)   triangles before the borders are cut in
"""

import argparse
import base64
import json
import zipfile
from pathlib import Path

import fast_simplification
import numpy as np
from scipy import ndimage as ndi
from scipy import sparse as sp
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

MESH = Path(__file__).resolve().parent.parent / "src/shared/components/bodyMap/bodyMesh.json"

parser = argparse.ArgumentParser()
parser.add_argument("zip")
parser.add_argument("out", nargs="?", type=Path, default=MESH)
args = parser.parse_args()

SKIN = "FJ2810"
# (group, part, source files)
PARTS = [
    ("chest_upper", "", "1447"),
    ("chest_lower", "", "1446 1464"),
    ("back_upper", "infra", "1500 1506 1508"),
    ("back_upper", "teres", "1507"),
    ("back_upper", "rhomboid", "1536 1537"),
    ("traps", "", "1520 1521 1554"),
    ("neck", "scm", "1595"),
    ("neck", "side", "1545 1546 1592 1593 1594 1532 1538"),
    ("neck", "front", "1596 1586 1597 1583 1556 1579"),
    ("shoulders_front", "", "1468"),
    ("shoulders_side", "", "1467"),
    ("shoulders_rear", "", "1513"),
    ("biceps", "biceps", "1478 1512 1488"),
    ("biceps", "brachialis", "1486"),
    ("triceps", "lateral", "1477"),
    ("triceps", "long", "1479"),
    ("triceps", "medial", "1480"),
    ("forearms", "radial", "1487 1490"),
    ("forearms", "flexors", "1473 1518 1496 1475 1499 1502 1474 1516 1497 1498 1503"),
    ("forearms", "extensors", "1489 1472 1517 1491 1492 1493 1484 1495 1494 1505 1485"),
    ("obliques", "oblique", "1452"),
    ("obliques", "serratus", "1459"),
    ("lower_back", "", "1527 1528 1535 1544"),
    ("glutes", "", "1418"),
    ("abductors", "medius", "1419 1420"),
    ("abductors", "tract", "1438 1423"),
    ("quads", "rectus", "1433"),
    ("quads", "lateral", "1442 1441"),
    ("quads", "medial", "1443"),
    ("hamstrings", "lateral", "1395 1444"),
    ("hamstrings", "medial", "1435 1436"),
    ("calves", "gastro_lateral", "1394"),
    ("calves", "gastro_medial", "1397"),
    ("calves", "soleus", "1437 1405 1440 1414 1415 1429 1430"),
    ("calves", "tibialis", "1439 1408 1406"),
    ("calves", "fibularis", "1409 1410 1411"),
    ("adductors", "", "1401 1402 1403 1404 1421 1427"),
    ("hip_flexors", "iliopsoas", "1422 1431"),
    ("hip_flexors", "sartorius", "1434"),
]
# Voxel size, mm.
H = 2.0
LO = np.array([-24.0, -84.0, -64.0])
N3 = (184, 868, 162)


def load(z, name):
    v, t = [], []
    for l in z.read(f"isa_BP3D_4.0_obj_99/{name}.obj").decode().splitlines():
        if l.startswith("v "):
            v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith("f "):
            p = [int(x.split("/")[0]) - 1 for x in l.split()[1:]]
            t += [[p[0], p[i], p[i + 1]] for i in range(1, len(p) - 1)]
    v = np.array(v)
    # Right side to +x, y up, z front.
    return np.c_[-v[:, 0], v[:, 2], -v[:, 1]], np.array(t)[:, ::-1]


def sample(v, t, step):
    """Points on every triangle, no further than step apart."""
    out = [v]
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    size = np.maximum.reduce(
        [np.linalg.norm(a - b, axis=1), np.linalg.norm(b - c, axis=1), np.linalg.norm(a - c, axis=1)]
    )
    k = np.ceil(size / step).astype(int)
    for n in np.unique(k[k > 1]):
        m = k == n
        i, j = np.meshgrid(np.arange(n + 1), np.arange(n + 1), indexing="ij")
        ok = i + j <= n
        i, j = i[ok] / n, j[ok] / n
        out.append(
            (
                a[m][:, None] * (1 - i - j)[None, :, None]
                + b[m][:, None] * i[None, :, None]
                + c[m][:, None] * j[None, :, None]
            ).reshape(-1, 3)
        )
    return np.vstack(out)


def read_source():
    r = {}
    with zipfile.ZipFile(args.zip) as z:
        v, t = load(z, SKIN)
        r["skin"] = sample(v, t, 1.5)
        for i, (_, _, ids) in enumerate(PARTS):
            r[f"p{i}"] = np.unique(
                np.round(np.vstack([sample(*load(z, "FJ" + q), 2.0) for q in ids.split()]), 1), axis=0
            ).astype("f4")
    return r


src = read_source()


def solid():
    g = np.zeros(N3, bool)
    i = np.round((src["skin"] - LO) / H).astype(int)
    ok = ((i >= 0) & (i < N3)).all(1)
    g[tuple(i[ok].T)] = True
    g = ndi.binary_dilation(g, iterations=2)
    lab, _ = ndi.label(~g)
    outside = lab == lab[-1, -1, -1]
    body = ndi.binary_erosion(ndi.binary_fill_holes(~outside), iterations=2)
    return dict(body=body)


body = solid()["body"]


def smoothstep(x, a, b):
    s = np.clip((x - a) / (b - a), 0, 1)
    return s * s * (3 - 2 * s)


def relax(z, hole):
    """Fill hole with a membrane stretched over its edge, symmetric about x = 0."""
    n = z.size
    k = np.arange(n).reshape(z.shape)
    r = [np.roll(k, 1, 0), np.roll(k, -1, 0), np.roll(k, 1, 1), np.roll(k, -1, 1)]
    r[0][0] = k[1]
    L = sp.csr_matrix(
        (np.ones(4 * n), (np.tile(k.ravel(), 4), np.concatenate([q.ravel() for q in r]))), (n, n)
    ) - 4 * sp.eye(n)
    h = np.where(hole.ravel())[0]
    o = np.where(~hole.ravel())[0]
    B = L[h]
    out = z.astype(float).ravel()
    out[h] = splu(B[:, h].tocsc()).solve(-(B[:, o] @ out[o]))
    return out.reshape(z.shape)


def base():
    b = body[12:].copy()
    X, Y, Z = np.ogrid[0 : b.shape[0], 0 : N3[1], 0 : N3[2]]
    X, Y, Z = X * H, Y * H + LO[1], Z * H + LO[2]
    # A plain pelvis: the front is filled in from the surface around it, the fold behind is kept shallow.
    front = np.where(b.any(2), N3[2] - 1 - b[:, :, ::-1].argmax(2), 0) * H + LO[2]
    hole = (X[..., 0] < 58) & (Y[..., 0] > 676) & (Y[..., 0] < 816)
    front = relax(np.minimum(front, 186), hole)
    soft = ndi.gaussian_filter(ndi.binary_dilation(hole, iterations=6).astype(float), 4, mode="mirror") * (
        Y[..., 0] > 640
    )
    front += soft * (ndi.gaussian_filter(front, 5, mode="mirror") - front)
    hole = (soft > 0.02)[..., None]
    b = np.where(hole, (b | (Z > 90) & (Y > 676)) & (Z <= front[..., None]), b)
    back = b.argmax(2) * H + LO[2]
    row = back[15][None, :, None]
    fold = row + np.interp(Y, [724, 756], [46, 13]) * (1 - X / 30)
    b |= (X < 30) & (Y > 724) & (Y < 900) & (Z > fold) & (Z < 90)
    full = np.concatenate([b[:0:-1], b], 0).astype("f4")
    c = len(b) - 1
    f = {s: ndi.gaussian_filter(full, s / H)[c:] for s in (1.8, 5.5, 11)}
    head = smoothstep(Y + (Z - 90) * 0.28, 1400, 1450)
    fine = np.maximum(smoothstep(Y, 830, 790) * (X > 200), smoothstep(Y, 70, 30))
    g = f[5.5] * (1 - fine) + f[1.8] * fine
    g = g * (1 - head) + f[11] * head
    step = 1.5
    n = [int((q - 1) / step) for q in g.shape]
    g = ndi.map_coordinates(g, np.meshgrid(*[np.arange(q) * step for q in n], indexing="ij"), order=1)
    v, t, _, _ = marching_cubes(np.pad(g, ((0, 1), (1, 1), (1, 1))), 0.5)
    v = v * step * H + [0, LO[1] - step * H, LO[2] - step * H]
    t = t[:, ::-1]
    lab = sp.csgraph.connected_components(
        sp.csr_matrix((np.ones(len(t) * 2), (t[:, [0, 1]].ravel(), t[:, [1, 2]].ravel())), (len(v),) * 2),
        False,
    )[1]
    keep = lab == np.bincount(lab).argmax()
    j = np.cumsum(keep) - 1
    return dict(v=v[keep], t=j[t[keep[t[:, 0]]]])


r = base()
v, t = r["v"], r["t"]


def edges(t, n):
    e = np.sort(np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1)
    return np.unique(e, axis=0)


def laplacian(v, t):
    """Cotangent Laplacian (positive) and vertex areas."""
    I, J, W = [], [], []
    area = np.zeros(len(v))
    for k in range(3):
        i, j, o = t[:, k], t[:, (k + 1) % 3], t[:, (k + 2) % 3]
        a, b = v[i] - v[o], v[j] - v[o]
        cr = np.linalg.norm(np.cross(a, b), axis=1)
        w = np.clip((a * b).sum(1) / np.maximum(cr, 1e-6), 0.05, 5) / 2
        I += [i, j]
        J += [j, i]
        W += [w, w]
        area += np.bincount(i, cr / 6, len(v))
    W = sp.csr_matrix((np.concatenate(W), (np.concatenate(I), np.concatenate(J))), (len(v),) * 2)
    return sp.diags(np.asarray(W.sum(1)).ravel()) - W, area


def normals(v, t):
    f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.stack([sum(np.bincount(t[:, k], f[:, a], len(v)) for k in range(3)) for a in range(3)], 1)
    n[np.abs(v[:, 0]) < 1e-3, 0] = 0
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def heat(L, area, f, s):
    """Gaussian-like smoothing of f over a length of s mm."""
    return splu((sp.diags(area) + s * s / 2 * L).tocsc()).solve(area[:, None] * f if f.ndim > 1 else area * f)


def shrink():
    L, area = laplacian(v, t)
    n = heat(L, area, normals(v, t), 14)
    n[np.abs(v[:, 0]) < 1e-3, 0] = 0
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    g = np.zeros(N3, "f4")
    for i in range(len(PARTS)):
        k = np.round((src[f"p{i}"] - LO) / H).astype(int)
        g[tuple(k[((k >= 0) & (k < N3)).all(1)].T)] = 1
    g = ndi.gaussian_filter(g, 0.8)
    depth = np.arange(-4, 34, 0.5)
    hit = np.full(len(v), np.nan)
    for d in depth[::-1]:
        on = ndi.map_coordinates(g, ((v - n * d - LO) / H).T, order=1) > 0.3
        hit[on] = d
    return dict(n=n, hit=hit)


r = shrink()
n0, hit = r["n"], r["hit"]


def blend(v):
    """How plain the surface is: 1 on the head, hands and feet, 0 on the muscles."""
    x, y, z = v.T
    return np.maximum.reduce(
        [
            smoothstep(y + (z - 90) * 0.3, 1392, 1428),
            smoothstep(y, 822, 788) * (x > 200),
            smoothstep(y, 78, 48),
        ]
    )


def surface(f, step=1.0):
    """The zero level of a voxel field, closed on the x = 0 plane."""
    v, t, _, _ = marching_cubes(np.pad(f, ((0, 1), (1, 1), (1, 1)), constant_values=-1), 0)
    v = v * H * step + [0, LO[1] - H * step, LO[2] - H * step]
    t = t[:, ::-1]
    lab = sp.csgraph.connected_components(
        sp.csr_matrix((np.ones(len(t) * 2), (t[:, [0, 1]].ravel(), t[:, [1, 2]].ravel())), (len(v),) * 2),
        False,
    )[1]
    keep = lab == np.bincount(lab).argmax()
    j = np.cumsum(keep) - 1
    return v[keep], j[t[keep[t[:, 0]]]]


def carve():
    """Pull the surface in onto the muscles, bridging the places without any."""
    L, area = laplacian(v, t)
    x, y, z = v.T
    plain = blend(v)
    arm = x > 200
    taper = np.maximum.reduce(
        [smoothstep(y, 1340, 1420), smoothstep(y, 900, 800) * arm, smoothstep(y, 190, 60)]
    )
    back = smoothstep(y, 880, 930) * smoothstep(y, 1330, 1270) * smoothstep(z, 60, 20) * (x < 190)
    seat = smoothstep(np.hypot(x / 105, (y - 830) / 130), 1.15, 0.8) * smoothstep(z, 70, 50)
    ok = np.isfinite(hit) & (plain < 0.3)
    cap = 26 - 20 * taper - 10 * seat * (1 - taper)
    target = np.where(ok, np.clip(np.nan_to_num(hit), 1, cap), 3 * (plain > 0.9))
    w = np.where(plain > 0.9, 1.0, ok * (1 - 0.7 * taper))
    bend = 120 + 25000 * np.maximum(back, seat) + 4000 * taper
    d = splu((sp.diags(area * w) + L @ sp.diags(bend / area) @ L + 0.02 * L).tocsc()).solve(area * w * target)
    ax = [np.arange(q) * H + o for q, o in zip(body[12:].shape, [0, *LO[1:]])]
    g = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)
    b = body[12:]
    near = (ndi.binary_dilation(b, iterations=3)).ravel()
    f = np.full(b.size, -1.0)
    n = normals(v, t)
    q, i = cKDTree(v).query(g[near], workers=-1)
    f[near] = np.clip(-((g[near] - v[i]) * n[i]).sum(1) - d[i], -12, 12)
    deep = q > 45
    k = np.where(near)[0]
    f[k[deep]] = 12
    f = f.reshape(b.shape)
    f = ndi.gaussian_filter(np.concatenate([f[:0:-1], f], 0), 0.9)[len(f) - 1 :]
    step = 1.4
    f = ndi.map_coordinates(
        f, np.meshgrid(*[np.arange(int((q - 1) / step)) * step for q in f.shape], indexing="ij"), order=1
    )
    p, t2 = surface(f, step)
    return dict(v=p, t=t2)


r = carve()
v, t = r["v"], r["t"]

LATS = np.array(
    [
        (-9, 1085),
        (60, 1135),
        (95, 1185),
        (122, 1205),
        (160, 1262),
        (200, 1262),
        (200, 1080),
        (165, 1000),
        (122, 945),
        (84, 930),
        (56, 950),
        (44, 1010),
    ]
)


def inside(p, poly):
    r = np.zeros(len(p), bool)
    a, b = poly, np.roll(poly, -1, 0)
    for (x0, y0), (x1, y1) in zip(a, b):
        r ^= ((y0 > p[:, 1]) != (y1 > p[:, 1])) & (
            p[:, 0] < (x1 - x0) * (p[:, 1] - y0) / (y1 - y0 + 1e-9) + x0
        )
    return r


NAMES = [f"{g}/{p}" for g, p, _ in PARTS] + [
    "skin",
    "lats",
    "abs_upper/1",
    "abs_upper/2",
    "abs_upper/3",
    "abs_lower",
]
K = {q: i for i, q in enumerate(NAMES)}
GROUPS = [
    "null",
    "chest_upper",
    "chest_lower",
    "back_upper",
    "traps",
    "neck",
    "shoulders_front",
    "shoulders_side",
    "shoulders_rear",
    "biceps",
    "triceps",
    "forearms",
    "obliques",
    "lower_back",
    "glutes",
    "abductors",
    "quads",
    "hamstrings",
    "calves",
    "adductors",
    "hip_flexors",
    "abs_upper",
    "abs_lower",
    "lats",
]
GROUP = np.array([GROUPS.index({"skin": "null"}.get(q.split("/")[0], q.split("/")[0])) for q in NAMES])

# How many mm further out a muscle still wins, to give the narrow ones room for a fingertip.
BIAS = {
    "chest_upper/": 12,
    "back_upper/infra": 14,
    "back_upper/teres": 10,
    "back_upper/rhomboid": -20,
    "hip_flexors/iliopsoas": 14,
    "neck/side": -4,
    "abductors/tract": -3,
    "shoulders_rear/": -3,
}


def label():
    x, y, z = v.T
    D = np.stack([cKDTree(src[f"p{i}"]).query(v, workers=-1)[0] for i in range(len(PARTS))], 1)
    for q, by in BIAS.items():
        D[:, K[q]] -= by
    D[z < 75, K["hip_flexors/iliopsoas"]] = 99
    l = D.argmin(1)
    torso = (x < 175) & (y > 760) & (y < 1300)
    half = np.interp(y, [780, 840, 980, 1120, 1200], [14, 42, 70, 80, 78])
    K["hip_flexors/iliopsoas"]
    front = (
        torso
        & (z > 105)
        & (y < 1212)
        & (x < half)
        & np.isin(l, [K["obliques/oblique"], K["obliques/serratus"]])
    )
    l[front] = np.select(
        [y[front] > 1118, y[front] > 1052, y[front] > 985],
        [K["abs_upper/1"], K["abs_upper/2"], K["abs_upper/3"]],
        K["abs_lower"],
    )
    l[
        torso
        & inside(v[:, :2], LATS)
        & (z < np.interp(y, [940, 1080, 1240], [50, 78, 128]))
        & ~np.isin(l, [K[q] for q in NAMES if q.split("/")[0] in ("triceps", "biceps", "shoulders_rear")])
    ] = K["lats"]
    l[blend(v) > 0.5] = K["skin"]
    # Diffusing the labels and taking the strongest one straightens the borders.
    L, area = laplacian(v, t)
    e = edges(t, len(v))
    n = len(NAMES)
    lu = {s: splu((sp.diags(area) + s * s / 2 * L).tocsc()) for s in (9, 5)}
    for s in (9, 9, 9, 5):
        U = np.stack([lu[s].solve(area * (l == k)) for k in range(n)], 1)
        l = U.argmax(1)
        same = l[e[:, 0]] == l[e[:, 1]]
        c = sp.csgraph.connected_components(
            sp.csr_matrix((np.ones(same.sum()), e[same].T), (len(v),) * 2), False
        )[1]
        size = np.bincount(c, area)
        small = size[c] < 700
        if small.any():
            W = np.where(small[:, None], 0, U * (l[:, None] == np.arange(n)))
            fix = np.stack([lu[9].solve(area * W[:, k]) for k in range(n)], 1)
            l = np.where(small, fix.argmax(1), l)
    U = np.stack([lu[5].solve(area * (l == k)) for k in range(n)], 1)
    return dict(l=U.argmax(1), U=U.astype("f4"))


r = label()
l, U = r["l"], r["U"]


def crossings(v, t, l, U):
    """Points where a border crosses a mesh edge, with the two labels it separates."""
    e = edges(t, len(v))
    e = e[l[e[:, 0]] != l[e[:, 1]]]
    i, j = e.T
    a, b = l[i], l[j]
    p, q = U[i, a] - U[i, b], U[j, b] - U[j, a]
    w = np.clip(p / np.maximum(p + q, 1e-6), 0, 1)[:, None]
    return v[i] * (1 - w) + v[j] * w, np.c_[a, b]


def blur(L, area, f, s):
    return splu((sp.diags(area) + s * s / 2 * L).tocsc()).solve(area * f)


MIDLINE = [
    "chest_lower/",
    "abs_upper/1",
    "abs_upper/2",
    "abs_upper/3",
    "abs_lower",
    "glutes/",
    "traps/",
    "lats",
    "lower_back/",
]
L, area = laplacian(v, t)
n = normals(v, t)
X, XL = crossings(v, t, l, U)
outer = GROUP[XL[:, 0]] != GROUP[XL[:, 1]]
at_skin = (GROUP[XL] == 0).any(1)
seam = v[(v[:, 0] < 1e-3) & np.isin(l, [K[q] for q in MIDLINE])]
border = cKDTree(X[outer & ~at_skin]).query(v)[0]
crease = cKDTree(np.vstack([X[~outer], seam])).query(v)[0]
plain = l == K["skin"]
y = v[:, 1]
behind = smoothstep(y, 880, 940) * smoothstep(y, 1330, 1260) * smoothstep(v[:, 2], 90, 50) * (v[:, 0] < 170)
belly = np.isin(l, [K[q] for q in MIDLINE[1:5]])
puff = (1.2 + 3.5 * behind) * (1 - np.exp(-((border / 9) ** 1.5))) + (1 + 1.2 * belly) * (
    1 - np.exp(-((crease / 8) ** 1.5))
)
puff[plain] = 2
puff = blur(L, area, puff, 2.5)
v = v + n * (puff - 2)[:, None]
v[np.abs(v[:, 0]) < 1e-3, 0] = 0
n = normals(v, t)
soft, broad = [np.stack([blur(L, area, n[:, k], w) for k in range(3)], 1) for w in (2, 16)]
# Deeper relief than the surface has.
n = soft + 0.7 * (soft - broad) * (1 - blend(v))[:, None]
n[v[:, 0] < 1e-3, 0] = 0
n /= np.linalg.norm(n, axis=1, keepdims=True)
fine = cKDTree(v)
X, XL = crossings(v, t, l, U)

# Where the fibres of the fan-shaped muscles converge. The others run along their length.
FAN = {
    "chest_upper/": (190, 1262, 90),
    "chest_lower/": (190, 1262, 90),
    "back_upper/infra": (200, 1320, 70),
    "traps/": (185, 1372, 60),
    "shoulders_front/": (205, 1185, 85),
    "shoulders_side/": (208, 1180, 80),
    "shoulders_rear/": (205, 1185, 75),
    "lats": (185, 1262, 90),
    "glutes/": (165, 730, 60),
    "abductors/medius": (160, 800, 80),
    "obliques/serratus": (120, 1290, 0),
}
AXIS = {
    "obliques/oblique": (-0.55, -0.8, 0.2),
    "abs_upper/1": (0, 1, 0),
    "abs_upper/2": (0, 1, 0),
    "abs_upper/3": (0, 1, 0),
    "abs_lower": (0, 1, 0),
    "lower_back/": (0, 1, 0),
}


def fibres(k):
    """A coordinate in mm that counts across the fibres of part k, on its vertices and their neighbours."""
    tri = t[(l[t] == k).any(1)]
    q, tri = np.unique(tri, return_inverse=True)
    tri = tri.reshape(-1, 3)
    p, name = v[q], NAMES[k]
    if name in FAN:
        along = np.array(FAN[name]) - p[tri].mean(1)
    else:
        along = np.broadcast_to(
            np.array(AXIS[name], float)
            if name in AXIS
            else np.linalg.svd(p - p.mean(0), full_matrices=False)[2][0],
            (len(tri), 3),
        )
    e = [p[tri[:, (i + 2) % 3]] - p[tri[:, (i + 1) % 3]] for i in range(3)]
    up = np.cross(e[0], e[1])
    size = np.linalg.norm(up, axis=1)
    up /= size[:, None]
    g = np.cross(up, along)
    g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-6)
    rhs = np.zeros(len(p))
    for i in range(3):
        rhs += np.bincount(tri[:, i], (np.cross(up, e[i]) * g).sum(1) / 2, len(p))
    La, ar = laplacian(p, tri)
    x = splu((La + 1e-7 * sp.diags(ar)).tocsc()).solve(rhs)
    return q, x - x.mean()


def cut(target):
    """Decimate, then split triangles so that borders run along edges."""
    c, f = fast_simplification.simplify(v.astype("f4"), t.astype("i4"), target_count=target, agg=6)
    c = c.astype(float)
    c[c[:, 0] < 0.6, 0] = 0
    w, i = fine.query(c, k=4)
    w = 1 / (w + 0.05)
    w /= w.sum(1, keepdims=True)
    near = (U[i] * w[..., None]).sum(1).argmax(1)
    tree = {k: cKDTree(X[(XL == k).any(1)]) for k in np.unique(XL)}
    s = np.full((len(c), len(NAMES)), -1e3)
    for k, q in tree.items():
        s[:, k] = np.where(near == k, 1, -1) * q.query(c)[0]
    # A vertex next to a border moves onto it, which avoids slivers.
    e = edges(f, len(c))
    size = np.linalg.norm(c[e[:, 0]] - c[e[:, 1]], axis=1)
    short = np.full(len(c), 1e9)
    np.minimum.at(short, e[:, 0], size)
    np.minimum.at(short, e[:, 1], size)
    d, i = cKDTree(X).query(c)
    move = (d < 0.35 * short) & (c[:, 0] > 0)
    c[move] = X[i[move]]
    own = [{k} for k in near.tolist()]
    for q, k in zip(np.where(move)[0].tolist(), XL[i[move]].tolist()):
        own[q] = set(k)
    c = c.tolist()
    made = {}
    out, tag = [], []

    def split(i, j):
        key = (min(i, j), max(i, j))
        if key not in made:
            i, j = key
            best = min(
                (
                    (abs(s[i, a] - s[i, b]) / (abs(s[i, a] - s[i, b]) + abs(s[j, a] - s[j, b]) + 1e-9), a, b)
                    for a in own[i]
                    for b in own[j]
                ),
                key=lambda q: abs(q[0] - 0.5),
            )
            r = min(max(best[0], 0.06), 0.94)
            made[key] = len(c)
            c.append([x * (1 - r) + y * r for x, y in zip(c[i], c[j])])
            own.append({best[1], best[2]})
        return made[key]

    for tri in f.tolist():
        ring = []
        for k in range(3):
            i, j = tri[k], tri[(k + 1) % 3]
            ring.append(i)
            if not own[i] & own[j]:
                ring.append(split(i, j))
        common = set.intersection(*[own[q] for q in ring])
        labels = set().union(*[own[q] for q in ring])
        if common:
            g = np.mean([c[q] for q in ring], 0)
            k = min(common, key=lambda k: 0 if len(common) == 1 else -U[fine.query(g)[1], k])
            parts = {k: ring}
        else:
            parts = {k: [q for q in ring if k in own[q]] for k in labels}
            if sum(len(p) - 2 for p in parts.values() if len(p) > 2) < len(ring) - 2:
                m = len(c)
                c.append(np.mean([c[q] for q in ring if len(own[q]) > 1] or [c[q] for q in ring], 0).tolist())
                own.append(set(labels))
                for k, p in parts.items():
                    gap = [
                        x
                        for x in range(len(p))
                        if (ring.index(p[(x + 1) % len(p)]) - ring.index(p[x])) % len(ring) != 1
                    ]
                    if len(p) > 1 and gap:
                        p.insert(gap[0] + 1, m)
        for k, p in parts.items():
            for x in range(1, len(p) - 1):
                out.append((p[0], p[x], p[x + 1]))
                tag.append(k)
    c, out, tag = np.array(c), np.array(out), np.array(tag)
    # An edge from border to border across a muscle needs a point in between, or the line would run along it.
    GROUP[tag]
    many = np.array([len({GROUP[k] for k in q}) > 1 for q in own])
    inner = np.array([len(q) > 1 for q in own]) | (c[:, 0] < 1e-6)
    ed = np.sort(np.stack([out[:, [0, 1]], out[:, [1, 2]], out[:, [2, 0]]], 1), axis=2).reshape(-1, 2)
    who = tag.repeat(3)
    uq, inv = np.unique(ed, axis=0, return_inverse=True)
    inv = inv.ravel()
    lo, hi = np.full(len(uq), 999), np.zeros(len(uq), int)
    np.minimum.at(lo, inv, who)
    np.maximum.at(hi, inv, who)
    long_ = np.linalg.norm(c[uq[:, 0]] - c[uq[:, 1]], axis=1) > 3
    chord = long_ & (lo == hi) & (inner[uq].all(1)) & ~((c[uq][:, :, 0] < 1e-6).all(1))
    new = np.full(len(uq), -1)
    new[chord] = len(c) + np.arange(chord.sum())
    mid = c[uq[chord]].mean(1)
    own += [{k} for k in lo[chord].tolist()]
    c = np.vstack([c, mid])
    res, rt = [], []
    for tri, m, k in zip(out.tolist(), new[inv].reshape(-1, 3).tolist(), tag.tolist()):
        p = [q for i in range(3) for q in (tri[i], m[i]) if q >= 0]
        h = next((i for i in range(len(p)) if p[i] >= len(many)), 0)
        p = p[h:] + p[:h]
        if len(p) == 6:
            res += [(p[0], p[2], p[4]), (p[0], p[1], p[2]), (p[2], p[3], p[4]), (p[4], p[5], p[0])]
            rt += [k] * 4
        else:
            res += [(p[0], p[x], p[x + 1]) for x in range(1, len(p) - 1)]
            rt += [k] * (len(p) - 2)
    out, tag = np.array(res), np.array(rt)
    ok = np.linalg.norm(np.cross(c[out[:, 1]] - c[out[:, 0]], c[out[:, 2]] - c[out[:, 0]]), axis=1) > 0.05
    out, tag = out[ok], tag[ok]
    # Relaxing the borders along their own length takes the corners out of the lines.
    pairs = np.stack([out[:, [0, 1]], out[:, [1, 2]], out[:, [2, 0]]], 1).reshape(-1, 2)
    pairs = np.sort(pairs, 1)
    by = np.lexsort(pairs.T)
    p, k = pairs[by], tag.repeat(3)[by]
    twin = (p[1:] == p[:-1]).all(1) & (k[1:] != k[:-1])
    lines, sides = p[1:][twin], np.stack([k[1:][twin], k[:-1][twin]], 1)
    A2 = sp.csr_matrix(
        (np.ones(len(lines) * 2), (np.r_[lines[:, 0], lines[:, 1]], np.r_[lines[:, 1], lines[:, 0]])),
        (len(c),) * 2,
    )
    deg = np.asarray(A2.sum(1)).ravel()
    on = deg > 1
    for _ in range(3):
        mean = (A2 @ c)[on] / deg[on, None]
        flat = c[on, 0] < 1e-6
        c[on] += 0.5 * (mean - c[on])
        c[np.where(on)[0][flat], 0] = 0
    s = np.linspace(0, 1, 9)[:, None, None]
    dots = (c[lines[:, 0]] * (1 - s) + c[lines[:, 1]] * s).reshape(-1, 3)
    return (
        c,
        out,
        tag,
        own,
        dots,
        np.tile(sides, (9, 1)),
        np.tile(np.linalg.norm(c[lines[:, 0]] - c[lines[:, 1]], axis=1) / 9, 9),
    )


c, f, tag, own, X, XL, XW = cut(21000)


def near_label(p):
    return l[fine.query(p)[1]]


def bake():
    """Per-vertex data, with border vertices repeated once per muscle so that each has its own colour."""
    w, i = fine.query(c, k=4)
    w = 1 / (w + 0.05)
    w /= w.sum(1, keepdims=True)
    nn = (n[i] * w[..., None]).sum(1)
    nn[c[:, 0] < 0.05, 0] = 0
    nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    # Ambient occlusion: how much of the hemisphere above each vertex is open.
    g = np.round((v - LO) / H).astype(int)
    shell = np.zeros(N3, bool)
    shell[tuple(g.T)] = True
    shell = ndi.binary_dilation(shell)
    fill = ndi.binary_fill_holes(np.concatenate([shell[:11:-1], shell[12:]], 0))
    fill = ndi.gaussian_filter(ndi.binary_erosion(fill).astype("f4"), 0.8)
    o = np.array([-(N3[0] - 12) * H, LO[1], LO[2]])
    k = np.arange(96) + 0.5
    ph, th = np.arccos(1 - 2 * k / 96), np.pi * (1 + 5**0.5) * k
    dirs = np.c_[np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)]
    open_, total = np.zeros(len(c)), np.zeros(len(c))
    reach = np.array([5, 8, 12, 17, 24, 34, 48, 70, 100.0])
    for q in dirs:
        cos = np.maximum(nn @ q, 0)
        hit = np.zeros(len(c))
        for r in reach:
            hit = np.maximum(
                hit, ndi.map_coordinates(fill, ((c + nn * 1.5 + q * r - o) / H).T, order=1) * (1 - r / 140)
            )
        open_ += cos * (1 - hit)
        total += cos
    shade = open_ / total
    gx = GROUP[XL]
    edge = cKDTree(X[(gx[:, 0] != gx[:, 1])])
    line = edge.query(c)[0]
    fold = cKDTree(np.vstack([X[gx[:, 0] == gx[:, 1]], seam])).query(c)[0]
    line[[len({GROUP[k] for k in q}) > 1 for q in own]] = 0
    fold[[len(q) > len({GROUP[k] for k in q}) for q in own]] = 0
    fold[(c[:, 0] < 1e-6) & np.isin(near_label(c), [K[q] for q in MIDLINE])] = 0
    # Lines get thinner where several run close together.
    border = gx[:, 0] != gx[:, 1]
    near = cKDTree(c).sparse_distance_matrix(cKDTree(X[border]), 22, output_type="ndarray")
    dense = np.bincount(near["i"], XW[border][near["j"]], len(c))
    line *= np.interp(dense, [45, 110], [1, 2.2])
    skin = cKDTree(X[(gx == 0).any(1)]).query(c)[0]
    order = np.lexsort([tag, GROUP[tag]])
    tri, part = f[order], tag[order]
    group = GROUP[part]
    key, inv = np.unique(np.stack([part.repeat(3), tri.ravel()], 1), axis=0, return_inverse=True)
    tri = inv.reshape(-1, 3)
    q = key[:, 1]
    grain = np.zeros(len(q))
    for k in np.unique(part):
        m = key[:, 0] == k
        if k != K["skin"]:
            i, x = fibres(k)
            w, j = cKDTree(v[i]).query(c[q[m]], k=3)
            w = 1 / (w + 0.05)
            grain[m] = (x[j] * w).sum(1) / w.sum(1)
    return dict(
        c=c[q],
        n=nn[q],
        shade=shade[q],
        line=line[q],
        fold=fold[q],
        skin=np.where(key[:, 0] == K["skin"], 0, skin[q]),
        grain=grain,
        tri=tri,
        counts=np.bincount(group, minlength=len(GROUPS)),
        q=q,
    )


m = bake()


def octa(n):
    o = n / np.abs(n).sum(1, keepdims=True)
    f = np.where(o[:, 2:] < 0, (1 - np.abs(o[:, 1::-1])) * np.where(o[:, :2] < 0, -1, 1), o[:, :2])
    return np.round(f * 127).astype("i1")


def b64(a, kind):
    return base64.b64encode(a.astype(kind).tobytes()).decode()


def byte(a):
    return np.clip(np.round(a), 0, 255)


surface_ = np.c_[byte(m["shade"] * 255), byte(m["line"] * 10), byte(m["fold"] * 10), byte(m["skin"] * 4)]
assert len(m["c"]) < 65536 and (m["counts"] > 0).all(), m["counts"]
raw = dict(
    groups=[None] + GROUPS[1:],
    counts=m["counts"].tolist(),
    positions=b64(np.round(m["c"] * 10), "<i2"),
    normals=b64(octa(m["n"]), "i1"),
    surface=b64(surface_, "u1"),
    fibre=b64(np.clip(np.round(m["grain"] * 100), -32767, 32767), "<i2"),
    indices=b64(m["tri"], "<u2"),
)
args.out.write_text(json.dumps(raw, separators=(",", ":")), encoding="utf8")
print(f"{args.out}: {args.out.stat().st_size} bytes, {len(m['c'])} vertices, {len(m['tri'])} triangles")
