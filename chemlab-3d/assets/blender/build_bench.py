"""
ChemLab 3D —— 实验室操作台（bench）参数化建模。

用法：
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        -P assets/blender/build_bench.py

设计坐标约定（与前端一致，单位：米）：
    x = 左右，y = 向上（台面为 0），z = 前后（+z 朝相机）
    Blender 坐标为 (x, -z, y)，导出 glTF 时自动转 Y-up。

关键锚点（不得随意改动，否则试剂瓶/容器会错位）：
    台面上表面           y = 0
    下层试剂架面上表面   y = 0.054   （第一排 14 个瓶底）
    上层试剂架面上表面   y = 0.264   （第二排 13 个瓶底）
    下层架 z 范围        -0.575 ~ -0.385
    上层架 z 范围        -0.755 ~ -0.565
    架子立柱 x           ±1.375
"""

import bpy
import bmesh
import math
import os
import json

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


# ---------------------------------------------------------------- 基础
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def to_blender(x, y, z):
    """前端坐标 → Blender 坐标。"""
    return (x, -z, y)


def mat(name, base, roughness=0.4, metallic=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1.0)
    b.inputs["Roughness"].default_value = roughness
    b.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in b.inputs:
        b.inputs["Coat Weight"].default_value = coat
    return m


def cube(name, cx, cy, cz, sx, sy, sz, material, bevel=0.0025, segments=2):
    """在「前端坐标」下创建方块：sx 宽、sy 高、sz 深。"""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=to_blender(cx, cy, cz))
    ob = bpy.context.active_object
    ob.name = name
    ob.data.name = name
    # Blender 轴：x=宽, y=深(前端 z), z=高(前端 y)
    ob.scale = (sx, sz, sy)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = ob.modifiers.new("bev", type="BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=mod.name)
    ob.data.materials.append(material)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    return ob


def cylinder(name, cx, cy, cz, radius, height, material, vertices=24, bevel=0.0015):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices, radius=radius, depth=height,
        location=to_blender(cx, cy, cz),
    )
    ob = bpy.context.active_object
    ob.name = name
    ob.data.name = name
    if bevel > 0:
        mod = ob.modifiers.new("bev", type="BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    ob.data.materials.append(material)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    return ob


def build():
    epoxy = mat("bench_epoxy", (0.045, 0.05, 0.055), roughness=0.3, coat=0.35)
    steel = mat("bench_steel", (0.62, 0.65, 0.68), roughness=0.34, metallic=1.0)
    steel_dark = mat("bench_steel_dark", (0.16, 0.175, 0.19), roughness=0.45, metallic=0.85)
    rubber = mat("bench_rubber", (0.02, 0.02, 0.022), roughness=0.9)
    plastic = mat("bench_plastic", (0.82, 0.83, 0.84), roughness=0.5)
    socket = mat("bench_socket", (0.04, 0.045, 0.05), roughness=0.55)
    parts = []

    # ---------------- 台面 ----------------
    # 3.4 × 1.65，厚 45mm，上表面 y=0
    parts.append(cube("bench_top", 0, -0.0225, 0.025, 3.40, 0.045, 1.65, epoxy, bevel=0.007, segments=3))
    # 前沿包边（不锈钢细条，增加层次）
    parts.append(cube("bench_edge", 0, -0.012, 0.8465, 3.40, 0.018, 0.012, steel, bevel=0.003))
    # 台面下方横梁
    parts.append(cube("bench_apron_front", 0, -0.075, 0.80, 3.24, 0.06, 0.05, steel_dark, bevel=0.003))
    parts.append(cube("bench_apron_back", 0, -0.075, -0.76, 3.24, 0.06, 0.05, steel_dark, bevel=0.003))
    parts.append(cube("bench_apron_left", -1.60, -0.075, 0.02, 0.05, 0.06, 1.50, steel_dark, bevel=0.003))
    parts.append(cube("bench_apron_right", 1.60, -0.075, 0.02, 0.05, 0.06, 1.50, steel_dark, bevel=0.003))

    # ---------------- 立柱与脚 ----------------
    for sx in (-1.60, 1.60):
        for sz in (-0.72, 0.74):
            parts.append(cube(f"leg_{sx}_{sz}", sx, -0.46, sz, 0.065, 0.80, 0.065, steel, bevel=0.004))
            parts.append(cylinder(f"foot_{sx}_{sz}", sx, -0.869, sz, 0.028, 0.022, rubber, vertices=20))
    # 侧向拉杆
    for sz in (-0.72, 0.74):
        parts.append(cube(f"rail_mid_{sz}", 0, -0.30, sz, 3.14, 0.035, 0.035, steel, bevel=0.003))
    for sx in (-1.60, 1.60):
        parts.append(cube(f"rail_side_{sx}", sx, -0.30, 0.01, 0.035, 0.035, 1.42, steel, bevel=0.003))

    # ---------------- 下层置物板 ----------------
    parts.append(cube("shelf_lower", 0, -0.60, 0.0, 3.10, 0.018, 1.30, steel, bevel=0.003))
    for sz in (-0.655, 0.655):
        parts.append(cube(f"shelf_lip_{sz}", 0, -0.575, sz, 3.10, 0.05, 0.012, steel, bevel=0.0025))
    for sx in (-1.545, 1.545):
        parts.append(cube(f"shelf_lip_side_{sx}", sx, -0.575, 0.0, 0.012, 0.05, 1.30, steel, bevel=0.0025))

    # ---------------- 后挡水板 ----------------
    parts.append(cube("backsplash", 0, 0.07, -0.79, 3.40, 0.14, 0.024, epoxy, bevel=0.004))

    # 电源模块（挡水板右侧）
    parts.append(cube("power_box", 1.05, 0.075, -0.772, 0.36, 0.075, 0.045, plastic, bevel=0.004))
    for i in range(4):
        x = 0.915 + i * 0.09
        parts.append(cube(f"socket_{i}", x, 0.075, -0.748, 0.062, 0.048, 0.006, socket, bevel=0.002))
        # 插孔
        for dx in (-0.012, 0.012):
            parts.append(cube(f"hole_{i}_{dx}", x + dx, 0.075, -0.744, 0.008, 0.022, 0.004, rubber, bevel=0.001))

    # ---------------- 双层试剂架 ----------------
    post_x = 1.375
    lower_z0, lower_z1 = -0.575, -0.385
    upper_z0, upper_z1 = -0.755, -0.565
    post_zs = (-0.735, -0.395)
    for sx in (-post_x, post_x):
        for sz in post_zs:
            parts.append(cube(f"rack_post_{sx}_{sz}", sx, 0.20, sz, 0.030, 0.40, 0.030, steel, bevel=0.003))
    # 顶部横梁
    for sz in post_zs:
        parts.append(cube(f"rack_top_{sz}", 0, 0.392, sz, post_x * 2 + 0.03, 0.025, 0.025, steel, bevel=0.0025))
    # 下层架板：上表面 y=0.054
    parts.append(cube("rack_shelf_lower", 0, 0.048, (lower_z0 + lower_z1) / 2, post_x * 2 + 0.02, 0.012, lower_z1 - lower_z0, steel, bevel=0.002))
    # 上层架板：上表面 y=0.264
    parts.append(cube("rack_shelf_upper", 0, 0.258, (upper_z0 + upper_z1) / 2, post_x * 2 + 0.02, 0.012, upper_z1 - upper_z0, steel, bevel=0.002))
    # 架板前后挡边（防止瓶滑落）
    for (name, z, y) in [
        ("rl_front", lower_z1 - 0.006, 0.064),
        ("rl_back", lower_z0 + 0.006, 0.064),
        ("ru_front", upper_z1 - 0.006, 0.274),
        ("ru_back", upper_z0 + 0.006, 0.274),
    ]:
        parts.append(cube(f"rack_lip_{name}", 0, y, z, post_x * 2 + 0.02, 0.022, 0.010, steel, bevel=0.002))
    # 架板两侧挡边
    for sx in (-post_x + 0.01, post_x - 0.01):
        parts.append(cube(f"rack_lip_lo_{sx}", sx, 0.064, (lower_z0 + lower_z1) / 2, 0.010, 0.022, lower_z1 - lower_z0, steel, bevel=0.002))
        parts.append(cube(f"rack_lip_up_{sx}", sx, 0.274, (upper_z0 + upper_z1) / 2, 0.010, 0.022, upper_z1 - upper_z0, steel, bevel=0.002))
    # 立柱与台面连接底座
    for sx in (-post_x, post_x):
        for sz in post_zs:
            parts.append(cube(f"rack_base_{sx}_{sz}", sx, 0.008, sz, 0.055, 0.016, 0.055, steel_dark, bevel=0.002))

    return parts


def join_by_material(parts):
    """按材质合并，57 个零件 → 7 个网格，显著降低 draw call。"""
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
        group[0].name = f"bench_{key}"
        group[0].data.name = f"bench_{key}"
        group[0].select_set(False)
        out.append(group[0])
    return out


def export(parts):
    parts = join_by_material(parts)
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    path = os.path.join(OUT_DIR, "bench.glb")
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
    )
    tris = 0
    for o in parts:
        if o.type == "MESH":
            tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
    print(f"EXPORTED bench.glb {os.path.getsize(path)/1024:.1f} KB tris≈{tris} parts={len(parts)}")
    # 记录关键锚点，供前端核对
    meta = {
        "topSurfaceY": 0.0,
        "rackLowerTopY": 0.054,
        "rackUpperTopY": 0.264,
        "rackLowerZ": [-0.575, -0.385],
        "rackUpperZ": [-0.755, -0.565],
        "postX": 1.375,
        "tris": tris,
    }
    with open(os.path.join(OUT_DIR, "bench.meta.json"), "w") as f:
        json.dump(meta, f, indent=2)
    print("META", json.dumps(meta))


if __name__ == "__main__":
    reset()
    export(build())