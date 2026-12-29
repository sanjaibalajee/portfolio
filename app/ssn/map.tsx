'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { LocateFixed, Minus, Plus, X } from 'lucide-react'
import type { Campus, Point } from '@/lib/ssn-world/types'
import type { World } from '@/lib/ssn-world'
import { directory, GROUPS, type Spot } from '@/lib/ssn-world/directory'
import type { Target } from './arrive'
import { createChart, drawLive, plain, planOf, whole, type Chart, type Pick } from './map-chart'
import { shut } from './dialogs'
import { Cap } from './keys'
import { SELLS } from './looks'
import { spotsOf } from './read'
import { fetchCampus } from './safety'
import { useFrame, type Ticker } from './ticker'
import { button, focus, IconButton, ROOMY_PANEL } from './ui'

type MapProps = { world: World; campus: Campus; ticker: Ticker }

/** North up, with you in the middle. Redrawn a few times a second. */
export function MiniMap({ world, campus, ticker, onOpen }: MapProps & { onOpen: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const kept = useRef<{ c: CanvasRenderingContext2D; width: number; height: number } | null>(null)
  useEffect(() => {
    const element = canvas.current
    const c = element?.getContext('2d')
    if (!element || !c) return
    const watcher = new ResizeObserver(() => {
      kept.current = { c, ...plain(element, c) }
    })
    watcher.observe(element)
    return () => watcher.disconnect()
  }, [])
  useFrame(ticker, ({ heading }) => {
    if (!kept.current?.width) return
    const { c, width, height } = kept.current
    const { x, z } = world.stage.player.position
    const view = { width, height, x, z, scale: 0.42 }
    whole(c, planOf(campus), view)
    drawLive(c, world, view, heading)
  }, 90)
  return (
    <button type="button" aria-label="open the full map" aria-keyshortcuts="M" title="map (m)" onClick={onOpen}
      className={`pointer-events-auto relative block size-[min(7rem,112px)] touch-manipulation rounded-xl shadow-[0_2px_12px_rgb(0_0_0/.3)] md:size-[160px] [@media(max-height:480px)]:size-[112px] [@media(max-height:316px)]:size-[88px]! [@media(max-height:270px)]:hidden! ${focus}`}>
      <canvas ref={canvas} aria-hidden="true" className="h-full w-full rounded-xl border border-white/25" />
      <span className="absolute bottom-0 left-5"><Cap id="map" /></span>
      <span aria-hidden="true" className="absolute left-1/2 top-1 -translate-x-1/2 text-[10px] font-semibold leading-none text-white [text-shadow:0_0_3px_#000]">n</span>
    </button>
  )
}

/** The whole campus to push about and zoom into, and the same places listed below for the keyboard. */
function Places({ campus, spots, world = null, ticker, picked, onPick }: { campus: Campus; spots: Spot[]; world?: World | null; ticker?: Ticker; picked: Pick | null; onPick: (pick: Pick) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const chart = useRef<Chart | null>(null)
  const latest = useRef(onPick)
  useEffect(() => {
    latest.current = onPick
  })
  useEffect(() => {
    if (!canvas.current) return
    const made = createChart(canvas.current, campus, spots, world, pick => latest.current(pick))
    chart.current = made
    // The ticker only runs with a world behind it, and everything here moves slowly.
    const stop = world && ticker?.watch(({ heading }) => made.live(heading))
    return () => {
      stop?.()
      made.dispose()
    }
  }, [campus, spots, world, ticker])
  useEffect(() => chart.current?.mark(picked), [picked])

  return (
    <div>
      <div className="relative h-[min(46dvh,20.5rem)] w-full overflow-hidden rounded-lg border border-white/15">
        <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full cursor-grab touch-none select-none active:cursor-grabbing" />
        <div className="pointer-events-none absolute right-2 top-2 flex gap-2">
          {world && <IconButton icon={LocateFixed} label="find me" onPress={() => chart.current?.home()} />}
          <IconButton icon={Minus} label="zoom out" onPress={() => chart.current?.zoom(1 / 1.6)} />
          <IconButton icon={Plus} label="zoom in" onPress={() => chart.current?.zoom(1.6)} />
        </div>
      </div>
      <div className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {GROUPS.map(group => {
          const inGroup = spots.filter(spot => spot.group === group)
          return inGroup.length > 0 && (
            <section key={group} aria-label={group}>
              <h3 className="mb-1.5 text-white/60">{group}</h3>
              <ul className="flex flex-wrap gap-1.5">
                {inGroup.map(spot => (
                  <li key={spot.id}>
                    <button type="button" aria-label={world ? `pick ${spot.label}` : `show ${spot.label}`} onClick={() => onPick(pickOf(spot))}
                      onPointerEnter={() => chart.current?.point(spot)} onPointerLeave={() => chart.current?.point(null)} onFocus={() => chart.current?.point(spot, true)} onBlur={() => chart.current?.point(null)}
                      className={`min-h-9 touch-manipulation rounded-md border px-2.5 text-[13px] transition-colors hover:bg-white/15 pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${focus} ${isPicked(picked, spot) ? 'border-[#ffcf4a] text-[#ffcf4a]' : 'border-white/20'}`}>
                      {spot.label}{SELLS[spot.id] && <span className="text-white/65"> · {SELLS[spot.id]}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}

const pickOf = ({ id, label, middle }: Spot): Pick => ({ target: { kind: 'place', id, label }, at: middle })
const isPicked = (picked: Pick | null, { id }: Spot) => picked?.target.kind === 'place' && picked.target.id === id
const same = (a: Pick | null, b: Pick) => !!a && a.target.kind === b.target.kind && (a.target.kind === 'spot' ? false : a.target.id === (b.target as { id: string | number }).id)

type FullMapProps = MapProps & { onGo: (to: Target) => void; onWalk: (to: Target) => void }

/** Tap a place, a person or any bit of ground, then be there or walk there. The same one twice goes at once. */
export function FullMap({ world, campus, ticker, onGo, onWalk }: FullMapProps) {
  const [spots] = useState(() => spotsOf(world))
  const [picked, setPicked] = useState<Pick | null>(null)
  const go = useRef<HTMLButtonElement>(null)
  // So that enter goes there, wherever it was picked.
  useEffect(() => go.current?.focus({ preventScroll: true }), [picked])
  const metres = picked && Math.round(Math.hypot(picked.at[0] - world.walker.position.x, picked.at[1] - world.walker.position.z))
  return (
    <>
      <Places campus={campus} spots={spots} world={world} ticker={ticker} picked={picked} onPick={pick => (same(picked, pick) ? onGo(pick.target) : setPicked(pick))} />
      {picked ? (
        <div role="group" aria-label={picked.target.label} data-foot className="sticky -bottom-4 -mx-4 mt-4 flex flex-wrap items-center gap-2 border-t border-white/15 bg-[#0f1418] px-4 py-3 sm:-bottom-5 sm:-mx-5 sm:px-5">
          <p className="min-w-20 flex-1 leading-snug"><span className="font-semibold">{picked.target.label}</span><span className="block text-xs tabular-nums text-white/65">{metres} m from you</span></p>
          <button type="button" onClick={() => onWalk(picked.target)} className={`${button.quiet} max-sm:px-3`}>walk there</button>
          <button ref={go} type="button" onClick={() => onGo(picked.target)} className={`${button.main} max-sm:px-3`}>go there</button>
        </div>
      ) : <p className="mt-4 text-white/65">pick a place, a person or any bit of ground. doing that in the middle of a semester counts as a proxy.</p>}
    </>
  )
}

/** The same map with no world behind it, for devices that can't draw one. */
export function FlatMap({ file, onClose }: { file?: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [picked, setPicked] = useState<Pick | null>(null)
  const [campus, setCampus] = useState<Campus | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    let gone = false
    fetchCampus(file).then(map => !gone && setCampus(map), () => !gone && setFailed(true))
    return () => {
      gone = true
    }
  }, [file])
  const spots = useMemo(() => (campus ? directory(campus) : []), [campus])
  return (
    <dialog ref={dialog} aria-label="map of the campus" onClose={onClose} onClick={event => event.target === event.currentTarget && shut(event.currentTarget)}
      className={`${ROOMY_PANEL} m-auto max-h-[86dvh] w-[min(52rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-xl border border-white/15 bg-[#0f1418] p-4 text-sm text-white shadow-2xl backdrop:bg-black/50`}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">the campus, flat</h2>
        <button type="button" onClick={() => shut(dialog.current)} aria-label="close the map" className={`-m-2 grid size-11 touch-manipulation place-items-center rounded-md text-white/75 hover:text-white ${focus}`}><X size={18} aria-hidden="true" /></button>
      </div>
      {campus ? (
        <>
          <Places campus={campus} spots={spots} picked={picked} onPick={setPicked} />
          <p role="status" className="sticky -bottom-4 -mx-4 mt-4 border-t border-white/15 bg-[#0f1418] px-4 py-3 leading-snug">{picked ? <><span className="font-semibold">{picked.target.label}</span><span className="block text-xs text-white/70">marked in white on the map</span></> : 'pick a place to see where it is.'}</p>
        </>
      )
        : <p role="status" className="py-10 text-center text-white/75">{failed ? 'the map didn\'t arrive either. it may be the connection.' : 'unfolding the map'}</p>}
    </dialog>
  )
}
