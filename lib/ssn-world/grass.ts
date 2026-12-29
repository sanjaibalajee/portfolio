import * as THREE from 'three'
import type { Ground } from './ground'
import { NOISE, shared } from './materials'

const REACH = 16

/** Two blades to a tuft, each a tapering strip with a kink in it so it can curve. */
function tuft() {
  const position: number[] = []
  const index: number[] = []
  for (const [x, z, lean, wide] of [[0, 0, 0.16, 0.011], [0.06, 0.045, -0.12, 0.009]]) {
    const first = position.length / 3
    position.push(x - wide, 0, z, x + wide, 0, z, x - wide * 0.7, 0.5, z + lean * 0.4, x + wide * 0.7, 0.5, z + lean * 0.4, x, 1, z + lean)
    index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2, first + 2, first + 3, first + 4)
  }
  return { position, index }
}

/** One patch of grass that follows you around: blades that leave one edge come back at the other. */
export function growGrass(ground: Ground, parent: THREE.Object3D, count: number) {
  const { map, area, short } = ground.texture()
  const { position, index } = tuft()
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  geometry.setIndex(index)
  const seeds = new Float32Array(count * 4).map(() => Math.random())
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
  // Middling machines grow half the blades.
  geometry.instanceCount = shared.detail.value < 200 ? Math.floor(count / 2) : count
  const centre = { value: new THREE.Vector3() }
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })
  // Kept on the material so that clearing the scene frees it.
  Object.assign(material, { sward: map })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uTime: shared.time, uWind: shared.wind, uWet: shared.wet, uNight: shared.night, uCentre: centre, uSward: { value: map }, uArea: { value: area } })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 seed;uniform float uTime;uniform vec3 uCentre,uWind;uniform sampler2D uSward;uniform vec4 uArea;
        varying float vTip,vHue,vDry,vLawn;${NOISE}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);')
      .replace('#include <begin_vertex>', `
        vec2 w=(fract(seed.xy-uCentre.xz/${(REACH * 2).toFixed(1)}+.5)-.5)*${(REACH * 2).toFixed(1)}+uCentre.xz;
        vec2 sward=texture2D(uSward,(w-uArea.xy)/uArea.zw).rg;
        float d=length(w-uCentre.xz)/${REACH.toFixed(1)};
        // A lawn is one even height. Wild grass comes in tussocks with thin ground between.
        float lawn=1.-smoothstep(${(short + 0.03).toFixed(2)},${(short + 0.14).toFixed(2)},sward.r);
        float clump=smoothstep(.3,.62,fbm(w*.45));
        float wild=sward.r*(.1+.5*seed.z*clump)*step(.12,clump+seed.z*.3);
        float tall=mix(wild,.045+.03*seed.z,lawn)*(1.-smoothstep(.62,1.,d))*smoothstep(.06,.16,sward.r);
        float a=seed.w*6.283;// Blades widen with distance, so the far grass still covers the ground with few of them.
        vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xz*mix(1.5,1.,lawn)*(1.+2.2*d);
        vTip=position.y;vHue=fbm(w*.07);vDry=sward.g;vLawn=lawn;
        float gust=.5+.5*sin(uTime*.9+dot(w,uWind.xz)*.12);
        q+=position.y*position.y*tall*(uWind.xz*(.25+.7*gust)+vec2(.1,.06)*sin(uTime*1.6+w.x*.6+w.y*.4));
        vec3 transformed=vec3(w.x+q.x*step(.01,tall),position.y*tall,w.y+q.y*step(.01,tall));`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWet,uNight;varying float vTip,vHue,vDry,vLawn;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      .replace('#include <color_fragment>', `vec3 green=mix(vec3(.2,.32,.07),vec3(.34,.44,.11),vHue);
        vec3 tip=mix(mix(green,vec3(.46,.45,.19),vHue*.5),vec3(.56,.48,.24),vDry*.8);
        tip=mix(tip,mix(vec3(.24,.4,.08),vec3(.32,.47,.11),vHue),vLawn);
        diffuseColor.rgb=mix(vec3(.1,.16,.04),tip,vTip*vTip*.4+vTip*.6)*(1.-.18*uWet);`)
      // Thin blades let the light through, so the side away from the sun still shows green.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,1.,.6)*vTip*mix(.22,.04,uNight);')
  }
  material.customProgramCacheKey = () => 'land-grass'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  parent.add(mesh)
  return (at: THREE.Vector3, height: number) => {
    centre.value.copy(at)
    mesh.visible = height < 14
  }
}
