# Shared orthographic Blender scene and mesh primitives.
import bpy
import bmesh
import math
import re
from pathlib import Path
from mathutils import Vector, Matrix

root = Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 16
scene.cycles.max_bounces = 2
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 192
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'Standard'
scene.world = bpy.data.worlds.new('Skylight')
scene.world.color = (.55, .66, .84)
bpy.ops.object.light_add(type='SUN', location=(-5, -8, 15))
sun = bpy.context.object
sun.rotation_euler = (-sun.location).to_track_quat('-Z', 'Y').to_euler()
sun.data.energy = 2.45
sun.data.angle = .18
sun.data.color = (1, .91, .78)
bpy.ops.object.camera_add()
cam = scene.camera = bpy.context.object
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 15
axis = Vector((math.sqrt(.375), -math.sqrt(.375), .5))
cam.rotation_euler = (-axis).to_track_quat('-Z', 'Y').to_euler()

ink, steel, alloy, white, glass, cyan, blue, gold, orange, red, wood, bark, green, leaf, mint, violet, fire = range(17)
materials = []
for color in '19283e 435674 94a9bb e4eff1 14547b 51dffb 147fb2 ffb91d f46519 c93e35 d59151 83452f 147954 73bd35 19bda1 9057ee ff6520'.split():
    m = bpy.data.materials.new('#' + color)
    rgb = [(v/255)**2.2 for v in bytes.fromhex(color)]
    m.diffuse_color = (*rgb, 1)
    if len(materials) in (cyan, fire):
        m.use_nodes = True
        node = m.node_tree.nodes.get('Principled BSDF')
        node.inputs['Emission Color'].default_value = (*rgb, 1)
        node.inputs['Emission Strength'].default_value = .7
    materials.append(m)

sizes = {}
models = []
moving = {}

def lift_from(first, distance):
    # Store indices for one moving assembly per building, before beveling.
    moving[title] = (first, len(bm.verts), distance)

def vertex_count():
    return len(bm.verts)

def start(name, ground=steel):
    global bm, title
    if models:
        finish()
    title = name
    models.append(name)
    bm = bmesh.new()
    box(0,0,.18,9.65,9.65,.36,ink)
    box(0,0,.42,9.55,9.55,.18,ground)
    if ground == steel:
        for i in (-4.2,4.2):
            box(i,-4.5,.54,.8,.25,.07,gold)
            box(4.5,i,.54,.25,.8,.07,gold)

def finish():
    mesh = bpy.data.meshes.new(title)
    for m in materials:
        mesh.materials.append(m)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(title, mesh)
    scene.collection.objects.link(obj)
    i = len(models)-1
    obj.location = ((i%6)*14, -(i//6)*14, 0)
    bevel = obj.modifiers.new('Edge highlights','BEVEL')
    bevel.width = .065
    bevel.segments = 1
    bevel.harden_normals = True
    if title in moving:
        first, last, distance = moving[title]
        obj.shape_key_add(name='Basis')
        key = obj.shape_key_add(name='Lift')
        top = max(v.co.z for v in mesh.vertices[first:last])
        for i in range(first,last):
            if title in ('stone_quarry','Harbor','Shipyard','Automated Cargo Terminal','Cargo Crane','Alloy Foundry'):
                if key.data[i].co.z > top - .2:
                    continue
            key.data[i].co.z += distance
    assert all(abs(v.co.x) <= 5 and abs(v.co.y) <= 5 for v in mesh.vertices), title
    w, h = sizes[title]
    obj.scale.y = h / w
    obj.scale.z = min(1, (h / w)**.5)
    obj.asset_mark()

def paint(verts, mat):
    for v in verts:
        for face in v.link_faces:
            face.material_index = mat

def box(x,y,z,w,d,h,mat,rot=0):
    transform = Matrix.Translation((x,y,z)) @ Matrix.Rotation(rot,4,'X') @ Matrix.Diagonal((w,d,h,1))
    paint(bmesh.ops.create_cube(bm,size=1,matrix=transform)['verts'],mat)

def rod(a,b,r,mat,end=None,n=12):
    delta = Vector(b)-Vector(a)
    transform = Matrix.Translation(Vector(a)+delta/2) @ delta.to_track_quat('Z','Y').to_matrix().to_4x4()
    paint(bmesh.ops.create_cone(bm,cap_ends=True,cap_tris=False,segments=n,radius1=r,
          radius2=r if end is None else end,depth=delta.length,matrix=transform)['verts'],mat)

def cyl(x,y,z,r,h,mat,end=None,n=16):
    rod((x,y,z),(x,y,z+h),r,mat,end,n)

def tank(x,y,z,r,h,mat,band):
    cyl(x,y,z,r,h,mat)
    for dz in (.08,h*.68,h-.18):
        cyl(x,y,z+dz,r+.06,.18,band)
    cyl(x,y,z+h,r,.35,alloy,.45*r)
    cyl(x,y,z+h+.35,r*.26,.16,ink)

def stack(x,y,h,mat=red):
    cyl(x,y,.5,.75,h-.5,steel,.49)
    for i in (0,.8):
        cyl(x,y,h-i,.56,.45,mat)
    cyl(x,y,h+.45,.41,.05,ink)

def hall(x,y,w,d,h,mat,trim,base=.5):
    box(x,y,base+h/2,w,d,h,mat)
    for a in (-1,1):
        for b in (-1,1):
            box(x+a*w*.48,y+b*d*.48,base+h/2,.27,.27,h,trim)
    box(x,y,base+h,w+.35,d+.35,.36,trim)
    box(x,y,base+h+.21,w-.22,d-.22,.12,steel)
    for i in range(int(w)-1):
        box(x-w/2+1+i,y-d/2,base+h*.62,.77,.1,h*.36,glass)
    for i in range(int(d)-1):
        box(x+w/2,y-d/2+1+i,base+h*.62,.1,.76,h*.36,glass)

def shed(x,y,w,d,h,mat,roof):
    hall(x,y,w,d,h,mat,ink)
    for side in (-1,1):
        box(x,y+side*d*.25,h+1.15,w+.6,d*.58+.32,.35,roof,-side*math.atan(2.4/d))
    box(x,y,h+1.8,w+.65,.32,.32,alloy)

def cargo(x,y,z,mat):
    box(x,y,z+.77,3.8,1.8,1.54,mat)
    for i in range(6):
        box(x-1.6+i*.63,y-.91,z+.77,.15,.11,1.38,mat)
    for i in (-.48,.48):
        box(x+1.92,y+i,z+.77,.08,.08,1.4,white)

def gantry(y,h,mat):
    for x in (-3.55,3.55):
        box(x,y,.85,1.35,2.4,.65,ink)
        for k in (-1,1):
            rod((x,y+k,1),(x,y,h),.29,mat,n=6)
        rod((x,y,h-2),(x*.55,y,h),.17,mat)
    box(0,y,h,8.7,1,.8,mat)
    box(.6,y,h-.55,1.7,1.35,.55,ink)
    first = len(bm.verts)
    for x in (0,1.2):
        rod((x,y,h-.8),(x,y,h-2.6),.07,alloy)
    box(.6,y,h-2.6,2,.75,.32,gold)
    lift_from(first, 1.33)

def logs(y,count=3):
    for k in range(count):
        for j in range(count-k):
            a = (j-(count-k-1)/2)*1.03+y
            z = 1+k*.88
            rod((-3.9,a,z),(1.6,a,z),.51,bark)
            rod((1.6,a,z),(1.68,a,z),.45,wood)

def tree(x,y,h):
    cyl(x,y,.5,.36,h,bark)
    for dz,r,col in ((0,1.7,green),(1,1.35,leaf)):
        cyl(x,y,h+dz,r,1.45,col,.42,7)
    cyl(x,y,h-.75,1.2,.75,green,1.7,7)


def render(collection, span=15, offset=3.5, density=96):
    folder = root / 'public' / collection.lower()
    folder.mkdir(exist_ok=True)
    cam.data.ortho_scale = span

    finish()

    # Render in isolation so adjacent buildings never cast shadows into a sprite.
    for name in models:
        bpy.data.objects[name].hide_render = True
    for name in models:
        obj = bpy.data.objects[name]
        obj.hide_render = False
        cam.location = obj.location + axis*35 + Vector((0,0,offset/math.cos(math.pi/6)))
        scene.render.resolution_x = scene.render.resolution_y = sizes[name][0] * density
        slug = re.sub('[^a-z0-9]+','-',name.lower())
        scene.render.filepath = str(folder / (slug+'.png'))
        bpy.ops.render.render(write_still=True)
        if name in moving:
            key = obj.data.shape_keys.key_blocks['Lift']
            for frame in range(1,4):
                key.value = frame/3
                scene.render.filepath = str(folder / f'{slug}-{frame}.png')
                bpy.ops.render.render(write_still=True)
            key.value = 0
        obj.hide_render = True
    # Save editable assets at their map sizes (one tile = ten Blender units).
    for i, name in enumerate(models):
        obj = bpy.data.objects[name]
        obj.hide_render = False
        obj.scale *= sizes[name][0]
        obj.location = ((i%6)*56, -(i//6)*56, 0)
    center = Vector((140,-28 if len(models) <= 12 else -140,14))
    cam.location = center + axis*455
    cam.data.ortho_scale = 506
    cam.data.clip_end = 1000
    scene.render.filepath = '//overview.png'
    scene.render.resolution_x = scene.render.resolution_y = 2048
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.region_3d.view_location = center
            space.region_3d.view_distance = 420
            space.shading.color_type = 'MATERIAL'
            space.overlay.show_overlays = False
    (root / 'build').mkdir(exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(root / 'build' / (collection + '.blend')),compress=True)
