# Exports the Diesel swing ride from diesel_swing_v6.blend as a game-ready GLB.
import bpy, bmesh, sys, os
out = sys.argv[sys.argv.index('--') + 1]

for o in list(bpy.data.objects):
    if o.type in {'CAMERA', 'LIGHT'} or o.name == 'Park_RubberFloor':
        bpy.data.objects.remove(o, do_unlink=True)

pivot = bpy.data.objects['SwingPivot']
pivot.animation_data_clear()
pivot.rotation_euler = (0, 0, 0)

# Drop procedural bump chains (glTF can't express them) so the exporter keeps plain PBR values.
for m in bpy.data.materials:
    if not m.use_nodes: continue
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type in {'BUMP', 'TEX_NOISE', 'MAP_RANGE', 'TEX_COORD'}:
            nt.nodes.remove(n)

# Split the 7 under-hull LED pucks into separate objects so the game can light them one by one.
leds = bpy.data.objects['Gondola_UnderLEDs']
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = leds
leds.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.separate(type='LOOSE')
bpy.ops.object.mode_set(mode='OBJECT')
parts = [o for o in bpy.context.selected_objects]
bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
# 14 pucks = 7 columns x front/back; both pucks of a column share one material.
parts.sort(key=lambda o: (o.matrix_world.translation.x, o.matrix_world.translation.y))
base = parts[0].active_material
for i, o in enumerate(parts):
    col = i // 2
    o.name = f'LED_{col}_{i % 2}'
    name = f'Mat_LED_{col}'
    o.data.materials[0] = bpy.data.materials.get(name) or base.copy()
    o.data.materials[0].name = name
print('LED parts', len(parts))

bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True,
    export_animations=False, export_cameras=False, export_lights=False,
    export_image_format='WEBP', export_jpeg_quality=85)
print('EXPORTED', out, os.path.getsize(out))
