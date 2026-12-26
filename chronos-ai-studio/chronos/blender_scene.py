"""Run inside Blender only. Original 3D geometry, procedural color and looping motion."""
import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector

args=sys.argv[sys.argv.index("--")+1:]
out=Path(args[0]);preset=args[1];frames=int(args[2]);width=int(args[3]);height=int(args[4])
out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action="SELECT");bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene
scene.render.engine="BLENDER_WORKBENCH"
scene.render.resolution_x=width;scene.render.resolution_y=height;scene.render.resolution_percentage=100
scene.render.fps=12
scene.frame_start=1;scene.frame_end=frames
scene.render.image_settings.file_format="PNG"
scene.render.filepath=str(out/"frame")
scene.render.film_transparent=False
shading=scene.display.shading
shading.light="STUDIO";shading.color_type="MATERIAL";shading.show_shadows=True
shading.show_cavity=True;shading.cavity_type="BOTH";shading.curvature_ridge_factor=1.45
shading.curvature_valley_factor=1.2
shading.background_type="WORLD";scene.world.color=(0.022,0.035,0.055)
shading.show_specular_highlight=True
def mat(name,color):
    m=bpy.data.materials.new(name);m.diffuse_color=(*color,1.0);return m
cyan=mat("Glacial turquoise",(0.07,.8,.73)); blue=mat("Deep ocean",(.05,.26,.66))
gold=mat("Amber",(.95,.55,.12)); gray=mat("Graphite",(.10,.16,.24)); white=mat("Glacier",(.63,.87,.94))
def setmat(o,m):o.data.materials.append(m);return o
def smooth(o):
    for poly in o.data.polygons:poly.use_smooth=True
    return o
def cube(pos,scale,m,bevel=.12):
    bpy.ops.mesh.primitive_cube_add(size=1,location=pos);o=bpy.context.object;o.scale=scale;setmat(o,m)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    mod=o.modifiers.new("Soft edge","BEVEL");mod.width=bevel;mod.segments=3
    mod=o.modifiers.new("Normals","WEIGHTED_NORMAL")
    return o
def sphere(pos,r,m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,radius=r,location=pos)
    return smooth(setmat(bpy.context.object,m))
def torus(pos,major,minor,m,rotation=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_segments=48,minor_segments=12,location=pos,major_radius=major,minor_radius=minor,rotation=rotation)
    return smooth(setmat(bpy.context.object,m))
def link(a,b,m):
    a=Vector(a);b=Vector(b);delta=b-a
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.025,depth=delta.length,location=(a+b)/2)
    o=bpy.context.object;o.rotation_euler=delta.to_track_quat("Z","Y").to_euler();return setmat(o,m)

# Static platform and animated model root.
cube((0,0,-.15),(6.4,6.4,.16),gray,.06)
bpy.ops.object.empty_add(type="PLAIN_AXES",location=(0,0,0));root=bpy.context.object
parts=[]
if preset=="orbit":
    parts.append(sphere((0,0,1.2),.86,blue))
    for axis in [(0.3,0.5,0),(1.11,0,.5),(0.2,1.2,0.7)]:
        parts.append(torus((0,0,1.2),1.42,.055,cyan,axis))
    for a,z in [(0,1.8),(2.2,.8),(4.5,1.4)]:parts.append(sphere((1.42*math.cos(a),1.42*math.sin(a),z),.17,gold))
elif preset=="network":
    center=(0,0,1.05);parts.append(sphere(center,.35,cyan))
    for i in range(7):
        a=2*math.pi*i/7;point=(1.5*math.cos(a),1.5*math.sin(a),.5+.33*(i%3))
        parts.extend([sphere(point,.23,blue if i%2 else gold),link(center,point,white)])
    parts.append(torus((0,0,.14),1.75,.038,cyan))
else:
    for i,h in enumerate([.45,.85,1.1,1.55,2.0]):
        x=(i-2)*.64
        parts.append(cube((x,0,h/2),(.43,1.1,h),cyan if i==4 else blue,.07))
        parts.append(sphere((x,0,h+.15),.10,gold if i==4 else white))
    parts.append(torus((0,0,.09),1.95,.045,cyan))
for o in parts:o.parent=root
root.rotation_euler.z=-.45;root.keyframe_insert(data_path="rotation_euler",frame=1)
root.rotation_euler.z=.45;root.keyframe_insert(data_path="rotation_euler",frame=frames//2+1)
root.rotation_euler.z=-.45;root.keyframe_insert(data_path="rotation_euler",frame=frames+1)
bpy.ops.object.camera_add(location=(5.6,-7.8,4.6));cam=bpy.context.object
cam.rotation_euler=(Vector((0,0,.9))-cam.location).to_track_quat("-Z","Y").to_euler()
cam.data.type="ORTHO";cam.data.ortho_scale=5.3;scene.camera=cam
bpy.ops.render.render(animation=True)
