/** Where the names go on the big map. No canvas in here, so it can be checked without one. */
export type Box = { left: number; top: number; width: number; height: number }
export type Dot = { x: number; y: number; radius: number }
/** `strong` is the one that was picked: it is shown whatever is in its way. */
export type Name = { x: number; y: number; width: number; strong: boolean }

export const TALL = 15
/** From the middle of a dot to the name beside it. */
const OFF = 7
const GAP = 3

export const overlap = (a: Box, b: Box, gap = 0) =>
  a.left < b.left + b.width + gap && b.left < a.left + a.width + gap && a.top < b.top + b.height + gap && b.top < a.top + a.height + gap
const boxOf = ({ x, y, radius }: Dot): Box => ({ left: x - radius, top: y - radius, width: radius * 2, height: radius * 2 })

/** Under the dot, over it, to the right, to the left: the first that is free. */
function sides({ x, y, width }: Name, across: number): Box[] {
  const middle = Math.max(2, Math.min(across - width - 2, x - width / 2))
  const beside = y - TALL / 2
  return [[middle, y + OFF], [middle, y - OFF - TALL], [x + OFF + 1, beside], [x - OFF - 1 - width, beside]].map(([left, top]) => ({ left, top, width, height: TALL }))
}

/**
 * A box for each name in turn, or null where there is no room for it. The first ones asked for get the first choice.
 * None of them lies on a dot, on another name or on anything in `taken`: the buttons, the goals and the arrow that is you.
 */
export function placeNames(names: readonly Name[], dots: readonly Dot[], taken: readonly Box[], view: { width: number; height: number }): (Box | null)[] {
  const solid = [...dots.map(boxOf), ...taken]
  const used: Box[] = []
  const placed = new Map<Name, Box | null>()
  for (const name of [...names].sort((a, b) => Number(b.strong) - Number(a.strong))) {
    const choices = sides(name, view.width)
    const free = choices.find(box => box.left >= 0 && box.top >= 0 && box.left + box.width <= view.width && box.top + box.height <= view.height
      && !solid.some(other => overlap(box, other)) && !used.some(other => overlap(box, other, GAP)))
    const box = free ?? (name.strong ? choices[0] : null)
    if (box) used.push(box)
    placed.set(name, box)
  }
  return names.map(name => placed.get(name) ?? null)
}
