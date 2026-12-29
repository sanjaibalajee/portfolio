/** The name somebody types for themselves. Runs on the page, for a quick answer, and again on the server, which has the last word. */
import { dragged, givesContact, isRude, plain, SCRIPTS, SIGNS, tidy } from './manners'

export const FEWEST_LETTERS = 2
export const MOST_LETTERS = 20

export type Flaw = 'short' | 'long' | 'letters' | 'rude' | 'contact' | 'staff'

/** A letter and the marks on it, which only Indian letters need: every accented Latin one is a letter of its own. */
const LETTER = SCRIPTS.map(script => `(?=\\p{L})\\p{Script=${script}}${script === 'Latin' ? '' : `(?:(?=\\p{M})\\p{Script=${script}}){0,3}`}`).join('|')
const SHAPE = new RegExp(`^(?:${LETTER}|[0-9 .'-])+$`, 'u')

/** What takes up room: marks sit on the letter before them. */
const lettersIn = (name: string) => name.match(/\P{M}\p{M}*/gu) ?? []

/** The way it would be shown, whether or not it may be. Doing it twice changes nothing. */
const neat = (text: string) => (tidy(text.slice(0, 400)
  // Phones turn a plain quote and hyphen into finer ones.
  .replace(/[\u2018\u2019\u02b9\u02bc\u2032`\u00b4]/g, "'").replace(/[\u2010-\u2015\u2212]/g, '-').normalize('NFKC')) ?? '')
  .replace(/([.'-])\1+/g, '$1').replace(/^[ .'-]+|[ '-]+$/g, '')

const similar = (text: string) => text.replace(/[^\p{L}\p{M}0-9]/gu, '').replace(/l/g, 'i').replace(/rn/g, 'm').replace(/vv/g, 'w')
/** Two names with the same likeness would be taken for each other. */
export const likeness = (name: string) => similar(Array.from(plain(name), sign => SIGNS[sign] ?? sign).join(''))
/** adm1n, and admin 1. */
const likenesses = (name: string) => [likeness(name), similar(plain(name).replace(/[0-9]/g, ''))]

const any = (words: string) => words.split(' ').map(word => (word.length > 4 ? dragged(likeness(word)) : likeness(word))).join('|')
const STAFF = any('ssn ssnce admin sysadmin administrator moderator mod staff principal warden hod registrar chairman security official system server owner webmaster support helpdesk developer superuser அட்மின் எட்மின் நிர்வாகி முதல்வர் एडमिन प्रशासक प्रिंसिपल प्रधानाचार्य')
const BESIDE = any('the ssn real official campus college site game team chief head vice super your im iam mr ms')
const ONE_OF_THEM = new RegExp(`^(?:${STAFF})s?$`, 'u')
const ALL_TOGETHER = new RegExp(`^(?:(?:${BESIDE})*(?:${STAFF})(?:s|${BESIDE})*$|${any('admin moderator principal official ssn')})`, 'u')
/** What the page itself calls people. */
const NOT_A_NAME = new RegExp(`^(?:${any('you yourself me myself us everyone everybody nobody noone someone somebody anyone anybody unknown anonymous null undefined bot muted deleted')})$`, 'u')

const isStaff = (name: string) =>
  likenesses(name).some(all => ALL_TOGETHER.test(all) || NOT_A_NAME.test(all)) || name.split(/[ .'-]+/).some(word => likenesses(word).some(one => ONE_OF_THEM.test(one)))

/** What they may be called, or '' and why not. Nothing typed is not a flaw: they go by the made-up name. */
export function readCalled(text: string): { called: string; flaw: Flaw | null } {
  if (!text.trim()) return { called: '', flaw: null }
  const name = neat(text)
  const size = lettersIn(name).length
  const flaw = isRude(name) ? 'rude' : givesContact(name) ? 'contact' : !SHAPE.test(name) || !/\p{L}/u.test(name) || /(\p{M})\1/u.test(name) ? 'letters'
    : size < FEWEST_LETTERS ? 'short' : size > MOST_LETTERS ? 'long' : isStaff(name) ? 'staff' : null
  return { called: flaw ? '' : name, flaw }
}

/** The second ravi on a campus is ravi 2. `taken` holds likenesses. */
export function tellApart(called: string, taken: ReadonlySet<string>) {
  if (!taken.has(likeness(called))) return called
  for (let count = 2; count < 200; count++) {
    const next = `${lettersIn(called).slice(0, MOST_LETTERS - 1 - String(count).length).join('').trimEnd()} ${count}`
    if (!taken.has(likeness(next))) return next
  }
  return ''
}
