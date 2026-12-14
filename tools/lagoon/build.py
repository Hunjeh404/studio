"""blender -b -t 4 -P tools/lagoon/build.py. Studio axis convention: X forward, Y up, Z lateral."""
import bpy,math,random,json,gzip,struct,os
from pathlib import Path
from math import pi, sin,cos
from mathutils import Vector
root=Path(__file__).resolve().parent
dest=root.parents[1]/'public'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.world=bpy.data.worlds.new("Abyss")
scene.world.color=(.045,.13,.17)
random.seed(77)
meshes={};mat={}
def material(c):
 if c not in mat:
  m=bpy.data.materials.new(c)
  m.diffuse_color=tuple((int(c[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1,)
  # Cycles cel lighting, with hard bands and a narrow navy silhouette.
  m.use_nodes=True
  nodes=m.node_tree.nodes;link=m.node_tree.links.new
  nodes.clear()
  geom=nodes.new('ShaderNodeNewGeometry')
  light=nodes.new('ShaderNodeVectorMath');light.operation='DOT_PRODUCT'
  light.inputs[1].default_value=Vector((2,-4,6)).normalized()
  link(geom.outputs['Normal'],light.inputs[0])
  remap=nodes.new('ShaderNodeMapRange')
  remap.inputs['From Min'].default_value=-1
  link(light.outputs['Value'],remap.inputs['Value'])
  bands=nodes.new('ShaderNodeValToRGB')
  ramp=bands.color_ramp;ramp.interpolation='CONSTANT'
  ramp.elements.remove(ramp.elements[1])
  for position,tint in [(0,(.31,.42,.52)),(.5,(.69,.76,.85)),(.75,(1.10,1.07,.99))]:
   el=ramp.elements.new(position) if position else ramp.elements[0]
   el.color=tuple(m.diffuse_color[i]*tint[i] for i in range(3))+(1,)
  link(remap.outputs['Result'],bands.inputs['Fac'])
  view=nodes.new('ShaderNodeVectorMath');view.operation='DOT_PRODUCT'
  link(geom.outputs['Normal'],view.inputs[0]);link(geom.outputs['Incoming'],view.inputs[1])
  ink=nodes.new('ShaderNodeMath');ink.operation='LESS_THAN';ink.inputs[1].default_value=.225
  link(view.outputs['Value'],ink.inputs[0])
  mix=nodes.new('ShaderNodeMixRGB');mix.inputs[2].default_value=(.009,.021,.041,1)
  link(ink.outputs[0],mix.inputs[0]);link(bands.outputs[0],mix.inputs[1])
  emit=nodes.new('ShaderNodeEmission');link(mix.outputs[0],emit.inputs[0])
  link(emit.outputs[0],nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])
  mat[c]=m
 return mat[c]
def reset():
 global V,F,C
 V=[];F=[];C=[]
def face(f,c):F.append(f);C.append(c)
def patch(p,c):
 i=len(V);V.extend(p);face(tuple(range(i,len(V))),c)
def loft(rings,n,color):
 start=len(V)
 for x,y,z,h,w in rings:
  for j in range(n):
   a=2*pi*j/n
   V.append((x,y+h*cos(a),z+w*sin(a)))
 for i in range(1,len(rings)):
  for j in range(n):
   a=start+n*(i-1)+j;b=start+n*(i-1)+(j+1)%n
   face((a,b,b+n,a+n),color(i,j) if callable(color) else color)
 face(tuple(range(start+n-1,start-1,-1)),color(1,0) if callable(color) else color)
 face(tuple(range(len(V)-n,len(V))),color(len(rings)-1,0) if callable(color) else color)
def egg(x,y,z,a,b,d,c,n=8):
 loft([(x+a*t,y,z,b*math.sqrt(1-t*t),d*math.sqrt(1-t*t)) for t in (-.995,-.64,0,.64,.995)],n,c)
def fin(poly,c,b,th=.009):
 mid=tuple(sum(p[k] for p in poly)/len(poly) for k in range(3))
 for s in (-1,1):
  peak=(mid[0],mid[1],mid[2]+th*s)
  for i,p in enumerate(poly):
   patch([p,poly[(i+1)%len(poly)],peak][::s],c if i%3 else b)
def commit(name):
 mesh=bpy.data.meshes.new(name)
 mesh.from_pydata([(x,-z,y) for x,y,z in V],[],F);mesh.update()
 palette=list(dict.fromkeys(C))
 for col in palette:mesh.materials.append(material(col))
 for f,c in zip(mesh.polygons,C):
  f.material_index=palette.index(c);f.use_smooth=True
 obj=bpy.data.objects.new(name,mesh);scene.collection.objects.link(obj)
 mesh.calc_loop_triangles()
 meshes[name]=[[[round(v.co.x*2000),round(v.co.z*2000),round(-v.co.y*2000)] for v in mesh.vertices],
   [list(t.vertices)+[t.material_index] for t in mesh.loop_triangles],palette]
 return obj
rows=[s.split('|') for s in (root/'species.txt').read_text().splitlines()]
objects=[]
for k,(name,latin,length,period,shape,palette,pattern) in enumerate(rows):
 reset()
 a,b,c=palette.split()
 h,w={'fast':(.119,.087),'tuna':(.159,.108),'slim':(.084,.059),'beak':(.051,.043),'wing':(.089,.068),'goby':(.109,.101),'rock':(.179,.12),'deep':(.219,.098),'mahi':(.143,.084),'file':(.224,.077),'lion':(.192,.123),'flat':(.052,.229),'ray':(.048,.236),'cod':(.135,.093),'eel':(.062,.052),'ribbon':(.052,.019)}[shape]
 long=shape in ('eel','ribbon')
 flat=shape in ('ray','flat')
 end=.36 if shape=='beak' else .50
 start=-.50 if long or shape=='ray' else -.309
 def profile(t):
  if shape=='ray':return .06 if t<.47 else max(.01,1-abs(t-.756)*3.7)
  if long:return .06+min(t*1.36,1)*(1 if t<.94 else .62)
  if shape=='goby':return .17+min(t*.98,.87)*min(1,(1.01-t)*8)
  if shape=='mahi':return .12+min(t*1.4,1)*min(1,(1.01-t)*10)
  return max(.045,.168*(1-t)+sin(pi*t**1.33)**.78)
 n=12
 rings=[]
 for i in range(17):
  t=i/16;p=profile(t)
  rings.append((start+(end-start)*t,0,0,h*p,w*p))
 def tint(i,j):
  j=min(j,11-j)
  if pattern=='bars' and i in (2,5,8,11,14) and j<5:return c
  if pattern=='mottle' and random.random()<.26:return c
  if pattern=='waves' and j<=2 and (i+j)%3==1:return c
  if pattern=='stripes' and j in (2,4) and i<13:return c
  if pattern=='line' and j==2:return c
  if pattern=='shine' and j==3:return 'f3ffff'
  return a if j<3 else b
 loft(rings,n,tint)
 tail=c if pattern=='line' or shape in ('beak','tuna') else a
 if not long and shape!='ray':
  size=h*.73+.042
  if shape in ('tuna','fast','mahi'):size=.195
  fork=-.353 if shape in ('tuna','fast','mahi','slim','beak') else -.474
  fin([(-.285,.012,0),(-.487,size,0),(-.49,size*.59,0),(fork,0,0),(-.49,-size*.59,0),(-.487,-size,0),(-.285,-.012,0)],tail,b)
 if not flat:
  for side in (-1,1):
   if long and side==-1:continue
   verts=[]
   for i in range(2,14):
    x,_,_,r,_=rings[i]
    extra=.035 if long else (.05 if side<0 else .083)
    if shape=='mahi' and side>0:extra=.086
    if shape in ('fast','tuna','cod') and i in (3,4,8): extra=.003
    if shape in ('lion','rock') and side>0:extra=(.19 if shape=='lion' else .095) if i%2 else .022
    if shape=='tuna' and i==6:extra=.185
    verts.append(((x,side*r*.85,0),(x-extra*.68,side*(r+extra*.8),0)))
   for i in range(len(verts)-1):
    patch([*verts[i],*verts[i+1][::-1]],a if i%3 else tail)
  for sign in (-1,1):
   reach=.36 if shape in ('lion','wing') else w*1.45
   fin([(.194,0,w*.96*sign),(.085,-.036,w*sign),(-.208 if reach>.3 else -.033,-h*.71,reach*sign),(.113,-.005,reach*sign)],tail,b)
   if shape=='lion':
    for j in range(5):fin([(.16,0,w*sign),(.14-j*.066,-.2+j*.045,.41*sign),(.18,-.04,w*sign)],a,c)
 if shape=='file':fin([(.23,.15,0),(.19,.34,0),(.16,.17,0)],c,a)
 if shape=='beak':loft([(.33,-.01,0,.018,.012),(.5,-.003,0,.006,.005)],6,c)
 if shape=='flat':
  for sign in (-1,1):
   for j in range(2,14):
    x,_,_,_,r=rings[j];xx,_,_,_,rr=rings[j+1]
    patch([(x,0,r*sign*.88),(xx,0,rr*sign*.88),(xx-.02,0,(rr+.04)*sign),(x-.02,0,(r+.04)*sign)],a if j%2 else c)
 if pattern in ('dots','spots','spot'):
  for i in ([4] if pattern=='spot' else range(3 if not flat else 10,13)):
   x,_,_,r,rw=rings[i]
   for sign in (-1,1):
    y=.21 if pattern!='spots' else .22+random.random()*.57
    z=math.sqrt(1-y*y)*.975
    sz=.027 if pattern=='spot' else .012
    egg(x,r*(z if flat else y),sign*rw*(y if flat else z),sz,sz,sz,c,5)
 for sign in (-1,1):
  i=14 if not flat else 13
  x,_,_,r,rw=rings[i]
  size=min(.034,h*.29)
  y=r*(.905 if flat else .265); z=rw*(.26 if flat else .925)*sign
  for offset,m,col in [(0,1.16,'fff3bd'),(.29,.91,'172439'),(.84,.29,'ffffff')]:
   egg(x+size*(.22 if offset>.8 else 0),y+size*(offset if flat else (.34 if offset>.8 else 0)),z+sign*size*(0 if flat else offset),size*m,size*m,size*m,col)
  if not flat:
   patch([(end,-h*.09,0),(end-.047,-h*.24,sign*rw*.79),(end-.048,-h*.16,sign*rw*.79)],'5f3743')
 obj=commit(str(k));obj.location=((k%5-2)*1.29,0,(3.5-k//5)*.65)
 if flat:obj.rotation_euler.x=1.1
 objects.append(obj)
# Reel, fishing pole (local +x), painted float and landing-ring rim.
reset()
loft([(x,0,0,r,r) for x,r in [(-.19,.027),(-.17,.031),(.1,.03),(.15,.022),(.6,.018),(1.16,.009),(1.19,.009)]],12,lambda i,j:['','d6ae71','804535','e9ac42','173e51','226678','e64b32'][i])
for x in (.18,.61,1.14):
 loft([(x,0,0,.023,.023),(x+.02,0,0,.023,.023)],10,'ffda87')
egg(.074,-.066,0,.075,.074,.045,'173847')
for side in [-1,1]:egg(.074,-.066,side*.042,.053,.053,.017,'edac45')
commit('rod').hide_render=True
reset()
loft([(x,0,0,r,r) for x,r in [(-.14,.006),(-.02,.055),(.04,.055),(.09,.022),(.18,.01),(.21,.017)]],12,lambda i,j:['','213d48','fff9dd','f44731','fff7db','f42918'][i])
commit('float').hide_render=True
(dest/'reef.bin').write_bytes(gzip.compress(json.dumps(meshes,separators=(',',':')).encode(),mtime=0))
# Render a transparent contact sheet. Each thumbnail is also used by the in-game journal.
bpy.ops.object.camera_add(location=(0,-11,0),rotation=(pi/2,0,0))
scene.camera=bpy.context.object;scene.camera.data.type='ORTHO';scene.camera.data.ortho_scale=6.45
scene.render.engine='CYCLES';scene.cycles.samples=10;scene.cycles.use_denoising=False
scene.render.resolution_x=1350;scene.render.resolution_y=1088
scene.render.film_transparent=True;scene.render.image_settings.file_format='WEBP';scene.render.image_settings.quality=96
scene.render.filepath=str(dest/'reef.webp')
scene.view_settings.view_transform='Standard'
bpy.ops.render.render(write_still=True)
