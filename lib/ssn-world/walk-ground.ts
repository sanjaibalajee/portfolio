import type { Stage } from './stage'

/** Metres to a cell, cells to the side of a tile, and how far the map reaches. */
const CELL = 0.35
const SIDE = 64
const [WEST, NORTH, ACROSS, DOWN] = [-1000, -445, 90, 46]
const TILE = CELL * SIDE

/**
 * What is solid, on a fine grid that fills itself in as places are visited. Asking the world itself goes through
 * every trunk and wall nearby; asking here again is one look in an array.
 */
export class Solids {
  private tiles: (Uint8Array | undefined)[] = new Array(ACROSS * DOWN)
  private ask: (x: number, z: number, width: number) => boolean
  private measure: Measure | null = null

  constructor(ground: Pick<Stage['ground'], 'blocked'>) {
    // A width of nothing asks about the point itself.
    this.ask = ground.blocked as (x: number, z: number, width: number) => boolean
  }

  /** Learn how tall things are. The camera wants to know; feet do not. */
  survey(measure: Measure) {
    this.measure = measure
    this.tiles.fill(undefined)
  }

  /** 1 for open ground, or else 2 and up: twice the height in quarter metres, plus one for something thin like a post. */
  private cell(x: number, z: number) {
    const [i, j] = [Math.floor((x - WEST) / CELL), Math.floor((z - NORTH) / CELL)]
    const [a, b] = [i >> 6, j >> 6]
    if (a < 0 || b < 0 || a >= ACROSS || b >= DOWN) return 202
    const tile = this.tiles[b * ACROSS + a] ??= new Uint8Array(SIDE * SIDE)
    const k = (j & 63) * SIDE + (i & 63)
    return tile[k] || (tile[k] = this.look(WEST + (i + 0.5) * CELL, NORTH + (j + 0.5) * CELL))
  }

  private look(x: number, z: number) {
    if (!this.ask(x, z, 0)) return 1
    const height = Math.max(0.25, Math.min(25, this.measure?.(x, z) ?? 25))
    let near = 0
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) near += Number(this.ask(x + a * CELL, z + b * CELL, 0))
    // Something this small standing on its own is a post or a trunk, and taller than you are.
    return near <= 6 ? 3 + 4 * 5 * 2 : 2 + Math.round(height * 4) * 2
  }

  /** Is this very spot inside something? */
  at = (x: number, z: number) => this.cell(x, z) > 1

  /** How high the thing standing here is, 0 for open ground. */
  top(x: number, z: number) {
    return Math.max(0, (this.cell(x, z) >> 1) - 1) / 4
  }

  isThin(x: number, z: number) {
    const cell = this.cell(x, z)
    return cell > 1 && (cell & 1) === 1
  }

  /** Forget a neighbourhood, because something there has changed. */
  forget(x: number, z: number) {
    const [a, b] = [Math.floor((x - WEST) / TILE), Math.floor((z - NORTH) / TILE)]
    if (a >= 0 && b >= 0 && a < ACROSS && b < DOWN) this.tiles[b * ACROSS + a] = undefined
  }

  /** Does a circle touch anything solid? */
  touches(x: number, z: number, radius: number) {
    const [i0, i1] = [Math.floor((x - radius - WEST) / CELL), Math.floor((x + radius - WEST) / CELL)]
    const [j0, j1] = [Math.floor((z - radius - NORTH) / CELL), Math.floor((z + radius - NORTH) / CELL)]
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const [cx, cz] = [WEST + (i + 0.5) * CELL, NORTH + (j + 0.5) * CELL]
      const [dx, dz] = [Math.max(0, Math.abs(cx - x) - CELL / 2), Math.max(0, Math.abs(cz - z) - CELL / 2)]
      if (dx * dx + dz * dz < radius * radius && this.at(cx, cz)) return true
    }
    return false
  }

  /**
   * Pushes a circle out of whatever it touches and leaves the answer in `out`, with the way it was pushed.
   * Being pushed by the nearest corner is what makes walls slide and posts roll past instead of stopping you.
   */
  settle(x: number, z: number, radius: number, out: Push) {
    out.x = x
    out.z = z
    out.nx = out.nz = 0
    for (let pass = 0; pass < 5; pass++) {
      const [i0, i1] = [Math.floor((out.x - radius - WEST) / CELL), Math.floor((out.x + radius - WEST) / CELL)]
      const [j0, j1] = [Math.floor((out.z - radius - NORTH) / CELL), Math.floor((out.z + radius - NORTH) / CELL)]
      let [px, pz, sum, deepest] = [0, 0, 0, 0]
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const [cx, cz] = [WEST + (i + 0.5) * CELL, NORTH + (j + 0.5) * CELL]
        const [ox, oz] = [out.x - cx, out.z - cz]
        const dx = Math.sign(ox) * Math.max(0, Math.abs(ox) - CELL / 2)
        const dz = Math.sign(oz) * Math.max(0, Math.abs(oz) - CELL / 2)
        const away = Math.hypot(dx, dz)
        if (away >= radius || !this.at(cx, cz)) continue
        // The middle is inside: only a search can say which way is out.
        if (away < 1e-6) return false
        const depth = radius - away
        // Averaging over the cells of a wall gives its true slope, rather than the staircase it is made of.
        px += (dx / away) * depth
        pz += (dz / away) * depth
        sum += depth
        deepest = Math.max(deepest, depth)
      }
      if (deepest < 0.004) return true
      const length = Math.hypot(px, pz)
      if (length < sum * 0.05) return false
      const [nx, nz] = [px / length, pz / length]
      out.x += nx * (deepest + 0.002)
      out.z += nz * (deepest + 0.002)
      out.nx = nx
      out.nz = nz
    }
    return !this.touches(out.x, out.z, radius - 0.02)
  }
}

export type Measure = (x: number, z: number) => number
export type Push = { x: number; z: number; nx: number; nz: number }
