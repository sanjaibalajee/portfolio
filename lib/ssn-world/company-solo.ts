import { createCompany as createCircle } from '../ssn-live/company'
import type { Social } from '../ssn-live/social'
import { savedName } from './dressing-store'
import type { Stage } from './stage'

/** The same company with nobody in it, for when there is no live connection at all. Everything still answers. */
export function createSolo(stage: Pick<Stage, 'player'>): Social {
  const name = savedName()
  return createCircle({
    send() {}, locate() {}, place: () => 0, together: () => false, now: Date.now, name: () => name, position: () => stage.player.position,
    members: () => [], campus: () => '', move: async () => false,
  }).social
}

/** A part of the world that failed to start answers everything with nothing, so look for something it can't fake. */
export const socialIn = (live: { social?: Social } | undefined) => (typeof live?.social?.chat === 'string' ? live.social : null)
