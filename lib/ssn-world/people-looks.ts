import { AVATAR_PARTS, unpackAvatar, type Avatar } from '../ssn-live/avatar'
import { random } from './geo'

/** Colour slots a figure's parts can be painted from. Each look fills them in. */
export const SLOT = { skin: 0, hair: 1, top: 2, bottom: 3, shoes: 4, accent: 5, lanyard: 6, sleeve: 7, canopy: 8, white: 9, head: 10, bag: 11, leg: 12, hand: 13 } as const

/** Parts a look can switch on. Fifteen to a number, so each stays exact on its way to the graphics card. */
export const FEATURE = {
  short: 1, side: 2, messy: 3, curly: 4, buzz: 5, bun: 6, pony: 7, long: 8, plait: 9, bob: 10, afro: 11, manbun: 12, spikes: 13,
  full: 16, thin: 17, streak: 18, beard: 19, moustache: 20,
  glasses: 22, shades: 23, cap: 24, headphones: 25, flower: 26, jasmine: 27, partyhat: 28, crown: 29, scarf: 30, helmet: 31, gradcap: 32, mask: 33,
  collar: 34, kurta: 35, dupatta: 36, saree: 37, wrap: 38, skirt: 39, hood: 40, coat: 41, lapel: 42, crop: 43, belt: 44, towel: 45, lanyard: 46, cuff: 47,
  shoes: 48, sandals: 49, foot: 50, boots: 51,
  pack: 52, sling: 53, guitar: 54, bat: 55, drafter: 56, camera: 57, football: 58, balloon: 59, brolly: 60,
} as const
export type Feature = keyof typeof FEATURE

/** Worked out from the features above, for the plainer bodies that cannot afford one shape per hairstyle. */
export const GROUP = { capShort: 64, capFull: 65, robe: 66, backHair: 67, knot: 68, hat: 69 } as const

export const COSTUMES = AVATAR_PARTS.costume
export type Role = 'student' | 'staff' | 'guard' | 'gardener' | 'keeper' | 'lab'

/** How a face is set when it is doing nothing in particular. All about -1 to 1. */
export type Face = { smile: number; open: number; lids: number; brow: number; smug: number }

export type Look = {
  role: Role
  skin: string; hair: string; top: string; bottom: string; shoes: string
  accent: string; lanyard: string; canopy: string; head: string; bag: string
  /** The lower leg: the trousers' colour, or skin below shorts and skirts. And the hand, unless gloved. */
  leg?: string; hand?: string
  sleeves: 'short' | 'long'
  /** 0 plain, 1 checks, 2 stripes across, 3 a border along the hem, 4 stripes down. */
  pattern: 0 | 1 | 2 | 3 | 4
  has: Feature[]
  face?: Partial<Face>
  /** Index into COSTUMES. 0 for ordinary clothes. */
  costume?: number
  /** Height and shoulder width, as a share of the standard figure. */
  tall: number; broad: number
}

const SKIN = ['#8d5c3c', '#7a4a2e', '#a26d47', '#b88560', '#6a3f27', '#c4946d', '#96643f', '#5f3a25']
const HAIR = ['#17120f', '#1e1613', '#130f0e', '#241a15']
const GREY = '#8d8a86'
const JEANS = ['#2c3d60', '#3b5a88', '#1d1e24', '#4f5660', '#22304d', '#2b2c34']
const SLACKS = ['#2a2d36', '#3c3a36', '#8f7e5c', '#4a4f58', '#1f2230']
const SHIRTS = ['#a9c3de', '#e6e4dc', '#7b2a33', '#1d1d20', '#5d6b3a', '#3d3f8f', '#d9772b', '#8b8d90', '#2f5a43', '#7fa9cf', '#c7a03a', '#b84a3c', '#24507a', '#d7cfc0', '#5a2f58', '#356d6a']
const CHECKS = ['#3f5f93', '#8c2f33', '#3d6b4a', '#c9c2ad', '#5a5d66', '#b5642c']
const KURTAS = ['#c9962f', '#1f7a78', '#d98aa0', '#b3362e', '#3f8a57', '#9d8ac7', '#27344f', '#cf5f4a', '#7b2a33', '#d9b23c', '#4f6fa3', '#e8e2d2', '#a23b6e', '#2f6e8e', '#e07b39', '#6c7d2c']
const LEGGINGS = ['#e8e4d8', '#1c1c20', '#27344f', '#e3d6b5', '#5a5470', '#7b2a33', '#1f6f6d', '#c9962f', '#3a3f4a']
const SAREES = ['#7a1f3d', '#1f6b57', '#284a8a', '#b5651d', '#5b2a6e', '#c9a227', '#96302a', '#2e6f8e']
const SHOES = ['#2a2623', '#d9d6cd', '#5b4533', '#3a3f4a', '#7a2f2a']
const SANDALS = ['#3b2a20', '#1f1c1b', '#6b4a32']
const PACKS = ['#2c3446', '#1f1f23', '#5c2f2a', '#39473a', '#6a3d7a', '#b0452f', '#2b5a72', '#74777c']
const CANOPIES = ['#17171a', '#17171a', '#7a2f52', '#1d5a6b', '#2c3d7a', '#8c2a2a', '#3d6b4a']
const SCARVES = ['#1d1d22', '#5b6b8f', '#7a5a6a', '#d8cfc0', '#3f5f5a', '#8c5a3c']
const BLUE = '#1f4fa0'

const base = (skin: number): Look => ({
  role: 'student', skin: SKIN[skin % SKIN.length], hair: HAIR[skin % HAIR.length], top: SHIRTS[0], bottom: JEANS[0], shoes: SHOES[0],
  accent: PACKS[0], lanyard: BLUE, canopy: CANOPIES[0], head: SCARVES[0], bag: PACKS[0], sleeves: 'short', pattern: 0, has: [], tall: 1, broad: 1.02,
})

const STYLES: Feature[] = ['short', 'side', 'messy', 'curly', 'buzz', 'bun', 'pony', 'long', 'plait', 'bob', 'afro', 'manbun', 'spikes', 'thin']
const styled = (has: Feature[]) => has.some(feature => STYLES.includes(feature))

const him = (skin: number, top: string, bottom: string, has: Feature[], extra: Partial<Look> = {}): Look => ({
  ...base(skin), top, bottom, shoes: SHOES[(skin * 3 + has.length) % 4], bag: PACKS[(skin + has.length * 3) % PACKS.length],
  tall: 0.985 + ((skin * 7 + has.length * 3) % 6) * 0.011,
  has: [...(styled(has) ? [] : [(['short', 'side', 'short', 'messy', 'buzz', 'curly'] as const)[(skin + has.length) % 6]]), ...(has.includes('sandals') ? ['foot' as const] : ['shoes' as const]), ...has], ...extra,
})

const her = (skin: number, top: string, bottom: string, has: Feature[], extra: Partial<Look> = {}): Look => ({
  ...base(skin), top, bottom, accent: bottom, shoes: SANDALS[skin % SANDALS.length], bag: PACKS[(skin * 5 + has.length) % PACKS.length],
  canopy: CANOPIES[(skin + 2) % CANOPIES.length], sleeves: has.includes('kurta') ? 'long' : 'short',
  tall: 0.915 + ((skin * 5 + has.length) % 5) * 0.011, broad: 0.9,
  has: [...(has.includes('shoes') ? [] : ['sandals' as const, 'foot' as const]), ...has], ...extra,
})

const pick = <T>(next: () => number, list: readonly T[]) => list[Math.floor(next() * list.length)]

/** A student of the kind the paths are full of: kurtas and plaits, checked shirts and backpacks. */
function student(next: () => number): Look {
  const skin = Math.floor(next() * SKIN.length)
  const face: Partial<Face> = { smile: 0.15 + next() * 0.5, lids: next() < 0.2 ? 0.3 : 0, brow: (next() - 0.5) * 0.4 }
  if (next() < 0.46) {
    const has: Feature[] = []
    const roll = next()
    has.push(roll < 0.36 ? 'plait' : roll < 0.62 ? 'long' : roll < 0.8 ? 'bun' : roll < 0.93 ? 'pony' : 'bob')
    const kurta = next() < 0.68
    if (kurta) has.push('kurta')
    if (kurta && next() < 0.6) has.push('dupatta')
    if (next() < 0.25) has.push('glasses')
    if (next() < 0.5) has.push('lanyard')
    if (next() < 0.2 && (has.includes('plait') || has.includes('bun'))) has.push('jasmine')
    has.push(next() < 0.62 ? 'pack' : 'sling')
    if (!kurta && next() < 0.5) has.push('shoes')
    const bottom = kurta ? pick(next, LEGGINGS) : pick(next, JEANS)
    const top = kurta ? pick(next, KURTAS) : pick(next, SHIRTS)
    return her(skin, top, bottom, has, {
      accent: kurta ? pick(next, LEGGINGS) : bottom, head: pick(next, SCARVES), tall: 0.9 + next() * 0.07, broad: 0.87 + next() * 0.07,
      pattern: !kurta && next() < 0.2 ? 2 : 0, sleeves: kurta ? 'long' : 'short', face,
    })
  }
  const has: Feature[] = []
  const checked = next() < 0.3
  const kurta = !checked && next() < 0.06
  if (kurta) has.push('kurta')
  else if (checked || next() < 0.5) has.push('collar')
  const hairy = next()
  if (hairy < 0.25) has.push('beard')
  else if (hairy < 0.42) has.push('moustache')
  if (next() < 0.24) has.push('glasses')
  if (next() < 0.5) has.push('lanyard')
  has.push(next() < 0.8 ? 'pack' : 'sling')
  if (next() < 0.32) has.push('sandals')
  const formal = has.includes('collar') && next() < 0.3
  if (formal && next() < 0.5) has.push('belt')
  const top = checked ? pick(next, CHECKS) : kurta ? pick(next, ['#e3d6b5', '#e8e6df', '#3d4a6b', '#7b2a33']) : pick(next, SHIRTS)
  return him(skin, top, formal ? pick(next, SLACKS) : pick(next, JEANS), [...new Set(has)], {
    pattern: checked ? 1 : !kurta && next() < 0.1 ? 2 : 0, sleeves: kurta || (has.includes('collar') && next() < 0.35) ? 'long' : 'short',
    head: pick(next, ['#b5651d', '#24507a', '#1d1d22', '#7a1f3d']), tall: 0.96 + next() * 0.09, broad: 0.97 + next() * 0.1, face,
  })
}

function staff(next: () => number, k: number): Look {
  const skin = Math.floor(next() * SKIN.length)
  const old = next() < 0.45
  if (k % 2) {
    const saree = pick(next, SAREES)
    const extras: Feature[] = [...(next() < 0.5 ? ['glasses' as const] : []), ...(next() < 0.5 ? ['jasmine' as const] : [])]
    return her(skin, pick(next, ['#3a2a52', '#7a1f3d', '#1f4f47', '#c9a227', '#24304f']), saree, ['saree', 'bun', ...extras, 'sling', 'lanyard'], {
      role: 'staff', accent: saree, hair: old ? GREY : HAIR[skin % HAIR.length], pattern: 3, sleeves: 'short', tall: 0.9 + next() * 0.05, broad: 0.94 + next() * 0.06, lanyard: '#8f2430',
      face: { smile: 0.3 },
    })
  }
  const extras: Feature[] = [...(next() < 0.7 ? ['glasses' as const] : []), ...(next() < 0.5 ? ['moustache' as const] : []), ...(old && next() < 0.5 ? ['thin' as const] : [])]
  return him(skin, pick(next, ['#e8e6df', '#b9cbe0', '#d7cfc0', '#c9d4c0', '#e3d6b5']), pick(next, SLACKS), ['collar', 'belt', 'lanyard', ...extras], {
    role: 'staff', hair: old ? GREY : HAIR[skin % HAIR.length], sleeves: next() < 0.6 ? 'long' : 'short', pattern: next() < 0.3 ? 2 : 0, lanyard: '#8f2430',
    tall: 0.97 + next() * 0.06, broad: 1.04 + next() * 0.08, shoes: SHOES[0], face: { smile: 0.1, brow: -0.2 },
  })
}

const guard = (next: () => number): Look =>
  him(Math.floor(next() * SKIN.length), '#9fb8d6', '#1f2638', ['buzz', 'collar', 'cap', 'belt', 'moustache'], {
    role: 'guard', head: '#1f2638', accent: '#1f2638', sleeves: 'short', shoes: SHOES[0], tall: 1 + next() * 0.04, broad: 1.06, face: { smile: 0, brow: -0.4 },
  })

function gardener(next: () => number, k: number): Look {
  const skin = 1 + Math.floor(next() * 3) * 3
  if (k % 2) {
    return her(skin, '#5f7f9a', '#2f6b4f', ['saree', 'bun', 'towel'], { role: 'gardener', accent: '#2f6b4f', pattern: 3, tall: 0.88 + next() * 0.04, broad: 0.95 })
  }
  return him(skin, pick(next, ['#8a9a8f', '#a8a08a', '#6f7f9a']), '#4f6f9a', ['wrap', 'towel', 'sandals', 'moustache'], {
    role: 'gardener', accent: '#e8e4d8', pattern: 0, hair: next() < 0.5 ? GREY : HAIR[0], tall: 0.95 + next() * 0.04, broad: 1,
  })
}

function keeper(next: () => number, k: number): Look {
  const extras: Feature[] = [...(k % 2 ? ['wrap' as const] : []), ...(next() < 0.5 ? ['glasses' as const] : [])]
  return him(Math.floor(next() * SKIN.length), pick(next, ['#e8e6df', '#c9d4c0', '#b9cbe0', CHECKS[3]]), k % 2 ? '#e8e6df' : SLACKS[0], [...extras, 'moustache', 'sandals'], {
    role: 'keeper', pattern: next() < 0.4 ? 1 : 0, hair: next() < 0.4 ? GREY : HAIR[1], tall: 0.97 + next() * 0.05, broad: 1.08 + next() * 0.08, face: { smile: 0.5 },
  })
}

/** A student on the way to a lab: the same person in a white coat, with the bag left behind. */
function lab(next: () => number): Look {
  const look = student(next)
  const off: Feature[] = ['kurta', 'dupatta', 'pack', 'sling', 'collar', 'sandals', 'foot', 'shoes']
  return { ...look, role: 'lab', accent: look.top, top: '#ecebe6', sleeves: 'long', pattern: 0, shoes: SHOES[0], has: [...look.has.filter(feature => !off.includes(feature)), 'coat', 'collar', 'shoes'] }
}

const MAKERS: Record<Role, (next: () => number, k: number) => Look> = { student, staff, guard, gardener, keeper, lab }

/** Someone new for the crowd. The same seed always gives the same person. */
export function someone(role: Role, seed: number): Look {
  const next = random(seed * 7919 + 13)
  return MAKERS[role](next, seed)
}

// What each choice in the avatar maker looks like.
const A_SKIN = ['#f0d2b4', '#e2b990', '#d0a071', '#bd8859', '#a26d47', '#8a583a', '#6f432b', '#4e2f20']
const A_HAIR = ['#17120f', '#2a1c14', '#4a3020', '#7a3418', '#8d8a86', '#2a1c14', '#2f5fb8', '#d4609a']
const A_TOP = ['#ecebe4', '#1f1f23', '#24345c', '#8fbbe0', '#1f8a86', '#3f8a57', '#a6d04a', '#e8c53a', '#e8792b', '#cf3b32', '#7a2530', '#e58fb0', '#7a4fa8', '#b9a6e0', '#7a5a3c', '#8b8d90']
const A_BOTTOM = ['#2b3d66', '#6f9fd0', '#1d1e24', '#6a6f78', '#b59f72', '#ebe8de', '#7a2530', '#3d6b4a']
const KHAKI = '#a8935f'

const darker = (hex: string, by: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * by).toString(16).padStart(2, '0')).join('')

const FACES: Partial<Face>[] = [
  { smile: 0.6 }, { smile: 1, open: 0.55 }, { smile: 0.12 }, { smile: 0.1, lids: 0.55, brow: -0.3 }, { smile: 0.5, smug: 1, lids: 0.22 },
  { smile: -0.1, open: 0.75, brow: 1, lids: -0.35 }, { smile: 0.35 }, { smile: 0.35 },
]

// By name, so the list in ssn-live/avatar can change: a style that is no longer drawn comes out as plain short hair.
const HAIR_NAMED: Record<string, Feature[]> = {
  short: ['short'], 'side part': ['side'], messy: ['messy'], curly: ['curly'], buzz: ['buzz'], bun: ['bun'], ponytail: ['pony'], long: ['long'], plait: ['plait'],
  bob: ['bob'], afro: ['afro'], 'man bun': ['manbun'], spikes: ['spikes'], bald: [],
}
const HAIRS: Feature[][] = AVATAR_PARTS.hair.map((name: string) => HAIR_NAMED[name] ?? ['short'])
const WEARS: Feature[][] = [[], ['glasses'], ['shades'], ['cap'], ['headphones'], ['flower'], ['partyhat'], ['crown'], ['scarf'], ['helmet'], ['gradcap'], ['mask']]
const CARRIES: Feature[][] = [[], ['pack'], ['guitar'], ['sling'], ['bat'], ['brolly'], ['drafter'], ['camera'], ['football'], ['balloon']]

/** What each costume does to the body under it: the colours that show at the wrists and ankles, and whether the hair stays. */
const SUITS: (Partial<Look> & { fur?: string; keepHair?: boolean })[] = [
  {},
  { fur: '#8a7458', shoes: '#5f4d3a' },
  { fur: '#2a2522', keepHair: true },
  { fur: '#ecebe4' },
  { fur: '#8f979e', shoes: '#5a6066' },
  { fur: '#1f4fb0', shoes: '#c9a227', keepHair: false },
  { fur: '#e8e2d2', keepHair: true },
  { fur: '#e6e6e2', shoes: '#b9bcc0' },
  { fur: '#e8792b', shoes: '#1f1f23', keepHair: true },
  { keepHair: true },
  { fur: '#3a2a20', keepHair: true },
  { fur: '#5f9a3a', shoes: '#4a7a2c' },
]

/** Turns an avatar, or the number it packs into, into something the figures can draw. Never fails. */
export function lookFromAvatar(code: Avatar | number): Look {
  const avatar = typeof code === 'number' ? unpackAvatar(code) : code
  const at = <T>(list: readonly T[], part: keyof Avatar) => list[avatar[part] % list.length] ?? list[0]
  const skin = at(A_SKIN, 'skin')
  const colour = at(A_TOP, 'topColour')
  const trousers = at(A_BOTTOM, 'bottomColour')
  const has: Feature[] = [...(HAIRS[avatar.hair] ?? ['short']), ...at(WEARS, 'wear'), ...at(CARRIES, 'carry')]
  const look: Look = {
    ...base(0), skin, hair: at(A_HAIR, 'hairColour'), top: colour, bottom: trousers, leg: trousers, hand: skin, accent: trousers, bag: at(PACKS, 'topColour'),
    head: at(['#c93b32', '#24345c', '#1f1f23', '#e8c53a'], 'bottomColour'), canopy: at(CANOPIES, 'skin'), face: at(FACES, 'face'), has,
    tall: [0.93, 1, 1.065][avatar.height] ?? 1, broad: [0.9, 1, 1.12][avatar.build] ?? 1,
  }
  if (avatar.hairColour === 5) has.push('streak')
  if (avatar.face === 6) has.push('beard')
  if (avatar.face === 7) has.push('moustache')

  const top = AVATAR_PARTS.top[avatar.top]
  const wear = (set: Partial<Look>, ...more: Feature[]) => {
    Object.assign(look, set)
    has.push(...more)
  }
  if (top === 'checked shirt') wear({ pattern: 1 }, 'collar')
  else if (top === 'kurta') wear({ sleeves: 'long' }, 'kurta')
  else if (top === 'hoodie') wear({ sleeves: 'long' }, 'hood')
  else if (top === 'football jersey') wear({ pattern: 4, accent: '#ecebe4' })
  else if (top === 'salwar') wear({ sleeves: 'long' }, 'kurta', 'dupatta')
  else if (top === 'saree') wear({ accent: colour, top: darker(colour, 0.6), pattern: 3 }, 'saree')
  else if (top === 'lab coat') wear({ sleeves: 'long', top: '#ecebe6', accent: colour }, 'coat', 'collar')
  else if (top === 'workshop khaki') wear({ top: KHAKI }, 'collar', 'belt')
  else if (top === 'blazer') wear({ sleeves: 'long' }, 'lapel', 'collar')
  else if (top === 'crop jacket') wear({ sleeves: 'long', accent: '#ecebe4' }, 'crop')
  else if (top === 'cricket whites') wear({ top: '#efece0' }, 'collar')

  const bottom = AVATAR_PARTS.bottom[avatar.bottom]
  if (bottom === 'joggers') wear({}, 'cuff')
  else if (bottom === 'shorts') wear({ leg: skin })
  else if (bottom === 'skirt') wear({ leg: skin }, 'skirt')
  else if (bottom === 'veshti') wear({ leg: skin }, 'wrap')
  if (top === 'cricket whites') wear({ bottom: '#efece0', leg: bottom === 'shorts' ? skin : '#efece0' })

  const shoes = AVATAR_PARTS.shoes[avatar.shoes]
  if (shoes === 'sneakers') wear({ shoes: '#e6e4dc' }, 'shoes')
  else if (shoes === 'sandals') wear({ shoes: '#4a3424' }, 'sandals', 'foot')
  else if (shoes === 'slippers') wear({ shoes: '#2f5fb8' }, 'sandals', 'foot')
  else if (shoes === 'sports shoes') wear({ shoes: at(['#e8792b', '#a6d04a', '#cf3b32', '#2f5fb8'], 'topColour') }, 'shoes')
  else if (shoes === 'boots') wear({ shoes: '#3a2a20' }, 'shoes', 'boots')
  else wear({}, 'foot')

  const suit = SUITS[avatar.costume]
  if (!avatar.costume || !suit) return look
  // A costume replaces the clothes: only the face, and sometimes the hair, is still theirs.
  const { fur, keepHair, ...rest } = suit
  const kept = has.filter(feature => keepHair && STYLES.includes(feature))
  const plain = fur ?? colour
  return {
    ...look, top: plain, bottom: plain, leg: plain, hand: fur ?? skin, sleeves: 'long', pattern: 0, accent: at(['#cf3b32', '#e8c53a', '#24345c', '#1f1f23'], 'bottomColour'),
    shoes: plain, ...rest, has: [...kept, 'shoes'], costume: avatar.costume,
  }
}

const channel = (hex: string, shift: number) => {
  const value = ((parseInt(hex.slice(1), 16) >> shift) & 255) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

const SHORT: Feature[] = ['short', 'side', 'messy', 'curly', 'buzz', 'manbun', 'spikes', 'afro']
const LONG: Feature[] = ['bun', 'pony', 'long', 'plait', 'bob']

/** Every feature a look switches on, with the ones that follow from others: a plait needs a head of hair under it. */
export function featuresOf(look: Look) {
  const on = new Set<number>(look.has.map(feature => FEATURE[feature]))
  const any = (list: Feature[]) => list.some(feature => look.has.includes(feature))
  if (any(LONG)) on.add(FEATURE.full).add(GROUP.capFull)
  if (any(SHORT)) on.add(GROUP.capShort)
  if (any(['manbun', 'spikes'])) on.add(FEATURE.short)
  if (look.has.includes('afro')) on.add(FEATURE.buzz)
  if (any(['saree', 'wrap'])) on.add(GROUP.robe)
  if (any(['long', 'plait', 'bob'])) on.add(GROUP.backHair)
  if (any(['bun', 'pony', 'manbun'])) on.add(GROUP.knot)
  if (any(['cap', 'partyhat', 'crown', 'helmet', 'gradcap'])) on.add(GROUP.hat)
  return on
}

/** How many numbers wide one look is, four to a column: colours first, then the face, then what is worn. */
export const LOOK_WIDTH = 24
export const COLUMN = { face: 16, cut: 17, wornA: 18, wornB: 19 } as const

/** Writes one look into row `row` of the table the shader reads. */
export function writeLook(data: Float32Array, row: number, look: Look) {
  const from = row * LOOK_WIDTH * 4
  data.fill(0, from, from + LOOK_WIDTH * 4)
  const sleeve = look.sleeves === 'long' ? look.top : look.skin
  const slots = [look.skin, look.hair, look.top, look.bottom, look.shoes, look.accent, look.lanyard, sleeve, look.canopy, '#ffffff', look.head, look.bag, look.leg ?? look.bottom, look.hand ?? look.skin]
  slots.forEach((hex, slot) => {
    const at = from + slot * 4
    data[at] = channel(hex, 16)
    data[at + 1] = channel(hex, 8)
    data[at + 2] = channel(hex, 0)
    data[at + 3] = 1
  })
  const face = { smile: 0.3, open: 0, lids: 0, brow: 0, smug: 0, ...look.face }
  data.set([face.smile, face.open, face.lids, face.brow], from + COLUMN.face * 4)
  data.set([look.pattern + (look.sleeves === 'long' ? 10 : 0), look.costume ?? 0, face.smug, 0], from + COLUMN.cut * 4)
  for (const feature of featuresOf(look)) {
    const at = from + (feature < 60 ? COLUMN.wornA : COLUMN.wornB) * 4 + Math.floor((feature % 60) / 15)
    data[at] += 2 ** (feature % 15)
  }
}
