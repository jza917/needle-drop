# Builds the Needle Drop turntable (an original direct-drive deck design) in Blender.
# Run:  python3 blender/build_deck.py     (needs the `bpy` module, or run inside Blender)
# Writes: blender/needle_drop_deck.blend, src/deck.glb, shots/blender_render.png
#
# Real-world scale in metres, Z up, front of the deck faces -Y.
# Five named nodes carry the moving parts, each with its origin on its pivot:
#   Body (static) | Platter (spins about Z at the spindle) | ArmYaw (swings about Z) > ArmTilt (lifts about X)
#   Start (button, with IconPlay and IconStop) | Lamp (pop-up light, rises along Z)
import bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
RENDER = '--no-render' not in sys.argv

# ---- dimensions shared with the web scene (src/main.js uses the same numbers x10) ----
W, D = 0.46, 0.37            # chassis footprint
H = 0.062                    # top plate height above the table
SPINDLE = (-0.055, 0.0)
PIVOT = (0.175, 0.115)
PIVOT_H = 0.042              # tilt axis above the top plate
ARM_L = 0.245                # pivot to stylus
REC_TOP = 0.0172             # top of a record above the top plate (platter 13 mm + mat 2 mm + disc 2.2 mm)
START = (-0.195, -0.150)
REST_H = 0.0498              # arm rest cradle height above the top plate

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


def material(name, color, metallic=0.0, rough=0.5, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if b is None:
        b = m.node_tree.nodes.new('ShaderNodeBsdfPrincipled')
        out = next((n for n in m.node_tree.nodes if n.type == 'OUTPUT_MATERIAL'), None) or m.node_tree.nodes.new('ShaderNodeOutputMaterial')
        m.node_tree.links.new(b.outputs[0], out.inputs[0])
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = rough
    if emission:
        b.inputs['Emission Color'].default_value = (*emission, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


M = dict(
    plate=material('Plate', (0.045, 0.047, 0.05), 1.0, 0.42),
    base=material('Base', (0.018, 0.018, 0.02), 0.0, 0.85),
    alu=material('Aluminium', (0.78, 0.78, 0.76), 1.0, 0.3),
    rubber=material('Rubber', (0.012, 0.012, 0.012), 0.0, 0.95),
    felt=material('Felt', (0.62, 0.11, 0.02), 0.0, 1.0),
    carbon=material('Carbon', (0.028, 0.028, 0.032), 0.3, 0.35),
    accent=material('Accent', (1.0, 0.26, 0.06), 0.0, 0.45),
    glow=material('StartGlow', (0.9, 0.35, 0.12), 0.0, 0.4, emission=(1.0, 0.33, 0.1), strength=2.5),
    tick=material('Tick', (0.72, 0.69, 0.62), 0.0, 0.6),
    lampcap=material('LampCap', (0.9, 0.78, 0.58), 0.0, 0.15, emission=(1.0, 0.75, 0.45), strength=0.4),
    lampglow=material('LampGlow', (1.0, 0.82, 0.6), 0.0, 0.3, emission=(1.0, 0.7, 0.4), strength=4.0),
)


def empty(name, loc, parent=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.02
    col.objects.link(e)
    e.parent = parent
    e.location = loc
    return e


def obj(name, bm, mat, parent, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(38))
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.parent = parent
    me.materials.append(M[mat])
    return o


def cyl(name, r, z0, z1, mat, parent, xy=(0, 0), segs=64, r_top=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r if r_top is None else r_top, depth=z1 - z0)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(xy[0], xy[1], (z0 + z1) / 2))
    return obj(name, bm, mat, parent)


def cyl_axis(name, axis, r, a0, a1, mat, parent, at=(0, 0, 0), segs=32, r_far=None):
    """Cylinder lying along X or Y between a0 and a1 on that axis; r_far is the radius at a0."""
    bm = bmesh.new()
    lo, hi = min(a0, a1), max(a0, a1)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r if r_far is None else r_far, radius2=r, depth=hi - lo)
    rot = Matrix.Rotation(math.radians(-90), 4, 'X') if axis == 'Y' else Matrix.Rotation(math.radians(90), 4, 'Y')
    bmesh.ops.transform(bm, verts=bm.verts, matrix=rot)   # -Z end (radius1) now sits at the low end of the axis
    v = [at[0], at[1], at[2]]
    v[1 if axis == 'Y' else 0] += (lo + hi) / 2
    bmesh.ops.translate(bm, verts=bm.verts, vec=v)
    return obj(name, bm, mat, parent)


def box(name, size, center, mat, parent, radius=0.0, top_chamfer=0.0, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=size)
    if radius:
        vert_edges = [e for e in bm.edges if abs(e.verts[0].co.x - e.verts[1].co.x) < 1e-6 and abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-6]
        bmesh.ops.bevel(bm, geom=vert_edges, offset=radius, segments=8, profile=0.5, affect='EDGES')
    if top_chamfer:
        zmax = max(v.co.z for v in bm.verts)
        top_edges = [e for e in bm.edges if all(abs(v.co.z - zmax) < 1e-6 for v in e.verts) and len(e.link_faces) == 2
                     and any(abs(f.normal.z) < 0.5 for f in e.link_faces)]
        bmesh.ops.bevel(bm, geom=top_edges, offset=top_chamfer, segments=2, profile=0.5, affect='EDGES')
    bmesh.ops.translate(bm, verts=bm.verts, vec=center)
    return obj(name, bm, mat, parent, smooth=smooth)


def ring_of_boxes(name, count, radius, size, z, mat, parent):
    bm = bmesh.new()
    for i in range(count):
        a = i / count * math.tau
        g = bmesh.ops.create_cube(bm, size=1.0)['verts']
        bmesh.ops.scale(bm, verts=g, vec=size)
        bmesh.ops.transform(bm, verts=g, matrix=Matrix.Translation((math.cos(a) * radius, math.sin(a) * radius, z)) @ Matrix.Rotation(a, 4, 'Z'))
    return obj(name, bm, mat, parent, smooth=False)


# ---------------- Body ----------------
body = empty('Body', (0, 0, 0))
for sx in (-1, 1):
    for sy in (-1, 1):
        fx, fy = sx * (W / 2 - 0.05), sy * (D / 2 - 0.05)
        cyl('Foot', 0.03, 0.0, 0.013, 'rubber', body, (fx, fy), 40)
        cyl('FootRing', 0.033, 0.009, 0.014, 'alu', body, (fx, fy), 40)
box('Base', (W - 0.008, D - 0.008, 0.026), (0, 0, 0.026), 'base', body, radius=0.02)
box('Stripe', (W - 0.003, D - 0.003, 0.002), (0, 0, 0.040), 'accent', body, radius=0.022)
box('TopPlate', (W, D, 0.021), (0, 0, H - 0.0105), 'plate', body, radius=0.024, top_chamfer=0.0018)
cyl('PlatterBezel', 0.163, H, H + 0.0012, 'base', body, SPINDLE, 96)
# arm pod, rest and cue lever
cyl('ArmPod', 0.04, H, H + 0.008, 'alu', body, PIVOT, 64)
cyl('ArmPodCap', 0.031, H + 0.008, H + 0.0115, 'base', body, PIVOT, 64)
rest = (PIVOT[0], PIVOT[1] - 0.17)
cyl('RestPost', 0.0045, H, H + REST_H - 0.004, 'alu', body, rest, 20)
box('RestCradle', (0.022, 0.012, 0.004), (rest[0], rest[1], H + REST_H - 0.002), 'rubber', body, smooth=False)
for sx in (-1, 1):
    box('RestProng', (0.003, 0.012, 0.01), (rest[0] + sx * 0.0095, rest[1], H + REST_H + 0.003), 'rubber', body, smooth=False)
cue = (PIVOT[0] + 0.034, PIVOT[1] - 0.07)
cyl('CueBase', 0.011, H, H + 0.006, 'alu', body, cue, 32)
box('CueLever', (0.006, 0.03, 0.005), (cue[0], cue[1] - 0.012, H + 0.0085), 'base', body, radius=0.002, smooth=True)
# start button surround and the collar the pop-up lamp rises through
cyl('StartRing', 0.027, H, H + 0.003, 'alu', body, START, 64)
lvl = (-0.195, 0.150)
cyl('LampCollar', 0.0148, H, H + 0.0025, 'alu', body, lvl, 48)

# ---------------- Pop-up lamp (press to raise about 30 mm; the lens faces the platter) ----------------
lamp = empty('Lamp', (lvl[0], lvl[1], H))
cyl('LampStem', 0.0108, -0.034, 0.003, 'alu', lamp, segs=40)
cyl('LampCap', 0.0108, 0.003, 0.0048, 'lampcap', lamp, segs=40, r_top=0.0088)
_a = math.atan2(SPINDLE[1] - lvl[1], SPINDLE[0] - lvl[0])
_bm = bmesh.new()
_g = bmesh.ops.create_cube(_bm, size=1.0)['verts']
bmesh.ops.scale(_bm, verts=_g, vec=(0.003, 0.009, 0.011))
bmesh.ops.transform(_bm, verts=_g, matrix=Matrix.Translation((math.cos(_a) * 0.0102, math.sin(_a) * 0.0102, -0.013)) @ Matrix.Rotation(_a, 4, 'Z'))
obj('LampLens', _bm, 'lampglow', lamp, smooth=False)

# ---------------- Platter ----------------
platter = empty('Platter', (SPINDLE[0], SPINDLE[1], H))
cyl('PlatterFlange', 0.155, 0.0006, 0.0045, 'alu', platter, segs=128)
cyl('PlatterDrum', 0.1512, 0.0045, 0.013, 'alu', platter, segs=128)
ring_of_boxes('PlatterGrip', 120, 0.1512, (0.0016, 0.0022, 0.0062), 0.0088, 'alu', platter)
cyl('Mat', 0.1495, 0.013, 0.015, 'felt', platter, segs=128)
cyl('SpindleRod', 0.0036, 0.015, 0.0235, 'alu', platter, segs=20)
cyl('SpindleTip', 0.0036, 0.0235, 0.0265, 'alu', platter, segs=20, r_top=0.0018)

# ---------------- Tonearm ----------------
arm_yaw = empty('ArmYaw', (PIVOT[0], PIVOT[1], H))
cyl('YawTable', 0.026, 0.0118, 0.017, 'alu', arm_yaw, segs=48)
cyl('YawColumn', 0.011, 0.017, PIVOT_H - 0.008, 'carbon', arm_yaw, segs=32)
for sx in (-1, 1):
    box('Yoke', (0.005, 0.016, 0.03), (sx * 0.0185, 0, PIVOT_H - 0.006), 'alu', arm_yaw, radius=0.0018)
box('YokeBridge', (0.042, 0.016, 0.005), (0, 0, PIVOT_H - 0.0205), 'alu', arm_yaw, radius=0.0018)

arm_tilt = empty('ArmTilt', (0, 0, PIVOT_H), arm_yaw)
cyl_axis('Axle', 'X', 0.0065, -0.016, 0.016, 'alu', arm_tilt)
box('Hub', (0.02, 0.026, 0.016), (0, 0, 0), 'carbon', arm_tilt, radius=0.004)
cyl_axis('Tube', 'Y', 0.0056, -0.212, 0.012, 'carbon', arm_tilt, r_far=0.0042, segs=24)   # slim at the head end
cyl_axis('Stub', 'Y', 0.004, 0.012, 0.075, 'alu', arm_tilt, segs=20)
cyl_axis('Counterweight', 'Y', 0.019, 0.036, 0.066, 'alu', arm_tilt, segs=48)
cyl_axis('CounterweightBand', 'Y', 0.0196, 0.046, 0.05, 'accent', arm_tilt, segs=48)
box('Head', (0.021, 0.052, 0.0032), (0, -0.2355, 0.0), 'alu', arm_tilt, radius=0.004)
box('Cartridge', (0.016, 0.027, 0.0125), (0, -0.2395, -0.0078), 'accent', arm_tilt, radius=0.0025)
cyl('Stylus', 0.0022, -(PIVOT_H - REC_TOP), -0.014, 'alu', arm_tilt, (0, -ARM_L), 10, r_top=0.0022).data.name = 'Stylus'
cyl_axis('FingerLift', 'X', 0.0014, 0.008, 0.034, 'alu', arm_tilt, at=(0, -0.257, 0.0012), segs=10)
# taper the stylus to a point
st = bpy.data.objects['Stylus'].data
zmin = min(v.co.z for v in st.vertices)
for v in st.vertices:
    if abs(v.co.z - zmin) < 1e-6:
        v.co.x *= 0.15
        v.co.y = -ARM_L + (v.co.y + ARM_L) * 0.15

# ---------------- Start button ----------------
start = empty('Start', (START[0], START[1], H))
cyl('StartCap', 0.0215, 0.001, 0.0078, 'base', start, segs=64)
# play and stop icons share the centre of the cap; the web scene shows one at a time
_bm = bmesh.new()
bmesh.ops.create_cone(_bm, cap_ends=True, cap_tris=False, segments=3, radius1=0.0085, radius2=0.0085, depth=0.0009)
_tip = max(_bm.verts, key=lambda v: v.co.x * 0 + math.hypot(v.co.x, v.co.y) + (0.0001 if v.co.z > 0 else 0))
bmesh.ops.rotate(_bm, verts=_bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.atan2(_tip.co.y, _tip.co.x), 4, 'Z'))
bmesh.ops.translate(_bm, verts=_bm.verts, vec=(-0.0012, 0, 0.0078 + 0.00045))
obj('IconPlay', _bm, 'glow', start, smooth=False)
box('IconStop', (0.0115, 0.0115, 0.0009), (0, 0, 0.0078 + 0.00045), 'glow', start, smooth=False)

deck_objects = list(scene.objects)

# ---------------- export for the web scene ----------------
bpy.ops.object.select_all(action='DESELECT')
for o in deck_objects:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
glb = os.path.join(ROOT, 'src', 'deck.glb')
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_animations=False)
tris = 0
for o in deck_objects:
    if o.type == 'MESH':
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
print(f'GLB {os.path.getsize(glb) / 1024:.0f} KB, {sum(1 for o in deck_objects if o.type == "MESH")} meshes, {tris} triangles')

# ---------------- pose, stage and save the .blend ----------------
bpy.data.objects['IconStop'].hide_render = True          # stopped state: play icon showing
bpy.data.objects['IconStop'].hide_viewport = True
arm_tilt.rotation_euler.x = -math.asin(0.017 / ARM_L)     # parked: stylus 17 mm above the record plane
table = bpy.data.objects.new('Table', bpy.data.meshes.new('Table'))
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1.5)
bm.to_mesh(table.data)
bm.free()
table.data.materials.append(material('Walnut', (0.12, 0.055, 0.025), 0.0, 0.5))
col.objects.link(table)
light = bpy.data.objects.new('Key', bpy.data.lights.new('Key', 'AREA'))
light.data.energy = 42
light.data.size = 0.9
light.data.color = (1.0, 0.9, 0.78)
light.location = (-0.5, -0.5, 0.9)
light.rotation_euler = (math.radians(32), math.radians(-28), 0)
col.objects.link(light)
fill = bpy.data.objects.new('Fill', bpy.data.lights.new('Fill', 'AREA'))
fill.data.energy = 12
fill.data.size = 1.2
fill.data.color = (0.7, 0.8, 1.0)
fill.location = (0.7, 0.2, 0.6)
fill.rotation_euler = (math.radians(-10), math.radians(50), 0)
col.objects.link(fill)
cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
cam.data.lens = 55
cam.location = (0.36, -0.72, 0.62)
target = Vector((0.01, -0.01, 0.06))
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
col.objects.link(cam)
scene.camera = cam
world = bpy.data.worlds.new('World')
scene.world = world
try:
    world.use_nodes = True
except Exception:
    pass
bg = next((n for n in world.node_tree.nodes if n.type == 'BACKGROUND'), None)
if bg:
    bg.inputs[0].default_value = (0.02, 0.025, 0.024, 1)
    bg.inputs[1].default_value = 1.0
scene.unit_settings.system = 'METRIC'
scene.render.engine = 'CYCLES'
scene.cycles.samples = 40
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1200, 800
blend = os.path.join(ROOT, 'blender', 'needle_drop_deck.blend')
bpy.ops.wm.save_as_mainfile(filepath=blend)
print('saved', blend, f'{os.path.getsize(blend) / 1024:.0f} KB')

if RENDER:
    scene.render.filepath = os.path.join(ROOT, 'shots', 'blender_render.png')
    try:
        bpy.ops.render.render(write_still=True)
    except Exception as e:      # denoiser missing in some builds
        scene.cycles.use_denoising = False
        bpy.ops.render.render(write_still=True)
    print('rendered', scene.render.filepath)
