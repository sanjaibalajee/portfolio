'use client'

import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ComponentType } from 'react'
import type { World } from '@/lib/ssn-world'
import type { Part } from '@/lib/ssn-world/late'
import { Choices } from './choices'

/** A piece of the page that is downloaded after the campus. Kept once it is here, and asked for afresh if it would not come. */
export type Piece<P> = { got: ComponentType<P> | null; fetch: () => Promise<unknown> }
export function piece<P>(load: () => Promise<ComponentType<P>>): Piece<P> {
  let coming: Promise<unknown> | null = null
  const made: Piece<P> = {
    got: null,
    fetch: () => coming ??= load().then(body => {
      made.got = body
    }).catch(error => {
      coming = null
      throw error
    }),
  }
  return made
}

/** The piece itself once it is here, whether the last try failed, and how to try again. `also` is anything else that has to come first. */
export function usePiece<P>(wanted: Piece<P>, also?: () => Promise<boolean>) {
  const [body, setBody] = useState<{ Body: ComponentType<P> } | null>(() => (wanted.got && !also ? { Body: wanted.got } : null))
  const [tries, setTries] = useState({ count: 0, failed: false })
  const [first] = useState(() => also)
  useEffect(() => {
    let gone = false
    Promise.all([wanted.fetch(), first?.() ?? true]).then(([, up]) => {
      if (gone) return
      if (up && wanted.got) setBody({ Body: wanted.got })
      else setTries(old => ({ ...old, failed: true }))
    }, error => {
      console.warn(error)
      if (!gone) setTries(old => ({ ...old, failed: true }))
    })
    return () => {
      gone = true
    }
  }, [wanted, first, tries.count])
  const again = useCallback(() => setTries(old => ({ count: old.count + 1, failed: false })), [])
  return { Body: body?.Body ?? null, failed: tries.failed, again }
}

export const MISSING = 'this part hasn\'t come down. blame the signal'
const ITEMS = [{ id: 'again', text: 'try again', note: '' }, { id: 'leave', text: 'never mind', note: '' }]

/** For something that opens on a tap: says it is on its way, and if it isn't, offers another go. */
export function Opening<P extends { onClose: () => void }>({ of, ...rest }: { of: Piece<P> } & P) {
  const props = rest as unknown as P
  const { Body, failed, again } = usePiece(of)
  // What was pressed gets the focus back at the end. The "one moment" would otherwise take that with it when it goes.
  const [from] = useState(() => document.activeElement)
  useLayoutEffect(() => {
    if (Body && document.activeElement === document.body && from instanceof HTMLElement) from.focus({ preventScroll: true })
  }, [Body, from])
  if (Body) return <Body {...props} />
  return <Choices menu={{ title: failed ? MISSING : 'one moment', items: failed ? ITEMS : [] }} onChoose={id => (id === 'again' ? again() : props.onClose())} onClose={props.onClose} />
}

const REST = 15_000

/** For something that is simply there. Nobody is told if it is late; it keeps trying. */
export function Arriving<P extends object>({ of, fallback = null, ...rest }: { of: Piece<P>; fallback?: React.ReactNode } & P) {
  const { Body, failed, again } = usePiece(of)
  useEffect(() => {
    if (!failed) return
    const timer = setTimeout(again, REST)
    return () => clearTimeout(timer)
  }, [failed, again])
  return Body ? <Body {...rest as unknown as P} /> : fallback
}

const nothing = () => () => {}
/** Whether one of the world's late parts is up yet. */
export const usePart = (world: World | null, part: Part) =>
  useSyncExternalStore(useCallback(tell => (world ? world.late.when(part, tell) : nothing()), [world, part]), () => world?.late.state(part) === 'on', () => false)
