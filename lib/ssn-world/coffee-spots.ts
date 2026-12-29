/** The twelve filter coffees and their clues. Free of three.js, so the page can list them. */
export const COFFEES = [
  { id: 'cse', clue: 'beside a door that opens for people with id cards' },
  { id: 'tower', clue: 'where the clock can see you, round the back' },
  { id: 'fountain', clue: 'on the edge of the blue water. do not drink the other one' },
  { id: 'gate', clue: 'behind the big stone letters, out of the guard\'s sight' },
  { id: 'stage', clue: 'by the open air stage, waiting to be called up' },
  { id: 'goal', clue: 'in the back of the net. it counts' },
  { id: 'cricket', clue: 'far side of the boundary, with whoever is fielding there' },
  { id: 'lake', clue: 'where the campus runs out and the water starts' },
  { id: 'mess', clue: 'behind the mess, which tells you something about the mess' },
  { id: 'hall', clue: 'backstage at the auditorium' },
  { id: 'tennis', clue: 'by the tennis courts. nobody has booked them' },
  { id: 'buses', clue: 'between the buses, left by someone who missed one' },
] as const
export type CoffeeId = (typeof COFFEES)[number]['id']
