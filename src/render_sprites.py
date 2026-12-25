"""Render top-down sprites from the converted Unity meshes (NumPy + Pillow)."""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PENS = ROOT / "PenFightUnity/Assets/Resources/Pens"
OUT = Path(__file__).resolve().parent / "sprites"
OUT.mkdir(exist_ok=True)


def render(path):
    verts, faces = [], []
    for line in path.read_text().splitlines():
        if line.startswith("v "):
            verts.append(list(map(float, line.split()[1:])))
        elif line.startswith("f "):
            faces.append([int(x)-1 for x in line.split()[1:]])
    v = np.array(verts)
    width, height, scale = 160, 720, 290
    screen = np.column_stack((width/2 + v[:, 0]*scale, height/2 - v[:, 2]*scale))
    zbuf = np.full((height, width), -np.inf)
    rgba = np.zeros((height, width, 4), dtype=np.uint8)
    light = np.array([-0.45, 0.86, -0.26])
    light /= np.linalg.norm(light)
    for face in faces:
        a, b, c = screen[face]
        x0 = max(0, int(np.floor(min(a[0], b[0], c[0]))))
        x1 = min(width-1, int(np.ceil(max(a[0], b[0], c[0]))))
        y0 = max(0, int(np.floor(min(a[1], b[1], c[1]))))
        y1 = min(height-1, int(np.ceil(max(a[1], b[1], c[1]))))
        den = (b[1]-c[1])*(a[0]-c[0]) + (c[0]-b[0])*(a[1]-c[1])
        if abs(den) < 1e-8 or x1 < x0 or y1 < y0:
            continue
        yy, xx = np.mgrid[y0:y1+1, x0:x1+1]
        u = ((b[1]-c[1])*(xx+0.5-c[0]) + (c[0]-b[0])*(yy+0.5-c[1]))/den
        w = ((c[1]-a[1])*(xx+0.5-c[0]) + (a[0]-c[0])*(yy+0.5-c[1]))/den
        t = 1-u-w
        depths = u*v[face[0], 1] + w*v[face[1], 1] + t*v[face[2], 1]
        region = zbuf[y0:y1+1, x0:x1+1]
        mask = (u >= 0) & (w >= 0) & (t >= 0) & (depths > region)
        if not mask.any():
            continue
        normal = np.cross(v[face[1]]-v[face[0]], v[face[2]]-v[face[0]])
        norm = np.linalg.norm(normal)
        if norm < 1e-10:
            continue
        normal /= norm
        if normal[1] < 0:
            normal = -normal
        diffuse = max(0, np.dot(normal, light))
        shine = max(0, normal[1]) ** 20
        gray = int(np.clip(255*(0.34 + 0.52*diffuse + 0.14*shine), 0, 255))
        region[mask] = depths[mask]
        pix = rgba[y0:y1+1, x0:x1+1]
        pix[mask] = [gray, gray, gray, 255]
    Image.fromarray(rgba).save(OUT / (path.stem + ".png"))
    print(path.stem)


for path in sorted(PENS.glob("*.obj")):
    render(path)
