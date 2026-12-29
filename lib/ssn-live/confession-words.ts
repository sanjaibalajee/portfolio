/** Every word on the confession board that wasn't written by a visitor. No imports, no DOM: the page and both servers read it. */

/** The two halves of a ready-made confession. Any first goes with any second. Only add to the end of either list: pages send the numbers. */
export const FIRSTS = [
  'i still', 'i secretly', 'every semester i', 'nobody knows that i', 'during the viva i', 'even on sundays i', 'after one filter coffee i', 'for internal marks i',
  'in front of the whole class i', 'when nobody is looking i', 'i said i would stop, but i', 'to save my attendance i', 'on the last bench i', 'five minutes before the exam i',
  'every time it rains i', 'as a responsible senior i',
] as const
export const SECONDS = [
  'owe rishabs forty rupees', 'sign for three other people', 'read the syllabus for the first time', 'pretend to look for a pen', 'ask which unit this is',
  'clap before it is over', 'smile at the class adviser and walk faster', 'write the aim and stop there', 'borrow a pen and return the cap', 'count the ceiling fans',
  'laugh one second late', 'refresh the results page', 'draw a box round the wrong answer', 'save the file as final two', 'say yes sir to a question that needed a number',
  'eat lunch at half past ten', 'return the umbrella, but not the same one', 'nod at a circuit i have never seen before', 'look for the room that was changed last week', 'tell people i am on the way',
] as const

/** How a confession may be signed: one of the first list, and one of the second or nothing. Only add to the end of either. */
export const SIGNERS = ['someone', 'a first year', 'a second year', 'a third year', 'a final year', 'an alum', 'a hosteller', 'a day scholar'] as const
export const BRANCHES = ['', 'cse', 'it', 'ece', 'eee', 'mech', 'civil', 'chemical', 'biomedical', 'management', 'law'] as const
