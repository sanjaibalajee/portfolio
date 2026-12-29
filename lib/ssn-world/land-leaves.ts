import * as THREE from 'three'
import { random } from './geo'
import { shared } from './materials'

/** Where each drawing sits in the leaf sheet: column, row. */
export const TILES = {
  feather: [0, 0], spray: [1, 0], leaves: [2, 0], frond: [3, 0],
  fan: [0, 1], wisp: [1, 1], bract: [2, 1], bark: [3, 1],
} as const
export type Tile = keyof typeof TILES
const ACROSS = 4
const DOWN = 2
const SIZE = 256

/** A point inside a tile, u across and v down, both 0 to 1. Bark is kept clear of its edges so nothing bleeds in. */
export function tileUv(tile: Tile, u: number, v: number): [number, number] {
  const [column, row] = TILES[tile]
  const pad = tile === 'bark' ? 0.06 : 0
  return [(column + pad + u * (1 - pad * 2)) / ACROSS, (row + pad + v * (1 - pad * 2)) / DOWN]
}

type Pen = CanvasRenderingContext2D

const green = (shade: number, warm = 0) => `rgb(${shade * (0.94 + warm)},${shade},${shade * (0.84 - warm)})`

function leaf(c: Pen, x: number, y: number, angle: number, long: number, wide: number, colour: string) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.fillStyle = colour
  c.beginPath()
  c.moveTo(-long, 0)
  c.quadraticCurveTo(0, -wide * 1.6, long, 0)
  c.quadraticCurveTo(0, wide * 1.6, -long, 0)
  c.fill()
  c.restore()
}

const DRAW: Record<Tile, (c: Pen, next: () => number) => void> = {
  /** Rain tree: twigs of tiny paired leaflets, soft and feathery. */
  feather(c, next) {
    for (let i = 0; i < 46; i++) {
      const angle = next() * Math.PI * 2
      const from = Math.sqrt(next()) * 88
      const [x, y] = [128 + Math.cos(angle) * from, 128 + Math.sin(angle) * from]
      const turn = angle + (next() - 0.5) * 1.6
      const shade = 110 + next() * 110
      for (let k = 0; k < 9; k++) {
        const [px, py] = [x + Math.cos(turn) * k * 3.6, y + Math.sin(turn) * k * 3.6]
        for (const side of [-1, 1]) leaf(c, px + Math.cos(turn + side * 1.2) * 4.5, py + Math.sin(turn + side * 1.2) * 4.5, turn + side * 1.2, 4.6, 1.7, green(shade + next() * 30))
      }
    }
  },
  /** Neem: sprays of narrow toothed leaflets hanging off a stem. */
  spray(c, next) {
    for (let i = 0; i < 30; i++) {
      const angle = next() * Math.PI * 2
      const from = Math.sqrt(next()) * 78
      const [x, y] = [128 + Math.cos(angle) * from, 128 + Math.sin(angle) * from]
      const turn = angle + (next() - 0.5) * 1.2
      const shade = 100 + next() * 110
      for (let k = 0; k < 7; k++) {
        const [px, py] = [x + Math.cos(turn) * k * 5.5, y + Math.sin(turn) * k * 5.5]
        for (const side of [-1, 1]) leaf(c, px + Math.cos(turn + side * 0.95) * 8, py + Math.sin(turn + side * 0.95) * 8, turn + side * 0.95, 9, 2.3, green(shade + next() * 26))
      }
    }
  },
  leaves(c, next) {
    for (let i = 0; i < 170; i++) {
      const angle = next() * Math.PI * 2
      const from = Math.sqrt(next()) * 102
      leaf(c, 128 + Math.cos(angle) * from, 128 + Math.sin(angle) * from, next() * Math.PI * 2, 9 + next() * 7, 3.4 + next() * 2, green(100 + (i / 170) * 90 + next() * 60))
    }
  },
  /** A palm frond lying along x, stem at the left. */
  frond(c, next) {
    c.lineCap = 'round'
    for (let i = 0; i < 46; i++) {
      const x = 10 + i * 5.2
      const t = i / 45
      const reach = 104 * Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI * 0.6) * (1 - Math.max(0, t - 0.72) * 2.6)
      for (const side of [-1, 1]) {
        c.strokeStyle = green(140 + next() * 100)
        c.lineWidth = 3.1
        c.beginPath()
        c.moveTo(x, 128)
        c.quadraticCurveTo(x + 14, 128 + side * reach * 0.6, x + 26 + next() * 6, 128 + side * (reach + next() * 8))
        c.stroke()
      }
    }
    c.strokeStyle = 'rgb(214,208,150)'
    c.lineWidth = 4.5
    c.beginPath()
    c.moveTo(0, 128)
    c.lineTo(248, 128)
    c.stroke()
  },
  /** A fan palm leaf, stalk at the bottom middle. */
  fan(c, next) {
    for (let i = 0; i < 34; i++) {
      const angle = -Math.PI * 1.12 + (i / 33) * Math.PI * 1.24
      const long = 190 + next() * 44 - Math.abs(i - 16.5) * 2.2
      c.fillStyle = green(130 + next() * 100)
      c.beginPath()
      c.moveTo(128, 246)
      c.lineTo(128 + Math.cos(angle - 0.05) * long * 0.62, 246 + Math.sin(angle - 0.05) * long * 0.62)
      c.lineTo(128 + Math.cos(angle) * long, 246 + Math.sin(angle) * long)
      c.lineTo(128 + Math.cos(angle + 0.05) * long * 0.62, 246 + Math.sin(angle + 0.05) * long * 0.62)
      c.fill()
    }
  },
  /** Casuarina: long needles drooping from the top edge. */
  wisp(c, next) {
    c.lineCap = 'round'
    for (let i = 0; i < 150; i++) {
      const x = 14 + next() * 228
      const y = 10 + next() * 110
      const long = 60 + next() * 110
      c.strokeStyle = green(110 + next() * 110, -0.03)
      c.lineWidth = 1.5 + next()
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x + (next() - 0.5) * 30, y + long * 0.5, x + (next() - 0.5) * 44, Math.min(246, y + long))
      c.stroke()
    }
  },
  /** Bougainvillea: papery bracts in threes, drawn pale so the plant's own colour comes through. */
  bract(c, next) {
    for (let i = 0; i < 120; i++) {
      const angle = next() * Math.PI * 2
      const from = Math.sqrt(next()) * 100
      const [x, y] = [128 + Math.cos(angle) * from, 128 + Math.sin(angle) * from]
      const shade = 150 + next() * 105
      const turn = next() * Math.PI
      for (let k = 0; k < 3; k++) leaf(c, x + Math.cos(turn + k * 2.1) * 5, y + Math.sin(turn + k * 2.1) * 5, turn + k * 2.1, 7.5, 4.6, `rgb(${shade},${shade * 0.93},${shade * 0.96})`)
    }
  },
  /** Left half: furrowed bark. Right half: the ringed trunk of a palm. */
  bark(c, next) {
    c.fillStyle = 'rgb(150,150,150)'
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 260; i++) {
      const shade = 80 + next() * 130
      c.fillStyle = `rgba(${shade},${shade},${shade},.5)`
      c.fillRect(next() * 128, next() * 256, 2 + next() * 5, 20 + next() * 90)
    }
    for (let y = 0; y < 256; y += 11) {
      const shade = 105 + next() * 40
      c.fillStyle = `rgba(${shade},${shade},${shade},.7)`
      c.fillRect(128, y + next() * 3, 128, 3 + next() * 2)
    }
    for (let i = 0; i < 200; i++) {
      const shade = 110 + next() * 110
      c.fillStyle = `rgba(${shade},${shade},${shade},.35)`
      c.fillRect(128 + next() * 128, next() * 256, 3 + next() * 9, 2 + next() * 6)
    }
  },
}

/** Every kind of leaf the campus needs, and bark, on one sheet, so every plant can share one material. */
/** Every drawing on one sheet, one drawing a step. */
export function* leafSheet(): Generator<undefined, THREE.DataTexture> {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE * ACROSS
  canvas.height = SIZE * DOWN
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  for (const [name, [column, row]] of Object.entries(TILES) as [Tile, readonly [number, number]][]) {
    c.save()
    c.translate(column * SIZE, row * SIZE)
    c.beginPath()
    c.rect(0, 0, SIZE, SIZE)
    c.clip()
    DRAW[name](c, random(31 + column * 7 + row * 13))
    c.restore()
    yield
  }
  const { data } = c.getImageData(0, 0, canvas.width, canvas.height)
  // Clear pixels still carry a colour once the sheet is shrunk for distance: make it leaf, not black.
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 10) data.set([118, 128, 96, 0], i)
  canvas.width = canvas.height = 0
  const map = new THREE.DataTexture(new Uint8Array(data.buffer), SIZE * ACROSS, SIZE * DOWN, THREE.RGBAFormat)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

/** The same screen-door pattern for the model and its far-off picture, so one fades in exactly as the other fades out. */
const DITHER = 'float weave(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}'

/** From behind the player, whatever stands between them and the camera is seen through, and so is anything right up against the lens. */
const REVEAL = /* glsl */ `float reveal(){
  if(vYou.w<=0.)return 0.;
  vec3 at=-vViewPosition;float far=length(vYou.xyz),along=dot(at,vYou.xyz)/(far*far),wide=max(1.,far*.14);
  float aside=length(at-vYou.xyz*min(along,1.));
  float between=(1.-smoothstep(wide*.75,wide*1.25,aside))*(1.-smoothstep(.8,.95,along));
  return max(between,1.-smoothstep(1.4,2.8,length(at)))*vYou.w;}`

const LOOK_TO = 'vYou.xyz=(viewMatrix*vec4(uYou.xyz,1.)).xyz;vYou.w=uYou.w*(1.-smoothstep(110.,130.,length(vYou.xyz)));'

/** Leaves let light through: they glow a little when the sun is behind them. */
const GLOW = /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
    float against=pow(max(dot(-normalize(vViewPosition),directionalLights[0].direction),0.),3.);
    totalEmissiveRadiance+=diffuseColor.rgb*directionalLights[0].color*vec3(.5,.52,.2)*against*vLeafy;
  #endif
  totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.05,1.,.6)*mix(.16,.04,uNight)*vLeafy;`

const SWAY = /* glsl */ `
  float power=length(uWind.xz);
  float gust=.5+.5*sin(uTime*.7+dot(root.xz,uWind.xz)*.05);
  float lift=max(0.,at.y-root.y);
  at.xz+=uWind.xz*bendy*bendy*lift*(.012+.05*gust);
  float flutter=fluttery*(.02+.07*power);
  at.x+=sin(uTime*2.3+at.x*1.7+at.y*2.1+at.z*1.3)*flutter;
  at.y+=sin(uTime*1.9+at.x*2.3+at.z*1.9)*flutter*.5;
  at.z+=cos(uTime*2.1+at.z*1.7+at.y*1.6)*flutter;`

type LeafOptions = {
  map: THREE.Texture
  /** Which shared distance the plant fades out at, and over how many metres. Past it something else takes over, or nothing. */
  reach: { value: number }
  band: number
  soft: boolean
}

/**
 * Leaves and bark in one material. `bend` on each corner says how much it leans with the wind,
 * whether it takes the plant's own colour, and how much it flutters.
 */
export function leafMaterial({ map, reach, band, soft }: LeafOptions) {
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, alphaToCoverage: soft })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uTime: shared.time, uNight: shared.night, uWind: shared.wind, uWet: shared.wet, uReach: reach, uYou: shared.clearTo })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 bend;uniform float uTime,uReach;uniform vec3 uWind;uniform vec4 uYou;varying float vFade,vLeafy;varying vec4 vYou;')
      .replace('#include <color_vertex>', `vColor=vec4(color,1.);
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb*=mix(vec3(1.),instanceColor,bend.y);
        #endif`)
      .replace('#include <project_vertex>', `
        #ifdef USE_INSTANCING
          vec3 root=(modelMatrix*instanceMatrix[3]).xyz;vec4 at=modelMatrix*instanceMatrix*vec4(transformed,1.);
        #else
          vec3 root=modelMatrix[3].xyz;vec4 at=modelMatrix*vec4(transformed,1.);
        #endif
        float bendy=bend.x,fluttery=bend.z;${SWAY}
        vFade=1.-smoothstep(uReach-${band.toFixed(1)},uReach,distance(root,cameraPosition));vLeafy=bend.z;
        ${LOOK_TO}
        vec4 mvPosition=viewMatrix*at;gl_Position=projectionMatrix*mvPosition;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNight,uWet;varying float vFade,vLeafy;varying vec4 vYou;${DITHER}`)
      .replace('void main() {', `${REVEAL}\nvoid main() {`)
      .replace('#include <map_fragment>', `float dots=weave();if(vFade<=dots||reveal()>dots)discard;
        #include <map_fragment>
        diffuseColor.rgb*=1.-.2*uWet;`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${GLOW}`)
  }
  material.customProgramCacheKey = () => `land-leaf-${band}-${soft}`
  return material
}

/** Shadows the shape of the leaves, not of the cards they are drawn on. */
export function leafShadow(map: THREE.Texture) {
  return new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.4, side: THREE.DoubleSide })
}

/** For photographing a plant: its own colours, no light, no wind. */
export function plainLeaves(map: THREE.Texture) {
  return new THREE.MeshBasicMaterial({ map, alphaTest: 0.35, side: THREE.DoubleSide, vertexColors: true, fog: false, toneMapped: false })
}

/** How many pictures the far-tree sheet holds across and down. Each plant takes two: from the side, and from above. */
export const SHEET = { across: 8, down: 4 }

/**
 * Far trees: a picture of the real model standing upright and turned to face you, plus one lying flat
 * in the crown for when you look down on it. Lit as if each were a rounded mass.
 */
export function farLeaves(map: THREE.Texture, from: { value: number }, band: number, single = false) {
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.3, side: THREE.DoubleSide })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uTime: shared.time, uNight: shared.night, uWind: shared.wind, uWet: shared.wet, uFrom: from, uYou: shared.clearTo })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 root;attribute vec4 box;attribute vec4 tint;uniform float uTime,uFrom;uniform vec3 uWind;uniform vec4 uYou;varying vec4 vYou;
        varying float vFade,vLeafy;varying vec3 vTint,vRound;`)
      .replace('#include <uv_vertex>', '')
      .replace('#include <begin_vertex>', `
        vec3 away=cameraPosition-root;float gone=length(away);away/=max(gone,.001);
        vec3 side=normalize(vec3(away.z,0.,-away.x)+vec3(1e-4,0.,0.));
        float lying=${single ? 'step(.75,away.y)' : 'position.z'};vec2 here=uv;
        vec3 transformed;vec3 bulge;
        if(lying<.5){
          transformed=root+side*(here.x-.5)*2.*box.x+vec3(0.,here.y*box.y,0.);
          float lift=here.y;
          transformed.xz+=uWind.xz*lift*lift*box.y*(.012+.05*(.5+.5*sin(uTime*.7+dot(root.xz,uWind.xz)*.05)));
          bulge=side*(here.x-.5)*1.7+vec3(0.,(here.y-.45)*1.2,0.)+vec3(away.x,0.,away.z)*.6;
        }else{
          float c=cos(tint.w),s=sin(tint.w);vec2 o=(here-.5)*2.;o=vec2(c*o.x-s*o.y,s*o.x+c*o.y);
          transformed=root+vec3(o.x*box.x,box.z,o.y*box.x);
          bulge=vec3(o.x*.8,1.,o.y*.8);
          // Seen from the side the flat picture is a hard line through the crown: fold it away.
          transformed=mix(root,transformed,smoothstep(.08,.2,abs(away.y)));
          lying=1.;
        }
        float slot=box.w*2.+lying;
        vMapUv=(vec2(mod(slot,${SHEET.across}.),floor(slot/${SHEET.across}.))+vec2(here.x,here.y))/vec2(${SHEET.across}.,${SHEET.down}.);
        vFade=smoothstep(uFrom-${band.toFixed(1)},uFrom,gone);vTint=tint.rgb;vLeafy=1.;
        // Only a camera well above the player has far trees in its way.
        ${LOOK_TO}vYou.w*=step(12.,length(vYou.xyz));
        vRound=normalize((viewMatrix*vec4(bulge,0.)).xyz);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNight,uWet;varying float vFade,vLeafy;varying vec3 vTint,vRound;varying vec4 vYou;${DITHER}`)
      .replace('void main() {', `${REVEAL}\nvoid main() {`)
      .replace('#include <map_fragment>', `float dots=weave();if(vFade<=0.||1.-vFade>dots||reveal()>dots)discard;
        vec4 seen=texture2D(map,vMapUv);
        // Small pictures lose their thin edges; hand some of that cover back.
        vec2 span=fwidth(vMapUv)*vec2(${SHEET.across * 256}.,${SHEET.down * 256}.);seen.a*=1.+max(0.,log2(max(span.x,span.y)))*.25;
        diffuseColor*=seen;diffuseColor.rgb*=vTint*(1.-.2*uWet);`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vRound);vec3 nonPerturbedNormal=normal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${GLOW}`)
  }
  material.customProgramCacheKey = () => `land-far-${band}-${single}`
  return material
}
