import * as THREE from 'three'
import { NOISE, shared } from '../materials'
import type { Point } from '../types'

/** What a roof surface is made of. The shader reads it. */
export const FINISH = { slab: 0, solar: 1, glass: 2, tile: 3, sheet: 4, deck: 5 } as const
export type Finish = (typeof FINISH)[keyof typeof FINISH]

/** Roof slabs, panels and skylights for the whole campus, as one mesh. */
export class Roofs {
  private position: number[] = []
  private normal: number[] = []
  private colour: number[] = []
  /** Across and along the piece in metres, then its finish. */
  private lay: number[] = []
  private tint = new THREE.Color()

  private point(x: number, y: number, z: number, normal: number[], u: number, v: number, finish: Finish) {
    this.position.push(x, y, z)
    this.normal.push(normal[0], normal[1], normal[2])
    this.colour.push(this.tint.r, this.tint.g, this.tint.b)
    this.lay.push(u, v, finish)
  }

  /** A flat lid over an outline, with any courts cut out of it. */
  flat(outer: Point[], holes: Point[][], y: number, colour: THREE.ColorRepresentation, finish: Finish = FINISH.slab) {
    this.tint.set(colour)
    const flatten = (ring: Point[]) => ring.map(([x, z]) => new THREE.Vector2(x, z))
    const all = [outer, ...holes].flat()
    for (const triangle of THREE.ShapeUtils.triangulateShape(flatten(outer), holes.map(flatten))) {
      const [a, b, c] = triangle.map(i => all[i])
      const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0
      for (const [x, z] of up ? [a, b, c] : [a, c, b]) this.point(x, y, z, [0, 1, 0], x, z, finish)
    }
  }

  /** Four corners in order, each [x, y, z], seen from the side its normal points to. `size` is its width and length in metres. */
  quad(corners: number[][], colour: THREE.ColorRepresentation, finish: Finish, size: [number, number] = [1, 1]) {
    this.tint.set(colour)
    const [a, b, , d] = corners.map(c => new THREE.Vector3().fromArray(c))
    const normal = b.clone().sub(a).cross(d.clone().sub(a)).normalize().toArray()
    const lay = [[0, 0], [size[0], 0], [size[0], size[1]], [0, size[1]]]
    for (const i of [0, 1, 2, 0, 2, 3]) this.point(corners[i][0], corners[i][1], corners[i][2], normal, lay[i][0], lay[i][1], finish)
  }

  build(parent: THREE.Object3D) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3))
    geometry.setAttribute('lay', new THREE.Float32BufferAttribute(this.lay, 3))
    const material = new THREE.MeshLambertMaterial({ vertexColors: true })
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uWet: shared.wet, uSky: shared.sky, uSun: shared.sun, uNight: shared.night })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 lay;varying vec3 vLay,vWorld;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLay=lay;vWorld=position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vLay,vWorld;uniform float uWet,uNight;uniform vec3 uSky,uSun;${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 shine=vec3(0.);{
            vec2 p=vLay.xy;float kind=floor(vLay.z+.5);vec3 c=diffuseColor.rgb;
            vec3 v=normalize(cameraPosition-vWorld);float fres=pow(1.-max(v.y,0.),4.);
            float fine=1.-smoothstep(.1,.6,fwidth(p.x)+fwidth(p.y));
            if(kind<.5){
              // Weathered concrete: water stains pooling in the low spots, and the grid of the screed.
              float a=fbm(p*.18),b=fbm(p*1.3);c*=.82+.3*a;c=mix(c,c*vec3(.5,.52,.5),smoothstep(.55,.75,fbm(p*.07+3.))*.6);
              vec2 e=abs(fract(p/3.)-.5);c*=mix(1.,.88,step(.488,max(e.x,e.y))*fine);c*=.94+.1*b;
              shine=uSky*uWet*(.1+.5*smoothstep(.5,.7,a))*(.05+.95*fres);c*=1.-.3*uWet;
            }else if(kind<1.5){
              vec2 e=abs(fract(p/vec2(1.05,1.))-.5);vec2 cell=abs(fract(p/vec2(.175,.166))-.5);
              c=vec3(.035,.06,.13)*(1.+.5*step(.47,max(cell.x,cell.y))*fine);c=mix(c,vec3(.6,.62,.64),step(.47,max(e.x,e.y))*fine);
              shine=uSky*(.25+.75*fres)*.55+vec3(1.,.95,.8)*pow(max(dot(reflect(-v,vec3(0.,1.,0.)),uSun),0.),60.)*(1.-uNight);
            }else if(kind<2.5){
              vec2 e=abs(fract(p/1.2)-.5);c=mix(vec3(.1,.16,.2),vec3(.75),step(.46,max(e.x,e.y)));
              shine=uSky*(.3+.7*fres)*.8*step(max(e.x,e.y),.46);
            }else if(kind<3.5){
              vec2 q=p/vec2(.23,.23);vec2 e=abs(fract(q)-.5);c*=(.85+.3*hash21(floor(q)))*mix(1.,.78,step(.44,max(e.x,e.y))*fine);
              c=mix(c,c*.55,smoothstep(.5,.75,fbm(p*.1+9.))*.5);c*=1.-.3*uWet;
            }else if(kind<4.5){
              c*=.8+.25*smoothstep(.15,.5,abs(fract(p.x/.25)-.5))*fine;c*=.9+.15*fbm(p*.3);
              shine=uSky*.15*fres;
            }else{
              vec2 e=abs(fract(p/.6)-.5);c*=mix(1.,.82,step(.47,max(e.x,e.y))*fine)*(.9+.15*fbm(p*.5));c*=1.-.3*uWet;
            }
            diffuseColor.rgb=c;
          }`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=shine;')
    }
    material.customProgramCacheKey = () => 'hall-roof'
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    parent.add(mesh)
  }
}
