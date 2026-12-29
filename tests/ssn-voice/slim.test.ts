/** What we ask our own browser to send, going by what the others' browsers say. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { slimmer } from '../../lib/ssn-live/voice-slim'

const sdp = (...lines: string[]) => ['v=0', 'm=audio 9 UDP/TLS/RTP/SAVPF 111 0', ...lines, 'a=candidate:1 1 udp 1 1.2.3.4 5 typ relay', ''].join('\r\n')
const WISH = 'stereo=0;usedtx=1;useinbandfec=1;maxaveragebitrate=20000'

test('a voice is asked for small, whatever browser is asking', () => {
  assert.equal(slimmer(sdp('a=rtpmap:111 opus/48000/2', 'a=rtcp-fb:111 transport-cc', 'a=fmtp:111 minptime=10;useinbandfec=1', 'a=rtpmap:0 PCMU/8000')),
    sdp('a=rtpmap:111 opus/48000/2', `a=fmtp:111 minptime=10;${WISH}`, 'a=ptime:60', 'a=rtcp-fb:111 transport-cc', 'a=rtpmap:0 PCMU/8000'))
  assert.equal(slimmer(sdp('a=fmtp:109 maxplaybackrate=48000;stereo=1;useinbandfec=1', 'a=fmtp:101 0-15', 'a=rtpmap:109 opus/48000/2', 'a=ptime:20', 'a=maxptime:40')),
    sdp('a=fmtp:101 0-15', 'a=rtpmap:109 opus/48000/2', `a=fmtp:109 maxplaybackrate=48000;${WISH}`, 'a=ptime:60'))
  assert.equal(slimmer(sdp('a=rtpmap:96 OPUS/48000/2')), sdp('a=rtpmap:96 OPUS/48000/2', `a=fmtp:96 ${WISH}`, 'a=ptime:60'))
})

test('asking twice is asking once, and what isn\'t a voice is left alone', () => {
  const once = slimmer(sdp('a=rtpmap:111 opus/48000/2', 'a=fmtp:111 minptime=10'))
  assert.equal(slimmer(once), once)
  for (const other of ['', 'o', sdp('a=rtpmap:0 PCMU/8000')]) assert.equal(slimmer(other), other)
})
