import * as THREE from 'three'
import { shared } from './materials'
import type { Stage } from './stage'

/** What a pane shows: trees and sky, sky alone (a skylight), or the same through clear glass with no bars (a door). */
export const PANE = { window: 0, skylight: 1, door: 2 } as const

/**
 * Windows seen from indoors. Nothing outside is drawn while you are in a room, so each pane paints its own view:
 * the sky as it is right now, a line of trees, lamps after dark, rain running down the glass when it rains.
 * One material and one draw call for every window in a room.
 */
export function createWindows(stage: Stage) {
  const uniforms = {
    uTime: shared.time, uRain: shared.rain, uNight: shared.night,
    uSky: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uGain: { value: 1 }, uFlash: { value: 0 },
  }
  const material = new THREE.ShaderMaterial({
    uniforms, fog: false,
    vertexShader: /* glsl */ `attribute vec4 aPane;varying vec2 vUv;varying vec4 vPane;
      void main(){vUv=uv;vPane=aPane;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: /* glsl */ `uniform float uTime,uRain,uNight,uGain,uFlash;uniform vec3 uSky,uTop;varying vec2 vUv;varying vec4 vPane;
      float hash(float n){return fract(sin(n*127.1)*43758.5453);}
      void main(){
        vec2 p=vUv;float seed=vPane.x,kind=vPane.y,day=1.-uNight;
        vec3 sky=mix(uSky,uTop,smoothstep(.15,1.,p.y))*(1.+uFlash*.5);
        float line=.3+.11*sin(p.x*5.+seed*40.)+.06*sin(p.x*13.+seed*17.)+.035*sin(p.x*31.+seed*7.);
        vec3 leaf=mix(vec3(.05,.1,.05),vec3(.2,.36,.12),smoothstep(line-.32,line,p.y))*(.12+.88*day)*(1.-.35*uRain);
        vec3 lawn=vec3(.3,.42,.16)*(.1+.9*day);
        leaf=mix(lawn,leaf,smoothstep(.05,.09,p.y));
        vec3 col=abs(kind-1.)<.5?sky:mix(leaf,sky,smoothstep(line-.012,line+.018,p.y));
        // A path lamp or two after dark.
        float lamp=smoothstep(.035,0.,length(vec2((p.x-.2-.6*hash(seed*9.))*1.6,p.y-.2)));
        col+=vec3(1.,.72,.38)*lamp*uNight*step(kind,.5)*1.6;
        if(uRain>.02){
          float lane=p.x*vPane.z*5.+seed*13.,id=floor(lane),n=hash(id+seed*31.);
          float fall=fract(p.y*.6+n*7.+uTime*(.22+n*.35));
          float drop=smoothstep(.42,0.,abs(fract(lane)-.5))*smoothstep(0.,.05,fall)*smoothstep(.45,.05,fall)*step(1.-uRain,n);
          col=mix(col,vec3(dot(col,vec3(.333))),uRain*.4);
          col=mix(col,col*1.18+.05*day+.01,drop*.7);
        }
        // Glazing bars and the frame, dark against the light.
        vec2 cell=p*vPane.zw,edge=min(fract(cell),1.-fract(cell))/vPane.zw;
        float bar=kind>1.5?0.:1.-smoothstep(.006,.012,min(edge.x*1.6,edge.y));
        float frame=1.-smoothstep(.02,.03,min(min(p.x,1.-p.x),min(p.y,1.-p.y)*1.4));
        col=mix(col,vec3(.11,.075,.05)*(.25+.75*day),max(bar,frame));
        gl_FragColor=vec4(col*uGain,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const blue = new THREE.Color('#5d8fd0')
  return {
    material,
    /** Call once a frame. `gain` undoes the camera's exposure, so glass looks the same whatever the sky outside is set to. */
    update(gain: number) {
      const { fog } = stage.scene
      if (fog) uniforms.uSky.value.copy(fog.color).multiplyScalar(gain)
      uniforms.uTop.value.copy(uniforms.uSky.value).lerp(blue, 0.55 * (1 - stage.air.cloud) * (1 - stage.air.night)).multiplyScalar(0.9)
      uniforms.uGain.value = 1.15
      uniforms.uFlash.value = stage.still ? stage.air.flash * 0.3 : stage.air.flash
    },
  }
}

/** Collects flat panes of glass and turns them into one mesh for the window material. */
export class Panes {
  private position: number[] = []
  private uv: number[] = []
  private pane: number[] = []
  private count = 0

  /**
   * A pane with its lower corner at `from`, running `width` along (`ax`, `az`) and `height` up
   * (or along (`bx`, `bz`) on the flat, for a skylight). `cols` and `rows` are the glazing bars.
   */
  add(from: [number, number, number], width: number, [ax, az]: [number, number], height: number, kind: number = PANE.window, cols = 4, rows = 2, flat: [number, number] | null = null) {
    const [x, y, z] = from
    const [ux, uy, uz] = flat ? [flat[0] * height, 0, flat[1] * height] : [0, height, 0]
    const corners = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]
    const seed = (this.count++ * 0.6180339) % 1
    for (const [s, t] of corners) {
      this.position.push(x + ax * width * s + ux * t, y + uy * t, z + az * width * s + uz * t)
      this.uv.push(s, t)
      this.pane.push(seed, kind, cols, rows)
    }
  }

  mesh(material: THREE.Material) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geometry.setAttribute('aPane', new THREE.Float32BufferAttribute(this.pane, 4))
    const mesh = new THREE.Mesh(geometry, material)
    mesh.material.side = THREE.DoubleSide
    return mesh
  }
}
