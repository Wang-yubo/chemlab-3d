"""
把导出的 GLB 渲染成预览图，便于人眼检查模型质量。

用法：
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        -P assets/blender/render_previews.py

产物：assets/blender/previews/<name>.png（620×620，透明背景 + 台面）
只用于检查，不参与前端运行。
"""

import bpy
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODEL_DIR = os.path.join(ROOT, "public", "models")
OUT_DIR = os.path.join(ROOT, "assets", "blender", "previews")
os.makedirs(OUT_DIR, exist_ok=True)

# (名称, 参考高度, 距离覆盖, 镜头焦距)
TARGETS = [
    ("beaker", 0.24, None, 85),
    ("flask", 0.23, None, 85),
    ("testtube", 0.20, None, 85),
    ("bottle", 0.20, None, 85),
    ("cap", 0.12, None, 85),
    ("stir_rod", 0.24, None, 85),
    ("bench", 1.10, 5.6, 35),
]


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_world():
    world = bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.05, 0.07, 0.09, 1)
    bg.inputs[1].default_value = 0.6


def add_lights():
    # 主光：大面积柔光
    d = bpy.data.lights.new("key", type="AREA")
    d.energy = 60
    d.size = 0.6
    ob = bpy.data.objects.new("key", d)
    bpy.context.collection.objects.link(ob)
    ob.location = (0.35, -0.35, 0.55)
    ob.rotation_euler = (math.radians(48), 0, math.radians(42))

    # 轮廓光
    d2 = bpy.data.lights.new("rim", type="AREA")
    d2.energy = 35
    d2.size = 0.5
    ob2 = bpy.data.objects.new("rim", d2)
    bpy.context.collection.objects.link(ob2)
    ob2.location = (-0.4, 0.4, 0.45)
    ob2.rotation_euler = (math.radians(60), 0, math.radians(-135))

    # 太阳光：远距离拍摄大件时提供稳定照明
    sd = bpy.data.lights.new("sun", type="SUN")
    sd.energy = 4.0
    sd.angle = math.radians(8)
    so = bpy.data.objects.new("sun", sd)
    bpy.context.collection.objects.link(so)
    so.location = (2, -2, 4)
    so.rotation_euler = (math.radians(35), math.radians(10), math.radians(35))

    # 顶部条光，制造玻璃高光
    d3 = bpy.data.lights.new("top", type="AREA")
    d3.energy = 30
    d3.size = 0.9
    ob3 = bpy.data.objects.new("top", d3)
    bpy.context.collection.objects.link(ob3)
    ob3.location = (0, 0, 0.9)
    ob3.rotation_euler = (0, 0, 0)


def add_floor():
    bpy.ops.mesh.primitive_plane_add(size=4, location=(0, 0, 0))
    floor = bpy.context.active_object
    mat = bpy.data.materials.new("floor")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.14, 0.16, 0.18, 1)
    bsdf.inputs["Roughness"].default_value = 0.55
    floor.data.materials.append(mat)


def add_camera(height, radius=0.36, lens=85):
    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = lens
    cam = bpy.data.objects.new("cam", cam_data)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    # 俯视 74°，正面对准器皿
    if lens <= 35:
        cam.location = (radius * 0.55, -radius * 0.85, radius * 0.62)
        target = (0, 0, 0.12)
    else:
        cam.location = (radius * 0.55, -radius * 0.9, height * 0.85)
        target = (0, 0, height * 0.45)
    direction = (
        target[0] - cam.location[0],
        target[1] - cam.location[1],
        target[2] - cam.location[2],
    )
    import mathutils
    q = mathutils.Vector(direction).to_track_quat("-Z", "Y")
    cam.rotation_euler = q.to_euler()


def render(name, height, radius_override=None, lens=85):
    clear()
    setup_world()
    add_lights()
    if lens <= 35:
        bpy.context.scene.world.node_tree.nodes["Background"].inputs[1].default_value = 1.4
    add_floor()
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODEL_DIR, f"{name}.glb"))
    # 导入后计算实际包围盒，用于取景
    mn = [1e9] * 3
    mx = [-1e9] * 3
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH":
            continue
        for corner in ob.bound_box:
            w = ob.matrix_world @ mathutils.Vector(corner)
            for i in range(3):
                mn[i] = min(mn[i], w[i])
                mx[i] = max(mx[i], w[i])
    h = mx[2]
    add_camera(h, radius=radius_override if radius_override else max(0.22, h * 2.4), lens=lens)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 620
    scene.render.resolution_y = 620
    scene.render.film_transparent = False
    scene.render.filepath = os.path.join(OUT_DIR, f"{name}.png")
    scene.view_settings.view_transform = "AgX"
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED {name} -> {scene.render.filepath}")


import mathutils  # noqa: E402

ONLY = os.environ.get("PREVIEW_ONLY", "").strip()

for target, h, r, lens in TARGETS:
    if ONLY and target != ONLY:
        continue
    try:
        render(target, h, r, lens)
    except Exception as exc:  # 单个失败不影响其他
        print(f"RENDER_FAIL {target}: {exc}")