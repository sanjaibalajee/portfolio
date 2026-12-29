/** The confession board on this machine: the same box as the worker's, kept in memory. */
import type { IncomingMessage } from 'node:http'
import { Box, readAsk } from '../../lib/ssn-live/confessions'
import type { ChatMode } from '../../lib/ssn-live/protocol'

export function createConfessions({ mode, salt, secret }: { mode: ChatMode; salt: string; secret?: string }) {
  const box = new Box()
  return async (req: IncomingMessage, path: string, reply: (status: number, body: unknown) => void) => {
    try {
      const now = Date.now()
      const ask = await readAsk({ method: req.method ?? '', path, body: req, address: req.socket.remoteAddress ?? '', authorization: req.headers.authorization ?? null, salt, secret, now })
      if (typeof ask === 'number') return reply(ask, null)
      const { status, body } = box.answer(ask, mode, now)
      reply(status, body)
    } catch {
      reply(400, null)
    }
  }
}
