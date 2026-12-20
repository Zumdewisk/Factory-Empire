# blender -b --factory-startup --python-exit-code 1 -P scripts/graphics/maritime.py
# Run from the repository root. Coordinates are in tenths of a map tile.
import bpy
import bmesh
import math
import re
from pathlib import Path
from mathutils import Vector, Matrix

root = Path(__file__).resolve().parents[2]
folder = root / 'public' / 'maritime'
folder.mkdir(exist_ok=True)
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

# Longest side spans the same camera width for every menu thumbnail.
# The game restores the tile scale and mirrors rectangular models for quarter turns.
catalog = (root / 'src/data/maritime.ts').read_text()
sizes = {key.strip("'\""): (int(w), int(h)) for key, w, h in
         re.findall(r"^  (.+?): site\((\d+), (\d+),", catalog, re.M)}
models = []
moving = {}

def lift_from(first, distance):
    # Store indices for one moving assembly per building, before beveling.
    moving[title] = (first, len(bm.verts), distance)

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
            if title in ('Harbor','Shipyard','Automated Cargo Terminal','Cargo Crane','Alloy Foundry'):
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

start('Harbor')
hall(-2,2,3.7,3.8,3.7,white,blue)
gantry(-1,6.7,gold)
cargo(2,2,.52,orange)
cargo(-1,-3,.52,mint)
for y in (-4,-2,0,2,4):
    cyl(4.45,y,.5,.29,.55,ink)

start('Shipyard')
box(0,-.5,.57,5,8,.12,blue)
cyl(0,-2.5,.6,1.9,1.9,red,2.25,8)
box(0,0,1.55,4,6,1.9,red)
box(0,0,2.7,4.2,6,.44,ink)
hall(0,1.1,3,2.5,1.7,white,blue,2.94)
gantry(2,7.4,orange)
gantry(-2.5,6.5,orange)

start('Cargo Warehouse')
shed(0,1.45,8,5,3.7,alloy,blue)
for x,col in ((-2,orange),(2,mint)):
    box(x,-1.15,1.9,3,.2,2.8,ink)
    cargo(x,-2.6,.5,col)
cargo(-2,-2.6,2.04,gold)

start('Harbor Fuel Depot')
for x in (-2.15,2.15):
    tank(x,1,.5,1.92,4.6,white,red)
    rod((x,-1,2),(x,-3,2),.28,orange)
    cyl(x,-3,.5,.28,1.5,orange)
rod((-3,-3,1),(3,-3,1),.29,gold)
hall(-2,-3,3,2,1.6,red,white)

start('Tropical Lumber Mill')
tree(-3,2,4)
tree(0,3,3)
shed(2.1,0,3.6,4.4,3.2,wood,green)
logs(-2.6)

start('Hardwood Sawmill')
shed(-1,1.7,5.9,4,3.4,bark,red)
logs(-2.5,2)
box(2,-1,1.2,2,6,1.4,wood)
rod((1.8,-1,2),(2.24,-1,2),1.6,alloy,n=18)
rod((2.24,-1,2),(2.4,-1,2),.55,orange)
for i in range(12):
    a = i*math.pi/6
    box(2,-1+1.58*math.cos(a),2+1.58*math.sin(a),.34,.4,.34,steel,a)

start('Charcoal Kiln')
cyl(-.8,0,.5,3.28,2.5,bark)
cyl(-.8,0,3,3.28,2.4,ink,1.35)
cyl(-.8,0,5.4,.84,1,steel)
for z in (1,2.7):
    cyl(-.8,0,z,3.36,.23,ink)
box(-.8,-3.2,1.7,2.6,.45,2.4,ink)
box(-.8,-3.46,1.4,1.65,.12,1.3,fire)
stack(2.8,2.6,6.7)

start('Resin Extractor')
tree(-2.5,2,5)
tank(1.7,1.6,.5,1.8,4.7,alloy,gold)
for x in (-2,1):
    tank(x,-2.55,.5,1.22,2.4,orange,ink)
    rod((x,-2.55,3.35),(1.7,1.6,5.4),.18,gold)

start('Mahogany Plantation',green)
for x in (-2.5,1.6):
    for y in (-2,2.15):
        tree(x,y,3+y*.46+x*.22)
box(4,0,.58,.76,9,.12,wood)

start("Workers' House")
shed(0,.65,6.9,5.5,3.2,wood,red)
box(0,-2.2,1.8,1.5,.24,2.55,bark)
for x in (-3,3):
    cyl(x,-3.6,.5,.14,2.7,white)
box(0,-3,3.25,7,2.1,.24,green,.17)
box(0,-3,.68,7,2,.35,wood)

start('Food Distribution Center')
shed(0,1.7,7.8,4,3,white,green)
for i in range(9):
    box(i-4,-1.7,3,1,3.2,.22,white if i%2 else red,.26)
for i,col in enumerate((leaf,orange,gold,red)):
    box(i*2-3,-2.8,1,1.8,1.5,1,wood)
    for dx in (-.44,.44):
        cyl(i*2-3+dx,-2.8,1.5,.42,.55,col,.23,7)

start('Water Supply Station')
for x in (-1.55,1.55):
    for y in (-1.55,1.55):
        cyl(x,y,.5,.26,4.45,white)
        rod((x,y,.6),(-x,y,4.7),.12,steel)
cyl(0,0,3.7,1,1.6,blue,3.1)
tank(0,0,5.3,3.1,2.15,blue,white)
for x in (-2,2):
    cyl(x,-3,.5,1.27,.85,alloy)
    cyl(x,-3,1.35,1.1,.05,cyan)

def engine(x,y,z):
    box(x,y,z+1,3.3,5.5,2,gold)
    for j in range(6):
        box(x+1.65,y-2+j*.8,z+1,.18,.38,1.65,ink)
    rod((x,y-2.7,z+1),(x,y-3,z+1),.92,steel)
    rod((x,y-3,z+1),(x,y-3.1,z+1),.6,ink)
    for j in (-1,1):
        cyl(x+j*.92,y+1.7,z+2,.28,1.35,steel)

start('Small Diesel Generator')
engine(-1.7,0,.51)
tank(2.05,1,.5,1.35,2.6,red,white)
box(2,-2.6,1.55,2.6,1.6,2.1,alloy)
box(2,-3.45,1.9,1.84,.12,.65,glass)


start('Cargo Crane')
cyl(-1,0,.5,2.7,.8,ink)
cyl(-1,0,1.3,1.95,.65,gold)
for x in (-2.2,.2):
    for y in (-1,1):
        rod((x,y,1.9),(x,y,7.3),.25,gold)
        rod((x,y,2),(x,-y,5),.14,orange)
        rod((x,y,5),(-2-x,y,7.3),.14,orange)
box(-1,0,7.4,3.8,3,.6,gold)
box(0,-1,6.6,2,1.8,1.5,glass)
box(-1,0,8.35,1,1,1.7,gold)
box(0,0,7.85,9.5,1.2,.62,gold)
for x in (-4,4):
    rod((-1,0,9.2),(x,0,8.1),.09,ink)
box(-3.7,0,7.2,1.6,2,1.6,steel)
first = len(bm.verts)
rod((3.45,0,7.7),(3.45,0,3.1),.09,ink)
box(3.45,0,2.25,1.9,3.8,1.7,red)

lift_from(first, 2.2)

start('Advanced Mining Drill')
cyl(0,0,.5,3.4,.51,ink)
for x in (-2.8,2.8):
    for y in (-2.8,2.8):
        rod((x,y,.6),(x*.4,y*.4,7.8),.32,gold)
        rod((x,y,.6),(-x*.7,y*.7,4.2),.16,orange)
box(0,0,8,3.6,3.6,.72,gold)
cyl(0,0,1,.76,6.8,alloy)
first = len(bm.verts)
for i in range(6):
    cyl(0,0,1+i*.7,1.5,.57,steel,.8)
tank(0,0,5.25,1.42,2,blue,white)
lift_from(first, -.86)

def furnace(x,y,h,trim):
    cyl(x,y,.5,1.25,1.42,steel,2)
    cyl(x,y,1.92,2,h-3,steel)
    cyl(x,y,h-1.08,2,1.4,alloy,1.1)
    for z in (2, h-1.2):
        cyl(x,y,z,2.07,.38,trim)
    box(x,y-1.93,2.85,1.52,.26,.9,fire)
    cyl(x,y,h+.32,1,.42,ink)

start('Advanced Smelter')
furnace(-1,0,6.3,orange)
stack(2.6,2.6,8)
stack(3,.5,6)
rod((-1,0,6.7),(2.6,2.6,6.7),.45,steel)
box(0,-3,.96,6,1.2,.9,ink)
box(0,-3,1.43,5.8,.74,.1,fire)

start('Advanced Metal Refinery')
for x,y,h in ((-2,2,6.9),(1.6,2,5.3),(2,-1.7,3.5)):
    tank(x,y,.5,1.44,h,alloy,blue)
    cyl(x,y,.5,.5,h+1.4,steel)
    rod((x,y,h+1.9),(-3,-2,3.1),.2,gold)
hall(-2,-2,3.6,3,2.6,white,blue)

start('Composite Material Factory')
hall(0,1,7.7,5.5,3.65,white,mint)
for x in (-2.35,0,2.35):
    rod((x,-1.7,5.35),(x,3.55,5.35),.9,steel)
    rod((x,-1.8,5.35),(x,-1.68,5.35),.65,mint)
    cyl(x,-3,.51,.95,1.65,ink)
    cyl(x,-3,2.16,.83,.15,mint)

def tower(x,y,w,d,n,trim,base=.5):
    for i in range(n):
        z = base+i*1.65
        box(x,y,z+.74,w,d,1.48,glass)
        box(x,y,z+1.5,w+.52,d+.52,.3,white)
        for k in range(int(w/1.35)):
            box(x-w/2+.63+1.35*k,y-d/2,z+.8,.16,.22,1.42,alloy)
        for k in range(int(d/1.35)):
            box(x+w/2,y-d/2+.63+1.35*k,z+.8,.22,.16,1.42,white)
    box(x-w*.35,y-d/2,base+n*.825,.84,.48,n*1.65,trim)
    box(x,y,base+n*1.65+.35,w*.52,d*.5,.7,trim)

start('Residential Apartment')
tower(-.55,.6,6.2,5.2,4,orange)
box(0,-2.8,2.14,3,2,.22,gold)
for x in (-3.5,3.5):
    cyl(x,-3.4,.5,.79,1.6,green,.48,7)

start('Community Center')
hall(0,.4,7.9,6.4,2.64,white,wood)
cyl(0,.4,3.37,3.95,2.2,red,.64,8)
cyl(0,.4,5.57,.59,1.8,white)
box(.89,.4,7,1.76,.14,.95,blue)
for x in (-3,-1,1,3):
    cyl(x,-3.5,.5,.24,2.7,white)
box(0,-3.4,3.22,7.5,1.6,.34,red)

start('Industrial Fuel Generator')
for x in (-2,2):
    engine(x,-.7,.5)
    stack(x,3.15,7,white)
    rod((x,1,3.25),(x,3.15,3.25),.38,alloy)
box(0,2,4.36,8,1,.5,blue)

start('Automated Cargo Terminal')
for j in range(3):
    for i in range(1+j):
        cargo(-1.3,-2.5+j*2.35,.51+i*1.54,[blue,orange,mint][(i+j)%3])
gantry(0,7,cyan)
hall(2.9,2.95,2.1,2.3,5.45,white,blue)
box(2.9,2.95,5.66,2.34,2.55,1.1,glass)
box(2.9,2.95,6.32,2.58,2.71,.23,white)

start('Heavy Mining Excavator')
for y in (-2,2):
    box(-1,y,1.25,6.5,1.65,1.5,ink)
    for x in (-3.4,-1.8,-.2,1.4):
        rod((x,y-.85,1.22),(x,y-.94,1.22),.57,alloy)
cyl(-1,0,2,2.4,.7,steel)
box(-1.7,0,3.45,5.65,5,1.55,gold)
hall(-2,-1,3,2.6,2.15,glass,gold,4.23)
for y in (0,1):
    rod((-.5,y,4.2),(2.4,y,7.15),.53,gold,n=6)
    rod((2.4,y,7.15),(3.8,y,2.45),.4,orange,n=6)
    rod((-.5,y,3.45),(2.25,y,6.1),.17,steel)
first = len(bm.verts)
box(3.45,.5,1.8,2,3.6,1.65,steel,-.22)
for y in (-1,0,1,2):
    box(2.65,y,.91,1,.47,.47,gold)

lift_from(first, .95)

start('Alloy Foundry')
for x in (-2.15,2.15):
    furnace(x,1.6,5.55,red)
gantry(-2.2,7.1,orange)
cyl(.6,-2.2,1,1.54,2.62,ink,1.98)
cyl(.6,-2.2,3.62,1.77,.11,fire)

start('Industrial Tool Factory')
shed(-.3,1,7.8,5.4,3.6,alloy,orange)
stack(2.86,3.2,6.7)
for x in (-2.3,1.7):
    for i in range(10):
        a = i*math.pi/5
        box(x,-2.5+1.35*math.cos(a),2.15+1.35*math.sin(a),.8,.55,.44,steel,a)
    rod((x-.4,-2.5,2.15),(x+.4,-2.5,2.15),1.33,steel)
    rod((x+.4,-2.5,2.15),(x+.55,-2.5,2.15),.72,gold)
    rod((x+.55,-2.5,2.15),(x+.61,-2.5,2.15),.38,ink)

start('Battery Factory')
hall(0,1.45,8,5.55,3.2,white,green)
for x in (-2.55,0,2.55):
    for y,z in ((-2.95,.5),(1.45,4.03)):
        cyl(x,y,z,1.05,2.54,ink)
        cyl(x,y,z+1.85,1.09,.73,mint)
        cyl(x,y,z+2.58,.44,.28,alloy)

start('Advanced Residential Building')
tower(-1.87,1.42,4,5,5,mint)
tower(2,-.8,3.2,5.7,3,blue)
tree(-2.4,-2.8,1.75)

start('Medical Center')
tower(-.65,1,6.9,5,3,white)
hall(1,-2.42,5,3,2.25,white,red)
for w,d in ((1.24,4),(4,1.24)):
    box(-.65,1,6.57,w,d,.22,red)
for w,h in ((.63,2.2),(2.2,.63)):
    box(-2.5,-1.85,3.78,w,.3,h,red)

start('Deep Core Miner')
for z,r,h,col in ((.5,4,1,ink),(1.5,3.8,.37,orange),(1.87,3.5,1,steel),
                  (2.87,3,.4,fire),(3.27,2.8,1,ink),(4.27,2.5,2,steel),
                  (6.27,2.35,.35,cyan),(6.62,2,.8,ink)):
    cyl(0,0,z,r,h,col,n=8)
first = len(bm.verts)
cyl(0,0,6.6,1.15,2.17,orange,n=8)
lift_from(first, -.95)
for x in (-3.4,3.4):
    for y in (-3.4,3.4):
        rod((x,y,.5),(x*.4,y*.4,6.7),.49,alloy)
        cyl(x,y,.5,.84,1.45,gold)

start('Crystal Refinery')
cyl(0,0,.51,4,1.43,steel,n=8)
cyl(0,0,1.94,3.79,.32,cyan,n=8)
for x,y,h,col in ((0,1,5,violet),(-2,-1,2.7,cyan),(2,-1,3.5,violet),(0,-2.2,2,blue)):
    top=(x*1.34,y*1.34,2.26+h)
    rod((x,y,2.26),top,1.05,col,1.28,5)
    rod(top,(x*1.55,y*1.55,4+h),1.28,col,.01,5)
for x in (-3.7,3.7):
    tank(x,2,.5,.85,3.55,white,violet)

start('Advanced Assembly Plant')
hall(0,1.7,8,4.6,4.5,white,blue)
for x in (-2.8,2.8):
    cyl(x,-2,.51,1.2,1.6,steel)
    for a,b,col in (((x,-2,2),(x*1.28,-2,5.1),orange),
                    ((x*1.28,-2,5.1),(x*.28,-2,4.1),gold)):
        rod(a,b,.5,col,n=6)
        rod((b[0],-2.63,b[2]),(b[0],-1.37,b[2]),.57,ink)
    cyl(x*.28,-2,2.95,.21,1,cyan)
box(0,-2,1.44,2.6,3.7,1.84,glass)
box(0,-2,2.45,2,2,.25,cyan)
for x in (-2.5,0,2.5):
    box(x,1.7,5.8,2,3.5,.84,steel)
    box(x,1.7,6.24,1.4,2.8,.1,cyan)

start('Advanced Energy Storage Facility')
for x,y,h in ((0,0,8),(-2.46,2.46,5.5),(2.46,2.46,5.5),(-2.46,-2.46,4),(2.46,-2.46,4)):
    cyl(x,y,.5,1.56,h,ink,n=8)
    for i in range(3):
        cyl(x,y,1+h*.24*i,1.58,h*.17,cyan,n=8)
    cyl(x,y,h+.13,1.63,.43,white,n=8)
    cyl(x,y,h+.56,1,.28,blue,n=8)
    for side in (-1,1):
        box(x+side*1.42,y,.5+h/2,.32,.58,h,alloy)
finish()

# Render in isolation so adjacent buildings never cast shadows into a sprite.
for name in models:
    bpy.data.objects[name].hide_render = True
for name in models:
    obj = bpy.data.objects[name]
    obj.hide_render = False
    cam.location = obj.location + axis*35 + Vector((0,0,3.5/math.cos(math.pi/6)))
    scene.render.resolution_x = scene.render.resolution_y = sizes[name][0] * 96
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
cam.location = Vector((140,-140,14)) + axis*455
cam.data.ortho_scale = 506
cam.data.clip_end = 1000
scene.render.filepath = '//overview.png'
scene.render.resolution_x = scene.render.resolution_y = 2048
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        space = area.spaces.active
        space.region_3d.view_location = (140,-140,14)
        space.region_3d.view_distance = 420
        space.shading.color_type = 'MATERIAL'
        space.overlay.show_overlays = False
(root / 'build').mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'build' / 'Maritime.blend'),compress=True)
