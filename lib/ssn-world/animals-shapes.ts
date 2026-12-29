import * as THREE from 'three'
import type { Kind } from './animals-ground'
import { shared } from './materials'
import { ball, GLSL_TURNS, join, lay, stack, tag, tube, type Triple } from './people-mesh'

// Bones, the same for every kind: body, neck and head, the four legs, the tail. A bird has only the back pair.
const BODY = 0
const HEAD = 1
const FORE = 2
const HIND = 4
const TAIL = 6

type Shade = Triple | ((x: number, y: number, z: number) => Triple)
type Add = (geometry: THREE.BufferGeometry, bone: number, shade?: Shade, joint?: Triple) => void

/**
 * What the shader needs to know about a kind, in the animal's own metres: how high and how far back the hind
 * hips are, how far the body drops when it lies down, and how far ahead of the hips the shoulders are.
 */
export type Frame = [haunchY: number, haunchZ: number, lieDrop: number, span: number]
export type Shape = { geometry: THREE.BufferGeometry; frame: Frame; coats: string[] }

function build(make: (add: Add) => void) {
  const parts: THREE.BufferGeometry[] = []
  make((source, bone, shade = [1, 1, 1], joint = [0, 0, 0]) => {
    const spots = source.getAttribute('position')
    const geometry = tag(source, bone, 0, 0, typeof shade === 'function' ? i => shade(spots.getX(i), spots.getY(i), spots.getZ(i)) : shade)
    const joints = new Float32Array(spots.count * 3)
    for (let i = 0; i < spots.count; i++) joints.set(joint, i * 3)
    geometry.setAttribute('aJoint', new THREE.BufferAttribute(joints, 3))
    parts.push(geometry)
  })
  return join(parts)
}

/** Four legs, each a tapering post with a paw, swinging from `top` and folding at `knee`. */
function legs(add: Add, sides: number, across: number, front: number | null, back: number, top: number, knee: number, thick: number, foot: Shade = [1, 1, 1]) {
  for (const side of [1, -1]) {
    for (const [z, bone] of [[front, FORE], [back, HIND]] as const) {
      if (z === null) continue
      const post = stack([[top + thick * 0.5, thick * 1.25, thick * 1.6], [knee, thick * 0.8, thick * 0.9], [thick * 0.9, thick * 0.62, thick * 0.7], [0, thick * 0.8, thick * 1.25, 0, thick * 0.35]], sides, side * across, z)
      add(post, bone + (side > 0 ? 0 : 1), typeof foot === 'function' ? foot : (_x, y) => (y < thick ? foot : [1, 1, 1]), [top, z, knee])
    }
  }
}

const DARK: Triple = [0.1, 0.09, 0.09]

function dog(fine: boolean): Shape {
  const sides = fine ? 8 : 6
  const muzzle: Triple = [0.62, 0.58, 0.55]
  const geometry = build(add => {
    add(lay([[-0.3, 0.02, 0.02, 0.47], [-0.26, 0.085, 0.095, 0.46], [-0.05, 0.092, 0.102, 0.45], [0.18, 0.105, 0.12, 0.46], [0.3, 0.08, 0.09, 0.49], [0.34, 0.03, 0.03, 0.5]], sides), BODY)
    const neck: Triple = [0.5, 0.27, 0]
    add(lay([[0.26, 0.06, 0.07, 0.52], [0.36, 0.055, 0.065, 0.6], [0.42, 0.05, 0.055, 0.66]], sides - 1), HEAD, [1, 1, 1], neck)
    add(ball([0.066, 0.062, 0.076], [0, 0.69, 0.47], 9, 6), HEAD, [1, 1, 1], neck)
    add(lay([[0.5, 0.042, 0.036, 0.676], [0.6, 0.028, 0.025, 0.666], [0.618, 0.012, 0.012, 0.666]], 6), HEAD, muzzle, neck)
    add(ball([0.015, 0.013, 0.013], [0, 0.676, 0.618], 5, 4), HEAD, DARK, neck)
    for (const side of [-1, 1]) {
      add(ball([0.027, 0.036, 0.014], [side * 0.05, 0.735, 0.44], 6, 4), HEAD, muzzle, neck)
      add(ball([0.009, 0.01, 0.006], [side * 0.03, 0.708, 0.532], 5, 3), HEAD, DARK, neck)
    }
    legs(add, 6, 0.068, 0.22, -0.2, 0.42, 0.25, 0.032)
    add(tube([[0, 0.48, -0.28], [0, 0.56, -0.39], [0, 0.67, -0.44], [0, 0.76, -0.41]], [0.024, 0.022, 0.018, 0.01], 6), TAIL, [1, 1, 1], [0.48, -0.28, 0])
  })
  return { geometry, frame: [0.42, -0.2, 0.34, 0.42], coats: ['#b78a58', '#c9a273', '#8b6a48', '#d8cbb2', '#3a332e', '#a67b4f', '#cdb48a'] }
}

function cat(fine: boolean): Shape {
  const sides = fine ? 8 : 6
  const geometry = build(add => {
    // A darker saddle and a pale belly, so even a plain cat is not one flat colour.
    const fur: Shade = (_x, y) => (y > 0.235 ? [0.78, 0.76, 0.74] : y < 0.17 ? [1.25, 1.25, 1.22] : [1, 1, 1])
    add(lay([[-0.2, 0.012, 0.012, 0.215], [-0.17, 0.052, 0.06, 0.2], [0, 0.058, 0.068, 0.19], [0.13, 0.055, 0.064, 0.205], [0.19, 0.035, 0.04, 0.23]], sides), BODY, fur)
    const neck: Triple = [0.24, 0.15, 0]
    add(ball([0.048, 0.044, 0.05], [0, 0.275, 0.215], 8, 6), HEAD, [1, 1, 1], neck)
    add(ball([0.024, 0.019, 0.02], [0, 0.262, 0.258], 6, 4), HEAD, [1.3, 1.28, 1.25], neck)
    add(ball([0.006, 0.005, 0.005], [0, 0.268, 0.278], 4, 3), HEAD, [0.75, 0.4, 0.4], neck)
    for (const side of [-1, 1]) {
      add(new THREE.ConeGeometry(0.019, 0.04, 4).translate(side * 0.03, 0.326, 0.2), HEAD, [0.85, 0.82, 0.8], neck)
      add(ball([0.008, 0.009, 0.005], [side * 0.021, 0.286, 0.257], 5, 3), HEAD, [0.25, 0.4, 0.12], neck)
    }
    legs(add, 5, 0.036, 0.13, -0.14, 0.17, 0.085, 0.016, [1.3, 1.3, 1.28])
    add(tube([[0, 0.21, -0.19], [0, 0.2, -0.3], [0, 0.26, -0.38], [0, 0.34, -0.4]], [0.014, 0.013, 0.012, 0.008], 5), TAIL, [0.85, 0.83, 0.8], [0.21, -0.19, 0])
  })
  return { geometry, frame: [0.2, -0.14, 0.15, 0.27], coats: ['#c98a4b', '#2b2826', '#8d8a86', '#d9d2c5', '#6b5a48', '#b9a48a'] }
}

function cow(fine: boolean): Shape {
  const sides = fine ? 9 : 6
  const geometry = build(add => {
    add(lay([[-0.78, 0.05, 0.06, 1.1], [-0.7, 0.24, 0.3, 1.02], [-0.3, 0.3, 0.36, 0.98], [0.25, 0.29, 0.37, 0.98], [0.55, 0.25, 0.33, 1.02], [0.72, 0.14, 0.2, 1.08]], sides), BODY, (_x, y) => (y < 0.8 ? [0.9, 0.88, 0.86] : [1, 1, 1]))
    add(ball([0.12, 0.13, 0.2], [0, 1.34, 0.42], 7, 5), BODY, [0.92, 0.9, 0.88])
    const neck: Triple = [1.1, 0.62, 0]
    add(lay([[0.6, 0.13, 0.2, 1.1], [0.85, 0.1, 0.15, 1.18], [1.0, 0.09, 0.12, 1.2]], sides - 2), HEAD, [1, 1, 1], neck)
    add(lay([[0.95, 0.105, 0.12, 1.22], [1.1, 0.098, 0.118, 1.17], [1.24, 0.085, 0.1, 1.11], [1.31, 0.065, 0.075, 1.09]], 7, 0, true), HEAD, (_x, _y, z) => (z > 1.22 ? [0.5, 0.42, 0.4] : [1, 1, 1]), neck)
    for (const side of [-1, 1]) {
      add(tube([[side * 0.07, 1.3, 0.98], [side * 0.15, 1.38, 0.96], [side * 0.17, 1.5, 0.98]], [0.022, 0.017, 0.006], 5), HEAD, [0.78, 0.74, 0.62], neck)
      add(ball([0.07, 0.03, 0.035], [side * 0.15, 1.25, 0.95], 6, 4), HEAD, [0.85, 0.8, 0.78], neck)
      add(ball([0.016, 0.018, 0.012], [side * 0.092, 1.2, 1.08], 5, 3), HEAD, DARK, neck)
    }
    legs(add, 6, 0.17, 0.5, -0.55, 0.78, 0.4, 0.056, [0.25, 0.22, 0.2])
    const tail: Triple = [1.12, -0.78, 0]
    add(tube([[0, 1.12, -0.78], [0, 0.9, -0.87], [0, 0.55, -0.87]], [0.022, 0.016, 0.013], 5), TAIL, [1, 1, 1], tail)
    add(ball([0.03, 0.08, 0.03], [0, 0.48, -0.87], 5, 4), TAIL, [0.3, 0.27, 0.25], tail)
  })
  return { geometry, frame: [0.78, -0.55, 0.62, 1.05], coats: ['#e6e0d4', '#b9aea0', '#7a5238', '#d8cfbf', '#4a3a30', '#c9b9a0'] }
}

function macaque(fine: boolean): Shape {
  const sides = fine ? 8 : 6
  const geometry = build(add => {
    add(lay([[-0.2, 0.04, 0.045, 0.25], [-0.14, 0.075, 0.085, 0.26], [0.05, 0.07, 0.08, 0.26], [0.16, 0.085, 0.09, 0.27], [0.22, 0.05, 0.06, 0.29]], sides), BODY, (_x, y) => (y < 0.22 ? [1.3, 1.28, 1.2] : [1, 1, 1]))
    const neck: Triple = [0.31, 0.2, 0]
    // The bonnet: a darker cap of hair parted in the middle, over a bare pinkish face.
    add(ball([0.062, 0.06, 0.065], [0, 0.37, 0.27], 9, 6), HEAD, (_x, y) => (y > 0.395 ? [0.72, 0.68, 0.62] : [1, 1, 1]), neck)
    add(ball([0.04, 0.042, 0.03], [0, 0.358, 0.318], 7, 5), HEAD, [1.5, 1.12, 0.98], neck)
    add(ball([0.024, 0.018, 0.022], [0, 0.34, 0.34], 6, 4), HEAD, [1.35, 1, 0.88], neck)
    for (const side of [-1, 1]) {
      add(ball([0.014, 0.02, 0.008], [side * 0.062, 0.375, 0.265], 5, 3), HEAD, [1.4, 1.05, 0.92], neck)
      add(ball([0.007, 0.007, 0.004], [side * 0.018, 0.372, 0.344], 4, 3), HEAD, DARK, neck)
    }
    legs(add, 5, 0.06, 0.16, -0.15, 0.25, 0.125, 0.023, [1.2, 0.95, 0.85])
    add(tube([[0, 0.25, -0.2], [0, 0.2, -0.36], [0, 0.1, -0.5], [0, 0.06, -0.66]], [0.016, 0.014, 0.012, 0.008], 5), TAIL, [0.9, 0.88, 0.84], [0.25, -0.2, 0])
  })
  return { geometry, frame: [0.25, -0.15, 0.16, 0.31], coats: ['#8c7a5c', '#7d6c52', '#9a8766', '#857258'] }
}

function squirrel(): Shape {
  const geometry = build(add => {
    // A palm squirrel: three pale stripes down a dark back.
    const striped: Shade = (x, y) => (y > 0.058 ? (Math.abs(x) < 0.004 ? [1.7, 1.6, 1.35] : [0.6, 0.55, 0.5]) : y < 0.035 ? [1.5, 1.45, 1.35] : [1, 1, 1])
    add(lay([[-0.06, 0.008, 0.008, 0.045], [-0.04, 0.024, 0.024, 0.045], [0.03, 0.022, 0.022, 0.045], [0.065, 0.012, 0.013, 0.05]], 8), BODY, striped)
    const neck: Triple = [0.05, 0.06, 0]
    add(ball([0.017, 0.016, 0.021], [0, 0.056, 0.08], 7, 5), HEAD, [1, 1, 1], neck)
    for (const side of [-1, 1]) {
      add(ball([0.005, 0.007, 0.003], [side * 0.011, 0.072, 0.072], 4, 3), HEAD, [1.2, 1.1, 1], neck)
      add(ball([0.003, 0.003, 0.002], [side * 0.012, 0.06, 0.092], 4, 3), HEAD, DARK, neck)
    }
    legs(add, 4, 0.016, 0.045, -0.035, 0.04, 0.02, 0.005)
    add(tube([[0, 0.05, -0.06], [0, 0.09, -0.1], [0, 0.14, -0.09], [0, 0.17, -0.05]], [0.012, 0.022, 0.024, 0.012], 6), TAIL, [0.85, 0.82, 0.78], [0.05, -0.06, 0])
  })
  return { geometry, frame: [0.045, -0.035, 0.02, 0.06], coats: ['#8a7458', '#7c684e', '#96805f'] }
}

function peacock(fine: boolean): Shape {
  const sides = fine ? 8 : 6
  const blue: Triple = [0.08, 0.25, 0.62]
  const green: Triple = [0.1, 0.45, 0.3]
  const geometry = build(add => {
    add(lay([[-0.22, 0.03, 0.03, 0.55], [-0.12, 0.11, 0.12, 0.55], [0.06, 0.12, 0.13, 0.56], [0.18, 0.07, 0.08, 0.6]], sides), BODY, (_x, _y, z) => (z < -0.05 ? [0.42, 0.36, 0.26] : blue))
    const neck: Triple = [0.6, 0.14, 0]
    add(tube([[0, 0.6, 0.14], [0, 0.8, 0.2], [0, 0.95, 0.22]], [0.06, 0.035, 0.03], 7), HEAD, blue, neck)
    add(ball([0.035, 0.035, 0.045], [0, 0.98, 0.24], 7, 5), HEAD, blue, neck)
    add(new THREE.ConeGeometry(0.014, 0.05, 4).rotateX(Math.PI / 2).translate(0, 0.975, 0.305), HEAD, [0.7, 0.66, 0.55], neck)
    for (const side of [-1, 1]) {
      add(ball([0.004, 0.014, 0.016], [side * 0.033, 0.985, 0.26], 4, 3), HEAD, [0.95, 0.95, 0.92], neck)
      add(ball([0.005, 0.005, 0.005], [side * 0.034, 0.987, 0.262], 4, 3), HEAD, DARK, neck)
    }
    for (const lean of [-0.4, 0, 0.4]) {
      add(tube([[0, 1.01, 0.23], [lean * 0.06, 1.09, 0.22 - 0.01]], [0.003, 0.003], 3, false), HEAD, DARK, neck)
      add(ball([0.011, 0.011, 0.005], [lean * 0.065, 1.1, 0.21], 5, 3), HEAD, [0.1, 0.4, 0.6], neck)
    }
    legs(add, 4, 0.06, null, 0, 0.45, 0.22, 0.012, [0.62, 0.56, 0.48])
    const base: Triple = [0.56, -0.18, 0]
    add(lay([[-0.16, 0.09, 0.04, 0.56], [-0.7, 0.17, 0.03, 0.42], [-1.2, 0.2, 0.02, 0.24], [-1.58, 0.1, 0.012, 0.13]], 6), TAIL, green, base)
    for (const [x, z] of [[0, -0.5], [-0.1, -0.78], [0.1, -0.8], [0, -1.05], [-0.13, -1.22], [0.13, -1.24], [0, -1.42]]) {
      const y = 0.56 - 0.31 * ((-z - 0.16) / 1.42) + 0.03
      add(ball([0.036, 0.008, 0.045], [x, y, z], 6, 3), TAIL, [0.75, 0.62, 0.2], base)
      add(ball([0.02, 0.009, 0.026], [x, y + 0.004, z - 0.004], 5, 3), TAIL, [0.1, 0.16, 0.55], base)
    }
  })
  return { geometry, frame: [0.45, 0, 0.3, 0.2], coats: ['#ffffff'] }
}

export const shapeOf = (kind: Kind, fine: boolean): Shape =>
  kind === 'dog' ? dog(fine) : kind === 'cat' ? cat(fine) : kind === 'cow' ? cow(fine) : kind === 'macaque' ? macaque(fine) : kind === 'squirrel' ? squirrel() : peacock(fine)

/**
 * One skeleton for everything on legs. Each foot is planted for part of the stride and swung forward for the
 * rest, in the order a real walk, trot or bound uses; the body sits back on its haunches or lies down on top of that.
 */
const BEAST = /* glsl */ `
attribute vec3 aPart;
attribute vec3 aJoint;
attribute vec4 aMove;
attribute vec4 aGait;
attribute vec4 aKind;
uniform float uTime;
${GLSL_TURNS}
void step4(float p,float d,float swing,out float a,out float bend){
  p=fract(p);
  if(p<d){a=swing*(1.-2.*p/d);bend=0.;}
  else{float k=(p-d)/(1.-d),e=k*k*(3.-2.*k);a=swing*(2.*e-1.);bend=(.35+1.7*swing)*sin(3.1416*k)*step(.01,swing);}
}
void pose(inout vec3 P,inout vec3 N){
  float bone=aPart.x,phase=aMove.x,swing=aMove.y,lie=aMove.z,wag=aMove.w;
  float trot=aGait.x,sit=aGait.y,head=aGait.z,bound=aGait.w;
  vec3 haunch=vec3(0.,aKind.x,aKind.y);
  float sat=clamp(sit/.6,0.,1.);
  if(bone>1.5&&bone<5.5){
    bool fore=bone<3.5,left=mod(bone,2.)<.5;
    // A walk puts down left hind, left fore, right hind, right fore; a trot moves the diagonal pairs together; a bound moves each pair as one.
    float off=fore?(left?.25:.75)+.25*trot:(left?0.:.5);
    off=mix(off,fore?.5:0.,bound)+(left?0.:.07*bound);
    float a,bend;step4(phase+off,.62-.17*trot,swing,a,bend);
    a+=lie*(fore?1.42:1.3);
    if(fore)a-=sit*.85;else{a+=sat*1.2;bend+=sat*2.;}
    if(P.y<aJoint.z){vec3 knee=vec3(P.x,aJoint.z,aJoint.y);P=fwd(P-knee,-bend)+knee;N=fwd(N,-bend);}
    vec3 top=vec3(P.x,aJoint.x,aJoint.y);
    P=fwd(P-top,a)+top;N=fwd(N,a);
  }else if(bone>.5&&bone<1.5){
    vec3 neck=vec3(0.,aJoint.x,aJoint.y);
    float a=-lie*.8-sit*.8+(head<0.?head*1.05:head*.3)-swing*.1*sin(12.566*phase);
    P=fwd(P-neck,a)+neck;N=fwd(N,a);
  }else if(bone>5.5){
    vec3 base=vec3(0.,aJoint.x,aJoint.y);
    float a=sin(uTime*13.*step(.3,wag)+uTime*1.7+phase*6.2832)*.6*wag,droop=lie*.9-sit*.7;
    P=spin(fwd(P-base,droop),a)+base;N=spin(fwd(N,droop),a);
  }
  if(bone<3.5||bone>5.5){
    float tip=sit+.3*bound*swing*sin(6.2832*phase);
    P=fwd(P-haunch,tip)+haunch;N=fwd(N,tip);
  }
  P.y+=swing*.048*aKind.x*sin(12.566*phase)+bound*swing*.6*aKind.x*max(0.,sin(6.2832*phase+1.))-lie*aKind.z-sin(sit)*aKind.w;
}`

/** A lit material and its shadow twin whose corners are moved by `pose` in the vertex shader. */
export function posed(pose: string, key: string, tint = '', side: THREE.Side = THREE.FrontSide) {
  const patch = (shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }, lit: boolean) => {
    shader.uniforms.uTime = shared.time
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${pose}`)
    shader.vertexShader = lit
      ? shader.vertexShader
        .replace('#include <color_vertex>', `#include <color_vertex>\n${tint}`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal;vec3 posed=position;pose(posed,objectNormal);')
        .replace('#include <begin_vertex>', 'vec3 transformed=posed;')
      : shader.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position;vec3 unused=vec3(0.,1.,0.);pose(transformed,unused);')
  }
  const skin = new THREE.MeshLambertMaterial({ vertexColors: true, side })
  skin.onBeforeCompile = shader => patch(shader, true)
  skin.customProgramCacheKey = () => key
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.onBeforeCompile = shader => patch(shader, false)
  depth.customProgramCacheKey = () => `${key}-depth`
  return { skin, depth }
}
export type Posed = ReturnType<typeof posed>

export const beastMaterial = () => posed(BEAST, 'beast')

/** Many of one shape in a single draw, each with its own numbers for the shader under the names given. */
export function herd(scene: THREE.Scene, name: string, geometry: THREE.BufferGeometry, material: Posed, size: number, shadow: boolean, extras: string[] = ['aMove']) {
  const sets = extras.map(extra => {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4)
    attribute.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(extra, attribute)
    return attribute
  })
  const mesh = new THREE.InstancedMesh(geometry, material.skin, size)
  mesh.name = name
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.customDepthMaterial = material.depth
  mesh.frustumCulled = false
  mesh.castShadow = shadow
  mesh.receiveShadow = false
  mesh.count = 0
  mesh.visible = false
  scene.add(mesh)
  const finish = (count: number) => {
    mesh.count = count
    mesh.visible = count > 0
    if (!count) return
    mesh.instanceMatrix.needsUpdate = true
    for (const attribute of sets) attribute.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
  const dispose = () => {
    mesh.removeFromParent()
    geometry.dispose()
  }
  return { mesh, sets, finish, dispose }
}
export type Herd = ReturnType<typeof herd>
