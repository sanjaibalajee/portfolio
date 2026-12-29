import * as THREE from 'three'
import { chance, createBin, smooth, type Maker } from './festival-kit'
import { hand } from './games-keepsakes-tasks'
import { PLACES } from './places'
import type { Tag } from './stage'

const GROANS = ['ooooooh', 'aaaaaah', 'ayyo', 'ooooh', 'noooo']
/** Someone nearer than this can be seen not to be holding a phone. */
const CLOSE = 14
/** And how much further than that they are spread, in metres. */
const REACH = 85

/**
 * The lights go, slowly enough for nobody's eyes to mind, and the whole campus says the same thing. Then phones, one by one.
 * Lamps, windows and signs all follow `air.night`, so while it is held down they are off and only the sky knows it is dark.
 */
export const powerShow: Maker = (kit, event) => {
  const { stage, of } = kit
  const { player, bus, renderer, air } = stage
  const bin = createBin(stage)
  const length = (event.to - event.from) / 1000
  const count = of(30, 50, 80)

  // Phones all about, wherever you happen to be when it goes.
  const spots: number[] = []
  const [px, pz] = [stage.camera.position.x, stage.camera.position.z]
  for (let i = 0; i < count * 3 && spots.length < count * 3; i++) {
    const turn = chance(i * 1.3 + (event.seed % 90)) * Math.PI * 2
    const out = CLOSE + chance(i * 2.1) * REACH
    const [x, z] = [px + Math.cos(turn) * out, pz + Math.sin(turn) * out]
    if (!stage.ground.blocked(x, z)) spots.push(x, stage.ground.heightAt(x, z) + 1.25 + chance(i) * 0.3, z)
  }
  const uniforms = { uAt: { value: 0 }, uDark: { value: 0 }, uScale: { value: 1 }, uSway: { value: stage.still ? 0 : 1 } }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots, 3))
  const phones = bin.add(new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: `uniform float uAt,uDark,uSway;varying float vOn;void main(){vec3 p=position;float luck=fract(p.x*3.17+p.z*1.31);
      p.x+=uSway*sin(uAt*.5+luck*30.)*.5;p.z+=uSway*cos(uAt*.37+luck*50.)*.5;vec4 m=viewMatrix*vec4(p,1.);float away=length(m.xyz);
      vOn=uDark*smoothstep(2.5+luck*9.,3.3+luck*9.,uAt)*smoothstep(${(CLOSE * 0.7).toFixed(1)},${CLOSE.toFixed(1)},away)*(1.-smoothstep(150.,190.,away));
      gl_Position=projectionMatrix*m;gl_PointSize=vOn>.01?clamp(520./away,5.,22.):0.;}`,
    fragmentShader: 'varying float vOn;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;gl_FragColor=vec4(.88,.94,1.,vOn*(pow(1.-d,2.)*.7+step(d,.28)*.5));}',
  })), 'phones')
  phones.frustumCulled = false

  // Your own torch: one soft patch on the ground ahead.
  const torch = bin.add(new THREE.Mesh(new THREE.PlaneGeometry(5, 6.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float uDark,uAt;varying vec2 vUv;void main(){float d=length(vUv);if(d>1.)discard;gl_FragColor=vec4(.86,.92,1.,pow(1.-d,1.6)*.3*uDark*smoothstep(3.,4.,uAt));}',
  })), 'torch')
  torch.renderOrder = 3

  const tags: Tag[] = PLACES.map(({ at }) => at).concat(stage.campus.roads.slice(0, 40).map(({ line }) => line[Math.floor(line.length / 2)]))
    .filter(([x, z]) => Math.hypot(x - px, z - pz) < 150 && Math.hypot(x - px, z - pz) > 12).slice(0, 5)
    .map(([x, z], i) => ({ text: GROANS[i % GROANS.length], at: new THREE.Vector3(x, 4 + (i % 3) * 2, z), kind: 'person', reach: 190 }))
  let groaned = false
  let back = false
  let seen = 0
  let full = renderer.toneMappingExposure
  let dimmed = Number.NaN

  return {
    update(delta, at) {
      const night = air.night
      const dark = smooth(at, 0, 1.3) * (1 - smooth(at, length, length + 2.4)) * smooth(night, 0.3, 0.7)
      uniforms.uAt.value = at
      uniforms.uDark.value = dark
      kit.power = 1 - dark
      air.night = night * (1 - dark)
      // The weather sets this afresh every frame. Should it ever stop, this must not go on darkening its own work.
      if (renderer.toneMappingExposure !== dimmed) full = renderer.toneMappingExposure
      dimmed = renderer.toneMappingExposure = full * (1 - 0.25 * dark)
      phones.visible = dark > 0.02
      if (at > 0.4 && !groaned) {
        groaned = true
        if (at < 6) bus.emit('crowd', { mood: 'groan' })
      }
      if (at > 0.6 && at < 4.2) stage.tags.push(...tags)
      if (at > 0 && at < length && player.enabled) seen += delta
      if (at > length && !back) {
        back = true
        // A tab that was away finds it all long over.
        if (at > length + 2) return
        bus.emit('crowd', { mood: 'cheer' })
        if (seen < length * 0.6 || !hand(stage, 'candle', 'and it is back. you still have the end of the candle.')) bus.emit('say', { text: 'and it is back. nobody had saved their work.' })
      }
      torch.visible = dark > 0.02 && player.enabled && !player.riding
      if (!torch.visible) return
      const [x, z] = [player.position.x - Math.sin(player.yaw) * 3.4, player.position.z - Math.cos(player.yaw) * 3.4]
      torch.position.set(x, stage.ground.heightAt(x, z) + 0.05, z)
      torch.rotation.y = player.yaw
    },
    dispose() {
      kit.power = 1
      bin.empty()
    },
  }
}
