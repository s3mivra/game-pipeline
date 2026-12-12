"""Semivra procedural low-poly asset generator.

Runs under Blender (`blender --background --factory-startup --python semivra_generate.py -- <args>`)
or a Python interpreter with the `bpy` module (`python semivra_generate.py <args>`).

Args:
  --generator NAME   building|tree|rock|bush|table|chair|sword|barrel|crate|fence|lamp|character
  --params FILE      JSON params file (optional)
  --out DIR          output directory (must not exist or be empty; never overwritten)
  --name NAME        asset file stem
  --max-tris N       triangle budget (validation)
  --preview          render a PNG preview
  --version          print bpy version JSON and exit
Emits one line `SEMIVRA_REPORT {json}` on stdout and writes report.json.
"""
import argparse
import json
import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

PALETTES = {
    "default": {
        "wood": (0.45, 0.29, 0.16), "wood_dark": (0.30, 0.19, 0.10), "leaf": (0.20, 0.55, 0.22),
        "leaf_dark": (0.12, 0.40, 0.16), "stone": (0.52, 0.53, 0.55), "stone_dark": (0.38, 0.39, 0.42),
        "wall": (0.87, 0.82, 0.70), "roof": (0.62, 0.20, 0.16), "metal": (0.70, 0.72, 0.75),
        "gold": (0.85, 0.65, 0.15), "glass": (0.55, 0.75, 0.90), "skin": (0.96, 0.78, 0.60),
        "cloth": (0.16, 0.39, 0.74), "cloth_dark": (0.20, 0.22, 0.28), "light": (1.0, 0.92, 0.55),
    }
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser()
    p.add_argument("--generator")
    p.add_argument("--params")
    p.add_argument("--out")
    p.add_argument("--name", default="asset")
    p.add_argument("--max-tris", type=int, default=2000)
    p.add_argument("--preview", action="store_true")
    p.add_argument("--version", action="store_true")
    return p.parse_args(argv)


class Builder:
    """Accumulates primitives into one bmesh with per-face material slots."""

    def __init__(self, palette):
        self.bm = bmesh.new()
        self.palette = palette
        self.slots = []

    def slot(self, name):
        if name not in self.slots:
            self.slots.append(name)
        return self.slots.index(name)

    def _tag(self, before, mat):
        idx = self.slot(mat)
        for f in self.bm.faces:
            if f not in before:
                f.material_index = idx

    def box(self, size, loc, mat, rot=(0, 0, 0)):
        before = set(self.bm.faces)
        m = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Diagonal((*size, 1.0))
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        self._tag(before, mat)

    def cone(self, r1, r2, depth, loc, mat, segments=8, rot=(0, 0, 0)):
        before = set(self.bm.faces)
        m = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segments, radius1=r1, radius2=r2, depth=depth, matrix=m)
        self._tag(before, mat)

    def blob(self, radius, loc, mat, rng, jitter=0.15, subdiv=1, scale=(1, 1, 1)):
        before = set(self.bm.faces)
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=subdiv, radius=radius, matrix=Matrix.Translation(Vector(loc)) @ Matrix.Diagonal((*scale, 1.0)))
        for v in res["verts"]:
            d = v.co - Vector(loc)
            v.co = Vector(loc) + d * (1.0 + rng.uniform(-jitter, jitter))
        self._tag(before, mat)

    def wedge_roof(self, w, d, h, z, mat, overhang=0.3):
        before = set(self.bm.faces)
        hw, hd = w / 2 + overhang, d / 2 + overhang
        vs = [self.bm.verts.new(c) for c in [(-hw, -hd, z), (hw, -hd, z), (hw, hd, z), (-hw, hd, z), (0, -hd, z + h), (0, hd, z + h)]]
        for face in [(0, 1, 4), (3, 5, 2), (0, 4, 5, 3), (1, 2, 5, 4), (0, 3, 2, 1)]:
            self.bm.faces.new([vs[i] for i in face])
        self._tag(before, mat)


# ---------------- generators (units: metres; Roblox import scale documented in README) ----------------
def gen_building(b, p, rng):
    floors = int(p.get("floors", 2)); w = float(p.get("width", 6)); d = float(p.get("depth", 5)); fh = float(p.get("floorHeight", 3))
    h = floors * fh
    b.box((w, d, h), (0, 0, h / 2), "wall")
    b.box((w + 0.2, d + 0.2, 0.3), (0, 0, 0.15), "stone_dark")
    b.box((1.2, 0.15, 2.2), (0, -d / 2 - 0.05, 1.1), "wood_dark")
    for f in range(floors):
        for x in (-w / 3, w / 3):
            b.box((0.9, 0.12, 1.0), (x, -d / 2 - 0.04, f * fh + 1.7), "glass")
    if p.get("roof", "gable") == "gable":
        b.wedge_roof(w, d, float(p.get("roofHeight", 2.0)), h, "roof")
    else:
        b.box((w + 0.4, d + 0.4, 0.4), (0, 0, h + 0.2), "roof")


def gen_tree(b, p, rng):
    th = float(p.get("trunkHeight", 1.6)); style = p.get("style", "pine")
    b.cone(0.22, 0.16, th, (0, 0, th / 2), "wood", segments=6)
    if style == "pine":
        layers = int(p.get("layers", 3)); size = float(p.get("size", 1.6))
        for i in range(layers):
            r = size * (1 - i * 0.25); hh = 1.4 - i * 0.15
            b.cone(r, 0.0, hh, (0, 0, th + i * 0.8 + hh / 2 - 0.2), "leaf" if i % 2 == 0 else "leaf_dark", segments=7)
    else:
        b.blob(float(p.get("size", 1.4)), (0, 0, th + 0.9), "leaf", rng, jitter=0.12)


def gen_rock(b, p, rng):
    s = float(p.get("size", 1.0))
    b.blob(s, (0, 0, s * 0.55), "stone", rng, jitter=float(p.get("roughness", 0.22)), subdiv=1, scale=(1.2, 1.0, 0.7))


def gen_bush(b, p, rng):
    n = int(p.get("clusters", 4)); s = float(p.get("size", 0.6))
    for i in range(n):
        a = i / n * math.tau
        b.blob(s * rng.uniform(0.8, 1.1), (math.cos(a) * s * 0.6, math.sin(a) * s * 0.6, s * 0.7), "leaf" if i % 2 else "leaf_dark", rng, jitter=0.1)


def gen_table(b, p, rng):
    w = float(p.get("width", 1.6)); d = float(p.get("depth", 0.9)); h = float(p.get("height", 0.8))
    b.box((w, d, 0.08), (0, 0, h - 0.04), "wood")
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((0.08, 0.08, h - 0.08), (sx * (w / 2 - 0.08), sy * (d / 2 - 0.08), (h - 0.08) / 2), "wood_dark")


def gen_chair(b, p, rng):
    s = float(p.get("seat", 0.45))
    b.box((s, s, 0.06), (0, 0, 0.45), "wood")
    b.box((s, 0.06, 0.5), (0, s / 2 - 0.03, 0.73), "wood")
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((0.05, 0.05, 0.42), (sx * (s / 2 - 0.04), sy * (s / 2 - 0.04), 0.21), "wood_dark")


def gen_sword(b, p, rng):
    L = float(p.get("bladeLength", 1.0))
    b.box((0.09, 0.02, L), (0, 0, 0.32 + L / 2), "metal")
    b.cone(0.065, 0.0, 0.14, (0, 0, 0.32 + L + 0.07), "metal", segments=4, rot=(0, 0, math.pi / 4))
    b.box((0.32, 0.06, 0.05), (0, 0, 0.30), "gold")
    b.cone(0.03, 0.03, 0.26, (0, 0, 0.14), "wood_dark", segments=6)
    b.blob(0.045, (0, 0, 0.0), "gold", rng, jitter=0.0, subdiv=1)


def gen_barrel(b, p, rng):
    r = float(p.get("radius", 0.4)); h = float(p.get("height", 1.0))
    b.cone(r, r, h, (0, 0, h / 2), "wood", segments=10)
    for z in (0.15, h - 0.15):
        b.cone(r + 0.02, r + 0.02, 0.06, (0, 0, z), "metal", segments=10)


def gen_crate(b, p, rng):
    s = float(p.get("size", 1.0))
    b.box((s, s, s), (0, 0, s / 2), "wood")
    for z in (0.06, s - 0.06):
        b.box((s + 0.02, s + 0.02, 0.1), (0, 0, z), "wood_dark")


def gen_fence(b, p, rng):
    n = int(p.get("posts", 4)); gap = float(p.get("spacing", 1.2))
    span = (n - 1) * gap
    for i in range(n):
        b.box((0.12, 0.12, 1.0), (i * gap - span / 2, 0, 0.5), "wood_dark")
    for z in (0.35, 0.75):
        b.box((span, 0.06, 0.1), (0, 0, z), "wood")


def gen_lamp(b, p, rng):
    h = float(p.get("height", 3.0))
    b.cone(0.25, 0.2, 0.2, (0, 0, 0.1), "stone_dark", segments=8)
    b.cone(0.06, 0.06, h, (0, 0, h / 2), "metal", segments=6)
    b.box((0.35, 0.35, 0.4), (0, 0, h + 0.2), "light")
    b.cone(0.3, 0.0, 0.25, (0, 0, h + 0.52), "metal", segments=4, rot=(0, 0, math.pi / 4))


def gen_character(b, p, rng):
    b.box((0.4, 0.4, 0.4), (0, 0, 1.75), "skin")
    b.box((0.8, 0.4, 0.8), (0, 0, 1.15), "cloth")
    for sx in (-1, 1):
        b.box((0.3, 0.3, 0.8), (sx * 0.56, 0, 1.15), "skin")
        b.box((0.36, 0.38, 0.75), (sx * 0.2, 0, 0.375), "cloth_dark")


GENERATORS = {
    "building": gen_building, "tree": gen_tree, "rock": gen_rock, "bush": gen_bush, "table": gen_table,
    "chair": gen_chair, "sword": gen_sword, "barrel": gen_barrel, "crate": gen_crate, "fence": gen_fence,
    "lamp": gen_lamp, "character": gen_character,
}


def make_material(name, rgb):
    mat = bpy.data.materials.get(f"SV_{name}") or bpy.data.materials.new(f"SV_{name}")
    mat.diffuse_color = (*rgb, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.85
    return mat


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_object(name, builder):
    bm = builder.bm
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    for poly in mesh.polygons:
        poly.use_smooth = False  # flat shading
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for s in builder.slots:
        mesh.materials.append(make_material(s, builder.palette[s]))
    # Origin at bottom centre so assets sit on the ground when placed.
    mn = Vector((min(v.co.x for v in mesh.vertices), min(v.co.y for v in mesh.vertices), min(v.co.z for v in mesh.vertices)))
    mx = Vector((max(v.co.x for v in mesh.vertices), max(v.co.y for v in mesh.vertices), max(v.co.z for v in mesh.vertices)))
    offset = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
    mesh.transform(Matrix.Translation(-offset))
    obj.location = (0, 0, 0)
    return obj, mx - mn


def validate(obj, max_tris):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    loose = sum(1 for v in bm.verts if not v.link_edges)
    degenerate = sum(1 for f in bm.faces if f.calc_area() < 1e-8)
    non_manifold = sum(1 for e in bm.edges if not e.is_manifold)
    bm.free()
    issues = []
    if tris > max_tris:
        issues.append(f"triangle count {tris} exceeds budget {max_tris}")
    if loose:
        issues.append(f"{loose} loose vertices")
    if degenerate:
        issues.append(f"{degenerate} degenerate faces")
    return {"tris": tris, "polys": len(obj.data.polygons), "nonManifoldEdges": non_manifold, "issues": issues, "passed": not issues}


def make_collision(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    hull = bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=[g for g in hull["geom_interior"] + hull["geom_unused"] if isinstance(g, bmesh.types.BMVert)], context="VERTS")
    me = bpy.data.meshes.new(f"UCX_{obj.name}")
    bm.to_mesh(me)
    bm.free()
    col = bpy.data.objects.new(f"UCX_{obj.name}", me)
    bpy.context.scene.collection.objects.link(col)
    return col


def select_only(objs):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def export(obj, col, out, stem):
    files = []
    select_only([obj])
    obj_path = os.path.join(out, f"{stem}.obj")
    bpy.ops.wm.obj_export(filepath=obj_path, export_selected_objects=True, export_materials=True, forward_axis="NEGATIVE_Z", up_axis="Y")
    files.append({"format": "obj", "path": obj_path})
    try:
        fbx_path = os.path.join(out, f"{stem}.fbx")
        bpy.ops.export_scene.fbx(filepath=fbx_path, use_selection=True, apply_unit_scale=True, bake_space_transform=True, mesh_smooth_type="FACE")
        files.append({"format": "fbx", "path": fbx_path})
    except Exception as exc:  # FBX exporter missing in some bpy builds
        print(f"warning: FBX export unavailable: {exc}", file=sys.stderr)
    select_only([col])
    col_path = os.path.join(out, f"{stem}_collision.obj")
    bpy.ops.wm.obj_export(filepath=col_path, export_selected_objects=True, export_materials=False, forward_axis="NEGATIVE_Z", up_axis="Y")
    for f in files:
        f["bytes"] = os.path.getsize(f["path"])
    return files, col_path


def render_preview(obj, col, dims, out, stem):
    col.hide_render = True
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    r = max(dims.x, dims.y, dims.z) * 1.8 + 0.5
    target = Vector((0, 0, dims.z / 2))
    cam.location = target + Vector((r * 0.9, -r * 1.1, r * 0.7))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new("W")
    world.color = (0.09, 0.09, 0.1)
    scene.world = world
    scene.render.resolution_x = scene.render.resolution_y = 384
    scene.render.film_transparent = False
    path = os.path.join(out, f"{stem}_preview.png")
    scene.render.filepath = path
    errors = []
    for engine in ("BLENDER_WORKBENCH", "CYCLES"):
        try:
            scene.render.engine = engine
            if engine == "BLENDER_WORKBENCH":
                scene.display.shading.light = "STUDIO"
                scene.display.shading.color_type = "MATERIAL"
            else:
                scene.cycles.samples = 16
                scene.cycles.device = "CPU"
            bpy.ops.render.render(write_still=True)
            if os.path.exists(path):
                return path, engine
        except Exception as exc:
            errors.append(f"{engine}: {exc}")
    print("warning: preview failed: " + "; ".join(errors), file=sys.stderr)
    return None, None


def main():
    a = parse_args()
    if a.version:
        print(json.dumps({"blender": bpy.app.version_string, "generators": sorted(GENERATORS)}))
        return 0
    if a.generator not in GENERATORS:
        raise SystemExit(f"unknown generator {a.generator!r}; available: {sorted(GENERATORS)}")
    if not a.out:
        raise SystemExit("--out is required")
    if os.path.isdir(a.out) and os.listdir(a.out):
        raise SystemExit(f"refusing to overwrite non-empty output directory {a.out}")
    os.makedirs(a.out, exist_ok=True)
    params = {}
    if a.params:
        with open(a.params, encoding="utf-8") as fh:
            params = json.load(fh)
    rng = random.Random(int(params.get("seed", 1)))
    custom = params.get("palette", {}) or {}
    warnings = [f"unknown palette slot '{k}' ignored (valid: {', '.join(sorted(PALETTES['default']))})" for k in custom if k not in PALETTES["default"]]
    palette = {**PALETTES["default"], **{k: tuple(v) for k, v in custom.items() if k in PALETTES["default"]}}

    reset_scene()
    builder = Builder(palette)
    GENERATORS[a.generator](builder, params, rng)
    obj, dims = build_object(a.name, builder)
    builder.bm.free()
    report = validate(obj, a.max_tris)
    col = make_collision(obj)
    files, col_path = export(obj, col, a.out, a.name)
    # Save the editable source before preview rendering, which depends on the GPU stack.
    blend_path = os.path.join(a.out, f"{a.name}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
    preview, engine = render_preview(obj, col, dims, a.out, a.name) if a.preview else (None, None)
    out = {
        "generator": a.generator, "params": params, "blenderVersion": bpy.app.version_string,
        "dimensions": {"x": round(dims.x, 4), "y": round(dims.y, 4), "z": round(dims.z, 4)},
        "polyCount": report["polys"], "triCount": report["tris"], "nonManifoldEdges": report["nonManifoldEdges"],
        "materials": [f"SV_{s}" for s in builder.slots],
        "validation": {"passed": report["passed"], "issues": report["issues"], "warnings": warnings},
        "sourceFile": blend_path, "exportFiles": files, "collisionFile": col_path,
        "previewFile": preview, "previewEngine": engine,
    }
    with open(os.path.join(a.out, "report.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=2)
    print("SEMIVRA_REPORT " + json.dumps(out))
    return 0 if report["passed"] else 2


if __name__ == "__main__":
    sys.exit(main())
