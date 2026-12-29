import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { packCampus } from '../../lib/ssn-world/campus-pack'
import type { Campus } from '../../lib/ssn-world/types'
import { drawPlan } from './plan'

/** Addresses of what /ssn builds the campus from. */
export type Maps = { campus: string; land: string; plan: string }

/**
 * Makes the small copies of the map that the page fetches: campus.min.json, and plan.svg to look at in the meantime.
 * next.config.ts runs this for every build and dev server, so they always follow campus.json. Each address ends in a
 * mark of what is in the file, so a browser can keep it for good and still gets a new one after a change.
 */
export function prepareMaps(folder: string): Maps {
  const campus = JSON.parse(readFileSync(join(folder, 'campus.json'), 'utf8')) as Campus
  const address = (file: string, text: string) => `/ssn/${file}?v=${createHash('sha256').update(text).digest('hex').slice(0, 10)}`
  const write = (file: string, text: string) => {
    const path = join(folder, file)
    let old = ''
    try {
      old = readFileSync(path, 'utf8')
    } catch {}
    if (old !== text) writeFileSync(path, text)
    return address(file, text)
  }
  return {
    campus: write('campus.min.json', JSON.stringify(packCampus(campus))),
    land: address('land.json', readFileSync(join(folder, 'land.json'), 'utf8')),
    plan: write('plan.svg', drawPlan(campus)),
  }
}
