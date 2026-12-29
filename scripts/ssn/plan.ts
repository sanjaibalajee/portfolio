import type { Campus, Point } from '../../lib/ssn-world/types'

/** The part of the campus the drawing is about, the same as the frame in app/ssn/plan.tsx. Outlines wholly outside it are left out. */
const box = { x: -900, z: -300, width: 1760, height: 760 }
const inFrame = (points: Point[]) => points.some(([x, z]) => x > box.x && x < box.x + box.width && z > box.z && z < box.z + box.height)
/** In whole metres, each corner as steps from the last, which is most of the size of the file. */
const path = (points: Point[]) => {
  let [x, z] = [0, 0]
  return points.map(([px, pz], i) => {
    const [dx, dz] = [Math.round(px) - x, Math.round(pz) - z]
    x += dx
    z += dz
    return `${i ? 'l' : 'M'}${dx} ${dz}`
  }).join('')
}

/** The campus as a line drawing, in a file of its own that the page points at. */
export function drawPlan({ boundary, roads, buildings }: Campus) {
  const lines = (main: boolean) => roads.filter(road => (road.kind === 'main') === main && inFrame(road.line)).map(road => path(road.line)).join('')
  return '<svg xmlns="http://www.w3.org/2000/svg"><g id="plan">'
    + `<path d="${path(boundary)}z" stroke-width="2.5" stroke-dasharray="14 9" opacity=".45"/>`
    + `<path d="${lines(false)}" stroke-width="2" opacity=".3"/><path d="${lines(true)}" stroke-width="5" opacity=".5"/>`
    + `<path d="${buildings.filter(({ outer }) => inFrame(outer)).map(({ outer }) => `${path(outer)}z`).join('')}" stroke-width="2" fill="currentColor" fill-opacity=".2" opacity=".95"/>`
    + '<g stroke="#ffcf4a" stroke-width="4"><circle cx="-39" cy="-17" r="25"/><circle cx="-39" cy="-17" r="6" fill="#ffcf4a"/></g></g></svg>'
}
