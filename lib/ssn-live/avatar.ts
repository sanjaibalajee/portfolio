/**
 * What a visitor looks like. Shared by the avatar maker, the figures that draw it, and the live protocol.
 * No imports, no DOM. Only add to the END of a list: the numbers travel between pages and are kept in local storage.
 */
export const AVATAR_PARTS = {
  skin: ['ivory', 'sand', 'wheat', 'honey', 'caramel', 'bronze', 'cocoa', 'espresso'],
  hair: ['short', 'side part', 'messy', 'curly', 'buzz', 'bun', 'ponytail', 'long', 'plait', 'bob', 'afro', 'man bun', 'spikes', 'bald'],
  hairColour: ['black', 'dark brown', 'brown', 'henna', 'grey', 'blonde streak', 'blue', 'pink'],
  face: ['smile', 'grin', 'calm', 'sleepy', 'smug', 'surprised', 'beard', 'moustache'],
  top: ['t-shirt', 'checked shirt', 'kurta', 'hoodie', 'football jersey', 'salwar', 'saree', 'lab coat', 'workshop khaki', 'blazer', 'crop jacket', 'cricket whites'],
  topColour: ['white', 'black', 'navy', 'sky', 'teal', 'green', 'lime', 'yellow', 'orange', 'red', 'maroon', 'pink', 'purple', 'lavender', 'brown', 'grey'],
  bottom: ['jeans', 'chinos', 'joggers', 'shorts', 'skirt', 'veshti'],
  bottomColour: ['indigo', 'light blue', 'black', 'grey', 'khaki', 'white', 'maroon', 'green'],
  shoes: ['sneakers', 'sandals', 'slippers', 'sports shoes', 'boots', 'barefoot'],
  wear: ['nothing', 'glasses', 'sunglasses', 'cap', 'headphones', 'flower', 'party hat', 'crown', 'scarf', 'helmet', 'graduation cap', 'mask'],
  carry: ['nothing', 'backpack', 'guitar', 'tote bag', 'cricket bat', 'umbrella', 'drafter', 'camera', 'football', 'balloon'],
  /** Whole-body fun. Anything but 'none' replaces the clothes. */
  costume: ['none', 'mongoose mascot', 'dosa', 'ghost of internals', 'robot', 'peacock', 'chai glass', 'astronaut', 'traffic cone', 'superhero', 'samosa', 'inflatable dinosaur'],
  height: ['short', 'average', 'tall'],
  build: ['slim', 'average', 'broad'],
} as const

export type AvatarPart = keyof typeof AVATAR_PARTS
/** For every part, the position of the choice in its list. */
export type Avatar = Record<AvatarPart, number>

/** Fixed slots, larger than the lists, so that adding a choice later does not change old codes. Product stays under 2^53. */
const SLOTS: [AvatarPart, number][] = [
  ['skin', 8], ['hair', 24], ['hairColour', 10], ['face', 12], ['top', 20], ['topColour', 16], ['bottom', 10],
  ['bottomColour', 10], ['shoes', 8], ['wear', 20], ['carry', 16], ['costume', 24], ['height', 3], ['build', 3],
]
export const AVATAR_CODES = SLOTS.reduce((product, [, slot]) => product * slot, 1)

const whole = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0)

/** One whole number below AVATAR_CODES (it fits in 7 bytes). */
export function packAvatar(avatar: Avatar) {
  let code = 0
  for (const [part, slot] of SLOTS) {
    const choice = whole(avatar[part])
    code = code * slot + (choice < AVATAR_PARTS[part].length ? choice : 0)
  }
  return code
}

/** Always gives a valid avatar, whatever number it is handed. */
export function unpackAvatar(code: number): Avatar {
  const avatar = {} as Avatar
  let rest = Number.isSafeInteger(code) && code >= 0 && code < AVATAR_CODES ? code : 0
  for (let i = SLOTS.length - 1; i >= 0; i--) {
    const [part, slot] = SLOTS[i]
    const choice = rest % slot
    avatar[part] = choice < AVATAR_PARTS[part].length ? choice : 0
    rest = Math.floor(rest / slot)
  }
  return avatar
}

/** Someone who looks like they go to college here. No costume: that is a decision people should make themselves. */
export function randomAvatar(random = Math.random): Avatar {
  const avatar = {} as Avatar
  for (const [part] of SLOTS) avatar[part] = Math.floor(random() * AVATAR_PARTS[part].length)
  avatar.costume = 0
  if (random() < 0.6) avatar.wear = 0
  if (random() < 0.7) avatar.carry = random() < 0.7 ? 1 : 0
  if (random() < 0.85) avatar.hairColour = Math.floor(random() * 3)
  // A bright beard under long hair of the same colour runs together into a hood.
  if (AVATAR_PARTS.face[avatar.face] === 'beard' && avatar.hairColour > 4) avatar.hairColour = 1
  if (avatar.shoes === 5) avatar.shoes = 0
  avatar.height = random() < 0.6 ? 1 : avatar.height
  avatar.build = random() < 0.6 ? 1 : avatar.build
  return avatar
}
