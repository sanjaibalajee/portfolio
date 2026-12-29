/** Kept out of the first download: the rules bring the word lists with them. */
import { FEWEST_LETTERS, MOST_LETTERS, readCalled, type Flaw } from '@/lib/ssn-live/names'

const SAYS: Record<Flaw, string> = {
  short: `one letter is an initial. ${FEWEST_LETTERS} at least.`,
  long: `too long for the id card. ${MOST_LETTERS} letters at most.`,
  letters: 'letters in english, tamil or hindi, numbers, and . \' - only.',
  rude: 'not that one. try another.',
  contact: 'just a name. no numbers or places to find you.',
  staff: 'that one belongs to the office. try another.',
}

/** What they would be called, and what to say if it can't be that. */
export function judge(text: string) {
  const { called, flaw } = readCalled(text)
  return { called, flaw, says: flaw ? SAYS[flaw] : '' }
}
