/** Where somebody on foot might be coming from or going to. */
export type Want = 'class' | 'hostel' | 'mess' | 'food' | 'bus' | 'tower' | 'grounds' | 'garden'
export const WANTS: Want[] = ['class', 'hostel', 'mess', 'food', 'bus', 'tower', 'grounds', 'garden']

/** An ordinary working day, a Saturday or Sunday, or a day in exam week. */
export type DayKind = 'working' | 'holiday' | 'exam'
/** `weekday` is 0 for Sunday, as the calendar counts. */
export const dayKind = (weekday: number, exams = false): DayKind => (weekday === 0 || (weekday === 6 && !exams) ? 'holiday' : exams ? 'exam' : 'working')

export type Plan = {
  kind: DayKind
  /** How much of the crowd is out of doors, 0 to 1. */
  busy: number
  /** How much each kind of place sends people out, and draws them in. Only the proportions matter. */
  from: Record<Want, number>
  to: Record<Want, number>
  /** 1 at an amble, more when the bell is about to go. */
  hurry: number
  /** How full the benches and steps round the tower are, 0 to 1. */
  pairs: number
  /** How long people linger when they get somewhere out of doors, in seconds. */
  linger: number
  /** How many of those walking have a book open as they go, 0 to 1. */
  books: number
}

const none = (): Record<Want, number> => ({ class: 0, hostel: 0, mess: 0, food: 0, bus: 0, tower: 0, grounds: 0, garden: 0 })
const mix = (parts: Partial<Record<Want, number>>) => ({ ...none(), ...parts })
const between = (hour: number, from: number, to: number) => hour >= from && hour < to
const ramp = (hour: number, from: number, to: number) => Math.max(0, Math.min(1, (hour - from) / (to - from)))

/** After dinner: a few go out for one last tea, and come back later than they said. Exam nights run longer. */
function night(plan: Plan, hour: number, late: number) {
  const small = hour >= 21.6 ? hour - 24 : hour
  if (small < -0.5) Object.assign(plan, { busy: 0.2, pairs: 0.04, from: mix({ hostel: 3, tower: 1, mess: 1 }), to: mix({ food: 3, hostel: 3, tower: 1 }), linger: 150, hurry: 0.9 })
  else if (small < late) Object.assign(plan, { busy: 0.09, pairs: 0, from: mix({ hostel: 1 }), to: mix({ food: 1, hostel: 2 }), linger: 90, hurry: 0.9 })
  else Object.assign(plan, { busy: 0, pairs: 0, from: mix({ hostel: 1 }), to: mix({ hostel: 1 }) })
}

/** A Saturday or Sunday: a late breakfast, a long nothing after lunch, and the grounds in the evening. Nobody goes near a classroom. */
function holiday(plan: Plan, hour: number) {
  if (hour < 6.5 || hour >= 21.6) night(plan, hour, 1)
  else if (hour < 9.6) Object.assign(plan, { busy: 0.12, pairs: 0.03, from: mix({ hostel: 1 }), to: mix({ mess: 3, grounds: 2, garden: 1 }), linger: 120, hurry: 0.85 })
  else if (hour < 12.3) Object.assign(plan, { busy: 0.24, pairs: 0.2, from: mix({ hostel: 4, mess: 1 }), to: mix({ grounds: 3, food: 2, tower: 1, garden: 1, hostel: 2 }), linger: 320, hurry: 0.85 })
  else if (hour < 14) Object.assign(plan, { busy: 0.45, pairs: 0.15, from: mix({ hostel: 5, grounds: 1 }), to: mix({ mess: 6, food: 3, hostel: 1 }), linger: 200, hurry: 0.9 })
  else if (hour < 16.3) Object.assign(plan, { busy: 0.1, pairs: 0.1, from: mix({ mess: 1, hostel: 2 }), to: mix({ hostel: 4, garden: 1 }), linger: 300, hurry: 0.8 })
  else if (hour < 19.6) Object.assign(plan, { busy: 0.6, pairs: 0.85, from: mix({ hostel: 5 }), to: mix({ grounds: 5, tower: 3, food: 3, garden: 2, hostel: 1 }), linger: 420, hurry: 0.85 })
  else Object.assign(plan, { busy: 0.4, pairs: 0.35 * (1 - ramp(hour, 20, 21.4)), from: mix({ grounds: 2, tower: 2, hostel: 2 }), to: mix({ mess: hour < 20.8 ? 4 : 0, hostel: 5, tower: 1 }), linger: 200, hurry: 0.9 })
}

/** Exam week: everyone walks in at once with a book open, the campus holds its breath, and they all come out talking. */
function exam(plan: Plan, hour: number) {
  if (hour < 5.3 || hour >= 21.6) night(plan, hour, 2.2)
  else if (hour < 8.6) Object.assign(plan, { busy: 0.3, pairs: 0.1, books: 0.7, from: mix({ hostel: 1 }), to: mix({ tower: 2, garden: 2, mess: 2, class: 1 }), linger: 400, hurry: 0.9 })
  else if (hour < 9.7) Object.assign(plan, { busy: 1, pairs: 0.05, books: 0.6, from: mix({ hostel: 4, bus: 4, mess: 1 }), to: mix({ class: 1 }), linger: 20, hurry: 1.1 + 0.4 * ramp(hour, 9.3, 9.7) })
  else if (hour < 12.4) Object.assign(plan, { busy: 0.06, pairs: 0.03, from: mix({ class: 1 }), to: mix({ hostel: 1, food: 1 }), linger: 60 })
  else if (hour < 13.7) Object.assign(plan, { busy: 1, pairs: 0.15, from: mix({ class: 1 }), to: mix({ mess: 5, food: 3, hostel: 3, bus: 2, tower: 1 }), linger: 240, hurry: 0.9 })
  else if (hour < 17) Object.assign(plan, { busy: 0.22, pairs: 0.25, books: 0.4, from: mix({ hostel: 2, mess: 1 }), to: mix({ class: 2, hostel: 3, garden: 1, tower: 1 }), linger: 300, hurry: 0.9 })
  else if (hour < 20) Object.assign(plan, { busy: 0.45, pairs: 0.4, books: 0.5, from: mix({ hostel: 4, class: 1 }), to: mix({ tower: 3, food: 3, garden: 2, hostel: 2, mess: hour > 19.3 ? 4 : 0 }), linger: 360, hurry: 0.9 })
  else Object.assign(plan, { busy: 0.35, pairs: 0.1, books: 0.3, from: mix({ mess: 4, tower: 1, hostel: 2 }), to: mix({ hostel: 6, mess: hour < 20.8 ? 2 : 0 }), linger: 120, hurry: 0.95 })
}

/**
 * The shape of a college day. Buses come in before the first hour, classes change on the hour,
 * the food yard fills at the breaks, the messes at lunch and dinner, and the evening belongs to the tower and the grounds.
 * Weekends and exam week have shapes of their own.
 */
export function dayPlan(hour: number, rain = 0, kind: DayKind = 'working'): Plan {
  const minute = (hour % 1) * 60
  const plan: Plan = { kind, busy: 0.5, from: mix({ class: 1 }), to: mix({ class: 1 }), hurry: 1, pairs: 0.15, linger: 60, books: 0 }
  if (kind === 'holiday') holiday(plan, hour)
  else if (kind === 'exam') exam(plan, hour)
  else if (hour < 5.3 || hour >= 21.6) night(plan, hour, 1)
  else if (hour < 7.4) Object.assign(plan, { busy: 0.22, pairs: 0.03, from: mix({ hostel: 1 }), to: mix({ grounds: 2, mess: 2, tower: 1, garden: 1 }), linger: 90 })
  else if (hour < 8.9) {
    // The morning rush: off the buses and out of the hostels, all one way.
    const late = ramp(hour, 8.5, 8.9)
    Object.assign(plan, { busy: 1, pairs: 0.05, from: mix({ bus: 5, hostel: 3, mess: 2 }), to: mix({ class: 8, food: 1 }), hurry: 1.12 + 0.35 * late, linger: 20 })
  } else if (hour < 12.4) {
    const change = minute > 48 || minute < 5
    const tea = between(hour, 10.4, 10.9)
    Object.assign(plan, {
      busy: change ? 0.95 : tea ? 0.8 : 0.4, pairs: 0.12, hurry: change ? 1.15 : 1, linger: tea ? 240 : 45,
      from: mix({ class: 8, food: tea ? 1 : 2, hostel: 0.5 }), to: tea ? mix({ food: 6, class: 2, tower: 1, garden: 1 }) : mix({ class: 8, food: 1, tower: 0.5 }),
    })
  } else if (hour < 13.8) {
    Object.assign(plan, { busy: 1, pairs: 0.25, from: mix({ class: 8, mess: hour > 13.1 ? 5 : 0, food: hour > 13.1 ? 3 : 0 }), linger: 200,
      to: hour > 13.3 ? mix({ class: 6, tower: 1, garden: 1, food: 1 }) : mix({ mess: 6, food: 4, hostel: 1, tower: 0.5 }) })
  } else if (hour < 16) {
    const change = minute > 48 || minute < 5
    const tea = between(hour, 15, 15.4)
    Object.assign(plan, {
      busy: change ? 0.9 : tea ? 0.75 : 0.36, pairs: 0.18, hurry: change ? 1.12 : 1, linger: tea ? 200 : 50,
      from: mix({ class: 8, food: 2 }), to: tea ? mix({ food: 6, class: 2, tower: 1 }) : mix({ class: 8, food: 1, tower: 0.5 }),
    })
  } else if (hour < 17.2) {
    // College buses leave at half past four; everyone else drifts to the hostels and the tower.
    const bus = hour < 16.75 ? 6 : 1
    Object.assign(plan, { busy: 1, pairs: 0.3 + 0.6 * ramp(hour, 16.3, 17), from: mix({ class: 8 }), to: mix({ bus, hostel: 4, tower: 2, food: 2, grounds: 2, garden: 1 }), linger: 240, hurry: hour < 16.5 ? 1.15 : 1 })
  } else if (hour < 20) {
    Object.assign(plan, { busy: 0.82, pairs: 1, from: mix({ hostel: 5, class: 1, food: 1, grounds: 1 }), to: mix({ tower: 4, grounds: 4, food: 3, garden: 2, hostel: 2, mess: hour > 19.3 ? 4 : 0 }), linger: 420, hurry: 0.86 })
  } else if (hour < 21.6) {
    Object.assign(plan, { busy: 0.5, pairs: 0.4 * (1 - ramp(hour, 20, 21.4)), from: mix({ mess: 4, tower: 2, hostel: 2, grounds: 1 }), to: mix({ hostel: 6, mess: hour < 20.8 ? 3 : 0, tower: 1 }), linger: 200, hurry: 0.9 })
  }

  // In the rain people stay where there is a roof, and nobody sits on wet granite.
  const wet = Math.max(0, Math.min(1, (rain - 0.12) * 3))
  plan.busy *= 1 - 0.62 * wet
  plan.pairs *= 1 - 0.94 * wet
  plan.linger *= 1 - 0.8 * wet
  plan.hurry *= 1 + 0.25 * wet
  if (wet > 0.3) for (const want of ['tower', 'grounds', 'garden'] as const) plan.to[want] *= 0.15
  return plan
}

/** Picks one kind of place from a set of weights with a number from 0 to 1. */
export function choose(weights: Record<Want, number>, roll: number): Want {
  let total = 0
  for (const want of WANTS) total += weights[want]
  let left = roll * total
  for (const want of WANTS) {
    left -= weights[want]
    if (left < 0) return want
  }
  return 'class'
}
