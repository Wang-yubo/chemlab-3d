"""
ChemLab 3D —— 实验室玻璃器皿参数化建模脚本（Blender 5.x）

用法：
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        -P assets/blender/build_models.py

产物：public/models/*.glb + assets/blender/previews/*.png

约定：
  * 1 Blender 单位 = 1 米，与前端场景一致
  * 物体原点位于器皿底面中心，导出时 glTF 自动转 Y-up
  * 玻璃壳体为闭合双层壁（外壁-卷边-内壁-内底），前端会替换为运行时玻璃材质
  * 打印刻度为独立网格（print），标签为独立网格（label，带 UV）
"""

import bpy
import bmesh
import math
import os
import json
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "public", "models")
PREVIEW_DIR = os.path.join(ROOT, "assets", "blender", "previews")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)

TAU = math.pi * 2
SEG = 96


# ---------------------------------------------------------------- 基础工具
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def lerp(a, b, t):
    return a + (b - a) * t


def arc_pts(cr, cz, radius, a0, a1, steps=6):
    """在 (r,z) 平面生成圆弧点，角度为弧度。"""
    out = []
    for i in range(steps + 1):
        a = lerp(a0, a1, i / steps)
        out.append((cr + radius * math.cos(a), cz + radius * math.sin(a)))
    return out


def make_material(name, base=(0.95, 0.96, 0.97, 1), roughness=0.05, metallic=0.0,
                  transmission=0.0, ior=1.5, alpha=1.0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["IOR"].default_value = ior
    bsdf.inputs["Alpha"].default_value = alpha
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = 1.0
    return mat


def spin_profile(name, profile, seg=SEG):
    """把 (r,z) 轮廓绕 Z 轴旋转成闭合实体。"""
    bm = bmesh.new()
    verts = [bm.verts.new((max(r, 1e-6), 0.0, z)) for (r, z) in profile]
    edges = []
    for i in range(len(verts) - 1):
        edges.append(bm.edges.new((verts[i], verts[i + 1])))
    # 首尾若在轴上则不需要闭合边
    res = bmesh.ops.spin(
        bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1),
        dvec=(0, 0, 0), angle=TAU, steps=seg, use_merge=True, use_duplicate=False,
    )
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def shade(obj, angle_deg=38):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle_deg))
    except Exception:
        bpy.ops.object.shade_smooth()
    obj.select_set(False)


def apply_spout(obj, height, width_rad=0.42, out=0.007, up=0.005, zone=0.022):
    """在 +Y 方向把杯口拉出倾倒嘴。"""
    me = obj.data
    for v in me.vertices:
        z = v.co.z
        if z < height - zone:
            continue
        t = (z - (height - zone)) / zone
        t = max(0.0, min(1.0, t))
        ang = math.atan2(v.co.x, v.co.y) if (v.co.x or v.co.y) else 0.0  # 0 = +Y
        if abs(ang) > width_rad:
            continue
        w = math.cos((ang / width_rad) * (math.pi / 2)) ** 1.5
        w *= t
        r = math.hypot(v.co.x, v.co.y)
        if r < 1e-5:
            continue
        scale = (r + out * w) / r
        v.co.x *= scale
        v.co.y *= scale
        v.co.z += up * w * w


def add_print(name, radius, z0, z1, angle_center, angle_span, mat, thickness=0.00018):
    """在圆柱外侧生成一片贴面打印（弧带）。"""
    seg = 10
    bm = bmesh.new()
    rows = [(z0, 0.0), (z1, 1.0)]
    grid = []
    for (z, _v) in rows:
        row = []
        for i in range(seg + 1):
            a = angle_center + lerp(-angle_span / 2, angle_span / 2, i / seg)
            r = radius
            row.append(bm.verts.new((math.sin(a) * r, math.cos(a) * r, z)))
        grid.append(row)
    for i in range(seg):
        # 绕序保证法线朝外（径向）
        bm.faces.new((grid[0][i], grid[1][i], grid[1][i + 1], grid[0][i + 1]))
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def text_mesh(name, body, size, mat, extrude=0.00012):
    cu = bpy.data.curves.new(name + "_curve", type="FONT")
    cu.body = body
    cu.size = size
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = extrude
    # 默认 12 段会让 3cm 高的刻度文字产生大量三角面；4 段足够且体积减半
    cu.resolution_u = 4
    obj = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj.select_set(False)
    return obj


def place_on_cylinder(obj, radius, angle, z, facing_out=True):
    """把平面文字贴到圆柱表面。

    Blender 文字默认躺在 XY 平面、法线 +Z、右向 +X。
    绕 X 转 90° 后：法线 → -Y、上向 → +Z、右向 → +X。
    再绕 Z 转 (180° + angle)：法线转到 (sinθ, cosθ)，即朝外；
    同时右向变成 -X，保证从外侧阅读时不是镜像。
    """
    obj.rotation_euler = (math.radians(90), 0, math.pi + angle)
    obj.location = (math.sin(angle) * radius, math.cos(angle) * radius, z)


# ---------------------------------------------------------------- 烧杯
def build_beaker():
    R, H, t, ft = 0.070, 0.150, 0.0022, 0.005
    prof = [(0.0, 0.0)]
    prof += [(R - 0.010, 0.0)]
    prof += arc_pts(R - 0.010, 0.010, 0.010, -math.pi / 2, 0, 7)[1:]
    prof += [(R, H - 0.008)]
    # 卷边
    prof += [(R + 0.0016, H - 0.005)]
    prof += [(R + 0.0018, H - 0.0015)]
    prof += [(R - 0.0008, H)]
    prof += [(R - t - 0.0008, H)]
    prof += [(R - t, H - 0.004)]
    prof += [(R - t, ft + 0.008)]
    prof += arc_pts(R - t - 0.008, ft + 0.008, 0.008, 0, -math.pi / 2, 7)[1:]
    prof += [(0.0, ft)]
    prof.append((0.0, ft))  # 防退化

    obj = spin_profile("beaker_glass", prof)
    apply_spout(obj, H)
    shade(obj, 32)

    glass = make_material("glass_clear", base=(0.97, 0.985, 0.99, 1), roughness=0.018,
                          transmission=1.0, ior=1.5)
    obj.data.materials.append(glass)

    # 刻度：4 条主刻度 + 数字
    print_mat = make_material("print_white", base=(0.93, 0.95, 0.94, 1), roughness=0.62)
    parts = [obj]
    spans = [(0.028, "50"), (0.058, "100"), (0.088, "150"), (0.118, "200")]
    for z, label in spans:
        tick = add_print(f"beaker_tick_{label}", R + 0.00025, z, z + 0.0012,
                         -0.42, 0.20, print_mat)
        parts.append(tick)
        txt = text_mesh(f"beaker_num_{label}", label, 0.0048, print_mat)
        place_on_cylinder(txt, R + 0.00035, -0.62, z + 0.0006)
        parts.append(txt)
    # 小刻度
    for i in range(1, 16):
        z = 0.016 + i * 0.0072
        if any(abs(z - s[0]) < 0.003 for s in spans):
            continue
        parts.append(add_print(f"beaker_minor_{i}", R + 0.00025, z, z + 0.0006,
                               -0.42, 0.11, print_mat))
    # "250 mL" 标识（背面）
    cap = text_mesh("beaker_capacity", "250 mL", 0.0052, print_mat)
    place_on_cylinder(cap, R + 0.00035, math.pi, 0.135)
    parts.append(cap)
    return parts


# ---------------------------------------------------------------- 锥形瓶
def build_flask():
    R, H, t = 0.050, 0.140, 0.0020
    neck_r, neck_top = 0.0145, 0.132
    prof = [(0.0, 0.0), (R - 0.012, 0.0)]
    prof += arc_pts(R - 0.012, 0.010, 0.012, -math.pi / 2, 0, 8)[1:]
    # 锥身（略内凹）到瓶颈
    prof += [(R, 0.016)]
    prof += [(0.030, 0.070)]
    prof += [(neck_r + 0.002, 0.094)]
    prof += [(neck_r, 0.100)]
    prof += [(neck_r, neck_top - 0.004)]
    # 瓶口外翻
    prof += [(neck_r + 0.0028, neck_top - 0.001)]
    prof += [(neck_r + 0.0030, neck_top + 0.001)]
    prof += [(neck_r + 0.0004, neck_top + 0.0022)]
    # 内壁
    prof += [(neck_r - t + 0.0004, neck_top + 0.001)]
    prof += [(neck_r - t, neck_top - 0.004)]
    prof += [(neck_r - t, 0.100)]
    prof += [(neck_r - t - 0.002, 0.094)]
    prof += [(0.030 - t, 0.070)]
    prof += [(R - t, 0.017)]
    prof += [(R - t, 0.010 + t)]
    prof += arc_pts(R - t - 0.010, 0.010 + t, 0.010, 0, -math.pi / 2, 7)[1:]
    prof += [(0.0, 0.006)]
    obj = spin_profile("flask_glass", prof)
    shade(obj, 30)

    glass = make_material("glass_clear_flask", base=(0.97, 0.985, 0.99, 1), roughness=0.02,
                          transmission=1.0, ior=1.5)
    obj.data.materials.append(glass)

    print_mat = make_material("print_white_flask", base=(0.93, 0.95, 0.94, 1), roughness=0.62)
    parts = [obj]
    for z, label, r in [(0.045, "50", 0.040), (0.062, "75", 0.0335)]:
        parts.append(add_print(f"flask_tick_{label}", r + 0.00025, z, z + 0.0012,
                               -0.40, 0.18, print_mat))
        txt = text_mesh(f"flask_num_{label}", label, 0.0042, print_mat)
        place_on_cylinder(txt, r + 0.00035, -0.60, z + 0.0006)
        parts.append(txt)
    cap = text_mesh("flask_capacity", "100 mL", 0.0046, print_mat)
    place_on_cylinder(cap, R + 0.0008, math.pi, 0.030)
    parts.append(cap)
    return parts


# ---------------------------------------------------------------- 试管
def build_testtube():
    R, H, t = 0.0180, 0.130, 0.0011
    prof = [(0.0, 0.0)]
    # 圆底
    prof += arc_pts(0.0, R, R, -math.pi / 2, 0, 14)[1:]
    prof += [(R, H - 0.004)]
    prof += [(R + 0.0011, H - 0.0015)]
    prof += [(R + 0.00035, H + 0.0006)]
    prof += [(R - 0.0006, H + 0.0010)]
    prof += [(R - t - 0.0006, H + 0.0010)]
    prof += [(R - t, H - 0.004)]
    prof += [(R - t, t)]
    prof += arc_pts(0.0, R - t, R - t, 0, -math.pi / 2, 12)[1:]
    prof += [(0.0, 0.0)]
    obj = spin_profile("testtube_glass", prof, seg=64)
    shade(obj, 32)

    glass = make_material("glass_clear_tube", base=(0.97, 0.985, 0.99, 1), roughness=0.02,
                          transmission=1.0, ior=1.5)
    obj.data.materials.append(glass)

    # 磨砂书写区（背部一片哑光弧带）
    frost = make_material("glass_frosted", base=(0.94, 0.96, 0.96, 1), roughness=0.5,
                          transmission=0.85, ior=1.5)
    frosted = add_print("testtube_frost", R + 0.00012, 0.062, 0.100, math.pi, 1.05, frost)
    # 刻度环
    print_mat = make_material("print_white_tube", base=(0.93, 0.95, 0.94, 1), roughness=0.6)
    ring = add_print("testtube_ring", R + 0.00025, 0.030, 0.0312, 0.0, TAU * 0.98, print_mat)
    return [obj, frosted, ring]


# ---------------------------------------------------------------- 试剂瓶
def build_bottle():
    R, H, t = 0.0320, 0.100, 0.0018
    neck_r = 0.0140
    body_top, neck_top = 0.058, 0.099
    prof = [(0.0, 0.0040), (0.0, 0.0040)]
    prof += arc_pts(0.0, R * 0.55, R * 0.55, math.pi, math.pi * 1.5, 6)[1:]  # 瓶底凹坑
    prof += [(R - 0.006, 0.0)]
    prof += arc_pts(R - 0.006, 0.006, 0.006, -math.pi / 2, 0, 5)[1:]
    prof += [(R, body_top)]
    # 肩部
    prof += [(R - 0.001, body_top + 0.006)]
    prof += [(R - 0.009, body_top + 0.017)]
    prof += [(neck_r + 0.004, 0.086)]
    prof += [(neck_r + 0.001, 0.090)]
    prof += [(neck_r, neck_top - 0.006)]
    # 瓶口凸环
    prof += [(neck_r + 0.0012, neck_top - 0.004)]
    prof += [(neck_r + 0.0014, neck_top - 0.002)]
    prof += [(neck_r + 0.0002, neck_top)]
    # 内壁
    prof += [(neck_r - t + 0.0003, neck_top - 0.002)]
    prof += [(neck_r - t, 0.090)]
    prof += [(neck_r - t - 0.003, 0.086)]
    prof += [(R - 0.009 - t, body_top + 0.017)]
    prof += [(R - t, body_top)]
    prof += [(R - t, 0.008)]
    prof += arc_pts(R - t - 0.006, 0.008, 0.006, 0, -math.pi / 2, 5)[1:]
    prof += [(0.0, 0.008)]
    obj = spin_profile("bottle_glass", prof, seg=48)
    shade(obj, 34)

    glass = make_material("glass_bottle", base=(0.96, 0.97, 0.96, 1), roughness=0.03,
                          transmission=1.0, ior=1.5)
    obj.data.materials.append(glass)

    # 标签：弧面，带 UV（前端替换贴图）
    label = make_label_band("bottle_label", R + 0.0004, 0.018, 0.056, 1.15)
    label.data.materials.append(make_material("label_paper", base=(0.95, 0.93, 0.86, 1),
                                              roughness=0.88))
    return [obj, label]


def make_label_band(name, radius, z0, z1, span):
    seg = 18
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rows = []
    for z, v in [(z0, 0.0), (z1, 1.0)]:
        row = []
        for i in range(seg + 1):
            a = lerp(-span / 2, span / 2, i / seg)
            row.append(bm.verts.new((math.sin(a) * radius, math.cos(a) * radius, z)))
        rows.append(row)
    for i in range(seg):
        f = bm.faces.new((rows[0][i], rows[1][i], rows[1][i + 1], rows[0][i + 1]))
        # 弧带按角度递增生成；视角下这对应从右到左。
        # 纹理 u=0 应落在观察者左侧，因此需要反向映射，否则标签文字镜像。
        u0, u1 = 1 - i / seg, 1 - (i + 1) / seg
        loops = list(f.loops)
        loops[0][uv_layer].uv = (u0, 0)
        loops[1][uv_layer].uv = (u0, 1)
        loops[2][uv_layer].uv = (u1, 1)
        loops[3][uv_layer].uv = (u1, 0)
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def build_cap():
    top_r, h = 0.0165, 0.016
    prof = [(0.0, 0.0), (top_r - 0.0012, 0.0)]
    prof += arc_pts(top_r - 0.0012, 0.0012, 0.0012, -math.pi / 2, 0, 4)[1:]
    prof += [(top_r, h - 0.0035)]
    prof += [(top_r - 0.0008, h - 0.0012)]
    prof += [(top_r - 0.0030, h)]
    prof += [(0.0001, h - 0.0004)]
    obj = spin_profile("cap_plastic", prof, seg=40)

    # 侧面滚花：16 条细竖棱，并入同一网格
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for i in range(16):
        a = TAU * i / 16
        nx, ny = math.sin(a), math.cos(a)
        tx, ty = math.cos(a), -math.sin(a)
        cx, cy = nx * (top_r + 0.0001), ny * (top_r + 0.0001)
        w, d, hh = 0.0009, 0.0007, 0.0090
        z0 = 0.0028
        corners = []
        for (sx, sy) in [(-w, -d), (w, -d), (w, d), (-w, d)]:
            corners.append(bm.verts.new((cx + tx * sx + nx * d, cy + ty * sx + ny * d, z0)))
        top = [bm.verts.new((v.co.x, v.co.y, z0 + hh)) for v in corners]
        for f in [
            (corners[0], corners[1], corners[2], corners[3]),
            (top[0], top[1], top[2], top[3]),
            (corners[0], corners[1], top[1], top[0]),
            (corners[1], corners[2], top[2], top[1]),
            (corners[2], corners[3], top[3], top[2]),
            (corners[3], corners[0], top[0], top[3]),
        ]:
            try:
                bm.faces.new(f)
            except ValueError:
                pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    shade(obj, 30)

    cap_mat = make_material("cap_plastic_mat", base=(0.15, 0.32, 0.55, 1),
                            roughness=0.42, metallic=0.0)
    obj.data.materials.append(cap_mat)
    return [obj]


# ---------------------------------------------------------------- 玻璃棒
def build_stir_rod():
    L, R = 0.180, 0.0035
    prof = [(0.0, 0.0)]
    prof += arc_pts(0.0, R, R, -math.pi / 2, 0, 8)[1:]
    prof += [(R, L - R)]
    prof += arc_pts(0.0, L - R, R, 0, math.pi / 2, 8)[1:]
    obj = spin_profile("stir_rod", prof, seg=32)
    shade(obj, 40)
    obj.data.materials.append(make_material("glass_rod", base=(0.97, 0.985, 0.99, 1),
                                            roughness=0.02, transmission=1.0, ior=1.5))
    return [obj]


# ---------------------------------------------------------------- 导出
def join_by_material(parts):
    """把同材质的多个网格合并，降低 draw call（文字/刻度/滚花）。"""
    groups = {}
    for o in parts:
        key = o.data.materials[0].name if o.data.materials else "none"
        groups.setdefault(key, []).append(o)
    out = []
    for key, group in groups.items():
        if len(group) == 1:
            out.append(group[0])
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        bpy.ops.object.join()
        group[0].name = f"{key}_merged"
        group[0].data.name = f"{key}_merged"
        group[0].select_set(False)
        out.append(group[0])
    return out


def export(parts, name):
    parts = join_by_material(parts)
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    path = os.path.join(OUT_DIR, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_extras=True,
        export_image_format="AUTO",
    )
    size = os.path.getsize(path)
    tris = 0
    for o in parts:
        if o.type == "MESH":
            tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
    print(f"EXPORTED {name}.glb  {size/1024:.1f} KB  tris≈{tris}")
    return {"name": name, "file": f"models/{name}.glb", "bytes": size, "tris": tris}


def main():
    manifest = []
    builders = [
        ("beaker", build_beaker),
        ("flask", build_flask),
        ("testtube", build_testtube),
        ("bottle", build_bottle),
        ("cap", build_cap),
        ("stir_rod", build_stir_rod),
    ]
    for name, fn in builders:
        reset_scene()
        parts = fn()
        manifest.append(export(parts, name))
    with open(os.path.join(OUT_DIR, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    print("MANIFEST", json.dumps(manifest, ensure_ascii=False))


if __name__ == "__main__":
    main()