import { givesContact, isRude } from '../ssn-live/manners'

export const MIN_IDEA_LETTERS = 4
export const MAX_IDEA_LENGTH = 240
export const MAX_AUTHOR_LENGTH = 32
export const MAX_REQUEST_BYTES = 2048

const UNSEEN = /[\p{C}\u115f\u1160\u3164\uffa0\u2800\ufdfd\u{12000}-\u{1254f}]/gu

/** Collapses whitespace, strips invisible formatting characters, and normalizes Unicode. */
export function cleanText(raw: string, maxLength: number) {
  return raw
    .slice(0, maxLength * 8)
    .replace(/[\s\u2028\u2029]+/gu, ' ')
    .replace(UNSEEN, '')
    .normalize('NFC')
    .replace(/([\u0300-\u036f\u0483-\u0489\u20d0-\u20ff])[\u0300-\u036f\u0483-\u0489\u20d0-\u20ff]+/gu, '$1')
    .replace(/(\p{M}{3})\p{M}+/gu, '$1')
    .replace(/ +/g, ' ')
    .trim()
}

/** Normalized key for catching duplicate feature requests regardless of casing or punctuation. */
export function normalizeIdea(idea: string) {
  return idea
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, MAX_IDEA_LENGTH)
}

export function validateIdea(raw: unknown): { idea: string; error: null } | { idea: null; error: string } {
  if (typeof raw !== 'string') return { idea: null, error: 'write a few words about what you want added' }
  const idea = cleanText(raw, MAX_IDEA_LENGTH)
  const letters = idea.replace(/[^\p{L}]/gu, '').length
  if (!idea || letters < MIN_IDEA_LETTERS) return { idea: null, error: 'write a few more words so we know what you mean' }
  if (Array.from(idea).length > MAX_IDEA_LENGTH) return { idea: null, error: `keep it under ${MAX_IDEA_LENGTH} letters` }
  if (isRude(idea)) return { idea: null, error: 'not in those words' }
  if (givesContact(idea)) return { idea: null, error: 'no links, handles, phone or roll numbers' }
  return { idea, error: null }
}

export function validateAuthor(raw: unknown): { author: string; error: null } | { author: null; error: string } {
  if (raw === undefined || raw === null || raw === '') return { author: '', error: null }
  if (typeof raw !== 'string') return { author: null, error: 'that name does not look right' }
  const author = cleanText(raw, MAX_AUTHOR_LENGTH)
  if (!author) return { author: '', error: null }
  if (Array.from(author).length > MAX_AUTHOR_LENGTH) return { author: null, error: `keep your name under ${MAX_AUTHOR_LENGTH} letters` }
  if (isRude(author) || givesContact(author)) return { author: null, error: 'not that name. leave it blank or try another' }
  return { author, error: null }
}

export function parseCreateBody(input: unknown): { idea: string; author: string; error: null } | { idea: null; author: null; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { idea: null, author: null, error: 'invalid request' }
  const body = input as Record<string, unknown>
  const checkedIdea = validateIdea(body.idea)
  if (checkedIdea.error !== null) return { idea: null, author: null, error: checkedIdea.error }
  const checkedAuthor = validateAuthor(body.author)
  if (checkedAuthor.error !== null) return { idea: null, author: null, error: checkedAuthor.error }
  return { idea: checkedIdea.idea, author: checkedAuthor.author, error: null }
}

export function parseVoteBody(input: unknown): { id: number; voted: boolean; error: null } | { id: null; voted: null; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { id: null, voted: null, error: 'invalid vote' }
  const body = input as Record<string, unknown>
  const { id, voted } = body
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1 || typeof voted !== 'boolean') {
    return { id: null, voted: null, error: 'invalid vote' }
  }
  return { id, voted, error: null }
}

/** Reads a request body up to `maxBytes` without trusting Content-Length. Returns null if oversized. */
export async function readLimitedBody(request: Request, maxBytes = MAX_REQUEST_BYTES) {
  const reader = request.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) return text + decoder.decode()
    bytes += chunk.value.byteLength
    if (bytes > maxBytes) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(chunk.value, { stream: true })
  }
}
