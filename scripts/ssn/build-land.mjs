// Reads an aerial photo of the campus and writes public/ssn/land.json: what the ground is made of
// on a 2.5 m grid, and where each tree crown stands. It keeps a classification, never the picture.
//   node scripts/ssn/build-land.mjs <aerial.png> [folder for check images]
// The photo must cover x -960..960, z -520..520 (metres, x east, z south) and stays outside the repo.
// Classified from Esri World Imagery. Run again whenever scripts/ssn/traced/*.json or campus.json changes.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import sharp from 'sharp'

const [photo, checks] = process.argv.slice(2)
if (!photo) throw new Error('usage: node scripts/ssn/build-land.mjs <aerial.png> [folder for check images]')

const X0 = -960
const Z0 = -520
const W = 1920
const H = 1040
const CELL = 2.5
const N = W * H

const GRASS = 0
const DRY = 1
const BARE = 2
const SAND = 3
const PAVED = 4
const SCRUB = 5
const WATER = 6
const CANOPY = 8
/** Only while working: flowering shrubs, deep shade, roofs. */
const PINK = 9
const SHADE = 10
const ROOF = 11

const here = path => new URL(path, import.meta.url)
const campus = JSON.parse(readFileSync(here('../../public/ssn/campus.json'), 'utf8'))
const traced = existsSync(here('traced/'))
  ? readdirSync(here('traced/')).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(here(`traced/${name}`), 'utf8')))
  : []

const { data: pixels } = await sharp(photo, { limitInputPixels: false }).removeAlpha().resize(W, H, { fit: 'fill', kernel: 'cubic' }).raw().toBuffer({ resolveWithObject: true })

/** Scanline fill of a polygon, with holes, into a one-metre mask. */
function stamp(mask, rings, value = 1) {
  const zs = rings.flat().map(p => p[1])
  const from = Math.max(0, Math.floor(Math.min(...zs) - Z0))
  const to = Math.min(H - 1, Math.ceil(Math.max(...zs) - Z0))
  for (let row = from; row <= to; row++) {
    const z = row + Z0 + 0.5
    const cuts = []
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[i]
      const [bx, bz] = ring[j]
      if (az > z !== bz > z) cuts.push(((bx - ax) * (z - az)) / (bz - az) + ax)
    }
    cuts.sort((a, b) => a - b)
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      const [a, b] = [Math.max(0, Math.round(cuts[k] - X0)), Math.min(W, Math.round(cuts[k + 1] - X0))]
      for (let column = a; column < b; column++) mask[row * W + column] = value
    }
  }
}

function grow(mask, steps) {
  let now = mask
  for (let s = 0; s < steps; s++) {
    const next = new Uint8Array(now)
    for (let row = 1; row < H - 1; row++) for (let i = row * W + 1; i < row * W + W - 1; i++) {
      if (now[i - 1] || now[i + 1] || now[i - W] || now[i + W]) next[i] = 1
    }
    now = next
  }
  return now
}

// Roofs lean a few metres off their footprint in the photo, so the mask is a little generous.
const roofs = new Uint8Array(N)
const footprints = traced.flatMap(t => t.buildings ?? []).flatMap(b => b.wings.map(w => [w.outer]))
// A tracing replaces the older outline under it; the rest still come from the map.
const tracedMask = new Uint8Array(N)
for (const rings of footprints) stamp(tracedMask, rings)
for (const rings of footprints) stamp(roofs, rings)
for (const b of campus.buildings) stamp(roofs, [b.outer])
const roof = grow(roofs, 3)
// Beyond the fence the trees are only ever seen from far off, so fewer and larger will do.
const home = new Uint8Array(N)
stamp(home, [campus.boundary])
const close = grow(home, 50)
const water = new Uint8Array(N)
for (const area of [...campus.areas, ...traced.flatMap(t => t.areas ?? [])]) if (area.kind === 'water') stamp(water, [area.ring])

const lum = new Float32Array(N)
const hue = new Float32Array(N)
const sat = new Float32Array(N)
const val = new Float32Array(N)
for (let i = 0; i < N; i++) {
  const [r, g, b] = [pixels[i * 3] / 255, pixels[i * 3 + 1] / 255, pixels[i * 3 + 2] / 255]
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)]
  const d = max - min
  let h = 0
  if (d > 0) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  hue[i] = h * 60
  sat[i] = max ? d / max : 0
  val[i] = max
  lum[i] = (0.3 * r + 0.59 * g + 0.11 * b) * 255
}

/** The mean of `source` over a square window, by summed-area table. */
function average(source, radius) {
  const sums = new Float64Array((W + 1) * (H + 1))
  for (let row = 0; row < H; row++) {
    let run = 0
    for (let column = 0; column < W; column++) {
      run += source[row * W + column]
      sums[(row + 1) * (W + 1) + column + 1] = sums[row * (W + 1) + column + 1] + run
    }
  }
  const out = new Float32Array(N)
  for (let row = 0; row < H; row++) for (let column = 0; column < W; column++) {
    const [a, b] = [Math.max(0, column - radius), Math.min(W, column + radius + 1)]
    const [c, d] = [Math.max(0, row - radius), Math.min(H, row + radius + 1)]
    out[row * W + column] = (sums[d * (W + 1) + b] - sums[c * (W + 1) + b] - sums[d * (W + 1) + a] + sums[c * (W + 1) + a]) / ((b - a) * (d - c))
  }
  return out
}

const mean = average(lum, 3)
const squares = average(lum.map(v => v * v), 3)
/** How mottled the ground is over seven metres: tree tops are, grass is not. */
const rough = mean.map((m, i) => Math.sqrt(Math.max(0, squares[i] - m * m)))

const kind = new Uint8Array(N)
for (let i = 0; i < N; i++) {
  const [h, s, v, l] = [hue[i], sat[i], val[i], lum[i]]
  if (roof[i]) kind[i] = ROOF
  else if (water[i]) kind[i] = WATER
  else if (l < 44) kind[i] = SHADE
  else if ((h < 16 || h > 325) && s > 0.24 && v < 0.62) kind[i] = PINK
  else if (h >= 62 && h < 175 && s > 0.16) kind[i] = l < 90 ? (rough[i] > 9.5 || l < 66 ? CANOPY : SCRUB) : GRASS
  else if (h >= 44 && h < 62 && s > 0.2) kind[i] = l < 70 && rough[i] > 11 ? CANOPY : v < 0.62 ? DRY : s > 0.24 ? SAND : PAVED
  else if (h >= 16 && h < 44 && s > 0.23) kind[i] = h < 34.5 ? BARE : SAND
  else kind[i] = l < 60 ? SHADE : PAVED
}

/** Each cell takes the commonest kind around it, which clears speckle. `keep` cells are left alone. */
function settle(source, radius, votes, keep = () => false) {
  const out = new Uint8Array(source)
  const count = new Uint16Array(16)
  for (let row = radius; row < H - radius; row++) for (let column = radius; column < W - radius; column++) {
    const i = row * W + column
    if (keep(source[i])) continue
    count.fill(0)
    for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) count[source[i + dz * W + dx]]++
    let best = source[i]
    for (let k = 0; k < 16; k++) if (votes(k) && count[k] > count[best]) best = k
    out[i] = best
  }
  return out
}
const fixed = k => k === ROOF || k === WATER
let tidy = settle(kind, 1, k => !fixed(k), fixed)
// Shade lying against tree tops is the gap between crowns; elsewhere it is ground nobody can see.
for (let pass = 0; pass < 3; pass++) {
  const next = new Uint8Array(tidy)
  for (let row = 1; row < H - 1; row++) for (let i = row * W + 1; i < row * W + W - 1; i++) {
    if (tidy[i] !== SHADE) continue
    let trees = 0
    for (const j of [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) if (tidy[j] === CANOPY) trees++
    if (trees >= 4) next[i] = CANOPY
  }
  tidy = next
}

// ---- tree crowns ----
const canopy = new Uint8Array(N)
for (let i = 0; i < N; i++) canopy[i] = tidy[i] === CANOPY ? 1 : tidy[i] === PINK ? 2 : 0
const soft = average(average(lum, 1), 1)
const crowns = []
const BUCKET = 8
const buckets = new Map()
const bucketOf = (x, z) => Math.floor(x / BUCKET) * 4096 + Math.floor(z / BUCKET)
const addCrown = (column, row, pink) => {
  const crown = { x: column, z: row, pink, cells: 0, light: 0, yellow: 0 }
  const key = bucketOf(column, row)
  if (!buckets.has(key)) buckets.set(key, [])
  buckets.get(key).push(crown)
  crowns.push(crown)
}
const nearest = (column, row, pink) => {
  let best = null
  let closest = Infinity
  for (let bx = -1; bx <= 1; bx++) for (let bz = -1; bz <= 1; bz++) {
    for (const crown of buckets.get(bucketOf(column + bx * BUCKET, row + bz * BUCKET)) ?? []) {
      if (crown.pink !== pink) continue
      const d = (crown.x - column) ** 2 + (crown.z - row) ** 2
      if (d < closest) [closest, best] = [d, crown]
    }
  }
  return { crown: best, distance: Math.sqrt(closest) }
}
// The sunlit top of a crown is the brightest thing for a few metres around.
const PEAK = 4
for (let row = PEAK; row < H - PEAK; row++) for (let column = PEAK; column < W - PEAK; column++) {
  const i = row * W + column
  if (canopy[i] !== 1) continue
  let top = true
  for (let dz = -PEAK; dz <= PEAK && top; dz++) for (let dx = -PEAK; dx <= PEAK; dx++) {
    if (dx * dx + dz * dz > PEAK * PEAK + 1 || (!dx && !dz)) continue
    const j = i + dz * W + dx
    if (canopy[j] === 1 && (soft[j] > soft[i] || (soft[j] === soft[i] && j < i))) {
      top = false
      break
    }
  }
  if (top && nearest(column, row, false).distance > (close[i] ? 5.1 : 11)) addCrown(column, row, false)
}
// Where the tops run together, keep planting until no leaf is far from a trunk.
const fill = (which, pink, reach) => {
  for (let row = 0; row < H; row++) for (let column = (row * 7) % 3; column < W; column++) {
    const i = row * W + column
    if (canopy[i] === which && nearest(column, row, pink).distance > (close[i] ? reach : reach * 2)) addCrown(column, row, pink)
  }
}
fill(1, false, 6.9)
fill(2, true, 2.6)
for (let row = 0; row < H; row++) for (let column = 0; column < W; column++) {
  const i = row * W + column
  if (!canopy[i]) continue
  const { crown, distance } = nearest(column, row, canopy[i] === 2)
  if (!crown || distance > 14) continue
  crown.cells++
  crown.light += lum[i]
  crown.yellow += hue[i] < 78 ? 1 : 0
  crown.sx = (crown.sx ?? 0) + column
  crown.sz = (crown.sz ?? 0) + row
}
const lights = crowns.filter(c => c.cells >= 4 && !c.pink).map(c => c.light / c.cells).sort((a, b) => a - b)
const band = value => {
  let low = 0
  while (low < lights.length - 1 && lights[low] < value) low += Math.max(1, lights.length >> 9)
  return Math.min(3, Math.floor((low / lights.length) * 4))
}
const trees = crowns.filter(c => c.cells >= (c.pink ? 3 : 4)).map(c => {
  // Half way between the bright top and the middle of its patch: tops sit towards the sun.
  const x = (c.x + c.sx / c.cells) / 2 + 0.5
  const z = (c.z + c.sz / c.cells) / 2 + 0.5
  const radius = Math.min(9, Math.max(1.5, Math.sqrt(c.cells / Math.PI) * 1.12))
  if (!Number.isFinite(x + z)) throw new Error('crown without cells')
  // Tone: two bits of how light the crown is against the rest, one of whether it leans yellow.
  const tone = c.pink ? 0 : band(c.light / c.cells) | (c.yellow / c.cells > 0.5 ? 4 : 0)
  return { x, z, radius, tone, pink: c.pink }
})

// ---- the ground under and between them ----
const columns = W / CELL
const rows = H / CELL
const ground = new Uint8Array(columns * rows).fill(255)
const isGround = k => k <= WATER
for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
  const count = new Uint8Array(16)
  for (let z = Math.floor(row * CELL) - 1; z <= Math.ceil((row + 1) * CELL); z++) for (let x = Math.floor(column * CELL) - 1; x <= Math.ceil((column + 1) * CELL); x++) {
    if (x < 0 || z < 0 || x >= W || z >= H) continue
    const k = tidy[z * W + x]
    const inner = x >= column * CELL && x < (column + 1) * CELL && z >= row * CELL && z < (row + 1) * CELL
    if (isGround(k)) count[k] += inner ? 3 : 1
  }
  let best = -1
  for (let k = 0; k <= WATER; k++) if (count[k] > (best < 0 ? 0 : count[best])) best = k
  ground[row * columns + column] = best < 0 ? 7 : best
}
// Ground nobody can see, under leaves and roofs, takes after the nearest ground that shows.
let frontier = []
for (let i = 0; i < ground.length; i++) if (ground[i] !== 7) frontier.push(i)
while (frontier.length) {
  const next = []
  for (const i of frontier) {
    const column = i % columns
    for (const j of [column > 0 ? i - 1 : -1, column < columns - 1 ? i + 1 : -1, i - columns, i + columns]) {
      if (j < 0 || j >= ground.length || ground[j] !== 7) continue
      // Water and paving do not spread under the trees; earth and grass do.
      const from = ground[i]
      ground[j] = from === WATER || from === PAVED || from === SAND ? BARE : from
      next.push(j)
    }
  }
  frontier = next
}
let calm = ground
for (let pass = 0; pass < 4; pass++) {
  const next = new Uint8Array(calm)
  const count = new Uint8Array(8)
  for (let row = 2; row < rows - 2; row++) for (let column = 2; column < columns - 2; column++) {
    const i = row * columns + column
    count.fill(0)
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dz) < 4) count[calm[i + dz * columns + dx]]++
    let best = calm[i]
    for (let k = 0; k < 7; k++) if (count[k] > count[best] + (pass ? 2 : 1)) best = k
    next[i] = best
  }
  calm = next
}

// ---- packing ----
// Ground: one byte a run, three bits of kind and five of length.
const runs = []
for (let i = 0; i < calm.length;) {
  let length = 1
  while (length < 32 && i + length < calm.length && calm[i + length] === calm[i]) length++
  runs.push((calm[i] << 5) | (length - 1))
  i += length
}
// Trees: sixteen-metre tiles in reading order, a count for each, then two bytes a tree:
// four bits each of x and z, then three of radius, two of lightness, one for yellow and one for flowering.
const TILE = 16
const tiles = Array.from({ length: (W / TILE) * (H / TILE) }, () => [])
for (const tree of trees) {
  const [x, z] = [Math.min(W - 1, Math.floor(tree.x)), Math.min(H - 1, Math.floor(tree.z))]
  tiles[Math.floor(z / TILE) * (W / TILE) + Math.floor(x / TILE)].push(tree)
}
const packed = []
for (const tile of tiles) {
  const list = tile.slice(0, 255)
  packed.push(list.length)
  for (const tree of list) {
    const radius = Math.min(7, Math.round(tree.radius - 1.5))
    packed.push((Math.floor(tree.x) % TILE) | ((Math.floor(tree.z) % TILE) << 4), radius | (tree.tone << 3) | (tree.pink ? 64 : 0))
  }
}
const land = {
  source: 'ground and tree cover classified from Esri World Imagery',
  x: X0, z: Z0, cell: CELL, columns, rows, tile: TILE,
  ground: Buffer.from(runs).toString('base64'),
  trees: Buffer.from(packed).toString('base64'),
}
const text = JSON.stringify(land)
writeFileSync(here('../../public/ssn/land.json'), text)
const share = k => Math.round((calm.reduce((sum, v) => sum + (v === k ? 1 : 0), 0) / calm.length) * 100)
console.log(`${trees.filter(t => home[Math.floor(t.z) * W + Math.floor(t.x)]).length} inside the fence; ${trees.length} crowns (${trees.filter(t => t.pink).length} flowering), ${footprints.length} traced wings, ${Math.round(text.length / 1024)} KB, ${Math.round(gzipSync(text, { level: 9 }).length / 1024)} KB gzipped`)
console.log(`grass ${share(GRASS)}% dry ${share(DRY)}% bare ${share(BARE)}% sand ${share(SAND)}% paved ${share(PAVED)}% scrub ${share(SCRUB)}% water ${share(WATER)}%`)

if (checks) {
  const COLOURS = [[120, 170, 70], [170, 160, 90], [170, 100, 70], [225, 205, 160], [150, 150, 150], [80, 110, 60], [40, 70, 130]]
  const picture = Buffer.alloc(N * 3)
  for (let i = 0; i < N; i++) {
    const cell = calm[Math.min(rows - 1, Math.floor(Math.floor(i / W) / CELL)) * columns + Math.min(columns - 1, Math.floor((i % W) / CELL))]
    picture.set(COLOURS[cell], i * 3)
  }
  const dot = (x, z, r, g, b) => {
    const i = Math.round(z) * W + Math.round(x)
    if (i >= 0 && i < N) picture.set([r, g, b], i * 3)
  }
  for (const tree of trees) {
    for (let a = 0; a < 24; a++) dot(tree.x + Math.cos(a / 3.82) * tree.radius, tree.z + Math.sin(a / 3.82) * tree.radius, ...(tree.pink ? [255, 60, 200] : [20, 40, 10]))
    dot(tree.x, tree.z, 255, 255, 0)
  }
  await sharp(picture, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`${checks}/land-check.png`)
}
