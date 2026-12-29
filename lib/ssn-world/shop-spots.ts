export type ShopId = 'vishwas' | 'rishabs' | 'snowcube'

/**
 * Where the three shops stand: the middle of the counter's front edge, and which way the counter faces
 * (yaw 0 looks south, a quarter turn looks east). This is the only place to change if one is wrong:
 * the paving, trees, queues, lights and prompts all follow it.
 *
 * Rishabs and Snow Cube: the owner places them beside the admin block, facing the fountain side, Rishabs on the
 * left. Student videos show a blue sheet-roofed stall with Snow Cube to its right in a yard of bare earth under
 * trees, and the aerial photo has that blue roof at about x -188..-176, z 142..152 and a small pale roof for Snow Cube at about (-178, 137), south-west of the admin block.
 * They are placed there. If the owner means the admin block's south-east corner instead, use
 * rishabs (-138.5, 114.5) and snowcube (-136, 99), both still facing east.
 *
 * Vishwas: no photo with that name is known. It is put where the videos show a tea and stationery shop under a
 * later name: in the south wall of the white hall north of the clock tower, facing the loop road. The photo
 * researcher gives the building about 80 per cent and the spot along its wall about 60 (S/photos/NOTES.md).
 * The owner's first description (west forecourt of the law building) would be { x: 81.5, z: -74, yaw: Math.PI / 2 }.
 */
export const SHOPS: readonly { id: ShopId; name: string; x: number; z: number; yaw: number }[] = [
  { id: 'vishwas', name: 'vishwas', x: -84, z: -80.6, yaw: 0 },
  { id: 'rishabs', name: 'rishabs', x: -178, z: 147, yaw: Math.PI / 2 },
  { id: 'snowcube', name: 'snow cube', x: -178, z: 137, yaw: Math.PI / 2 },
]

export const shopAt = (id: ShopId) => SHOPS.find(shop => shop.id === id) ?? SHOPS[0]
