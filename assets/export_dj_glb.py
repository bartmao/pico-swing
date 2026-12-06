# Exports the twin-gondola "动感秋千" (DJ swing) as a game-ready GLB.
# Game hooks: Pivot_L / Pivot_R (swing about X), Canopy (everything above the axle; lifted in-game so the
# gondolas can loop), Ram_L / Ram_R (unit-height lift rams), EyeScreen_L / EyeScreen_R (night eye screens),
# Mat_LED_0..6 (equalizer columns = combo meter).
import bpy, bmesh, sys, os
from mathutils import Vector
out = sys.argv[sys.argv.index('--') + 1]
D = bpy.data

for o in list(D.objects):
    if o.type in {'CAMERA', 'LIGHT'} or any(c.name.startswith('08') for c in o.users_collection):
        D.objects.remove(o, do_unlink=True)

def rename(old, new):
    o = D.objects[old]; o.name = new; return o

pivots = [rename('左舱 · 上轴 X', 'Pivot_L'), rename('右舱 · 上轴 X', 'Pivot_R')]
eyes = [rename('夜景 · 整面发光眼屏', 'EyeScreen_L'), rename('夜景 · 整面发光眼屏.001', 'EyeScreen_R')]
for o in pivots + eyes:
    o.animation_data_clear()
for o in pivots:
    o.rotation_euler = (0, 0, 0)
for o in eyes:
    o.hide_render = o.hide_viewport = False
    o.hide_set(False)
bpy.context.view_layer.update()

# eye screens: the image is mapped from Generated X/Z; bake that into a UV map so glTF can carry it
for o in eyes:
    me = o.data
    if me.users > 1: o.data = me = me.copy()
    xs = [v.co.x for v in me.vertices]; zs = [v.co.z for v in me.vertices]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    uv = me.uv_layers.new(name='UVMap')
    for loop in me.loops:
        co = me.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = ((co.x - x0) / (x1 - x0), (co.z - z0) / (z1 - z0))
m = D.materials['夜景 · 青蓝点阵']
nt = m.node_tree
for n in list(nt.nodes):
    if n.type in {'TEX_COORD', 'SEPXYZ', 'COMBXYZ'}: nt.nodes.remove(n)
m.name = 'Mat_EyeScreen'

# procedural lens ramps: keep the ramp's mid colour as a flat base colour
for name in ['DJ · 偏光镜片', 'DJ · 虹彩高光']:
    m = D.materials[name]; nt = m.node_tree
    ramp = next(n for n in nt.nodes if n.type == 'VALTORGB')
    col = ramp.color_ramp.evaluate(0.5)
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    for n in list(nt.nodes):
        if n.type not in {'BSDF_PRINCIPLED', 'OUTPUT_MATERIAL'}: nt.nodes.remove(n)
    bsdf.inputs['Base Color'].default_value = col
for m in D.materials:
    if not m.use_nodes: continue
    for n in list(m.node_tree.nodes):
        if n.type in {'BUMP', 'TEX_NOISE', 'MAP_RANGE'}: m.node_tree.nodes.remove(n)

# studs, pixels and other tiny parts: bevels are invisible at game distance but cost ~1k verts each
for o in D.objects:
    if o.type == 'MESH' and max(o.dimensions) < 0.15:
        for mod in list(o.modifiers):
            if mod.type in {'BEVEL', 'WEIGHTED_NORMAL'}: o.modifiers.remove(mod)
        if len(o.data.vertices) > 100:
            dec = o.modifiers.new('LOD', 'DECIMATE'); dec.ratio = 0.3

# canopy: marquee + crest move as one rigid group
canopy = D.objects.new('Canopy', None)
bpy.context.scene.collection.objects.link(canopy)
for o in list(D.objects):
    if o.parent is None and o is not canopy and any(c.name[:2] in ('03', '04') for c in o.users_collection) and o.name != '轴座后横梁':
        mw = o.matrix_world.copy(); o.parent = canopy; o.matrix_world = mw

# equalizer pixels: 4 groups x 7 columns; one material per column
base = D.materials['Lime indicator']
mats = []
for i in range(7):
    mm = base.copy(); mm.name = f'Mat_LED_{i}'; mats.append(mm)
n = 0
for o in D.objects:
    if not o.name.startswith('Equalizer pixel'): continue
    x = (o.matrix_world @ (sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices))).x
    c = min([-3, -1.94, 1.94, 3], key=lambda c: abs(x - c))
    col = max(0, min(6, round((x - c) / 0.085) + 3))
    if o.data.users > 1: o.data = o.data.copy()
    o.data.materials[0] = mats[col]; n += 1
print('EQ pixels', n)

# lift rams on the stanchion tops (unit height, origin at the bottom; the game scales them)
steel = D.materials['Brushed aluminium']
for s, nm in [(-1, 'Ram_L'), (1, 'Ram_R')]:
    me = D.meshes.new(nm); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.085, radius2=0.085, depth=1.0)
    bmesh.ops.translate(bm, vec=(0, 0, 0.5), verts=bm.verts)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.materials.append(steel)
    o = D.objects.new(nm, me); bpy.context.scene.collection.objects.link(o)
    o.location = (s * 4.35, 0.0, 4.55); o.scale = (1, 1, 0.1)

bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True,
    export_animations=False, export_cameras=False, export_lights=False,
    export_image_format='WEBP', export_jpeg_quality=85)
print('EXPORTED', out, os.path.getsize(out))
