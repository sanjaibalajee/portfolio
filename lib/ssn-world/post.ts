import * as THREE from 'three'
import { report } from './guard'
import { createLook, develop } from './post-look'
import { BRIGHT, DEVELOP, FINISH, GAPS, GROW, SHADE, SHRINK, SOFTEN, STREAK, VERTEX } from './post-shaders'
import type { Stage } from './stage'

/**
 * The finished picture. The scene is drawn once into a buffer, exactly as it would have been drawn to the screen;
 * the light each pixel stood for is worked back out, contact shade, glow and shafts are added to it as light, and it
 * is developed again like film, with a grade that follows the hour and the weather and a little smoothing and bite.
 * With every one of those at nothing the picture is the one the world draws without this file.
 */
export type Post = {
  /** Draws the finished frame. False when it could not: the caller should then draw plainly instead. */
  render: () => boolean
  /**
   * How much has been given up to keep frames quick. 0 is everything. One past the last drawn level (`levels - 1` when
   * the canvas smooths its own edges) is standing aside altogether: the world then draws plainly and this costs nothing.
   */
  readonly level: number
  readonly levels: number
  /** Stay at one level, or null to let it find its own. */
  hold: (level: number | null) => void
  /** Stand aside (true) so the world draws plainly, as it does without this file: for comparing, and for a settings switch. */
  rest: (aside: boolean) => void
  dispose: () => void
}

/** What one level draws: taps of contact shade, widths of glow, and shafts. Every level grades and smooths the picture. */
type Plan = { shade: number; glow: number; shafts: boolean }

const PLANS: Record<'mid' | 'high', Plan[]> = {
  high: [
    { shade: 10, glow: 6, shafts: true },
    { shade: 7, glow: 5, shafts: false },
    { shade: 0, glow: 4, shafts: false },
    { shade: 0, glow: 0, shafts: false },
  ],
  mid: [
    { shade: 7, glow: 5, shafts: false },
    { shade: 0, glow: 4, shafts: false },
    { shade: 0, glow: 0, shafts: false },
  ],
}
/** The level to start at: the first seconds are the busiest, so high begins without its dearest level and earns it. */
const START = { mid: 0, high: 1 }
/**
 * Samples per pixel in the scene's buffer, as an antialiased canvas has. The leaves are cut out by coverage and count
 * on them: in a plain buffer every leaf card draws solid to its corners and the trees go heavy.
 */
const SAMPLES = 4

/** Frames slower than this, in milliseconds, cost a level. */
const SLOW = 22
/** Contact shade looks this far around a point, in metres, and is not drawn past `SPAN` metres from the camera. */
const REACH = 1.3
const SPAN = 140
/** How dark the shade gets where a point is well hemmed in. */
const DARK = 9

type Uniforms = Record<string, THREE.IUniform>

function pass(fragmentShader: string, uniforms: Uniforms) {
  return new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, fog: false })
}

function buffer(width: number, height: number, options: THREE.RenderTargetOptions = {}) {
  return new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, ...options })
}

/**
 * three.js keeps its film curve and screen colours for the screen, and draws plain light into any other buffer, with
 * shaders built again for the purpose. The one exception is a buffer marked as a headset's, which it treats as a screen.
 * Marking the scene's buffer so keeps the fog, the see-through things and every material looking as they were tuned,
 * and uses the shaders the world has already built.
 */
function asScreen(target: THREE.WebGLRenderTarget, renderer: THREE.WebGLRenderer) {
  Object.assign(target, { isXRRenderTarget: true })
  target.texture.colorSpace = renderer.outputColorSpace
  return target
}

/** Null on the low tier and wherever the graphics chip cannot draw into a wide-range buffer (the glow needs one): the world then draws as it always did. */
export function createPost(stage: Stage): Post | null {
  const { renderer, scene, camera, air, tier } = stage
  if (tier === 'low') return null
  const gl = renderer.getContext()
  if (!renderer.capabilities.isWebGL2 || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null

  const plans = PLANS[tier]
  // With a canvas that smooths its own edges the plain picture is a sound one to fall back to, and is the last level.
  const last = plans.length - (gl.getContextAttributes()?.antialias ? 0 : 1)
  const look = createLook()
  const size = new THREE.Vector2()
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const triangle = new THREE.BufferGeometry()
  triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  const quad = new THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>(triangle)
  quad.frustumCulled = false
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  blank.needsUpdate = true

  const lens = { value: new THREE.Vector4() }
  const depth = { value: null as THREE.Texture | null }
  const time = { value: 0 }
  const shade = pass(SHADE, { tDepth: depth, uLens: lens, uTexel: { value: new THREE.Vector2() }, uReach: { value: REACH }, uSpan: { value: SPAN }, uDark: { value: DARK }, uTaps: { value: 8 } })
  const soften = pass(SOFTEN, { tMap: { value: null }, uStep: { value: new THREE.Vector2() } })
  const bright = pass(BRIGHT, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uGlow: { value: new THREE.Vector2() } })
  const shrink = pass(SHRINK, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } })
  const grow = pass(GROW, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } })
  grow.blending = THREE.CustomBlending
  grow.blendSrc = grow.blendDst = THREE.OneFactor
  const gaps = pass(GAPS, { tMap: { value: null }, tDepth: depth, uLens: lens, uSun: { value: new THREE.Vector3() }, uTexel: { value: new THREE.Vector2() } })
  const streak = pass(STREAK, { tMap: { value: null }, uSunAt: { value: new THREE.Vector2() }, uStride: { value: 0.1 } })
  const picture: Uniforms = {
    tMap: { value: null }, tDepth: depth, tShade: { value: blank }, tGlow: { value: blank }, tShafts: { value: blank }, uLens: lens,
    uShadeSize: { value: new THREE.Vector2(1, 1) }, uMix: { value: new THREE.Vector3() }, uBalance: { value: look.balance },
    uShadeTint: { value: look.shadeTint }, uLift: { value: look.lift }, uToe: { value: look.toe }, uGrade: { value: new THREE.Vector3() },
    uFog: { value: 0 },
  }
  const developed = pass(DEVELOP, picture)
  const finish = pass(FINISH, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uBite: { value: 0.3 }, uTime: time })
  const materials = [shade, soften, bright, shrink, grow, gaps, streak, developed, finish]

  // Buffers, made for the size being drawn and remade when it changes.
  let frame: THREE.WebGLRenderTarget | null = null
  let print: THREE.WebGLRenderTarget | null = null
  let shades: THREE.WebGLRenderTarget[] = []
  let glows: THREE.WebGLRenderTarget[] = []
  let rays: THREE.WebGLRenderTarget[] = []
  let widths = -1
  const all = () => [frame, print, ...shades, ...glows, ...rays].filter((target): target is THREE.WebGLRenderTarget => !!target)
  const clear = (targets: THREE.WebGLRenderTarget[]) => {
    for (const target of targets) target.dispose()
    return []
  }
  const release = () => {
    for (const target of all()) {
      target.depthTexture?.dispose()
      target.dispose()
    }
    frame = print = null
    shades = []
    glows = []
    rays = []
    widths = -1
  }
  const part = (width: number, height: number, by: number) => [Math.max(1, Math.round(width / by)), Math.max(1, Math.round(height / by))] as const

  const fit = (width: number, height: number, plan: Plan) => {
    if (!frame || frame.width !== width || frame.height !== height) {
      frame?.depthTexture?.dispose()
      frame?.dispose()
      const far = new THREE.DepthTexture(width, height)
      far.minFilter = far.magFilter = THREE.NearestFilter
      // Screen colours need no more than the screen's own eight bits, and smoothing a wider buffer costs twice as much.
      frame = asScreen(buffer(width, height, { type: THREE.UnsignedByteType, internalFormat: 'RGBA8', depthBuffer: true, depthTexture: far, samples: SAMPLES }), renderer)
      shades = clear(shades)
      glows = clear(glows)
      rays = clear(rays)
      widths = -1
    }
    if (!print || print.width !== width || print.height !== height) {
      print?.dispose()
      print = buffer(width, height, { type: THREE.UnsignedByteType })
    }
    if (!plan.shade) shades = clear(shades)
    else if (!shades.length) {
      shades = [0, 1].map(() => buffer(...part(width, height, 2), { format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }))
    }
    if (widths !== plan.glow) {
      widths = plan.glow
      glows = clear(glows)
      for (let i = 0, by = 2; i < plan.glow && Math.min(width, height) / by >= 4; i++, by *= 2) glows.push(buffer(...part(width, height, by)))
    }
    if (!plan.shafts) rays = clear(rays)
    else if (!rays.length) rays = [0, 1].map(() => buffer(...part(width, height, 4)))
  }

  // Stepping down when frames run long, and carefully back up when they have been smooth for a while.
  let level = START[tier]
  let held: number | null = null
  const pace = { last: 0, average: 16, best: 16, since: 0, calm: 0, wait: 10, raised: -100, clock: 0 }
  const govern = () => {
    const now = performance.now()
    const ms = now - pace.last
    pace.last = now
    if (held !== null || ms <= 0 || ms > 250) return
    const seconds = ms / 1000
    pace.clock += seconds
    pace.since += seconds
    pace.average += (ms - pace.average) * 0.06
    pace.best = Math.min(ms, pace.best + seconds * 0.4)
    if (pace.since < 1.2) return
    if (pace.average > SLOW && level < last) {
      // Falling straight after a rise means that level is too much for this machine: wait longer before trying it again.
      if (pace.clock - pace.raised < 10) pace.wait = Math.min(240, pace.wait * 2.5)
      level += pace.average > SLOW * 1.6 && level < last - 1 ? 2 : 1
      pace.since = pace.calm = 0
      pace.average = SLOW * 0.8
      return
    }
    const easy = pace.average < Math.min(Math.max(pace.best * 1.18, SLOW * 0.55), SLOW * 0.8)
    pace.calm = easy ? pace.calm + pace.since : 0
    pace.since = 0
    if (pace.calm < pace.wait || level === 0) return
    level -= 1
    pace.calm = 0
    pace.raised = pace.clock
  }

  const v = new THREE.Vector3()
  let warming = false
  let broken = false
  let resting = false

  const run = (material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) => {
    if (target) {
      // While the world warms up it draws one pixel at a time; there is no call to fill whole buffers for that.
      target.scissorTest = warming
      target.scissor.set(0, 0, warming ? 1 : target.width, warming ? 1 : target.height)
    }
    quad.material = material
    renderer.setRenderTarget(target)
    renderer.render(quad, flat)
  }
  const texel = (uniforms: Uniforms, of: THREE.WebGLRenderTarget, scale = 1) => (uniforms.uTexel.value as THREE.Vector2).set(scale / of.width, scale / of.height)

  const contactShade = (taps: number) => {
    const [a, b] = shades
    shade.uniforms.uTaps.value = taps
    texel(shade.uniforms, frame!)
    run(shade, a)
    soften.uniforms.tMap.value = a.texture
    soften.uniforms.uStep.value.set(1 / a.width, 0)
    run(soften, b)
    soften.uniforms.tMap.value = b.texture
    soften.uniforms.uStep.value.set(0, 1 / a.height)
    run(soften, a)
    picture.tShade.value = a.texture
    picture.uShadeSize.value.set(a.width, a.height)
  }

  const glow = () => {
    bright.uniforms.tMap.value = frame!.texture
    texel(bright.uniforms, frame!)
    // The look gives these as scene light; the picture's light comes back from film 1/0.6 brighter, as three.js exposes it.
    bright.uniforms.uGlow.value.set(look.threshold / 0.6, look.knee / 0.6)
    run(bright, glows[0])
    for (let i = 1; i < glows.length; i++) {
      shrink.uniforms.tMap.value = glows[i - 1].texture
      texel(shrink.uniforms, glows[i - 1])
      run(shrink, glows[i])
    }
    // Back up the sizes, each added onto the one above. The wide ones are kept quieter so the glow stays close to its source.
    renderer.autoClear = false
    for (let i = glows.length - 1; i > 0; i--) {
      grow.uniforms.tMap.value = glows[i].texture
      texel(grow.uniforms, glows[i], 0.5)
      grow.uniforms.uGain.value = 0.82
      run(grow, glows[i - 1])
    }
    renderer.autoClear = true
    picture.tGlow.value = glows[0].texture
  }

  /** True when the sun is in front of the camera and near enough the picture to send shafts into it. */
  const shafts = () => {
    v.copy(air.light).transformDirection(camera.matrixWorldInverse)
    if (v.z > -0.08) return 0
    const at = streak.uniforms.uSunAt.value as THREE.Vector2
    at.set(0.5 - (v.x / v.z / lens.value.z) * 0.5, 0.5 - (v.y / v.z / lens.value.w) * 0.5)
    const off = Math.max(Math.abs(at.x - 0.5), Math.abs(at.y - 0.5))
    const near = 1 - THREE.MathUtils.smoothstep(off, 0.6, 1.3)
    if (near <= 0) return 0
    const [a, b] = rays
    gaps.uniforms.tMap.value = frame!.texture
    gaps.uniforms.uSun.value.copy(v)
    texel(gaps.uniforms, frame!)
    run(gaps, a)
    streak.uniforms.tMap.value = a.texture
    streak.uniforms.uStride.value = 0.92 / 8
    run(streak, b)
    streak.uniforms.tMap.value = b.texture
    streak.uniforms.uStride.value = 0.92 / 64
    run(streak, a)
    picture.tShafts.value = a.texture
    return near
  }

  const draw = (plan: Plan) => {
    renderer.getDrawingBufferSize(size)
    fit(Math.max(1, size.x), Math.max(1, size.y), plan)
    const target = frame!
    develop(look, air)
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
    lens.value.set(camera.near, camera.far, half * camera.aspect, half)
    time.value = stage.still ? 0 : (stage.time * 60) % 64

    const counting = renderer.info.autoReset
    if (counting) renderer.info.reset()
    renderer.info.autoReset = false
    try {
      target.scissorTest = warming
      target.scissor.set(0, 0, warming ? 1 : target.width, warming ? 1 : target.height)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      depth.value = target.depthTexture
      picture.tMap.value = target.texture
      const mix = picture.uMix.value as THREE.Vector3
      mix.set(0, 0, 0)
      if (plan.shade && shades.length) {
        contactShade(plan.shade)
        mix.x = look.shade
      }
      if (plan.glow && glows.length) {
        glow()
        mix.y = look.glow
      }
      if (plan.shafts && rays.length && look.shafts > 0.01) mix.z = shafts() * look.shafts * 0.3
      picture.uFog.value = scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0
      ;(picture.uGrade.value as THREE.Vector3).set(look.saturation, look.contrast, look.vignette)
      run(developed, print)
      finish.uniforms.tMap.value = print!.texture
      texel(finish.uniforms, print!)
      finish.uniforms.uBite.value = look.bite
      run(finish, null)
    } finally {
      renderer.autoClear = true
      renderer.info.autoReset = counting
      renderer.setRenderTarget(null)
    }
  }

  const prepare = () => {
    renderer.getDrawingBufferSize(size)
    fit(Math.max(1, size.x), Math.max(1, size.y), plans[level])
    const scratch = buffer(1, 1)
    for (const material of materials) {
      quad.material = material
      renderer.setRenderTarget(material === finish ? null : scratch)
      renderer.compile(quad, flat)
    }
    scratch.dispose()
    renderer.setRenderTarget(null)
  }

  try {
    prepare()
  } catch (error) {
    renderer.setRenderTarget(null)
    report('the finished picture (starting)', error)
    return null
  }

  return {
    get level() {
      return held ?? level
    },
    levels: last + 1,
    hold(next) {
      held = next === null ? null : THREE.MathUtils.clamp(Math.round(next), 0, last)
    },
    rest(aside) {
      resting = aside
    },
    render() {
      if (broken || resting) return false
      warming = renderer.getScissorTest()
      if (!warming) govern()
      const plan = plans[held ?? level]
      if (!plan) {
        // Standing aside: the buffers go back too, and are made again if frames turn quick enough to return.
        if (frame) release()
        return false
      }
      try {
        draw(plan)
        return true
      } catch (error) {
        broken = true
        renderer.setRenderTarget(null)
        report('the finished picture', error)
        return false
      }
    },
    dispose() {
      renderer.setRenderTarget(null)
      release()
      for (const material of materials) material.dispose()
      triangle.dispose()
      blank.dispose()
    },
  }
}
