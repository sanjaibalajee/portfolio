/** One song as the page knows it: enough to show it, play its preview from Apple and link to the full thing. */
export type Track = {
  id: number
  title: string
  artist: string
  album: string
  /** Square cover, 100 pixels. `artwork` asks Apple for another size. */
  art: string
  /** A short preview, streamed straight from Apple and never from us. */
  preview: string
  /** The song's page on Apple Music. */
  link: string
}

const PREVIEWS = /^audio-ssl\.itunes\.apple\.com$/
const PICTURES = /^is[1-5]-ssl\.mzstatic\.com$/
const PAGES = /^(music|itunes)\.apple\.com$/
const TITLE = 140

function hosted(address: unknown, hosts: RegExp): string | null {
  if (typeof address !== 'string' || address.length > 600) return null
  try {
    const url = new URL(address)
    return url.protocol === 'https:' && !url.username && !url.port && hosts.test(url.hostname) ? url.href : null
  } catch {
    return null
  }
}

const words = (value: unknown) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, TITLE) : ''

/** One spelling for every way of typing the same search, so that the same songs are only ever asked for once. */
export const tidyWords = (query: string) => query.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()

export const isTrackId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 100000 && (value as number) < 1e12

/**
 * Reads one song out of an answer from Apple, or from our own route. Anything explicit, without a preview,
 * or pointing somewhere other than Apple's own hosts comes back as null.
 */
export function readTrack(raw: unknown): Track | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as Record<string, unknown>
  const id = item.trackId ?? item.id
  if (!isTrackId(id)) return null
  if ('kind' in item && item.kind !== 'song') return null
  if (item.trackExplicitness === 'explicit') return null
  const preview = hosted(item.previewUrl ?? item.preview, PREVIEWS)
  const art = hosted(item.artworkUrl100 ?? item.art, PICTURES)
  const link = hosted(item.trackViewUrl ?? item.link, PAGES)
  const title = words(item.trackName ?? item.title)
  const artist = words(item.artistName ?? item.artist)
  if (!preview || !art || !link || !title || !artist) return null
  return { id, title, artist, album: words(item.collectionName ?? item.album), art, preview, link }
}

/** The cover at `size` pixels square. Apple's picture addresses end in the size, so asking for another is a matter of spelling. */
export const artwork = (track: Track, size: number) => track.art.replace(/\/\d+x\d+bb\.(jpg|png|webp)$/, `/${size}x${size}bb.$1`)

/** Film songs arrive as `Name (From "Film")`; the short form is what fits on a board. */
export const shortTitle = (title: string) => title.replace(/\s*[\[(](from|feat\.?|original)\b[^\])]*[\])]/gi, '').replace(/\s*\[[^\]]*\]$/, '').trim() || title
