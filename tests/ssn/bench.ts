/** Servers, pages and rude guests for the break-it tests. Everything opened here is closed after each test. */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { connect, type AddressInfo } from 'node:net'
import { after, afterEach } from 'node:test'
import { WebSocketServer } from 'ws'
import { SEATS } from '../../lib/ssn-live/protocol'
import { startServer, type ServerOptions } from '../../scripts/ssn/live-server'
import { ORIGIN, until } from './visitor'
import { actAsBrowser, openWorld } from './world'

export const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
export const key = (n: number) => n.toString(16).padStart(16, '0')
const loose: unknown[] = []
process.on('unhandledRejection', error => loose.push(error))
process.on('uncaughtException', error => loose.push(error))
after(() => assert.deepEqual(loose, [], 'nothing went wrong unseen'))

export const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

export async function serve(options: ServerOptions = {}) {
  const server = startServer({ port: 0, host: '127.0.0.1', perAddress: SEATS, joins: 100_000, ...options })
  cleanups.push(() => server.stop())
  const port = await server.ready
  return { server, port, base: `http://127.0.0.1:${port}` }
}
export const world = (endpoint: string) => {
  const opened = openWorld(endpoint)
  cleanups.push(opened.stop)
  return opened
}
export const browser = (options?: Parameters<typeof actAsBrowser>[0]) => {
  const page = actAsBrowser(options)
  cleanups.push(page.restore)
  return page
}

/** A connection we can mistreat below the level any library allows. */
export async function rawSocket(port: number, path: string) {
  const socket = connect(port, '127.0.0.1')
  cleanups.push(() => socket.destroy())
  let received = ''
  let closed = false
  socket.on('data', data => (received += data.toString('latin1')))
  socket.on('error', () => (closed = true))
  socket.on('close', () => (closed = true))
  socket.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nOrigin: ${ORIGIN}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n`)
  await until(() => received.includes('\r\n\r\n') || closed)
  return { socket, isClosed: () => closed, status: received.slice(9, 12) }
}

/** One frame, masked as a browser would. */
export const frame = (opcode: number, body: Buffer) => {
  const size = body.length < 126 ? Buffer.from([128 | body.length]) : Buffer.from([254, body.length >> 8, body.length & 255])
  return Buffer.concat([Buffer.from([128 | opcode]), size, Buffer.alloc(4), body])
}

/** A server we can make say anything. */
export async function impostor(greet: (send: (data: Uint8Array | string) => void, url: string) => void) {
  const http = createServer((_, res) => void res.end('{"campus":"ddddd"}'))
  const sockets = new WebSocketServer({ server: http })
  let visits = 0
  sockets.on('connection', (socket, req) => {
    visits++
    greet(data => socket.send(data), req.url ?? '')
  })
  await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve))
  cleanups.push(() => {
    sockets.clients.forEach(socket => socket.terminate())
    http.closeAllConnections()
    return new Promise(resolve => http.close(resolve))
  })
  return { base: `http://127.0.0.1:${(http.address() as AddressInfo).port}`, visits: () => visits, sockets }
}
