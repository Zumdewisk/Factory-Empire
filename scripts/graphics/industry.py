# blender -b --factory-startup --python-exit-code 1 -P scripts/graphics/industry.py
# Run from the repository root. Coordinates are in tenths of a map tile.
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from blender_kit import *

# All eleven sites are square. Work in a normalized ten-unit plot.
def site(name, tiles=2, base=steel):
    sizes[name] = (tiles, tiles)
    start(name, base)

def pipe(points, color=gold, radius=.14):
    for a,b in zip(points,points[1:]):
        rod(a,b,radius,color)
    for x,y,z in points[1:-1]:
        cyl(x,y,z-radius,radius*1.25,2*radius,color)

def belt(y,z):
    for x in (-3,0,3):
        box(x,y,z/2,.27,1.3,z,ink)
    box(0,y,z,8,1.45,.32,ink)
    for i in range(-7,8):
        rod((i*.52,y-.65,z+.18),(i*.52,y+.65,z+.18),.16,alloy)
    for side in (-1,1):
        box(0,y+side*.72,z+.22,8,.13,.32,gold)

def masonry(x,y,rows,mat):
    for i in range(rows):
        for j in range(3):
            box(x+(j-1)*.84,y,.75+i*.52,.79,1.48,.48,mat if (i+j)%3 else wood)

def wheel(x,y,z,r):
    rod((x-.5,y,z),(x+.3,y,z),r,ink)
    rod((x+.3,y,z),(x+.44,y,z),r*.85,orange)
    rod((x+.44,y,z),(x+.5,y,z),r*.62,steel)
    for i in range(3):
        box(x+.52,y,z,.13,.18,r*1.55,gold,i*math.pi/3)
    rod((x+.5,y,z),(x+.74,y,z),r*.22,ink)

site('stone_quarry',base=bark)
# Successive benches retreat towards the back corner.
for i,col in enumerate((alloy,white,alloy,white)):
    length = 9-i*1.52
    for j in range(5):
        edge = -4.5+length*(j+.5)/5
        box(edge,4.5-length/2,.84+i*.91,length/5-.04,length,.9,col)
for i in range(12):
    x = -3.85 + (i*1.34)%4.66
    y = -3.85 + (i*2.15)%1.87
    cyl(x,y,1.3,.33+i%3*.07,.32+i%4*.11,alloy if i%2 else white,.21,5)
# Cable derrick on the upper bench
cyl(-2,2,4.04,1.27,.68,ink)
box(-2,2,5.48,2,1.8,1.35,gold)
box(-2,1.12,5.67,1.67,.1,.69,glass)
for y in (1.55,2.45):
    rod((-3,y,5),(-2,y,8),.13,steel)
    rod((-2,y,8),(3,y,7.3),.07,ink)
    rod((-1.4,y,5),(3,y,7.3),.22,gold)
box(3,2,7.3,.5,1.4,.48,gold)
first=vertex_count()
for y in (1.7,2.3):
    rod((3,y,3.62),(3,y,7.25),.055,ink)
box(3,2,3.18,1.7,1.35,.93,white)
lift_from(first,1.2)
masonry(2.6,-3.3,2,alloy)

site('water_pump',1)
shed(-1.85,1.6,4.6,4.3,3.5,bark,blue)
tank(2.6,2.25,.5,1.52,4.6,blue,alloy)
rod((-3,-2,2.1),(2.6,-2,2.1),1.25,blue)
for i in range(7):
    rod((-3+i*.55,-2,2.1),(-2.83+i*.55,-2,2.1),1.38,alloy)
wheel(2.65,-2,2.15,1.6)
pipe([(1,-2,2.5),(1,-2,4),(2.6,-2,4),(2.6,2,4)],gold,.28)

site('advanced_mineral_extractor')
cyl(0,0,.5,3,.65,ink)
cyl(0,0,1.15,2.36,.18,cyan)
cyl(0,0,1.34,1.86,.12,ink)
for side in (-1,1):
    for k in (-1,1):
        rod((3*side,3*k,.5),(side,k,9),.29,alloy)
    for i in range(4):
        a,b = 3-i*.5,2.5-i*.5
        rod((a*side,a*(-1)**i,1+2*i),(b*side,-b*(-1)**i,3+2*i),.15,blue)
    tank(3.55*side,.7,.5,.88,3,steel,orange)
box(0,0,9,3.5,3.5,.65,blue)
box(0,0,9.43,2.9,2.9,.26,cyan)
cyl(0,0,1,.41,8,alloy)
first=vertex_count()
cyl(0,0,2,1.18,3.6,blue)
for i in range(6):
    cyl(0,0,2+i*.6,1.26,.24,cyan if i%2 else ink)
lift_from(first,1.9)

site('stone_cutter')
shed(-1,2.5,6.1,3.1,3.2,alloy,steel)
belt(-2,1.1)
box(-2,-2,2.04,2.7,1.24,1.16,white)
for x in (-3.55,3.55):
    box(x,-.58,2.85,.54,.64,4.7,blue)
box(0,-.58,5.1,8.2,.78,.7,gold)
first=vertex_count()
box(.55,-1.3,4.62,1.7,2,.95,blue)
rod((.55,-2,3.2),(.55,-2.36,3.2),1.66,alloy,n=32)
for i in range(20):
    a=math.pi*i/10
    rod((.55+1.65*math.cos(a),-2,3.2+1.65*math.sin(a)),(.55+1.65*math.cos(a),-2.37,3.2+1.65*math.sin(a)),.135,white,n=5)
rod((.55,-2.36,3.2),(.55,-2.62,3.2),.43,ink)
lift_from(first,.75)

site('glass_factory')
stack(-3.5,3.4,8.5)
tank(3,2.6,.5,1.32,4.4,alloy,blue)
cyl(-.85,.85,.5,2.45,3.4,bark)
cyl(-.85,.85,3.9,2.52,1.56,orange,1)
cyl(-.85,.85,5.46,1,.6,steel)
box(-.85,-1.55,1.95,2.76,.4,2.26,ink)
box(-.85,-1.78,1.86,2.28,.1,1.64,fire)
belt(-3.27,1.04)
for i in range(3):
    box(2.4,-3.86+i*.48,2.65,2.57,.14,2.58,glass if i%2 else mint,.14)
    box(2.4,-4.04+i*.48,3.94,2.64,.2,.14,cyan)

site('brickworks',base=bark)
for x,h in ((-3.4,8.3),(-1.5,7.2)):
    stack(x,3.45,h,white)
shed(.4,1.05,7.46,4.55,3.54,bark,red)
for x in (-1.75,1.8):
    box(x,-1.32,1.85,2.72,.35,2.63,ink)
    box(x,-1.55,1.61,2.04,.22,1.94,fire)
    for i in range(9):
        a=math.pi*i/8
        rod((x+1.33*math.cos(a),-1.72,2.04+1.33*math.sin(a)),(x+1.33*math.cos(a),-1.24,2.04+1.33*math.sin(a)),.33,orange,n=5)
    masonry(x,-3.4,3,red)

site('textile_mill')
stack(-3.65,3.65,7.35)
hall(0,.35,7.8,5.05,3.66,bark,alloy)
for y in (-1.35,.34,2.03):
    box(0,y,5,8.34,2.12,.24,blue,.56)
    box(0,y+.82,4.97,8.1,.18,1.12,glass)
    for x in range(-3,4):
        box(x,y,5.15,.1,2.12,.08,alloy,.56)
for x,col in enumerate((white,red,white,mint,white)):
    a=-3.4+x*1.68
    cyl(a,-3.42,.5,.73,2.05,col)
    for z in (.5,2.55): cyl(a,-3.42,z,.8,.18,wood)
    cyl(a,-3.42,2.7,.24,.25,ink)

site('industrial_crusher')
belt(-3.1,1.12)
for x in (-2.28,2.28):
    for y in (-1.6,2.4):
        box(x,y,2.1,.65,.65,3.2,steel)
    wheel(x,.4,2.65,1.75)
box(0,.4,3.6,5.5,4.6,1,orange)
for y in (-.68,1.48):
    rod((-2.25,y,4.25),(2.25,y,4.25),.87,ink)
    for i in range(-4,5):
        rod((i*.48,y,4.25),(i*.48+.23,y,4.25),1,alloy,n=7)
for side in (-1,1):
    box(0,.4+side*2.85,5.32,7.2,.36,2.85,gold,-side*.41)
    box(0,.4+side*3.4,6.65,7.6,.41,.42,ink)
    rod((side*2.55,.4,4),(side*3.55,.4,6.65),.23,orange)
    for j in range(6):
        box(side*(2.64+.16*j),.4,4.24+j*.44,.4,4.9+j*.35,.49,orange)
for i in range(6):
    cyl(-3+i*1.12,-3.14,1.53,.48,.54,alloy,.29,5)

# Service ladders fixed to the front of a vessel.
def ladder(x,y,h):
    for side in (-1,1):
        cyl(x+side*.36,y,.5,.058,h,ink)
    for i in range(int(h/.43)):
        box(x,y,.76+i*.43,.78,.1,.09,gold)

site('chemical_plant')
shed(-2,2.35,4.55,3.38,3.3,white,green)
for x,y,h in ((-2.66,-1.92,4.6),(.6,-1.92,4.6),(2.86,2.3,6.92)):
    tank(x,y,.5,1.44,h,white,green)
    cyl(x,y,h+.83,.74,.34,mint)
    cyl(x,y,1.99,1.47,.72,green)
    pipe([(x,y,h+1.1),(x,y,h+1.9),(x,0,h+1.9),(x,0,3.7)],steel,.18)
pipe([(-2.66,0,3.7),(2.86,0,3.7)],steel,.18)
tank(3.43,-2,.5,.89,2.44,green,alloy)

ladder(.6,-3.42,5.2)

site('chemical_refinery',3)
for i,(x,y,h) in enumerate(((-3,2.3,7.2),(-.25,2.4,8.75),(2.64,2.5,6.14))):
    tank(x,y,.5,1,h,alloy,ink)
    for j in range(1,int(h),2):
        cyl(x,y,j,1.26,.19,steel)
        cyl(x,y,j+.55,1.29,.1,gold)
        for k in range(8):
            a=k*math.pi/4
            cyl(x+1.23*math.cos(a),y+1.23*math.sin(a),j,.055,.6,ink)
    pipe([(x,y,h+1),(x,y,h+1.66),(x,-.15,h+1.66),(x,-.15,1.6)],orange,.17)
    tank(x,-2.61,.5,1.21,2.36,white,orange)
    pipe([(x,-.15,1.6),(x,-1.05,1.6),(x,-1.05,3.92),(x,-2.61,3.92),(x,-2.61,3.32)],steel)
for z in (2,2.6):
    pipe([(-3.6,.55,z),(3.8,.55,z),(3.8,-3,z)],gold)

ladder(2.64,1.16,6.6)

site('crystal_processor',3,ink)
for z,r,h,col in ((.5,3.5,.65,steel),(1.15,3,.24,cyan),(1.39,3.22,.47,alloy),(1.86,2.6,.24,violet)):
    cyl(0,0,z,r,h,col,n=12)
for x,y in ((-3,0),(0,3),(3,0),(0,-3)):
    cyl(x,y,.55,.73,3.7,steel,n=6)
    cyl(x,y,3.94,.76,.35,cyan,n=6)
    rod((x,y,4.3),(x*.73,y*.73,5.4),.52,alloy,.29,n=6)
    rod((x*.73,y*.73,5.4),(x*.63,y*.63,5.67),.36,violet,.2,n=6)
    pipe([(x,y,1),(x*1.38,y*1.38,1),(x*1.38,y*1.38,.55)],blue,.21)
first=vertex_count()
cyl(0,0,2.35,.04,1.94,violet,1.52,6)
cyl(0,0,4.29,1.52,1.8,violet,1.24,6)
cyl(0,0,6.09,1.24,1.95,cyan,.01,6)
lift_from(first,.86)

render('Industry',span=18,offset=5,density=144)
