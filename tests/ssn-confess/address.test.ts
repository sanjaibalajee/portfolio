/** One reading of an address, for every limit there is. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { networkOf } from '../../lib/ssn-live/address'

test('every way of writing an address is the same network', () => {
  const same = [
    ['192.0.2.25', '::ffff:192.0.2.25', '::FFFF:c000:219', '0:0:0:0:0:ffff:192.0.2.25', '0000:0000:0000:0000:0000:ffff:c000:0219', ' 192.0.2.25 '],
    ['2001:db8::1', '2001:db8::2', '2001:db8:0:0::ffff', '2001:0DB8:0000:0000:1234:5678:9abc:def0', '2001:db8:0:0:1:2:3:4', '2001:db8::a:b:c:d', '2001:db8::192.0.2.1'],
    ['2001:db8:0:1::', '2001:db8:0:1:ffff:ffff:ffff:ffff', '2001:db8::1:0:0:0:1'],
    ['fe80::1%eth0', 'fe80::2%wlan0', 'fe80::3'],
    ['::1', '::2', '0:0:0:0:0:0:0:1'],
    // All that can't be read is one more.
    ['', 'nonsense', '1.2.3', '1.2.3.400', '01.2.3.4', '1::2::3', '1:2:3', '1:2:3:4:5:6:7:8:9', '1:2:3:4:5:6:7::8:9', '12345::', '::1.2.3.400', 'g::1'],
  ]
  const networks = same.map(spellings => [...new Set(spellings.map(networkOf))])
  for (const [i, network] of networks.entries()) assert.equal(network.length, 1, `${same[i]}: ${network}`)
  assert.equal(new Set(networks.flat()).size, same.length)
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0::/64')
})

// Not a plain import: the worker is checked against Cloudflare's types, which don't get on with the browser's.
const file = '../../workers/ssn/index'
test('the worker\'s limits on arriving and on reading go by the network too', async () => {
  const { default: front } = (await import(file)) as { default: { fetch: (req: Request, env: unknown, ctx: unknown) => Promise<Response> } }
  const keys = { ARRIVALS: new Set<string>(), BOARD_READS: new Set<string>() }
  const limiter = (name: keyof typeof keys) => ({ limit: async ({ key }: { key: string }) => ({ success: !keys[name].add(key) }) })
  const env = { ALLOWED_ORIGINS: 'https://www.example.com', ARRIVALS: limiter('ARRIVALS'), BOARD_READS: limiter('BOARD_READS') }
  const visit = async (path: string, address: string) => assert.equal((await front.fetch(new Request(`https://live.example${path}`, { headers: { Origin: 'https://www.example.com', 'CF-Connecting-IP': address } }), env, { waitUntil() {} })).status, 429)
  for (const address of ['2001:db8::1', '2001:db8::2', '2001:db8:0:0:9::1']) for (const path of ['/campus', '/boards/coffee']) await visit(path, address)
  assert.deepEqual([keys.ARRIVALS.size, keys.BOARD_READS.size], [1, 1])
  await visit('/campus', '2001:db8:0:1::1')
  assert.equal(keys.ARRIVALS.size, 2)
})
