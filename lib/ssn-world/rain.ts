import * as THREE from 'three'
import type { Stage } from './stage'

const MAP = 40
const STEP = 4
/** Drops fall at one of five speeds, so the fall can wrap after ten boxes without any of them jumping. */
const SPEEDS = 'float pace=(8.+floor(aPick*5.))*.1;'
const ROOF = /* glsl */ `
uniform sampler2D uRoof;uniform vec2 uRoofAt;
float roofed(vec2 p){return texture2D(uRoof,(p-uRoofAt)/${MAP}.).r;}`

function quads(count: number, seeds: number) {
  const seed = new Float32Array(count * 4 * seeds)
  const corner = new Float32Array(count * 8)
  const pick = new Float32Array(count * 4)
  const index = new Uint32Array(count * 6)
  for (let i = 0; i < count; i++) {
    const values = Array.from({ length: seeds }, Math.random)
    const chosen = (i + Math.random()) / count
    for (let c = 0; c < 4; c++) {
      seed.set(values, (i * 4 + c) * seeds)
      corner.set([c % 2 ? 1 : -1, c < 2 ? 0 : 1], (i * 4 + c) * 2)
      pick[i * 4 + c] = chosen
    }
    index.set([0, 1, 2, 2, 1, 3].map(c => i * 4 + c), i * 6)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 12), 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, seeds))
  geometry.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2))
  geometry.setAttribute('aPick', new THREE.BufferAttribute(pick, 1))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  return geometry
}

/** Streaks falling around the camera and rings where they land. Two draw calls, and nothing at all when dry. */
export class Rain {
  private streaks: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private rings: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private roof = new THREE.DataTexture(new Uint8Array(MAP * MAP), MAP, MAP, THREE.RedFormat)
  private roofAt = new THREE.Vector2(1e9, 1e9)
  private fall = new THREE.Vector3()
  private slant = new THREE.Vector3()
  private box: THREE.Vector3

  constructor(private stage: Stage) {
    const low = stage.tier === 'low'
    const calm = stage.still ? 0.5 : 1
    this.box = low ? new THREE.Vector3(20, 14, 20) : new THREE.Vector3(28, 16, 28)
    this.roof.magFilter = this.roof.minFilter = THREE.NearestFilter
    const shared = {
      uRoof: { value: this.roof }, uRoofAt: { value: this.roofAt }, uRain: { value: 0 },
      uTint: { value: new THREE.Color() }, uBox: { value: this.box },
    }
    const common = { transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide } as const
    this.streaks = new THREE.Mesh(quads(Math.round((low ? 3000 : stage.tier === 'mid' ? 7000 : 12000) * calm), 3), new THREE.ShaderMaterial({
      ...common,
      uniforms: { ...shared, uFall: { value: this.fall }, uSlant: { value: this.slant } },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;attribute vec2 aCorner;attribute float aPick;
        uniform vec3 uFall,uSlant,uBox;uniform float uRain;varying float vFade;${ROOF}
        void main(){
          ${SPEEDS}
          vec3 p=mod(aSeed*uBox+uFall*pace-cameraPosition+uBox*.5,uBox)-uBox*.5;
          float far=length(p);p+=cameraPosition;
          vec4 a=viewMatrix*vec4(p,1.),b=viewMatrix*vec4(p+uSlant*pace,1.);
          vec2 along=normalize(b.xy-a.xy+1e-5);
          vec4 v=mix(a,b,aCorner.y);
          v.xy+=vec2(-along.y,along.x)*aCorner.x*max(.006,-v.z*.0011);
          vFade=smoothstep(1.2,4.,far)*(1.-smoothstep(uBox.x*.3,uBox.x*.5,far))*(.55+.45*fract(aPick*91.));
          gl_Position=projectionMatrix*v;
          if(aPick>uRain||roofed(p.xz)>.75)gl_Position=vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTint;varying float vFade;
        void main(){gl_FragColor=vec4(uTint,vFade*.42);
          #include <colorspace_fragment>
        }`,
    }))
    this.rings = new THREE.Mesh(quads(Math.round((low ? 220 : 600) * calm), 2), new THREE.ShaderMaterial({
      ...common,
      uniforms: { ...shared, uTime: { value: 0 }, uGround: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec2 aSeed;attribute vec2 aCorner;attribute float aPick;
        uniform vec3 uBox;uniform float uRain,uTime,uGround;varying vec4 vRing;${ROOF}
        void main(){
          float beat=uTime*2.4+aPick*37.,turn=floor(beat),age=fract(beat)*2.5;
          vec2 at=fract(aSeed+vec2(.618,.755)*turn)*uBox.xz;
          vec2 p=mod(at-cameraPosition.xz+uBox.xz*.5,uBox.xz)-uBox.xz*.5+cameraPosition.xz;
          vec2 q=vec2(aCorner.x,aCorner.y*2.-1.);float wide=.04+.06*fract(aPick*53.+turn*.37);
          vRing=vec4(q,age,(1.-smoothstep(uBox.x*.25,uBox.x*.5,distance(p,cameraPosition.xz)))*(.5+.5*fract(aPick*91.)));
          gl_Position=projectionMatrix*viewMatrix*vec4(p.x+q.x*wide,uGround+.03,p.y+q.y*wide,1.);
          if(aPick>uRain||age>1.||roofed(p)>.25)gl_Position=vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTint;varying vec4 vRing;
        void main(){
          float r=length(vRing.xy),age=vRing.z,edge=.15+.75*age;
          float ring=(1.-smoothstep(0.,.3,abs(r-edge)))*.5+(1.-smoothstep(0.,.5,r))*(1.-age);
          gl_FragColor=vec4(uTint,ring*(1.-age)*vRing.w*.17);
          #include <colorspace_fragment>
        }`,
    }))
    for (const mesh of [this.streaks, this.rings]) {
      mesh.frustumCulled = false
      mesh.visible = false
      mesh.renderOrder = 50
      stage.scene.add(mesh)
    }
  }

  /** Marks where buildings stand near the camera, so no rain falls through their roofs, and rough grass, where it lands unseen. */
  private survey(x: number, z: number) {
    const left = Math.round(x / STEP) * STEP - MAP / 2
    const top = Math.round(z / STEP) * STEP - MAP / 2
    if (left === this.roofAt.x && top === this.roofAt.y) return
    this.roofAt.set(left, top)
    const { data } = this.roof.image
    const { ground } = this.stage
    if (!data) return
    for (let j = 0; j < MAP; j++) {
      for (let i = 0; i < MAP; i++) {
        const x = left + i + 0.5
        const z = top + j + 0.5
        data[j * MAP + i] = ground.isSolid(x, z) ? 255 : ground.isWild(x, z, 0) ? 128 : 0
      }
    }
    this.roof.needsUpdate = true
  }

  /** `tint` is the colour of the far distance as it ends up on screen. */
  update(delta: number, tint: THREE.Color, brightness: number) {
    const { air, camera, ground } = this.stage
    const show = air.rain > 0.01
    this.streaks.visible = this.rings.visible = show
    if (!show) return
    const { x, y, z } = camera.position
    this.survey(x, z)
    const speed = 6.5 + air.rain * 7.5
    const push = Math.min(7, air.wind.power * 5.5)
    this.fall.x = (this.fall.x + air.wind.x * push * delta) % (this.box.x * 10)
    this.fall.z = (this.fall.z + air.wind.z * push * delta) % (this.box.z * 10)
    this.fall.y = (this.fall.y - speed * delta) % (this.box.y * 10)
    // Each streak is as long as the drop travels in a thirtieth of a second, as a camera would catch it.
    this.slant.set(-air.wind.x * push, speed, -air.wind.z * push).multiplyScalar(0.02 + air.rain * 0.008)
    const amount = Math.min(1, air.rain ** 0.75)
    const streaks = this.streaks.material.uniforms
    streaks.uRain.value = amount
    streaks.uTint.value.copy(tint).lerp(WHITE, 0.4).multiplyScalar(brightness)
    const rings = this.rings.material.uniforms
    rings.uTime.value = this.stage.time
    rings.uGround.value = ground.heightAt(x, z)
    this.rings.visible = y - rings.uGround.value < 30
  }
}

const WHITE = new THREE.Color(1, 1, 1)
