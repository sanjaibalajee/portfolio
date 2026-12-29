import * as THREE from 'three'
import { farLeaves, leafMaterial, leafSheet, leafShadow, plainLeaves, SHEET } from './land-leaves'
import { growModel, SHRUBS, TREES, type Model, type Species } from './land-trees'
import { shared } from './materials'

/** `broad`, `broad2` and `palm` are the old names for a rain tree, a neem and a royal palm, at their old sizes. */
export type PlantKind = Species | 'broad' | 'broad2' | 'palm'
const OLD: Record<string, [Species, number]> = { broad: ['rain', 0.62], broad2: ['neem', 0.95], palm: ['royal', 0.9] }

type Plant = { x: number; y: number; z: number; size: number; trunk: number }

/** Plants of one kind, kept as plain numbers so thousands cost little, and sorted into squares for quick lookup. */
class Stand {
  matrices: number[] = []
  colours: number[] = []
  cells = new Map<number, number[]>()

  get count() {
    return this.colours.length / 3
  }
}

const SQUARE = 40
const squareOf = (x: number, z: number) => (Math.floor(x / SQUARE) + 512) * 4096 + Math.floor(z / SQUARE) + 512
/** Trunks are kept in patches this many metres across, each under one number: asked many times a frame, so no strings are made. */
const PATCH = 6
const patchOf = (column: number, row: number) => (column + 2048) * 4096 + row + 2048
const isTree = (kind: Species): kind is (typeof TREES)[number] => (TREES as readonly string[]).includes(kind)
/** Trunk thickness at size 1, for bumping into. */
const GIRTH: Partial<Record<Species, number>> = { rain: 0.5, rain2: 0.5, neem: 0.34, neem2: 0.34, grove: 0.25, coconut: 0.3, royal: 0.34, fan: 0.3, date: 0.4, casuarina: 0.22 }

/** Metres over which a near tree dissolves into its far picture. Slow machines get a shorter stretch of dots. */
const BAND = 12
const dummy = new THREE.Object3D()
const tint = new THREE.Color()

export class Forest {
  private stands = new Map<Species, Stand>()
  private trunks = new Map<number, Plant[]>()
  private trees = 0
  /** The thickest trunk there is: nothing further off than this, plus your own width, can be touching you. */
  private thickest = 0

  add(kind: PlantKind, x: number, z: number, size: number, colour: THREE.ColorRepresentation, y = 0) {
    const [species, scale] = OLD[kind] ?? [kind as Species, 1]
    let stand = this.stands.get(species)
    if (!stand) this.stands.set(species, stand = new Stand())
    const grown = size * scale
    const chance = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, chance * 6.283, 0)
    // No two the same height, and the widest ones squat rather than tower.
    dummy.scale.set(grown, grown * (0.88 + ((chance * 7.3) % 1) * 0.26) * (isTree(species) ? Math.min(1.15, Math.max(0.75, grown ** -0.25)) : 1), grown)
    dummy.updateMatrix()
    const cell = stand.cells.get(squareOf(x, z))
    if (cell) cell.push(stand.count)
    else stand.cells.set(squareOf(x, z), [stand.count])
    stand.matrices.push(...dummy.matrix.elements)
    tint.set(colour)
    stand.colours.push(tint.r, tint.g, tint.b)
    if (!isTree(species)) return
    this.trees++
    const plant = { x, y, z, size: grown, trunk: (GIRTH[species] ?? 0.3) * grown }
    const key = patchOf(Math.floor(x / PATCH), Math.floor(z / PATCH))
    const trunks = this.trunks.get(key)
    if (trunks) trunks.push(plant)
    else this.trunks.set(key, [plant])
    this.thickest = Math.max(this.thickest, plant.trunk)
  }

  /** Is any trunk within `reach` metres, or `reach` plus its own thickness? Only the patches a circle that size can touch are looked in. */
  private near(x: number, z: number, reach: number, girth: number) {
    const span = reach + girth * this.thickest
    const right = Math.floor((x + span) / PATCH)
    const bottom = Math.floor((z + span) / PATCH)
    for (let column = Math.floor((x - span) / PATCH); column <= right; column++) for (let row = Math.floor((z - span) / PATCH); row <= bottom; row++) {
      const cell = this.trunks.get(patchOf(column, row))
      if (!cell) continue
      for (let i = 0; i < cell.length; i++) {
        const plant = cell[i]
        const dx = plant.x - x
        const dz = plant.z - z
        const room = reach + girth * plant.trunk
        if (room > 0 && dx * dx + dz * dz < room * room) return true
      }
    }
    return false
  }

  hits(x: number, z: number, radius: number) {
    return this.near(x, z, radius, 1)
  }

  /** True when a trunk stands within `gap` metres. For spacing out new planting. */
  crowded(x: number, z: number, gap: number) {
    return this.near(x, z, gap, 0)
  }

  get count() {
    return this.trees
  }

  /**
   * Near plants are real models, filled in around the camera as it moves. Far trees are pictures of those
   * same models, taken once at the start. One dissolves into the other over a few metres, so nothing pops.
   * Built a little at a time: call `next` until it is done, and the last value keeps the near ones round the camera.
   */
  *build(parent: THREE.Object3D, light: boolean): Generator<undefined, (camera: THREE.Vector3) => void> {
    // Slow machines get one shape of each tree, not two.
    if (light) for (const [twin, kind] of [['rain2', 'rain'], ['neem2', 'neem']] as const) this.fold(twin, kind)
    // Middling machines keep the look of the best ones with simpler shapes and less of the undergrowth.
    const spare = !light && shared.detail.value < 200
    const sheet = yield* leafSheet()
    yield
    const shrubReach = { value: light ? 40 : spare ? 90 : 150 }
    const treeLeaves = leafMaterial({ map: sheet, reach: shared.nearTrees, band: light ? BAND / 2 : BAND, soft: !light })
    const shrubLeaves = leafMaterial({ map: sheet, reach: shrubReach, band: 25, soft: !light })
    const shadow = leafShadow(sheet)
    const models = new Map<Species, Model>()
    const near: { stand: Stand; mesh: THREE.InstancedMesh; reach: { value: number }; room: number }[] = []

    for (const kind of [...TREES, ...SHRUBS]) {
      const stand = this.stands.get(kind)
      if (!stand?.count) continue
      const model = growModel(kind, !light && !spare)
      models.set(kind, model)
      const tree = isTree(kind)
      const room = Math.min(stand.count, tree ? (light ? 110 : spare ? 350 : 600) : light ? 380 : spare ? 3000 : 7000)
      const mesh = new THREE.InstancedMesh(model.geometry, tree ? treeLeaves : shrubLeaves, room)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.castShadow = !light && kind !== 'scrub'
      mesh.receiveShadow = true
      mesh.customDepthMaterial = shadow
      mesh.matrixAutoUpdate = false
      parent.add(mesh)
      near.push({ stand, mesh, reach: tree ? shared.nearTrees : shrubReach, room })
      yield
    }

    const far = yield* this.picture(sheet, models, light, light || spare)
    if (far) parent.add(far)
    this.stands.clear()

    const last = new THREE.Vector3(Infinity, 0, 0)
    const MARGIN = 3.5
    return (camera: THREE.Vector3) => {
      if (camera.distanceToSquared(last) < 6) return
      last.copy(camera)
      for (const { stand, mesh, reach, room } of near) {
        const span = reach.value + MARGIN
        const matrices = mesh.instanceMatrix.array as Float32Array
        const colours = mesh.instanceColor!.array as Float32Array
        let count = 0
        for (let cx = Math.floor((camera.x - span) / SQUARE); cx <= Math.floor((camera.x + span) / SQUARE); cx++) {
          for (let cz = Math.floor((camera.z - span) / SQUARE); cz <= Math.floor((camera.z + span) / SQUARE); cz++) {
            const cell = stand.cells.get((cx + 512) * 4096 + cz + 512)
            if (!cell) continue
            for (const i of cell) {
              const [dx, dy, dz] = [stand.matrices[i * 16 + 12] - camera.x, stand.matrices[i * 16 + 13] - camera.y, stand.matrices[i * 16 + 14] - camera.z]
              if (count >= room || dx * dx + dy * dy + dz * dz > span * span) continue
              for (let k = 0; k < 16; k++) matrices[count * 16 + k] = stand.matrices[i * 16 + k]
              for (let k = 0; k < 3; k++) colours[count * 3 + k] = stand.colours[i * 3 + k]
              count++
            }
          }
        }
        mesh.count = count
        mesh.visible = count > 0
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor!.needsUpdate = true
      }
    }
  }

  private fold(from: Species, into: Species) {
    const [source, target] = [this.stands.get(from), this.stands.get(into)]
    if (!source) return
    this.stands.delete(from)
    if (!target) return void this.stands.set(into, source)
    const first = target.count
    for (const value of source.matrices) target.matrices.push(value)
    for (const value of source.colours) target.colours.push(value)
    for (const [key, cell] of source.cells) target.cells.set(key, (target.cells.get(key) ?? []).concat(cell.map(i => i + first)))
  }

  /** Every tree as two flat pictures, in one draw call. The pictures are taken the first time it is drawn. */
  private *picture(sheet: THREE.Texture, models: Map<Species, Model>, light: boolean, single: boolean): Generator<undefined, THREE.Mesh | null> {
    const kinds = TREES.filter(kind => models.has(kind) && this.stands.get(kind)?.count)
    const total = kinds.reduce((sum, kind) => sum + this.stands.get(kind)!.count, 0)
    if (!total) return null
    const [root, box, tints] = [new Float32Array(total * 3), new Float32Array(total * 4), new Float32Array(total * 4)]
    let at = 0
    for (const kind of kinds) {
      const stand = this.stands.get(kind)!
      const model = models.get(kind)!
      for (let i = 0; i < stand.count; i++, at++) {
        const m = stand.matrices
        const wide = Math.hypot(m[i * 16], m[i * 16 + 2])
        root.set([m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14]], at * 3)
        box.set([model.reach * wide, model.height * m[i * 16 + 5], model.crown * m[i * 16 + 5], TREES.indexOf(kind)], at * 4)
        tints.set([stand.colours[i * 3], stand.colours[i * 3 + 1], stand.colours[i * 3 + 2], Math.atan2(m[i * 16 + 2], m[i * 16])], at * 4)
      }
      yield
    }
    const geometry = new THREE.InstancedBufferGeometry()
    // Four corners standing up, then four lying flat: z says which.
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(24).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2))
    // Slow machines draw only one of the two, and the shader lays it flat when you look down from high up.
    geometry.setIndex(single ? [0, 1, 2, 0, 2, 3] : [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
    geometry.setAttribute('root', new THREE.InstancedBufferAttribute(root, 3))
    geometry.setAttribute('box', new THREE.InstancedBufferAttribute(box, 4))
    geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(tints, 4))
    geometry.instanceCount = total

    const tile = light ? 128 : 256
    const target = new THREE.WebGLRenderTarget(tile * SHEET.across, tile * SHEET.down, {
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
    })
    target.scissorTest = true
    const mesh = new THREE.Mesh(geometry, farLeaves(target.texture, shared.nearTrees, light ? BAND / 2 : BAND, single))
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    let taken = false
    let canvas: HTMLCanvasElement | null = null
    // A graphics card that drops the page hands the sheet back empty: take the pictures again.
    const retake = () => {
      taken = false
    }
    mesh.material.addEventListener('dispose', () => {
      target.dispose()
      canvas?.removeEventListener('webglcontextrestored', retake)
    })
    mesh.onBeforeRender = renderer => {
      if (taken) return
      taken = true
      if (!canvas) {
        canvas = renderer.domElement
        canvas.addEventListener('webglcontextrestored', retake)
      }
      const scene = new THREE.Scene()
      const camera = new THREE.OrthographicCamera()
      const plain = plainLeaves(sheet)
      const before = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), shadows: renderer.shadowMap.autoUpdate }
      renderer.shadowMap.autoUpdate = false
      renderer.setClearColor('#56653a', 0)
      for (const kind of kinds) {
        const { geometry: shape, reach, height } = models.get(kind)!
        const model = new THREE.Mesh(shape, plain)
        scene.add(model)
        for (const lying of [0, 1]) {
          const slot = TREES.indexOf(kind) * 2 + lying
          target.viewport.set((slot % SHEET.across) * tile, Math.floor(slot / SHEET.across) * tile, tile, tile)
          target.scissor.copy(target.viewport)
          camera.left = -reach
          camera.right = reach
          camera.top = lying ? reach : height
          camera.bottom = lying ? -reach : 0
          camera.near = 0.1
          camera.far = 200
          camera.up.set(0, lying ? 0 : 1, lying ? -1 : 0)
          camera.position.set(0, lying ? 100 : 0, lying ? 0 : 100)
          camera.lookAt(0, 0, lying ? 0 : -1)
          camera.updateProjectionMatrix()
          renderer.setRenderTarget(target)
          renderer.clear()
          renderer.render(scene, camera)
        }
        scene.remove(model)
      }
      plain.dispose()
      renderer.setRenderTarget(before.target)
      renderer.setClearColor(before.colour, before.alpha)
      renderer.shadowMap.autoUpdate = before.shadows
    }
    return mesh
  }
}
