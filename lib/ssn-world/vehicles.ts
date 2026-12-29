import * as THREE from 'three'
import { bitByBit } from './bit-by-bit'
import { NOISE, shared } from './materials'
import { skylight } from './sky'
import type { Stage } from './stage'
import type { Shape } from './traffic-model'
import { platePicture } from './traffic-plates'
import { drawModel, MODELS, SIZE, type Kind, type Prop } from './vehicle-models'

export { SIZE, type Kind } from './vehicle-models'

/** One vehicle as it should be drawn this frame. Yaw 0 faces -z, like the player. */
export type Vehicle = {
  kind: Kind
  x: number
  y: number
  z: number
  yaw: number
  /** Tipping sideways into a turn, positive to the left. */
  lean: number
  /** Nose up or down. */
  pitch: number
  /** Metres travelled, which turns the wheels. */
  travelled: number
  steer: number
  brake: number
  /** Passengers and luggage, or for a cycle how far round the pedals are. */
  extra: number
  speed: number
  body: THREE.Color
  second: THREE.Color
  lit: boolean
  /** Blinking: 0 not, 1 left, 2 right, 3 both. */
  signal: number
  /** Somebody is at the wheel. */
  crew: boolean
  /** Which number plate it wears, and how long since it was washed, 0 to 1. */
  plate: number
  dust: number
}

export function createVehicle(kind: Kind, body: THREE.ColorRepresentation = '#ffffff', second: THREE.ColorRepresentation = '#33475b'): Vehicle {
  return {
    kind, x: 0, y: 0, z: 0, yaw: 0, lean: 0, pitch: 0, travelled: 0, steer: 0, brake: 0, extra: 0, speed: 0,
    body: new THREE.Color(body), second: new THREE.Color(second), lit: true,
    signal: 0, plate: 0, dust: 0.4, crew: true,
  }
}

const FAR_ROOM = 320
const LAMP_ROOM = 900
const SPRAY = { vehicles: 16, drops: 12 }

/**
 * How each kind looks from a distance, when it is only four boxes: the height of its waist, where the
 * top half starts and ends as a share of its length, and how wide it is compared with its real width.
 */
const FAR: Record<Kind, { belt: number; from: number; to: number; slim: number; rider: boolean }> = {
  auto: { belt: 0.55, from: 0.36, to: -0.48, slim: 1, rider: false },
  share: { belt: 0.6, from: 0.24, to: -0.48, slim: 1, rider: false },
  bus: { belt: 0.52, from: 0.49, to: -0.49, slim: 1, rider: false },
  tempo: { belt: 0.56, from: 0.32, to: -0.48, slim: 1, rider: false },
  lorry: { belt: 0.76, from: 0.24, to: -0.49, slim: 1, rider: false },
  tanker: { belt: 0.4, from: 0.49, to: -0.48, slim: 0.96, rider: false },
  car: { belt: 0.62, from: 0.18, to: -0.42, slim: 1, rider: false },
  motorbike: { belt: 0.48, from: 0.08, to: -0.22, slim: 0.5, rider: true },
  scooter: { belt: 0.46, from: 0.02, to: -0.26, slim: 0.55, rider: true },
  cycle: { belt: 0.7, from: 0.1, to: -0.1, slim: 0.25, rider: false },
  buggy: { belt: 0.45, from: 0.3, to: -0.48, slim: 1, rider: false },
}


/** The far ones are four boxes each, and get their shape and paint from the numbers sent with them. */
function boxwork() {
  const material = new THREE.MeshLambertMaterial()
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uNight: shared.night, uSky: shared.sky })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aDims,aCab;attribute float aPart;attribute vec3 aBody,aRoof,aGlass;uniform float uNight;varying float vSheen;varying vec3 vLamp,vPaint;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float upper=aPart>1.5?1.:0.;
        vec2 rise=aPart<.5?vec2(.12,.42):aPart<1.5?vec2(.3,aDims.w):aPart<2.5?vec2(aDims.w,aDims.z-.08):vec2(aDims.z-.08,aDims.z);
        float along=upper>0.?mix(aCab.x,aCab.y,position.z+.5):position.z;
        transformed=vec3(position.x*aDims.x*(aPart<.5?.86:aPart<1.5?1.:.88),mix(rise.x,rise.y,position.y+.5),along*aDims.y);
        vPaint=aPart<.5?vec3(.02):aPart<1.5?aBody:aPart<2.5?aGlass:aRoof;
        vSheen=aPart<.5?0.:aPart>1.5&&aPart<2.5?aCab.z:.3;vLamp=aPart>1.5&&aPart<2.5?vec3(.3,.24,.15)*uNight*aCab.w:vec3(0.);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSheen;varying vec3 vLamp,vPaint;uniform vec3 uSky;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb=vPaint;')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=uSky*vSheen*(.07+.6*pow(1.-max(dot(normalize(vViewPosition),normal),0.),4.))+vLamp;`)
  }
  material.customProgramCacheKey = () => 'vehicle-far'
  return material
}

/** Moves the parts that move: wheels, handlebars, pedals, barrier arms, and people who are only sometimes there. */
const WORKING = /* glsl */ `
  attribute vec4 aPaint,aSort,aHub;uniform highp sampler2D uFleet;uniform float uNight,uBlink;
  vec4 body,second,state,extra;
  mat2 turned(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
  void look(){int id=int(getIndirectIndex(gl_DrawID));
    body=texelFetch(uFleet,ivec2(0,id),0);second=texelFetch(uFleet,ivec2(1,id),0);state=texelFetch(uFleet,ivec2(2,id),0);extra=texelFetch(uFleet,ivec2(3,id),0);}
  vec3 worked(vec3 p,vec3 hub){
    if(aSort.w>.5)return p;
    float role=aSort.z;
    float spin=role>2.5&&role<3.5?-state.w:-state.x*aHub.w;
    p-=hub;
    if(spin!=0.)p.yz=turned(spin)*p.yz;
    if(role>1.5&&role<2.5)p.xz=turned(-state.y)*p.xz;
    if(role>4.5)p.xy=turned(-state.y)*p.xy;
    return p+hub;}
  bool absent(){return aSort.z>.5&&(aSort.z<1.5&&state.w<.5||aSort.z>3.5&&aSort.z<4.5&&extra.y<.5);}`

/** What you see through a window: the driver, the backs of the seats, and daylight from the windows opposite. */
const INSIDE = /* glsl */ `
  float egg(vec3 o,vec3 d,vec3 r){o/=r;d/=r;float a=dot(d,d),b=dot(o,d),k=b*b-a*(dot(o,o)-1.);return k<0.||b>0.?-1.:(-b-sqrt(k))/a;}
  vec3 inside(vec3 p,vec3 d,vec4 h,float who,vec3 lamp){
    float day=dot(uSky,vec3(.33))+lamp.r*.9;
    vec3 c=uSky*mix(.03,.17,smoothstep(-.16,.04,d.y)*smoothstep(.55,.12,d.y))+lamp*mix(.16,.62,smoothstep(-.3,.35,d.y));
    if(h.w>0.)for(int i=0;i<2;i++){
      float x=i==0?-.45*sign(d.x):.45*sign(d.x),t=(x-p.x)/(abs(d.x)<1e-3?1e-3:d.x);
      vec3 q=p+d*t;
      float row=fract((q.z-h.z)/h.w-.42);
      if(t>.02&&t<4.&&q.z>h.z+.35&&row<.36&&q.y<h.y+.02-.5*pow(abs(row-.18)*3.,4.))c=vec3(.05,.06,.075)*day;
    }
    if(who>.5){
      vec3 o=p-h.xyz;
      float head=egg(o,d,vec3(.1,.13,.11)),chest=egg(o+vec3(0.,.39,-.02),d,vec3(.23,.29,.16));
      if(chest>0.&&chest<5.)c=mix(vec3(.36,.33,.26),vec3(.2,.25,.32),fract(who*7.3))*day*(.45+.4*(o+d*chest).y+.3);
      if(head>0.&&head<5.)c=(o+d*head).y>.05?vec3(.02):vec3(.2,.11,.065)*day;
    }
    return c*.85;}`

type Uniforms = { uFleet: { value: THREE.DataTexture }; uBlink: { value: number }; uCube: { value: THREE.CubeTexture }; uPlates: { value: THREE.Texture | null } }

/** One material for every near vehicle. `rich` ones mirror the sky, wear number plates and dust, and can be seen into. */
function bodywork(uniforms: Uniforms, rich: boolean) {
  const material = new THREE.MeshLambertMaterial()
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, { uNight: shared.night, uSky: shared.sky, uSun: shared.sun, uWet: shared.wet })
    const passed = `varying vec3 vPaint,vLamp,vAt,vFrom;varying vec4 vHub,vLook;`
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${passed}`)
      .replace('#include <batching_pars_vertex>', `#include <batching_pars_vertex>\n${WORKING}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nlook();objectNormal=worked(objectNormal,vec3(0.));')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed=worked(transformed,aHub.xyz);
        if(absent())transformed*=0.;
        vPaint=aPaint.rgb*aPaint.rgb*(aSort.x>1.5?second.rgb:aSort.x>.5?body.rgb:vec3(1.))*mix(.7,1.,smoothstep(0.,.75,position.y));
        float glow=aSort.y,mine=extra.x;
        vLamp=glow<.5?vec3(0.):glow<1.5?vec3(3.2,2.9,2.3)*uNight*extra.z:glow<2.5?vec3(1.5,.05,.02)*(uNight*.5*extra.z+state.z*1.5):
          glow<3.5?vec3(.34,.27,.16)*uNight*extra.z*(.12+.88*step(.5,fract(second.a*.37))):glow<4.5?vec3(1.3,.62,.12)*(.12+uNight):
          vec3(2.2,.8,.08)*uBlink*(glow<5.5?(mine==1.||mine==3.?1.:0.):(mine>1.5?1.:0.));
        if(extra.y<-.5)vLamp+=vPaint*vec3(.8,.66,.42)*uNight*(.16+.24*smoothstep(1.,2.9,position.y));
        vAt=position;vFrom=(cameraPosition-batchingMatrix[3].xyz)*mat3(batchingMatrix);
        vHub=aHub;vLook=vec4(aPaint.a,aSort.w,body.a,second.a+(extra.y>.5?.5:0.));`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${passed}uniform vec3 uSky,uSun;uniform float uNight,uWet;${rich ? `uniform samplerCube uCube;uniform sampler2D uPlates;${NOISE}${INSIDE}` : ''}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb=vPaint;float shine=vLook.x;${rich ? `
        if(vLook.y>.5&&vLook.y<1.5){float n=floor(vLook.w);vec2 cell=vec2(mod(n,4.),15.-floor(n/4.));
          diffuseColor.rgb*=1.-.94*texture2D(uPlates,(cell+clamp(vHub.xy,.01,.99))/vec2(4.,16.)).r;}
        float dirt=vLook.z*(1.-.75*uWet)*(smoothstep(1.15,.1,vAt.y)*.75+.14)*(.45+.75*noise2(vAt.xz*3.1+vAt.y*4.3));
        if(vLook.y<1.5){diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.24,.16),clamp(dirt,0.,.7));shine*=1.-.7*clamp(dirt,0.,1.);}` : ''}`)
      .replace('#include <emissivemap_fragment>', rich ? `{
        vec3 eye=normalize(vViewPosition),bounced=reflect(-eye,normal);
        vec3 out_=(vec4(bounced,0.)*viewMatrix).xyz;
        float rim=pow(1.-max(dot(eye,normal),0.),5.);
        vec3 sky=mix(uSky*vec3(.2,.17,.14),min(textureCube(uCube,out_,1.).rgb,vec3(4.)),smoothstep(-.12,.1,out_.y));
        bool pane=vLook.y>1.5;
        if(pane){diffuseColor.rgb=vec3(.01);totalEmissiveRadiance+=inside(vAt,normalize(vAt-vFrom),vHub,fract(vLook.w)>.4?1.+floor(vLook.w)*.13:0.,vLamp)*(1.-.7*rim);}
        totalEmissiveRadiance+=sky*(shine>.9?.1+.85*rim:shine*(.1+1.1*rim))+(pane?vec3(0.):vLamp)
          +vec3(1.,.93,.8)*shine*pow(max(dot(bounced,(viewMatrix*vec4(uSun,0.)).xyz),0.),160.)*(1.-uNight)*2.2;}` : `{
        vec3 eye=normalize(vViewPosition),bounced=reflect(-eye,normal);
        float up=dot(bounced,(viewMatrix*vec4(0.,1.,0.,0.)).xyz),rim=pow(1.-max(dot(eye,normal),0.),4.);
        totalEmissiveRadiance+=uSky*shine*(.07+.6*rim)*smoothstep(-.1,.5,up)+vLamp;}`)
  }
  material.customProgramCacheKey = () => `vehicle-near-${rich}`
  return material
}

/** The same moving parts, for the shadow they cast. */
function shadework(uniforms: Uniforms) {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, { uNight: shared.night })
    shader.vertexShader = shader.vertexShader
      .replace('#include <batching_pars_vertex>', `#include <batching_pars_vertex>\n${WORKING}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nlook();transformed=worked(transformed,aHub.xyz);if(absent())transformed*=0.;')
  }
  material.customProgramCacheKey = () => 'vehicle-shade'
  return material
}

const instanced = (geometry: THREE.BufferGeometry, name: string, size: number, room: number) => {
  const attribute = new THREE.InstancedBufferAttribute(new Float32Array(size * room), size).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute(name, attribute)
  return attribute
}

/** Send only the part of a buffer that was filled this frame. */
function send(attribute: THREE.BufferAttribute, count: number) {
  attribute.clearUpdateRanges()
  attribute.addUpdateRange(0, count * attribute.itemSize)
  attribute.needsUpdate = true
}

/** Every vehicle near enough to deserve a proper model, whatever its kind, in one draw. */
class Garage {
  mesh: THREE.BatchedMesh | null = null
  private ids = new Map<string, number>()
  private table: THREE.DataTexture
  private plain: THREE.CubeTexture
  private uniforms: Uniforms
  private count = 0
  private shown = 0
  private building: ReturnType<typeof bitByBit>
  /** Made, but not in the scene until its shaders are ready. */
  private coming: THREE.BatchedMesh | null = null
  private gone = false
  nearest = Infinity

  constructor(private stage: Stage, private room: number) {
    this.table = new THREE.DataTexture(new Float32Array(room * 16), 4, room, THREE.RGBAFormat, THREE.FloatType)
    this.table.needsUpdate = true
    const plain = this.plain = new THREE.CubeTexture(Array.from({ length: 6 }, () => new ImageData(1, 1)))
    plain.needsUpdate = true
    this.uniforms = { uFleet: { value: this.table }, uBlink: { value: 0 }, uCube: { value: plain }, uPlates: { value: null } }
    this.building = bitByBit(this.build())
  }

  /** One solid at a time, so nobody waits for the whole lot. */
  private *build(): Generator<undefined, void> {
    const { scene, camera, renderer, tier } = this.stage
    const shapes: [string, Shape][] = []
    for (const name of MODELS) for (const fine of [false, true]) {
      if (fine && tier === 'low' && !CLOSE_UP.has(name)) continue
      shapes.push([`${name} ${fine}`, yield* drawModel(name, fine)])
    }
    const rich = tier !== 'low'
    if (rich) this.uniforms.uPlates.value = platePicture()
    const corners = shapes.reduce((sum, [, shape]) => sum + shape.position.length / 3, 0)
    const mesh = this.coming = new THREE.BatchedMesh(this.room, corners, 0, bodywork(this.uniforms, rich))
    for (const [name, { position, normal, aPaint, aSort, aHub }] of shapes) {
      const geometry = new THREE.BufferGeometry()
        .setAttribute('position', new THREE.BufferAttribute(position, 3)).setAttribute('normal', new THREE.BufferAttribute(normal, 4, true))
        .setAttribute('aPaint', new THREE.BufferAttribute(aPaint, 4, true)).setAttribute('aSort', new THREE.BufferAttribute(aSort, 4)).setAttribute('aHub', new THREE.BufferAttribute(aHub, 4))
      this.ids.set(name, mesh.addGeometry(geometry))
      yield
    }
    for (let i = 0; i < this.room; i++) mesh.setVisibleAt(mesh.addInstance(0), false)
    mesh.sortObjects = mesh.frustumCulled = false
    mesh.receiveShadow = rich
    mesh.customDepthMaterial = shadework(this.uniforms)
    yield undefined
    // Shaders are got ready out of sight, and it joins the scene when they are.
    const ready = () => {
      if (this.gone || this.mesh) return
      scene.add(mesh)
      this.mesh = mesh
      this.coming = null
    }
    renderer.compileAsync(mesh, camera, scene).then(ready, ready)
  }

  /** Draws one more, or says there is no room. */
  add(name: string, matrix: THREE.Matrix4, vehicle: Vehicle | null, lift: number, distance: number) {
    const { mesh } = this
    const id = this.ids.get(name)
    if (!mesh || id === undefined || this.count === this.room) return false
    const i = this.count++
    mesh.setGeometryIdAt(i, id)
    mesh.setMatrixAt(i, matrix)
    if (i >= this.shown) mesh.setVisibleAt(i, true)
    const data = this.table.image.data as Float32Array
    const o = i * 16
    if (vehicle) {
      const { body, second } = vehicle
      data[o] = body.r; data[o + 1] = body.g; data[o + 2] = body.b; data[o + 3] = vehicle.dust
      data[o + 4] = second.r; data[o + 5] = second.g; data[o + 6] = second.b; data[o + 7] = vehicle.plate
      data[o + 8] = vehicle.travelled % 1000; data[o + 9] = vehicle.steer; data[o + 10] = vehicle.brake; data[o + 11] = vehicle.extra
      data[o + 12] = vehicle.signal; data[o + 13] = vehicle.crew ? 1 : 0; data[o + 14] = vehicle.lit ? 1 : 0
      this.nearest = Math.min(this.nearest, distance)
    } else {
      data.fill(0, o, o + 16)
      data[o + 3] = 0.4; data[o + 9] = lift; data[o + 14] = 1
      // The inside of the bus has its lights on.
      if (name.startsWith('coach')) {
        data[o + 7] = 2
        data[o + 13] = -1
      }
    }
    return true
  }

  finish(shadows: boolean, blink: number) {
    if (!this.mesh) {
      this.building()
      return
    }
    const { mesh, count, uniforms } = this
    for (let i = count; i < this.shown; i++) mesh.setVisibleAt(i, false)
    this.shown = count
    mesh.visible = count > 0
    mesh.castShadow = shadows && this.nearest < 55
    this.table.needsUpdate = true
    uniforms.uBlink.value = blink
    if (skylight.cube.value) uniforms.uCube.value = skylight.cube.value
    this.count = 0
    this.nearest = Infinity
  }

  dispose() {
    if (this.gone) return
    this.gone = true
    this.table.dispose()
    this.plain.dispose()
    this.uniforms.uPlates.value?.dispose()
    const mesh = this.mesh ?? this.coming
    if (!mesh) return
    mesh.removeFromParent()
    mesh.dispose()
    mesh.customDepthMaterial?.dispose();
    (mesh.material as THREE.Material).dispose()
  }
}

/** Everything too far off to need detail, all kinds in one draw. */
class Distance {
  readonly mesh: THREE.InstancedMesh
  private dims: THREE.InstancedBufferAttribute
  private cab: THREE.InstancedBufferAttribute
  private body: THREE.InstancedBufferAttribute
  private roof: THREE.InstancedBufferAttribute
  private glass: THREE.InstancedBufferAttribute
  private count = 0

  constructor(material: THREE.Material) {
    const geometry = new THREE.BufferGeometry()
    const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed()
    const corners = box.getAttribute('position').count
    const repeat = (name: 'position' | 'normal') => {
      const from = box.getAttribute(name).array
      const all = new Float32Array(from.length * 4)
      for (let i = 0; i < 4; i++) all.set(from, i * from.length)
      return new THREE.BufferAttribute(all, 3)
    }
    geometry.setAttribute('position', repeat('position'))
    geometry.setAttribute('normal', repeat('normal'))
    geometry.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(corners * 4).map((_, i) => Math.floor(i / corners)), 1))
    this.dims = instanced(geometry, 'aDims', 4, FAR_ROOM)
    this.cab = instanced(geometry, 'aCab', 4, FAR_ROOM)
    this.body = instanced(geometry, 'aBody', 3, FAR_ROOM)
    this.roof = instanced(geometry, 'aRoof', 3, FAR_ROOM)
    this.glass = instanced(geometry, 'aGlass', 3, FAR_ROOM)
    this.mesh = new THREE.InstancedMesh(geometry, material, FAR_ROOM)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
  }

  add(vehicle: Vehicle, matrix: THREE.Matrix4) {
    if (this.count === FAR_ROOM) return
    const i = this.count++
    const { length, width, height } = SIZE[vehicle.kind]
    const { belt, from, to, slim, rider } = FAR[vehicle.kind]
    matrix.toArray(this.mesh.instanceMatrix.array, i * 16)
    this.dims.setXYZW(i, width * slim, length, height, height * belt)
    // The model faces -z, so the front of the cab is at the negative end.
    this.cab.setXYZW(i, -from, -to, rider ? 0 : (vehicle.kind === 'lorry' || vehicle.kind === 'tanker') ? 0.1 : 0.8, rider || (vehicle.kind === 'lorry' || vehicle.kind === 'tanker') ? 0 : 1)
    vehicle.body.toArray(this.body.array, i * 3)
    if (rider) {
      this.glass.setXYZ(i, vehicle.second.r, vehicle.second.g, vehicle.second.b)
      this.roof.setXYZ(i, 0.03, 0.025, 0.02)
    } else {
      if (vehicle.kind === 'lorry' || vehicle.kind === 'tanker') this.glass.setXYZ(i, vehicle.second.r * 0.8, vehicle.second.g * 0.8, vehicle.second.b * 0.8)
      else this.glass.setXYZ(i, 0.012, 0.02, 0.027)
      if (vehicle.kind === 'auto') this.roof.setXYZ(i, 0.015, 0.015, 0.017)
      else vehicle.body.toArray(this.roof.array, i * 3)
    }
  }

  finish() {
    const { mesh, count } = this
    mesh.visible = count > 0
    mesh.count = count
    if (count) for (const attribute of [mesh.instanceMatrix, this.dims, this.cab, this.body, this.roof, this.glass]) send(attribute, count)
    this.count = 0
  }
}

/** Soft shadows underneath, and headlamps on the tarmac in front. One draw for both. */
class Floor {
  readonly mesh: THREE.InstancedMesh
  private kind: THREE.InstancedBufferAttribute
  private count = 0
  private room = 700

  constructor() {
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.kind = instanced(geometry, 'aKind', 1, this.room)
    this.mesh = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      // Colour is added and what is behind is dimmed by alpha, so one pass can both darken and light the road.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: `attribute float aKind;varying vec3 vAt;varying float vFar;void main(){vAt=vec3(uv*2.-1.,aKind);
        vec4 m=modelViewMatrix*instanceMatrix*vec4(position,1.);vFar=smoothstep(700.,60.,-m.z);gl_Position=projectionMatrix*m;}`,
      fragmentShader: `varying vec3 vAt;varying float vFar;void main(){vec2 p=abs(vAt.xy);
        if(vAt.z<=0.){vec2 q=smoothstep(vec2(1.),vec2(.45),p);gl_FragColor=vec4(0.,0.,0.,q.x*q.y*.55*vFar);}
        else{float t=vAt.y*.5+.5,spread=.25+.75*t;float beam=smoothstep(spread,0.,p.x)*smoothstep(0.,.07,t)*pow(1.-t,1.3);
          gl_FragColor=vec4(vec3(.42,.37,.27)*beam*vAt.z*vFar,0.);}}`,
    }), this.room)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -5
  }

  /** `beam` is how bright a patch of lamplight is, or 0 for a shadow. */
  add(x: number, y: number, z: number, yaw: number, width: number, length: number, beam: number) {
    if (this.count === this.room) return
    const i = this.count++
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
    const e = this.mesh.instanceMatrix.array
    const o = i * 16
    e[o] = cos * width; e[o + 1] = 0; e[o + 2] = -sin * width; e[o + 3] = 0
    e[o + 4] = 0; e[o + 5] = 1; e[o + 6] = 0; e[o + 7] = 0
    e[o + 8] = sin * length; e[o + 9] = 0; e[o + 10] = cos * length; e[o + 11] = 0
    e[o + 12] = x; e[o + 13] = y + 0.035; e[o + 14] = z; e[o + 15] = 1
    this.kind.setX(i, beam)
  }

  finish() {
    this.mesh.visible = this.count > 0
    this.mesh.count = this.count
    if (this.count) {
      send(this.mesh.instanceMatrix, this.count)
      send(this.kind, this.count)
    }
    this.count = 0
  }
}

/** Points of light for lamps after dark, and what the wheels throw up in the wet. */
class Sparks {
  readonly points: THREE.Points
  private at: THREE.BufferAttribute
  private look: THREE.BufferAttribute
  private tone: THREE.BufferAttribute
  private count = 0

  constructor(private room: number, additive: boolean) {
    const geometry = new THREE.BufferGeometry()
    const make = (size: number) => new THREE.BufferAttribute(new Float32Array(room * size), size).setUsage(THREE.DynamicDrawUsage)
    this.at = make(3)
    this.look = make(4)
    this.tone = make(4)
    geometry.setAttribute('position', this.at)
    geometry.setAttribute('aLook', this.look)
    geometry.setAttribute('aTone', this.tone)
    this.points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uHeight: { value: 600 } },
      // Lamps are brightest head on. Far ones never shrink below a pixel or two, so the road stays a string of lights.
      vertexShader: `attribute vec4 aLook,aTone;uniform float uHeight;varying vec4 vTone;void main(){
        vec4 m=modelViewMatrix*vec4(position,1.);vec3 to=normalize(cameraPosition-position);
        float facing=aLook.w>.5?mix(.75,1.,abs(to.y))*smoothstep(-.1,.5,dot(normalize(to.xz+1e-4),aLook.xz)):1.;
        vTone=vec4(aTone.rgb,aTone.a*facing*smoothstep(1500.,300.,-m.z));
        gl_Position=projectionMatrix*m;gl_PointSize=min(220.,max(${additive ? '3.4' : '0.'},aLook.y*uHeight*projectionMatrix[1][1]*.5/-m.z));
        if(vTone.a<.01)gl_PointSize=0.;}`,
      fragmentShader: `varying vec4 vTone;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;
        ${additive ? 'float g=pow(1.-d,3.)+smoothstep(.22,.0,d);' : 'float g=(1.-d)*(1.-d);'}gl_FragColor=vec4(vTone.rgb,vTone.a*g);}`,
    }))
    this.points.frustumCulled = false
  }

  add(x: number, y: number, z: number, size: number, fx: number, fz: number, facing: boolean, r: number, g: number, b: number, a: number) {
    if (this.count === this.room) return
    const i = this.count++
    this.at.setXYZ(i, x, y, z)
    this.look.setXYZW(i, fx, size, fz, facing ? 1 : 0)
    this.tone.setXYZW(i, r, g, b, a)
  }

  finish(height: number) {
    this.points.visible = this.count > 0
    this.points.geometry.setDrawRange(0, this.count)
    const material = this.points.material as THREE.ShaderMaterial
    material.uniforms.uHeight.value = height
    if (this.count) for (const attribute of [this.at, this.look, this.tone]) send(attribute, this.count)
    this.count = 0
  }
}

/** Where the lamps are: how far to each side, how high, and how far in front of and behind the origin. */
const LAMPS: Record<Kind, { head: number; tail: number; up: number; front: number; rear: number }> = {
  auto: { head: 0.27, tail: 0.5, up: 0.8, front: 1.32, rear: 1.4 }, share: { head: 0.52, tail: 0.68, up: 0.85, front: 1.96, rear: 1.98 },
  bus: { head: 0.86, tail: 1.05, up: 0.85, front: 5.38, rear: 5.37 }, tempo: { head: 0.62, tail: 0.84, up: 0.95, front: 2.84, rear: 2.86 },
  lorry: { head: 0.82, tail: 0.95, up: 0.92, front: 4.24, rear: 4.26 }, tanker: { head: 0.82, tail: 0.95, up: 0.92, front: 3.8, rear: 3.8 },
  car: { head: 0.62, tail: 0.67, up: 0.72, front: 1.94, rear: 1.95 },
  motorbike: { head: 0, tail: 0, up: 0.88, front: 0.64, rear: 0.9 }, scooter: { head: 0, tail: 0, up: 0.95, front: 0.6, rear: 0.99 },
  cycle: { head: 0, tail: 0, up: 0.92, front: 0.59, rear: 0.76 }, buggy: { head: 0.4, tail: 0.5, up: 0.68, front: 1.22, rear: 2.31 },
}

type Reach = { fine: number; fineRoom: number; plain: number; room: number; far: number }
/** How near a vehicle has to be for each model, in metres, and how many may have one at once. */
const REACH: Record<Stage['tier'], Reach> = {
  low: { fine: 3, fineRoom: 1, plain: 60, room: 14, far: 330 },
  mid: { fine: 26, fineRoom: 14, plain: 95, room: 44, far: 620 },
  high: { fine: 42, fineRoom: 30, plain: 150, room: 84, far: 1100 },
}
/** On a slow device only the thing you are sitting on is worth the fine model. */
const CLOSE_UP = new Set<Kind | Prop>(['cycle', 'scooter', 'buggy'])

type Entry = { vehicle: Vehicle | null; prop: Prop; x: number; y: number; z: number; yaw: number; lift: number; wide: number; size: number; distance: number }

/** Draws every vehicle in the world. Call `show` for each one, then `finish`, every frame. */
export class Fleet {
  private garage: Garage
  private distance: Distance
  private floor = new Floor()
  private lamps = new Sparks(LAMP_ROOM, true)
  private spray = new Sparks(SPRAY.vehicles * SPRAY.drops, false)
  private reach: Reach
  private splashing = 0
  private entries: Entry[] = []
  private order: Entry[] = []
  private count = 0
  private matrix = new THREE.Matrix4()
  private turn = new THREE.Quaternion()
  private euler = new THREE.Euler()
  private at = new THREE.Vector3()
  private size = new THREE.Vector3(1, 1, 1)
  private drawing = new THREE.Vector2()
  private ahead = new THREE.Vector3()

  constructor(private stage: Stage) {
    this.reach = REACH[stage.tier]
    this.garage = new Garage(stage, this.reach.room)
    this.distance = new Distance(boxwork())
    stage.scene.add(this.distance.mesh, this.floor.mesh, this.lamps.points, this.spray.points)
  }

  private enter(x: number, y: number, z: number) {
    const { camera } = this.stage
    const [dx, dy, dz] = [x - camera.position.x, y - camera.position.y, z - camera.position.z]
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
    // Behind you, and too far back for its shadow to reach into the picture.
    if (distance > this.reach.far || dx * this.ahead.x + dy * this.ahead.y + dz * this.ahead.z < -18) return null
    const entry = this.entries[this.count] ??= { vehicle: null, prop: 'boom', x: 0, y: 0, z: 0, yaw: 0, lift: 0, wide: 1, size: 1, distance: 0 }
    // Nearest first, kept in order as they come in.
    let i = this.count++
    for (; i > 0 && this.order[i - 1].distance > distance; i--) this.order[i] = this.order[i - 1]
    this.order[i] = entry
    entry.x = x
    entry.y = y
    entry.z = z
    entry.distance = distance
    return entry
  }

  /** Anything near you can be seen. Until then nobody should bump into it, or get on. */
  get ready() {
    return this.garage.mesh !== null
  }

  /** `size` shrinks a vehicle as it comes and goes at the far ends of the road. */
  show(vehicle: Vehicle, size = 1) {
    const entry = this.enter(vehicle.x, vehicle.y, vehicle.z)
    if (!entry) return
    entry.vehicle = vehicle
    entry.yaw = vehicle.yaw
    entry.size = size
  }

  /** Something that is not a vehicle but stands among them. `wide` stretches it across, `lift` raises an arm. */
  place(prop: Prop, x: number, y: number, z: number, yaw: number, wide = 1, lift = 0) {
    const entry = this.enter(x, y, z)
    if (!entry) return
    Object.assign(entry, { vehicle: null, prop, yaw, wide, lift, size: 1 })
  }

  private draw(entry: Entry, fine: boolean) {
    const { x, y, z, yaw, vehicle, size, distance } = entry
    this.at.set(x, y, z)
    if (!vehicle) {
      this.matrix.compose(this.at, this.turn.setFromEuler(this.euler.set(0, yaw, 0, 'YXZ')), this.size.set(entry.wide, 1, 1))
      if (!this.garage.add(`${entry.prop} ${fine}`, this.matrix, null, entry.lift, distance)) this.garage.add(`${entry.prop} false`, this.matrix, null, entry.lift, distance)
      return
    }
    this.matrix.compose(this.at, this.turn.setFromEuler(this.euler.set(vehicle.pitch, yaw, vehicle.lean, 'YXZ')), this.size.setScalar(size))
    const isNear = distance <= this.reach.plain && this.garage.add(`${vehicle.kind} ${fine}`, this.matrix, vehicle, 0, distance)
    // A cycle is all gaps: as boxes it would look worse than nothing. Nor is a box any good close by, while the models are still being made.
    if (!isNear && (vehicle.kind === 'cycle' || (distance < 30 && !this.garage.mesh))) return
    if (!isNear) this.distance.add(vehicle, this.matrix)
    this.trim(vehicle, size, distance)
  }

  /** What goes with a vehicle: its shadow, its lights, and the water its wheels throw up. */
  private trim(vehicle: Vehicle, size: number, distance: number) {
    const { air, time } = this.stage
    const { kind, x, y, z, yaw } = vehicle
    const { length, width, back } = SIZE[kind]
    const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)]
    const [mx, mz] = [x - fx * back, z - fz * back]
    if (distance < 420) this.floor.add(mx, y, mz, yaw, (width + 0.35) * size, (length + 0.4) * size, 0)

    const dark = Math.max(air.night, air.rain * 0.5)
    const { head, tail, up, front, rear } = LAMPS[kind]
    if (vehicle.lit && dark > 0.25) {
      const pairs = head && distance < 260 ? 2 : 1
      for (let i = 0; i < pairs; i++) {
        const side = pairs === 1 ? 0 : i ? -1 : 1
        const glare = kind === 'cycle' ? 0.35 : 1
        this.lamps.add(x + fx * front + fz * side * head, y + up, z + fz * front - fx * side * head, 1.5 * glare, fx, fz, true, 1, 0.9, 0.7, 0.75 * dark * glare)
        this.lamps.add(x - fx * rear + fz * side * tail, y + up, z - fz * rear - fx * side * tail, 0.7 + vehicle.brake * 0.5, -fx, -fz, true, 1, 0.09, 0.04, (0.5 + 0.4 * vehicle.brake) * dark)
      }
      if (distance < 420 && dark > 0.25) {
        const throwing = kind === 'cycle' ? 5 : 13
        const middle = front - 0.4 + throwing / 2
        this.floor.add(x + fx * middle, y + 0.02, z + fz * middle, yaw, kind === 'cycle' ? 1.6 : width * 2.6, throwing, kind === 'cycle' ? 0.5 : dark)
      }
    } else if (vehicle.brake > 0.5 && distance < 120) {
      for (const side of tail ? [1, -1] : [0]) {
        this.lamps.add(x - fx * rear + fz * side * tail, y + up, z - fz * rear - fx * side * tail, 0.55, -fx, -fz, true, 1, 0.08, 0.03, 0.45)
      }
    }

    if (air.wet > 0.2 && vehicle.speed > 3.5 && distance < 70 && this.splashing < SPRAY.vehicles) {
      this.splashing++
      const force = air.wet * Math.min(1, vehicle.speed / 12)
      for (let i = 0; i < SPRAY.drops; i++) {
        const age = (time * 1.9 + i / SPRAY.drops) % 1
        const side = (i % 2 ? 1 : -1) * (width * 0.42 + age * 0.5)
        const behind = length * 0.32 + back + age * vehicle.speed * 0.34
        this.spray.add(x - fx * behind + fz * side, y + 0.18 + age * (1.5 - age) * 1.3 * force, z - fz * behind - fx * side,
          (0.5 + age * 1.9) * (width / 2 + 0.3), 0, 0, false, 0.86, 0.88, 0.9, 0.42 * force * (1 - age))
      }
    }
  }

  finish() {
    const { air, renderer, tier, time, still } = this.stage
    const { fine, fineRoom } = this.reach
    for (let i = 0, left = fineRoom; i < this.count; i++) {
      const entry = this.order[i]
      const close = left > 0 && entry.distance < fine && (tier !== 'low' || CLOSE_UP.has(entry.vehicle?.kind ?? entry.prop))
      if (close) left--
      this.draw(entry, close)
    }
    this.count = this.splashing = 0
    renderer.getDrawingBufferSize(this.drawing)
    this.garage.finish(tier !== 'low' && air.night < 0.9, still || (time * 1.45) % 1 < 0.52 ? 1 : 0)
    this.distance.finish()
    this.floor.finish()
    this.lamps.finish(this.drawing.y)
    this.spray.finish(this.drawing.y)
    this.stage.camera.getWorldDirection(this.ahead)
  }

  dispose() {
    this.garage.dispose()
    for (const { geometry, material } of [this.distance.mesh, this.floor.mesh, this.lamps.points, this.spray.points]) {
      geometry.dispose();
      (material as THREE.Material).dispose()
    }
  }
}
