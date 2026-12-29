/** One song as Apple's search API sends it, with only the fields we read. */
export const apple = (id: number, extra: Record<string, unknown> = {}) => ({
  wrapperType: 'track', kind: 'song', trackId: id, trackName: `song ${id}`, artistName: 'someone', collectionName: 'an album',
  previewUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/x/${id}.m4a`,
  artworkUrl100: `https://is1-ssl.mzstatic.com/image/thumb/x/${id}/100x100bb.jpg`,
  trackViewUrl: `https://music.apple.com/in/album/x/1?i=${id}&uo=4`,
  trackExplicitness: 'notExplicit', collectionExplicitness: 'notExplicit', trackPrice: 18,
  ...extra,
})

export type Upstream = { calls: string[]; fail: boolean; results: (address: URL) => unknown[]; reply?: (address: URL) => Response }

/** A stand-in for Apple: counts what it is asked and answers from `results`. */
export function upstream(results: Upstream['results']): Upstream & { fetch: (address: string) => Promise<Response> } {
  const state: Upstream = { calls: [], fail: false, results }
  return Object.assign(state, {
    async fetch(address: string) {
      state.calls.push(address)
      if (state.fail) throw new Error('down')
      const url = new URL(address)
      return state.reply?.(url) ?? Response.json({ resultCount: 0, results: state.results(url) })
    },
  })
}

export const idsOf = (address: URL) => (address.searchParams.get('id') ?? '').split(',').filter(Boolean).map(Number)
