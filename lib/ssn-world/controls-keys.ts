import { EMOTES } from '../ssn-live/protocol'

/**
 * Every key the campus listens to. Listeners look keys up here and the page draws its key caps from here, so what a
 * button says is what the key does. A key is named by where it is (`event.code`), so other layouts keep the same hand shapes.
 * To add one: a row here, and its id handled where the page handles the others (app/ssn/campus.tsx).
 */

/** What has the keys, lowest first. A row in a higher layer hides any row below it on the same key, on the caps as well. */
export const LAYERS = ['campus', 'busy', 'sport', 'game', 'hide', 'dance', 'card', 'invite', 'photo', 'panel'] as const
export type Layer = (typeof LAYERS)[number]
export type Group = 'moving' | 'looking' | 'doing' | 'opening' | 'in a game' | 'in a panel'

export type KeyRow = {
  id: string
  codes: readonly string[]
  /** Answers to this character wherever the layout has put it. */
  char?: string
  words: string
  when: Layer
  group: Group
  /** The same thing on a gamepad, by button number. */
  pad?: number
}

/** The number row, left to right: one emote each. */
const NUMBERS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'] as const

const row = <const Id extends string>(id: Id, codes: readonly string[], words: string, when: Layer, group: Group, more: Pick<KeyRow, 'char' | 'pad'> = {}) =>
  ({ id, codes, words, when, group, ...more })

type EmoteId = `emote-${number}`

export const KEYS = [
  row('forward', ['KeyW', 'ArrowUp'], 'walk', 'campus', 'moving'),
  row('left', ['KeyA'], 'left', 'campus', 'moving'),
  row('back', ['KeyS', 'ArrowDown'], 'back', 'campus', 'moving'),
  row('right', ['KeyD'], 'right', 'campus', 'moving'),
  row('run', ['ShiftLeft', 'ShiftRight'], 'run, or go faster', 'campus', 'moving', { pad: 5 }),
  row('jump', ['Space'], 'jump, or ring the bell', 'campus', 'moving', { pad: 0 }),
  row('onwards', ['KeyZ'], 'keep walking by itself', 'campus', 'moving'),

  row('turn-left', ['KeyQ', 'ArrowLeft'], 'turn left', 'campus', 'looking'),
  row('turn-right', ['KeyR', 'ArrowRight'], 'turn right', 'campus', 'looking'),
  row('look-up', ['PageUp', 'Period'], 'look up', 'campus', 'looking'),
  row('look-down', ['PageDown', 'Comma'], 'look down', 'campus', 'looking'),
  row('further', ['BracketLeft', 'NumpadSubtract'], 'camera further off', 'campus', 'looking'),
  row('nearer', ['BracketRight', 'NumpadAdd'], 'camera closer', 'campus', 'looking'),
  row('view', ['KeyV'], 'your eyes, or from behind', 'campus', 'looking', { pad: 3 }),
  row('selfie', ['KeyI'], 'selfie, and back', 'campus', 'looking'),
  row('mouse-look', ['KeyL'], 'mouse look on or off', 'campus', 'looking'),

  row('act', ['KeyE'], 'do the thing on offer', 'campus', 'doing', { pad: 2 }),
  ...EMOTES.slice(0, NUMBERS.length).map((emote, i) => row(`emote-${i + 1}` as EmoteId, [NUMBERS[i]], emote, 'campus', 'doing')),
  row('punch', ['KeyY'], 'punch whoever is in front of you', 'campus', 'doing'),
  row('kick', ['Semicolon'], 'kick them', 'campus', 'doing'),
  row('emotes', ['KeyB'], 'all the emotes', 'campus', 'doing'),
  row('photo', ['KeyP'], 'take a photo', 'campus', 'doing'),
  row('semester', ['KeyT'], 'attend a semester', 'campus', 'doing'),
  row('drop', ['KeyX'], 'drop the semester', 'campus', 'doing'),
  row('sound', ['KeyN'], 'sound', 'campus', 'doing'),
  row('talk', ['KeyU'], 'voice: join, then tap to mute or unmute. hold to talk', 'campus', 'doing'),
  row('link', ['KeyK'], 'copy a link to this campus', 'campus', 'doing'),

  row('goto', ['KeyF'], 'go to a place, or a person', 'campus', 'opening', { pad: 11 }),
  row('map', ['KeyM'], 'map', 'campus', 'opening', { pad: 8 }),
  row('chat', ['Enter', 'NumpadEnter'], 'say something', 'campus', 'opening'),
  row('people', ['KeyC'], 'people', 'campus', 'opening'),
  row('avatar', ['KeyO'], 'outfit', 'campus', 'opening'),
  row('music', ['KeyJ'], 'music', 'campus', 'opening'),
  row('games', ['KeyG'], 'games', 'campus', 'opening'),
  row('help', ['KeyH'], 'help: every button and key', 'campus', 'opening', { char: '?' }),
  row('menu', ['Escape'], 'close the top thing, or the menu', 'campus', 'opening', { pad: 9 }),

  row('stop', ['KeyX'], 'leave a ride, a seat, a room or a match', 'busy', 'doing', { pad: 1 }),

  row('strike', ['Space'], 'swing, shoot or hit. hold it for a harder kick', 'sport', 'in a game', { pad: 0 }),
  row('leave', ['KeyX'], 'leave the game', 'game', 'in a game', { pad: 1 }),
  row('guise-1', ['KeyJ'], 'hide as the first thing', 'hide', 'in a game'),
  row('guise-2', ['KeyK'], 'the second', 'hide', 'in a game'),
  row('guise-3', ['KeyL'], 'the third', 'hide', 'in a game'),
  row('step-1', ['KeyJ', 'ArrowLeft'], 'sway', 'dance', 'in a game'),
  row('step-2', ['KeyK', 'ArrowUp', 'ArrowDown'], 'clap', 'dance', 'in a game'),
  row('step-3', ['KeyL', 'ArrowRight'], 'spin', 'dance', 'in a game'),
  row('put-away', ['KeyX'], 'put the result away', 'card', 'in a game'),
  row('accept', ['KeyY'], 'yes to an invitation', 'invite', 'in a game'),
  row('decline', ['KeyX'], 'not now', 'invite', 'in a game'),

  row('save-photo', ['KeyP'], 'save the photo', 'photo', 'doing'),
  row('end-photo', ['Escape'], 'done with photos', 'photo', 'doing', { pad: 1 }),

  row('close', ['Escape'], 'close it', 'panel', 'in a panel', { pad: 1 }),
  row('choose', ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'], 'pick from a list', 'panel', 'in a panel'),
] satisfies readonly KeyRow[]

export type KeyId = (typeof KEYS)[number]['id']
const ROWS: readonly KeyRow[] = KEYS
const byId = new Map(ROWS.map(each => [each.id, each]))
export const rowOf = (id: KeyId): KeyRow => byId.get(id)!

/** Code to id for one layer, for a listener that only minds its own keys. */
export const codesOf = (...ids: KeyId[]): Readonly<Record<string, KeyId>> =>
  Object.fromEntries(ids.flatMap(id => rowOf(id).codes.map(code => [code, id])))

const highest = (match: (row: KeyRow) => boolean, layers: readonly Layer[]) => {
  for (let i = LAYERS.length - 1; i >= 0; i--) {
    if (!layers.includes(LAYERS[i])) continue
    const found = ROWS.find(each => each.when === LAYERS[i] && match(each))
    if (found) return found.id as KeyId
    // A panel keeps every key to itself.
    if (LAYERS[i] === 'panel') return null
  }
  return null
}

/** What a key press means with these layers on, or null for nothing. */
export const meaningOf = (press: { code: string; key?: string }, layers: readonly Layer[]) =>
  highest(each => !!each.char && each.char === press.key, layers) ?? highest(each => each.codes.includes(press.code), layers)

/** The key that does this right now, or null while something above has taken it. */
export function codeOf(id: KeyId, layers: readonly Layer[]): string | null {
  return rowOf(id).codes.find(code => meaningOf({ code }, layers) === id) ?? null
}

const NAMES: Record<string, string> = {
  Space: 'space', ShiftLeft: 'shift', ShiftRight: 'shift', Enter: 'enter', NumpadEnter: 'enter', Escape: 'esc', PageUp: 'pg up', PageDown: 'pg dn',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Comma: ',', Period: '.', Semicolon: ';', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', NumpadAdd: '+', NumpadSubtract: '-',
}
/** Keys whose print depends on the layout. */
const PRINTED = /^(Key[A-Z]|Comma|Period|Semicolon|Minus|Equal|Bracket(Left|Right))$/

/** What is printed on a key, as far as the browser will say. */
export function letterOf(code: string, layout?: ReadonlyMap<string, string>) {
  const printed = PRINTED.test(code) ? layout?.get(code) : undefined
  return printed?.toLowerCase() ?? NAMES[code] ?? code.replace(/^(Key|Digit|Numpad)/, '').toLowerCase()
}

const PADS = {
  xbox: ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'ls', 'rs'],
  sony: ['×', '○', '□', '△', 'l1', 'r1', 'l2', 'r2', 'create', 'options', 'l3', 'r3'],
  nintendo: ['b', 'a', 'y', 'x', 'l', 'r', 'zl', 'zr', '-', '+', 'ls', 'rs'],
}
/** What a gamepad button is called on the pad in hand, going by the name it gives itself. */
export function padNameOf(button: number, name: string) {
  const make = /054c|dual ?s|playstation/i.test(name) ? 'sony' : /057e|nintendo|joy-?con|switch/i.test(name) ? 'nintendo' : 'xbox'
  return PADS[make][button] ?? ''
}
