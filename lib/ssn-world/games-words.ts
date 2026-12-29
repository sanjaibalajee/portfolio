import { FLAG, has, type Round, type Row } from './games-round'
import { along, clockTime, covered, hairpinAt, LAPS, PRIX, ROUND_FLAGS } from './games-prix'
import { carrierOf, COURSE, homeFirst, onHold, playing, PROPS, RULES, timetable, type Land } from './games-rules'
import type { Point } from './types'

/** What the bar at the top says while a game is on. No three.js and no DOM. */
export type Said = { line: string; target: Point | null }
type Asking = { round: Round; row: Row; land: Land; together: boolean; nameOf: (name: number) => string; placeOf: (name: number) => { x: number; z: number } | null; feet: { score: number; streak: number }; tow?: boolean }

const TH = ['1st', '2nd', '3rd'] as const
const th = (place: number) => TH[place - 1] ?? `${place}th`
const only = (line: string, target: Point | null = null): Said => ({ line, target })
const listed = (names: string[]) => (names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and '))

export function sayWhat({ round, row, land, together, nameOf, placeOf, feet, tow = false }: Asking): Said {
  const people = playing(round)
  const count = (flag: number) => people.filter(each => has(each, flag)).length
  const { brief } = RULES[round.game]
  if (onHold(round) && together) {
    const host = people[0]
    return only(people.length < 2 ? 'waiting for people. start when you like' : host === row ? `${people.length} of 8 in. start when everyone is here` : `${people.length} of 8 in. ${nameOf(host.name)} says when`)
  }
  if (round.phase === 'gather') return only(people.length > 1 ? `${people.length} of 8 in` : together ? 'waiting for people' : 'finding you some company')
  const chased = () => `run from ${listed(people.filter(each => has(each, FLAG.it)).map(each => nameOf(each.name)))}`
  if (round.phase === 'ready') return only(has(row, FLAG.it) ? brief.it ?? brief.rest : round.game === 'lock' ? chased() : brief.rest)
  switch (round.game) {
    case 'lock': {
      const running = people.length - count(FLAG.it) - count(FLAG.done)
      if (has(row, FLAG.it)) return only(people.length === 2 ? `touch ${nameOf(people.find(each => each !== row)?.name ?? 0)}, and it is their lock` : `you have the lock · ${running} still running`)
      if (has(row, FLAG.done)) return only('locked. wave until a friend touches you')
      return only(count(FLAG.done) ? 'run. touch a locked friend to free them' : chased())
    }
    case 'hide': {
      const left = people.length - count(FLAG.it) - count(FLAG.done)
      if (has(row, FLAG.it)) return only(round.a ? `${left} hiding · point at anything suspicious` : 'counting to fifteen')
      if (has(row, FLAG.done)) return only('found. stand about and enjoy it')
      return only(has(row, FLAG.prop) ? `you are a ${PROPS[row.a] ?? 'bin'}. hold still` : 'find a spot, stop, and be something')
    }
    case 'race': {
      if (has(row, FLAG.done)) return only(`home in ${(row.b / 100).toFixed(1)} s`)
      const ahead = people.filter(each => each !== row && (each.a > row.a || has(each, FLAG.done))).length
      return only(`flag ${row.a + 1} of ${COURSE.length}${people.length > 1 ? ` · ${th(1 + ahead)}` : ''}`, COURSE[row.a] ?? null)
    }
    case 'prix': {
      if (has(row, FLAG.done)) return only(`home in ${clockTime(row.b)}${people.length > 1 ? ` · ${th(1 + homeFirst(round).indexOf(row))}` : ''}`)
      // Flag by flag would be too slow to notice being overtaken.
      const into = (each: Row) => {
        const body = placeOf(each.name)
        // Not in sight yet, or just gone from it: at the last flags they passed, or behind everybody.
        const from = body ? [body.x, body.z] as const : PRIX[each.a - 1]
        return has(each, FLAG.done) ? Infinity : from ? covered(each.a, from[0], from[1]) : -Infinity
      }
      const mine = into(row)
      const place = 1 + people.filter(each => each !== row && into(each) > mine).length
      const me = placeOf(row.name)
      const pin = me && hairpinAt(along(me.x, me.z))
      // Much the same length either way, or the whole bar would jump each time.
      return only(`lap ${1 + Math.floor(row.a / ROUND_FLAGS.length)}/${LAPS}${pin ? ` · sharp ${pin}` : people.length > 1 ? `, ${th(place)}${tow ? ' · tucked in' : ` of ${people.length}`}` : ''}`, PRIX[row.a] ?? null)
    }
    case 'panic': {
      if (round.b) {
        const late = people.filter(each => !has(each, FLAG.done))
        return only(late.length ? `absent: ${listed(late.map(each => nameOf(each.name)))}` : 'everyone present, somehow')
      }
      const room = land.rooms[timetable(round.seed, land)[round.a]]
      return has(row, FLAG.done) ? only('present') : only(`class is now in ${room.name}`, [room.at[0], room.at[1]])
    }
    case 'dance': {
      const ahead = people.filter(each => each !== row && each.b > Math.max(row.b, feet.score)).length
      return only(`${feet.score} points${people.length > 1 ? ` · ${th(1 + ahead)}` : ''}${feet.streak > 3 ? ` · ${feet.streak} in a row` : ''}`)
    }
    case 'monkey': {
      const carrier = carrierOf(round)
      if (carrier === row) return only(`you have it · ${round.b} ${round.b === 1 ? 'bite' : 'bites'} left`, land.feast)
      const body = carrier && placeOf(carrier.name)
      return only(`${carrier ? `take it from ${nameOf(carrier.name)}` : 'nobody has it'} · ${round.b} left`, body ? [body.x, body.z] : null)
    }
  }
}
