# Renders the swing mid-loop on a transparent background for the app icon, and writes
# the projected pivot / loop circle so the compositor can draw the motion trail.
# Usage: blender -b diesel_swing_v5.blend --python render_icon.py -- out.png out.json angle_deg
import bpy, sys, json, math
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
args = sys.argv[sys.argv.index('--') + 1:]
out_png, out_json, ang = args[:3]
cam_loc = Vector(map(float, args[3].split(','))) if len(args) > 3 else Vector((-8.6, -4.6, 3.1))
target = Vector(map(float, args[4].split(','))) if len(args) > 4 else Vector((0, 0.2, 4.05))
sc = bpy.context.scene
for o in list(bpy.data.objects):
    if o.type == 'CAMERA' or o.name in ('Park_RubberFloor', 'Park_WhiteFence'):
        bpy.data.objects.remove(o, do_unlink=True)
piv = bpy.data.objects['SwingPivot']
if piv.animation_data: piv.animation_data_clear()
piv.rotation_euler[0] = math.radians(float(ang))
cam_data = bpy.data.cameras.new('IconCam'); cam_data.lens = 50
cam = bpy.data.objects.new('IconCam', cam_data); sc.collection.objects.link(cam)
cam.location = cam_loc
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.camera = cam
sc.render.resolution_x = sc.render.resolution_y = 1024
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
try: sc.render.engine = 'BLENDER_EEVEE'
except Exception: sc.render.engine = 'BLENDER_EEVEE_NEXT'
sc.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'
sc.render.filepath = out_png
bpy.ops.render.render(write_still=True)
bpy.context.view_layer.update()
P = piv.matrix_world.translation
def proj(v):
    p = world_to_camera_view(sc, cam, v); return [p.x, 1 - p.y]
# trail circle just outside the gondola sweep, on the near end face
R = 2.85
circle = [proj(Vector((-2.05, P.y + R * math.sin(t), P.z - R * math.cos(t)))) for t in [i * math.pi / 90 for i in range(181)]]
json.dump({'pivot': proj(Vector((-2.05, P.y, P.z))), 'circle': circle}, open(out_json, 'w'))
print('ICON DONE')
