import { recall, remember } from './memory'
import { GHOSTS, NOTES, TITLES, type Title } from './interior-words'

/** Your library card: what you have out and when it is due, how often you have signed in, which notes you have found. */
export type Card = { loan: { id: string; due: number } | null; visits: number; signed: number; notes: number[]; strikes: number }

const DAY = 86400000
const INDIA = 5.5 * 3600000
export const LOAN_DAYS = 14
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

const blank = (): Card => ({ loan: null, visits: 0, signed: 0, notes: [], strikes: 0 })
const isCard = (value: unknown): value is Card => {
  if (!value || typeof value !== 'object') return false
  const card = value as Card
  const loan = card.loan === null || (typeof card.loan?.id === 'string' && Number.isFinite(card.loan.due) && TITLES.some(title => title.id === card.loan!.id))
  return loan && Number.isFinite(card.visits) && Number.isFinite(card.signed) && Array.isArray(card.notes) && card.notes.every(note => Number.isInteger(note) && note >= 0 && note < NOTES.length)
}

export const loadCard = (): Card => {
  const card = { ...blank(), ...recall('library', blank(), isCard) }
  return { ...card, notes: [...new Set(card.notes)] }
}
export const saveCard = (card: Card) => remember('library', card)

/** Which day it is in Chennai, counted from 1970. */
export const dayOf = (ms: number) => Math.floor((ms + INDIA) / DAY)

/** Books come back by closing time on the fourteenth day, by the calendar in Chennai. */
export function dueDate(now: number) {
  return (dayOf(now) + LOAN_DAYS + 1) * DAY - INDIA - 1
}

/** A date as the stamp inside the cover has it. */
export function dateText(ms: number) {
  const date = new Date(ms + INDIA)
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`
}

export const daysLate = (due: number, now: number) => Math.max(0, dayOf(now) - dayOf(due))
export const titleOf = (id: string) => TITLES.find(title => title.id === id) ?? null

export type Found = { name: string; shelf: string; status: string; title: Title | null }

/** Looks a few words up in the catalogue. The best matches first; with nothing typed, a page of everything. */
export function search(query: string, onLoan: string | null, limit = 6): Found[] {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  const all: Found[] = [
    ...TITLES.map(title => ({ name: title.name, shelf: title.shelf, status: title.id === onLoan ? 'issued to you' : 'on shelf', title })),
    ...GHOSTS.map(ghost => ({ ...ghost, title: null })),
  ]
  const scored = all.map((found, order) => {
    const name = `${found.name} ${found.shelf}`
    const score = words.reduce((sum, word) => sum + (name.includes(word) ? (name.split(/[^a-z0-9]+/).includes(word) ? 2 : 1) : 0), 0)
    return { found, score, order }
  })
  return scored.filter(({ score }) => !words.length || score > 0).sort((a, b) => b.score - a.score || (a.order * 7) % 11 - (b.order * 7) % 11).slice(0, limit).map(({ found }) => found)
}
