import * as THREE from 'three'
import { NOISE } from './materials'

const RAD = Math.PI / 180
/** Kalavakkam. Indian time is set for 82.5 E, so the sun runs about nine minutes late here. */
const LATITUDE = 12.75 * RAD
const LONGITUDE = 80.2
const TILT = 23.44 * RAD
const MONTH = 29.530588853

/** One unit of the cloud pattern is this many metres of ground, as if the cloud base were about 700 m up. */
const CLOUD_SCALE = 0.0016

/**
 * The sky, for anything that wants to reflect it or stand in a puddle. Hand these to a material as uniforms:
 * they are the same objects for the life of the page and are kept up to date by the weather.
 *
 * `cube` is a small picture of the whole sky (sun, moon, cloud and all) in linear light, before tone mapping,
 * redrawn about twice a second. Look it up with a world-space direction, `textureCube(uSky, reflect(-view, normal))`,
 * and add the result to a surface's outgoing light scaled by how mirror-like it is; a bias of 2 to 4 blurs it for
 * rough things. On a built-in material, `material.envMap = skylight.cube.value` does the same.
 * `puddle` is 0 to 1: how much standing water there is. It lags behind `air.wet` and outlasts it.
 */
export const skylight = {
  cube: { value: null as THREE.CubeTexture | null },
  puddle: { value: 0 },
}

// Every lit material is dimmed where a cloud stands between it and the sun. The numbers ride on a uniform
// shared by all of them: x and y place the cloud field, z is how much of it is cloud, w how dark its shadow is.
const cloudShade = new Float32Array(4)
const SHADED = 'uniform vec4 uCloudShade;'
if (!THREE.ShaderChunk.lights_pars_begin.includes(SHADED)) {
  for (const kind of ['lambert', 'phong', 'standard', 'physical', 'toon'] as const) THREE.ShaderLib[kind].uniforms.uCloudShade = { value: cloudShade }
  THREE.ShaderChunk.lights_pars_begin += /* glsl */ `
    ${SHADED}
    float cloudHash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float cloudNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(cloudHash(i),cloudHash(i+vec2(1,0)),f.x),mix(cloudHash(i+vec2(0,1)),cloudHash(i+vec2(1,1)),f.x),f.y);}
    float cloudShadow(vec3 seen){
      if(uCloudShade.w<=0.)return 1.;
      vec2 p=(cameraPosition+seen*mat3(viewMatrix)).xz*${CLOUD_SCALE}+uCloudShade.xy;
      float n=cloudNoise(p)*.45+cloudNoise(p*2.6+17.)*.35+cloudNoise(p*6.1+31.)*.2;
      return 1.-uCloudShade.w*smoothstep(uCloudShade.z,uCloudShade.z+.12,n);
    }`
  const lit = 'getDirectionalLightInfo( directionalLight, directLight );'
  THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(lit, `${lit}\n\t\tdirectLight.color *= cloudShadow( geometryPosition );`)
}

export type Heavens = {
  sun: THREE.Vector3
  moon: THREE.Vector3
  /** 0 new, 0.5 full. */
  phase: number
  /** How far the stars have turned about the pole, in radians. */
  turn: number
}

function towards(into: THREE.Vector3, lean: number, angle: number) {
  const east = -Math.cos(lean) * Math.sin(angle)
  const north = Math.cos(LATITUDE) * Math.sin(lean) - Math.sin(LATITUDE) * Math.cos(lean) * Math.cos(angle)
  const up = Math.sin(LATITUDE) * Math.sin(lean) + Math.cos(LATITUDE) * Math.cos(lean) * Math.cos(angle)
  return into.set(east, up, -north)
}

/**
 * Where the sun and moon stand over the campus. `day` is the day of the year, `hour` the clock in Chennai and
 * `days` the time in days since 1970. The moon is the simple textbook one: right phase, about the right place.
 */
export function heavens(into: Heavens, day: number, hour: number, days: number) {
  const season = (2 * Math.PI * (day - 81)) / 365
  const late = 9.87 * Math.sin(2 * season) - 7.53 * Math.cos(season) - 1.5 * Math.sin(season)
  const angle = (hour + ((LONGITUDE - 82.5) * 4 + late) / 60 - 12) * 15 * RAD
  towards(into.sun, Math.asin(Math.sin(TILT) * Math.sin(season)), angle)
  const phase = (((days + 2440587.5 - 2451550.1) / MONTH) % 1 + 1) % 1
  const behind = phase * 2 * Math.PI
  towards(into.moon, Math.asin(Math.sin(TILT) * Math.sin(season + behind)), angle - behind)
  into.phase = phase
  into.turn = angle + season
  return into
}

type Key = {
  at: number
  sun: THREE.Color; power: number
  above: THREE.Color; below: THREE.Color; fill: number
  top: THREE.Color; horizon: THREE.Color; glow: THREE.Color; cloud: THREE.Color; shade: THREE.Color
  exposure: number
}
const COLOURS = ['sun', 'above', 'below', 'top', 'horizon', 'glow', 'cloud', 'shade'] as const

function key(at: number, sun: string, power: number, above: string, below: string, fill: number, top: string, horizon: string,
  glow: string, cloud: string, shade: string, exposure: number): Key {
  const c = (hex: string) => new THREE.Color(hex)
  return { at, sun: c(sun), power, above: c(above), below: c(below), fill, top: c(top), horizon: c(horizon), glow: c(glow), cloud: c(cloud), shade: c(shade), exposure }
}

/** The look of the sky by how high the sun is, in degrees. The one at 3 is the dusk everyone likes. */
const KEYS = [
  key(-16, '#ff7a4a', 0, '#666c84', '#2c2e36', 1.15, '#040713', '#0d1629', '#000000', '#1b2440', '#090d1a', 1.3),
  key(-8, '#ff7a4a', 0, '#6c7494', '#3a3a46', 1.45, '#0e1741', '#33457c', '#7c4868', '#3d4774', '#1b2145', 1.25),
  key(-3, '#ff8a5c', 1.2, '#9a94cc', '#775c4a', 1.8, '#262c66', '#e98a5c', '#ff8a4c', '#f59080', '#4c4474', 1.04),
  key(3, '#ff9a4e', 2.5, '#a9a6d6', '#8a6c4c', 2.1, '#343f77', '#f3a566', '#ffb45e', '#ffb58a', '#6a5a80', 1),
  key(12, '#ffc581', 2.9, '#bcc4e2', '#8c7a50', 1.85, '#3a6cb2', '#f0d3a8', '#ffd9a0', '#fff0da', '#b6b2c6', 0.95),
  key(30, '#fff1d8', 3.1, '#bcd8f4', '#8a8455', 1.7, '#2f74c4', '#c3dcef', '#fff3da', '#ffffff', '#cddae6', 0.92),
  key(54, '#fff9ee', 3.7, '#c2dcf8', '#938c5c', 1.5, '#2466bd', '#c8e0f2', '#fff7e6', '#ffffff', '#d0dce8', 0.9),
]
const DAWN = { horizon: new THREE.Color('#f0c0b6'), glow: new THREE.Color('#ffc8b0'), sun: new THREE.Color('#ffe2c0'), cloud: new THREE.Color('#ffd6d2') }
const MOONLIGHT = new THREE.Color('#c2cbe0')
const BOLT = new THREE.Color('#aebcff')
const TOWN = new THREE.Color('#2a2f3c')
const OVERHEAD = new THREE.Vector3(0.22, 1, 0.12).normalize()

const smooth = THREE.MathUtils.smoothstep
const lerp = THREE.MathUtils.lerp

function grey(colour: THREE.Color, scale: number, into: THREE.Color) {
  const g = (colour.r * 0.3 + colour.g * 0.5 + colour.b * 0.2) * scale
  return into.setRGB(g * 0.94, g, g * 1.07)
}

function add(into: THREE.Color, colour: THREE.Color, scale: number) {
  into.r += colour.r * scale
  into.g += colour.g * scale
  into.b += colour.b * scale
  return into
}

const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081)

/** What the renderer's tone mapping does to a colour, so fog can be given the colour the sky ends up. */
function onScreen(colour: THREE.Color, exposure: number, into: THREE.Color) {
  const k = exposure / 0.6
  const r = colour.r * k
  const g = colour.g * k
  const b = colour.b * k
  const x = fit(0.59719 * r + 0.35458 * g + 0.04823 * b)
  const y = fit(0.076 * r + 0.90834 * g + 0.01566 * b)
  const z = fit(0.0284 * r + 0.13383 * g + 0.83777 * b)
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return into.setRGB(clamp(1.60475 * x - 0.53108 * y - 0.07367 * z), clamp(-0.10208 * x + 1.10813 * y - 0.00605 * z), clamp(-0.00327 * x - 0.07276 * y + 1.07602 * z))
}

export type Weather = {
  cloud: number
  mist: number
  rain: number
  flash: number
  /** Where the lightning is. */
  bolt: THREE.Vector3
  /** 0 dry air to 1 sticky: how milky the distance is. */
  haze: number
  /** Like rain, but also counts rain that is on its way: it darkens the cloud before the first drop. */
  gloom: number
  /** 0 to 1, a rainbow opposite the sun. */
  bow: number
  wind: { x: number; z: number; power: number }
}

const FRAGMENT = /* glsl */ `
varying vec3 vDir;
uniform float uTime,uCover,uVeil,uStars,uBow,uFlash,uDusk,uHaze,uCirrus;
uniform vec2 uDrift,uMoonLook;
uniform vec3 uSun,uLight,uMoon,uBolt,uTop,uHorizon,uGlow,uCloud,uShade,uDisc,uHills,uSea;
uniform mat3 uTurn;
${NOISE}
void main(){
  vec3 d=normalize(vDir);float h=max(d.y,0.),s=max(dot(d,uSun),0.),up=smoothstep(0.,.08,h);
  vec2 level=normalize(d.xz+1e-5);
  vec3 c=mix(uHorizon,uTop,pow(smoothstep(0.,.62+.14*uHaze,h),.62+.1*uHaze));
  // The fog colour in sky.ts repeats this line for the horizon; change both together.
  c+=uGlow*(pow(s,7.)*.22+pow(s,60.)*.3+uDusk*pow(max(dot(level,normalize(uSun.xz+1e-5)),0.),2.)*exp(-h*7.)*.6);
  // The sea is a few kilometres east: its haze keeps the horizon paler that way.
  c+=uSea*pow(max(level.x,0.),3.)*exp(-h*16.);

  vec3 g=uTurn*d*110.,cell=floor(g);float k=hash21(cell.xy+cell.z*31.7);
  vec3 f=fract(g)-.5-(vec3(fract(k*13.1),fract(k*29.3),fract(k*47.7))-.5)*.6;
  float w=max(.17,(fwidth(g.x)+fwidth(g.y)+fwidth(g.z))*.45);
  c+=vec3(.86,.92,1.)*step(.93,k)*(.15+pow(fract(k*57.),5.)*3.5)*(1.-smoothstep(w*.3,w,length(f)))*(.75+.25*sin(uTime*2.3+k*90.))*uStars*up;

  float md=dot(d,uMoon);
  vec3 mr=normalize(cross(vec3(0.,1.,0.),uMoon)),mu=cross(uMoon,mr);
  vec2 mp=vec2(dot(d,mr),dot(d,mu))/.027;float m2=dot(mp,mp);
  if(md>0.&&m2<1.){
    vec3 n=mp.x*mr+mp.y*mu-sqrt(1.-m2)*uMoon;
    vec3 face=vec3(1.,.97,.9)*(.92-.3*smoothstep(.42,.62,fbm(mp*1.6+8.)));
    c=mix(c,max(c,face*uMoonLook.x),smoothstep(-.02,.14,dot(n,uSun))*(1.-smoothstep(.86,1.,m2))*uMoonLook.y*up);
  }
  c+=vec3(.5,.6,.9)*pow(max(md,0.),500.)*.12*uMoonLook.y*uStars;

  vec2 q=d.xz/(h+.14)*1.25+uDrift;
  float n=fbm(q),m=fbm(q*2.6+n*1.4+uTime*.004),thick=smoothstep(.6,1.,uCover);
  float lo=.83-.78*uCover;
  float cover=smoothstep(lo,lo+.27,n*.68+m*.36)*smoothstep(0.,mix(.3,.04,thick),h);
  float lit=.55+(m-.45)*1.7+pow(max(dot(d,uLight),0.),3.)*.35;
  #ifdef FINE
    // High, thin streaks that barely move, then the side of each cloud that faces the light.
    float wisp=fbm(d.xz/(h+.3)*vec2(.55,2.1)+uDrift*.3+7.);
    c=mix(c,mix(uCloud,uHorizon,.3),smoothstep(.56,.86,wisp)*smoothstep(.04,.4,h)*uCirrus*.38);
    lit+=(n-fbm(q+uLight.xz*.12))*2.6;
  #endif
  lit=mix(clamp(lit,0.,1.),clamp(.45+(n-.5)*1.1+(m-.5)*.5,0.,1.),thick);
  c=mix(c,mix(uShade,uCloud,lit),cover*mix(.86,1.,thick));
  c+=uDisc*cover*(1.-cover)*pow(s,10.)*.12*(1.-thick);
  c=mix(c,uDisc,smoothstep(.99955,.99985,s)*(1.-cover*mix(.6,1.,thick)));

  float ring=(degrees(acos(clamp(dot(d,-uSun),-1.,1.)))-39.8)/2.6;
  vec3 hue=clamp(abs(fract((1.-ring)*.78+vec3(0.,.6667,.3333))*6.-3.)-1.,0.,1.);
  c+=hue*smoothstep(0.,.2,ring)*(1.-smoothstep(.8,1.,ring))*smoothstep(0.,.12,h)*uBow*.11;
  c+=vec3(.7,.76,1.)*uFlash*pow(max(dot(level,uBolt.xz),0.),5.)*exp(-h*2.5)*(.5+cover)*smoothstep(0.,.1,h)*1.6;

  // Low hills along the western horizon, blue with distance.
  float west=atan(d.z,-d.x),near=1.-smoothstep(.7,1.45,abs(west));
  float ridge=(.005+.017*noise2(vec2(west*7.,3.))+.006*noise2(vec2(west*29.,9.)))*near;
  c=mix(c,uHills,(1.-smoothstep(ridge-.0022,ridge,d.y))*smoothstep(0.,ridge*.45,d.y)*near);

  c=mix(c,uHorizon,uVeil*mix(1.,.55,h));
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** The dome, the one light that is the sun or the moon, the fill light and the fog. */
export class Sky {
  readonly lamp = new THREE.DirectionalLight()
  /** Unit vector towards whatever is lighting the scene. */
  readonly direction = new THREE.Vector3(0.48, 0.74, 0.46).normalize()
  /** 0 in daylight, 1 once it is dark. */
  night = 0
  /** Degrees above the horizon. */
  sunHeight = 60
  /** How much of the sun gets through the cloud, 0 to 1. */
  shine = 1
  private fill = new THREE.HemisphereLight()
  private dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  readonly fog: THREE.FogExp2
  private now = key(0, '#fff', 0, '#fff', '#fff', 0, '#fff', '#fff', '#fff', '#fff', '#fff', 1)
  private drift = new THREE.Vector2()
  private tint = new THREE.Color()
  private view = new THREE.Vector3()
  private aim = new THREE.Vector3()
  private pole = new THREE.Vector3(0, Math.sin(LATITUDE), -Math.cos(LATITUDE))
  private spin = new THREE.Matrix4()
  private sea = new THREE.Color()

  private mirror = new THREE.Scene()
  private eyes: THREE.CubeCamera
  private picture: THREE.WebGLCubeRenderTarget
  private drawn = -1e9

  constructor(scene: THREE.Scene, private renderer: THREE.WebGLRenderer, private low: boolean) {
    this.fog = scene.fog = new THREE.FogExp2(0xffffff, 0.0012)
    const colours = ['uTop', 'uHorizon', 'uGlow', 'uCloud', 'uShade', 'uDisc', 'uHills', 'uSea']
    const vectors = ['uSun', 'uLight', 'uMoon', 'uBolt']
    const numbers = ['uTime', 'uCover', 'uVeil', 'uStars', 'uBow', 'uFlash', 'uDusk', 'uHaze', 'uCirrus']
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, defines: low ? {} : { FINE: 1 },
      uniforms: {
        ...Object.fromEntries(colours.map(name => [name, { value: new THREE.Color() }])),
        ...Object.fromEntries(vectors.map(name => [name, { value: new THREE.Vector3(0, 1, 0) }])),
        ...Object.fromEntries(numbers.map(name => [name, { value: 0 }])),
        uDrift: { value: new THREE.Vector2() }, uMoonLook: { value: new THREE.Vector2() }, uTurn: { value: new THREE.Matrix3() },
      },
      vertexShader: 'varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: FRAGMENT,
    }))
    this.dome.renderOrder = -200
    this.dome.frustumCulled = false
    this.lamp.castShadow = true
    this.lamp.shadow.mapSize.setScalar(low ? 1024 : 2048)
    const camera = this.lamp.shadow.camera
    camera.left = camera.bottom = -85
    camera.right = camera.top = 85
    camera.near = 10
    camera.far = 620
    this.lamp.shadow.bias = -0.0006
    this.lamp.shadow.normalBias = 0.3
    scene.add(this.dome, this.lamp, this.lamp.target, this.fill)

    this.picture = new THREE.WebGLCubeRenderTarget(low ? 32 : 64, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    this.eyes = new THREE.CubeCamera(1, 5000, this.picture)
    const copy = new THREE.Mesh(this.dome.geometry, this.dome.material)
    copy.frustumCulled = false
    this.mirror.add(copy)
    skylight.cube.value = this.picture.texture
  }

  dispose() {
    this.picture.dispose()
    // Another world may have hung up its own by now.
    if (skylight.cube.value !== this.picture.texture) return
    skylight.cube.value = null
    cloudShade[3] = 0
  }

  private blend(height: number) {
    const now = this.now
    let i = 1
    while (i < KEYS.length - 1 && KEYS[i].at < height) i++
    const a = KEYS[i - 1]
    const b = KEYS[i]
    const t = THREE.MathUtils.clamp((height - a.at) / (b.at - a.at), 0, 1)
    for (const name of COLOURS) now[name].lerpColors(a[name], b[name], t)
    now.power = lerp(a.power, b.power, t)
    now.fill = lerp(a.fill, b.fill, t)
    now.exposure = lerp(a.exposure, b.exposure, t)
    return now
  }

  /** Works out the whole look for this moment and sets the lights, dome and fog to match. */
  update(sky: Heavens, morning: boolean, weather: Weather, time: number, delta: number, camera: THREE.Camera, focus: THREE.Vector3) {
    const height = Math.asin(THREE.MathUtils.clamp(sky.sun.y, -1, 1)) / RAD
    const now = this.blend(height)
    const tint = this.tint
    const { cloud, mist, rain, flash, haze } = weather
    this.sunHeight = height
    this.night = 1 - smooth(height, -4, 6)

    if (morning) {
      const pink = 0.5 * smooth(height, -12, -5) * (1 - smooth(height, 6, 16))
      now.horizon.lerp(DAWN.horizon, pink)
      now.glow.lerp(DAWN.glow, pink)
      now.sun.lerp(DAWN.sun, pink)
      now.cloud.lerp(DAWN.cloud, pink * 0.7)
    }

    // Thick cloud turns everything the same grey and takes the sun away; rain darkens it further.
    const thick = smooth(cloud, 0.55, 1)
    const dim = 1 - 0.45 * weather.gloom
    this.shine = (1 - 0.12 * cloud) * (1 - 0.92 * thick)
    now.cloud.lerp(grey(now.cloud, 0.8 * dim, tint), thick)
    now.shade.lerp(grey(now.shade, 0.62 * dim, tint), thick)
    now.top.lerp(grey(now.horizon, 0.5 * dim, tint), thick * 0.9)
    now.horizon.lerp(grey(now.horizon, 0.78 * dim, tint), thick * 0.88)
    now.horizon.lerp(grey(now.horizon, 1.08, tint), Math.min(1, mist * 0.6 + haze * 0.2))
    now.top.lerp(now.horizon, haze * 0.05)
    now.glow.multiplyScalar(1 - 0.85 * thick)
    // Low cloud at night is lit from below by the town.
    for (const name of ['horizon', 'cloud', 'shade', 'top'] as const) add(now[name], TOWN, thick * this.night * (name === 'top' ? 0.5 : 1))
    now.above.lerp(grey(now.above, 1, tint), thick * 0.7)
    now.below.lerp(grey(now.below, 1, tint), thick * 0.4)
    add(now.horizon, BOLT, flash * 0.5)
    add(now.cloud, BOLT, flash * 0.9)
    add(now.shade, BOLT, flash * 0.5)

    // One light: the sun until it is well down, then the moon, or a faint glow from overhead on a moonless night.
    const moonUp = smooth(Math.asin(THREE.MathUtils.clamp(sky.moon.y, -1, 1)) / RAD, 0, 7)
    const full = (1 - Math.cos(sky.phase * 2 * Math.PI)) / 2
    const dark = smooth(-height, 7, 12)
    if (height > -6.5) {
      this.aim.copy(sky.sun)
      this.lamp.color.copy(now.sun)
      this.lamp.intensity = now.power * this.shine
    } else {
      this.aim.copy(sky.moon)
      this.aim.y = Math.max(this.aim.y, 0.14)
      this.aim.normalize().lerp(OVERHEAD, 1 - moonUp)
      this.lamp.color.copy(MOONLIGHT)
      this.lamp.intensity = dark * lerp(0.3, 0.35 + 0.75 * full, moonUp) * (1 - 0.7 * thick)
    }
    // Kept a little above the horizon so shadows stay a sensible length.
    this.aim.y = Math.max(this.aim.y, 0.075)
    this.direction.copy(this.aim).normalize()

    this.fill.color.copy(now.above)
    this.fill.groundColor.copy(now.below)
    this.fill.intensity = now.fill * (1 + 0.55 * thick * (1 - this.night)) * (1 - 0.22 * rain) + flash * 2.6
    this.renderer.toneMappingExposure = now.exposure

    const density = 0.001 + haze * 0.0004 + mist * mist * 0.013 + mist * 0.002 + rain * 0.0036 + thick * 0.0004
    const veil = Math.min(1, Math.max(0, density - 0.0014) / 0.007)
    this.fog.density = density
    camera.getWorldDirection(this.view)
    const s = Math.max(0, this.view.dot(sky.sun))
    const dusk = smooth(height, -15, -5) * (1 - smooth(height, 0, 9))
    const along = Math.max(0, (this.view.x * sky.sun.x + this.view.z * sky.sun.z) / (Math.hypot(this.view.x, this.view.z) * Math.hypot(sky.sun.x, sky.sun.z) + 1e-5))
    const sea = this.sea.copy(now.horizon).multiplyScalar(0.14 * (1 - thick))
    const east = Math.max(0, this.view.x / (Math.hypot(this.view.x, this.view.z) + 1e-5)) ** 3
    add(tint.copy(now.horizon), now.glow, s ** 7 * 0.22 + dusk * along * along * 0.6)
    add(tint, sea, east).lerp(now.horizon, veil)
    // three.js adds fog after tone mapping, so the fog is given the horizon as it ends up on screen.
    onScreen(tint, now.exposure, this.fog.color)

    const u = this.dome.material.uniforms
    u.uTop.value.copy(now.top)
    u.uHorizon.value.copy(now.horizon)
    u.uGlow.value.copy(now.glow)
    u.uCloud.value.copy(now.cloud)
    u.uShade.value.copy(now.shade)
    u.uSea.value.copy(sea)
    grey(now.horizon, 0.6, u.uHills.value).lerp(now.horizon, 0.42 + 0.3 * haze)
    u.uHaze.value = haze
    u.uCirrus.value = smooth(cloud, 0.08, 0.35) * (1 - thick)
    const low = 1 - smooth(height, 0, 14)
    u.uDisc.value.setRGB(4, lerp(3.88, 2.1, low), lerp(3.5, 0.9, low)).multiplyScalar(1 - 0.8 * veil)
    u.uSun.value.copy(sky.sun)
    u.uMoon.value.copy(sky.moon)
    u.uLight.value.copy(this.direction)
    u.uBolt.value.copy(weather.bolt)
    u.uMoonLook.value.set(lerp(0.95, 2.4, this.night), lerp(0.4, 1, this.night) * (1 - veil) * (1 - thick))
    u.uTurn.value.setFromMatrix4(this.spin.makeRotationAxis(this.pole, sky.turn))
    u.uTime.value = time
    u.uCover.value = cloud
    u.uVeil.value = veil
    u.uStars.value = dark * (1 - veil) * (1 - thick)
    u.uBow.value = weather.bow
    u.uFlash.value = flash
    u.uDusk.value = dusk
    const speed = 0.0018 + weather.wind.power * 0.0045
    this.drift.x -= weather.wind.x * speed * delta
    this.drift.y -= weather.wind.z * speed * delta
    // Clouds sit over the land, not on the camera: walk far enough and you pass under them.
    u.uDrift.value.set(this.drift.x + camera.position.x * CLOUD_SCALE, this.drift.y + camera.position.z * CLOUD_SCALE)
    const reach = 1.1 / Math.max(0.3, this.direction.y)
    cloudShade[0] = this.drift.x + this.direction.x * reach
    cloudShade[1] = this.drift.y + this.direction.z * reach
    cloudShade[2] = 0.88 - 0.72 * cloud
    cloudShade[3] = this.low ? 0 : 0.62 * (1 - thick) * smooth(cloud, 0.05, 0.3)

    const clock = performance.now()
    if (clock - this.drawn > 500) {
      this.drawn = clock
      this.eyes.update(this.renderer, this.mirror)
    }
    this.dome.position.copy(camera.position)
    // Move the shadow in whole steps so its edges don't crawl as you walk.
    this.lamp.target.position.set(Math.round(focus.x / 4) * 4, 0, Math.round(focus.z / 4) * 4)
    this.lamp.position.copy(this.lamp.target.position).addScaledVector(this.direction, 300)
  }
}
