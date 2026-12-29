/**
 * Edits the chat filter's word list without leaving the words lying about in the repo.
 *   node --import tsx scripts/ssn/hide-words.ts show > /tmp/words.txt     then edit it, one a line
 *   node --import tsx scripts/ssn/hide-words.ts save /tmp/words.txt       and run npm run test:ssn
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { hide, reveal } from '../../lib/ssn-live/manners'

const file = new URL('../../lib/ssn-live/manners.ts', import.meta.url)
const line = /const HIDDEN = '([^']*)'/
const source = readFileSync(file, 'utf8')
const [, action, path] = process.argv.slice(1)

if (action === 'show') console.log(reveal(source.match(line)?.[1] ?? '').join('\n'))
else if (action === 'save' && path) {
  const words = [...new Set(readFileSync(path, 'utf8').split('\n').map(word => word.trim().toLowerCase().normalize('NFC')).filter(Boolean))].sort()
  writeFileSync(file, source.replace(line, `const HIDDEN = '${hide(words)}'`))
  console.log(`${words.length} words saved`)
} else console.log('show, or save <file>')
