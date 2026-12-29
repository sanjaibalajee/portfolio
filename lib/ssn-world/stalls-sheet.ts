/** The boards painted for the shops, all on one sheet. Left, top, width, height in pixels. */
export const SHEET = 1024
export const SHEET_TALL = 2048
export const BOARDS = {
  vishwas: [0, 0, 640, 128], rishabs: [0, 128, 640, 128], snowcube: [0, 256, 640, 128],
  flowers: [640, 0, 384, 128], fascia: [640, 128, 384, 48], 'vishwas-line': [640, 256, 384, 128],
  'rishabs-menu': [0, 384, 1024, 160],
  'vishwas-menu': [0, 544, 341, 448], 'poster-tiffin': [341, 544, 220, 150], 'poster-rice': [341, 694, 220, 150], 'poster-chai': [341, 844, 220, 148],
  court: [0, 1024, 1024, 148],
  'snowcube-menu': [0, 1176, 200, 810], 'snowcube-more': [200, 1176, 200, 810], 'snowcube-pictures': [400, 1176, 624, 116],
  tokens: [561, 544, 231, 112], change: [792, 544, 231, 112], credit: [561, 656, 231, 112], queue: [792, 656, 231, 112],
  hands: [561, 768, 231, 112], sunday: [792, 768, 231, 112], self: [561, 880, 231, 112], cold: [792, 880, 231, 112],
} as const
export type Board = keyof typeof BOARDS
