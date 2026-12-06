import bpy
for o in bpy.data.objects:
    tris = sum(len(p.vertices)-2 for p in o.data.polygons) if o.type=='MESH' else 0
    print("OBJ", o.name, o.type, o.users_collection[0].name, o.parent.name if o.parent else '-', tris, tuple(round(v,2) for v in o.dimensions))
for m in bpy.data.materials:
    print("MAT", m.name, [n.type for n in m.node_tree.nodes] if m.use_nodes else '')
