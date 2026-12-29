import * as THREE from 'three'
import { byTier } from './festival-kit'
import type { Stage } from './stage'

const SHELLS = 8

/**
 * Slow lights in the sky, and handfuls of coloured powder: both are dots that spread from a point and fade.
 * All the moving is done on the graphics card. Nothing flashes: lights swell over a third of a second and take three to go.
 */
export type Bursts = {
  /** Makes one of them ready while there is time, so that the first is not late. */
  prepare: (kind: 'light' | 'powder') => void
  light: (x: number, y: number, z: number, colour: THREE.ColorRepresentation, wide?: number) => void
  powder: (x: number, y: number, z: number, colour: THREE.ColorRepresentation) => void
  update: () => void
  dispose: () => void
}

type Style = { dots: number; name: string; vertex: string; fragment: string; blending: THREE.Blending; life: number }

function layer(stage: Stage, { dots, name, vertex, fragment, blending, life }: Style) {
  const way = new Float32Array(SHELLS * dots * 3)
  const more = new Float32Array(SHELLS * dots * 2)
  for (let i = 0; i < SHELLS * dots; i++) {
    // Spread evenly over a sphere, so a burst is round from everywhere.
    const n = i % dots
    const up = 1 - (2 * (n + 0.5)) / dots
    const turn = n * 2.39996
    const flat = Math.sqrt(1 - up * up)
    way.set([Math.cos(turn) * flat, up, Math.sin(turn) * flat], i * 3)
    more.set([Math.floor(i / dots), Math.random()], i * 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(way, 3))
  geometry.setAttribute('aMore', new THREE.BufferAttribute(more, 2))
  const uniforms = {
    uNow: { value: 0 },
    uShell: { value: Array.from({ length: SHELLS }, () => new THREE.Vector4(0, 0, 0, -1000)) },
    uTint: { value: Array.from({ length: SHELLS }, () => new THREE.Vector4(1, 1, 1, 1)) },
  }
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending, uniforms,
    vertexShader: `uniform float uNow;uniform vec4 uShell[${SHELLS}],uTint[${SHELLS}];attribute vec2 aMore;varying vec4 vTint;
      void main(){int shell=int(aMore.x+.5);vec4 s=uShell[shell];vec4 tint=uTint[shell];float t=uNow-s.w,luck=aMore.y;
        if(t<0.||t>${life.toFixed(1)}){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
        ${vertex}}`,
    fragmentShader: `varying vec4 vTint;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;${fragment}}`,
  })
  const points = new THREE.Points(geometry, material)
  points.name = `festival-${name}`
  points.frustumCulled = false
  points.visible = false
  stage.scene.add(points)
  let next = 0
  let until = 0
  const colour = new THREE.Color()
  return {
    fire(x: number, y: number, z: number, tint: THREE.ColorRepresentation, size: number) {
      uniforms.uShell.value[next].set(x, y, z, stage.time)
      colour.set(tint).convertLinearToSRGB()
      uniforms.uTint.value[next].set(colour.r, colour.g, colour.b, size)
      next = (next + 1) % SHELLS
      until = stage.time + life
      points.visible = true
    },
    update() {
      if (!points.visible) return
      uniforms.uNow.value = stage.time
      points.visible = stage.time < until
    },
    dispose() {
      points.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}

export function createBursts(stage: Stage): Bursts {
  const of = byTier(stage)
  let sky: ReturnType<typeof layer> | null = null
  let dust: ReturnType<typeof layer> | null = null
  const calm = stage.still ? 0.6 : 1
  const lights = () => (sky ??= layer(stage, {
    // Each spark is five dots, every one a little behind the last, which makes a soft trail of them.
    dots: of(150, 300, 480), name: 'lights', blending: THREE.AdditiveBlending, life: 4.2,
    vertex: `float back=mod(float(gl_VertexID),5.),k=max(0.,t-back*.13);float spark=fract(sin(floor(float(gl_VertexID)/5.)*12.9898)*43758.5);
      float up=1.-2.*fract(floor(float(gl_VertexID)/5.)*.7548777),turn=floor(float(gl_VertexID)/5.)*3.580412,flat_=sqrt(1.-up*up);
      vec3 p=s.xyz+vec3(cos(turn)*flat_,up,sin(turn)*flat_)*tint.w*(.72+.32*spark)*(1.-exp(-1.5*k));p.y-=1.1*k*k;
      float fade=smoothstep(0.,.4,t)*(1.-smoothstep(1.4+spark*.8,4.1,t))*(1.-back*.17);vec4 m=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*m;gl_PointSize=clamp((1250.-back*150.)/-m.z,2.,13.);vTint=vec4(mix(tint.rgb,vec3(1.,.86,.6),.3*step(.7,spark)),fade*${(0.9 * calm).toFixed(2)});`,
    fragment: 'gl_FragColor=vec4(vTint.rgb,vTint.a*(1.-d*d));',
  }))
  const powders = () => (dust ??= layer(stage, {
    dots: of(26, 40, 60), name: 'powder', blending: THREE.NormalBlending, life: 2.6,
    vertex: `vec3 p=s.xyz+vec3(position.x,abs(position.y)*.8+.15,position.z)*tint.w*(.35+.9*luck)*(1.-exp(-3.2*t));p.y-=.32*t*t;p.y=max(p.y,.03);
      float fade=smoothstep(0.,.08,t)*(1.-smoothstep(.7,2.5,t));vec4 m=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*m;gl_PointSize=min(90.,(.34+.5*t)*420./-m.z);vTint=vec4(tint.rgb*(.86+.28*luck),fade*.62);`,
    fragment: 'gl_FragColor=vec4(vTint.rgb,vTint.a*(1.-d));',
  }))
  return {
    prepare: kind => void (kind === 'light' ? lights() : powders()),
    light: (x, y, z, colour, wide = 22) => lights().fire(x, y, z, colour, wide),
    powder: (x, y, z, colour) => powders().fire(x, y, z, colour, 1.25),
    update() {
      sky?.update()
      dust?.update()
    },
    dispose() {
      sky?.dispose()
      dust?.dispose()
      sky = dust = null
    },
  }
}
