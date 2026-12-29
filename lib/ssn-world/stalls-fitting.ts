const LEAST = 8

/**
 * The largest size no bigger than `size`, going down a pixel at a time, at which something fits in `width`; about eight
 * pixels at the least. Every size tried is a font to be made, so it jumps to where the answer should be and looks there.
 */
export function fitting(size: number, width: number, measure: (size: number) => number) {
  const whole = measure(size)
  if (whole <= width) return size
  const most = Math.ceil(size - LEAST)
  let down = Math.max(1, Math.min(most, Math.ceil(size - (size * width) / whole)))
  if (measure(size - down) <= width) while (down > 1 && measure(size - down + 1) <= width) down--
  else while (down < most && measure(size - ++down) > width);
  return size - down
}
