/** Makes a voice small. The relay is free up to so many gigabytes, and packets cost as much as what is in them. No DOM. */

/** Bits a second. Clear for speech, and more than most phone calls get. */
export const BITRATE = 20_000
/** Milliseconds of voice in a packet. Browsers send 20, and every packet carries some 70 bytes of addresses and seals. */
const PACKET = 60

/**
 * What the other page says it would like to be sent, changed to ask for less: one ear's worth, long packets, and next to nothing while nobody speaks (`usedtx`).
 * Changed by whoever is about to send, so it also works on a page that never heard of this. A browser that doesn't know one of them leaves it out.
 */
export function slimmer(sdp: string) {
  const type = /^a=rtpmap:(\d+) opus\//im.exec(sdp)?.[1]
  if (!type) return sdp
  const wishes = { stereo: 0, usedtx: 1, useinbandfec: 1, maxaveragebitrate: BITRATE }
  const lines = sdp.split('\r\n').filter(line => !/^a=(max)?ptime:/.test(line))
  const mine = `a=fmtp:${type} `
  const said = lines.find(line => line.startsWith(mine))?.slice(mine.length).split(';').map(each => each.trim()).filter(each => each && !(each.split('=')[0] in wishes)) ?? []
  const asked = [mine + [...said, ...Object.entries(wishes).map(([name, value]) => `${name}=${value}`)].join(';'), `a=ptime:${PACKET}`]
  return lines.filter(line => !line.startsWith(mine)).flatMap(line => (line.toLowerCase().startsWith(`a=rtpmap:${type} opus/`) ? [line, ...asked] : [line])).join('\r\n')
}
