'use client'

import { useEffect, useRef, useState } from 'react'
import { Cake, Flame, PartyPopper } from 'lucide-react'
import { BIRTHDAY_TABLE, cleanBirthdayName, MAX_BIRTHDAY_NAME, type BirthdayStage } from '@/lib/ssn-world/birthday'
import { savedCalled } from '@/lib/ssn-world/my-name'
import { getUp } from './doing'
import type { SheetProps } from './panels'
import { coveredBy } from './social-read'
import { button, focus } from './ui'

const field = `min-h-11 w-full min-w-0 rounded-lg border border-white/30 bg-[#1b2228] px-3 text-base text-white placeholder:text-white/45 ${focus}`

const STAGE_TEXT: Record<Exclude<BirthdayStage, 'none'>, string> = {
  lit: 'candles are lit on the clock tower terrace',
  blown: 'candles blown out. ready to cut the cake',
  cut: 'cake is cut. grab a slice and pop confetti',
}

const STAGE_ACTION: Record<Exclude<BirthdayStage, 'none'>, string> = {
  lit: 'blow out the candles',
  blown: 'cut the cake',
  cut: 'grab a slice & pop confetti',
}

/** Keeps the panel above a phone's on-screen keyboard while typing. */
function useKeyboard(inside: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport
    const dialog = inside.current?.closest('dialog')
    if (!view || !dialog) return
    const fit = () => {
      const covered = coveredBy(window.innerHeight, view)
      dialog.style.marginBottom = covered ? `${covered}px` : ''
      dialog.style.maxHeight = dialog.style.height = covered ? `${Math.max(180, Math.round(view.height) - 12)}px` : ''
    }
    fit()
    view.addEventListener('resize', fit)
    view.addEventListener('scroll', fit)
    return () => {
      view.removeEventListener('resize', fit)
      view.removeEventListener('scroll', fit)
      dialog.style.marginBottom = dialog.style.maxHeight = dialog.style.height = ''
    }
  }, [inside])
}

/** Celebrate a birthday with cake, candles, balloons and confetti at Vama Sundari Park Clock Tower. */
export default function Birthday({ world, social, close }: SheetProps) {
  const root = useRef<HTMLDivElement>(null)
  useKeyboard(root)

  const birthday = world.birthday
  const active = birthday?.active ?? null
  const inPark = birthday?.nearPark?.() ?? false
  const fromTable = Math.hypot(
    world.stage.player.position.x - BIRTHDAY_TABLE[0],
    world.stage.player.position.z - BIRTHDAY_TABLE[1],
  )
  const atTable = fromTable <= 5.5

  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const friends = (social?.people() ?? [])
    .filter(person => !person.me && !social?.isMuted(person.ref))
    .slice(0, 8)
  const myName = savedCalled().trim() || social?.people().find(person => person.me)?.name || ''

  const stepToCake = () => {
    if (!birthday) return
    if (world.interior.inside) world.interior.leave()
    if (world.walker.riding) world.traffic.rides?.park()
    if (world.backseat.riding) world.backseat.hopOff()
    getUp(world)
    world.stage.place(birthday.spot.at, birthday.spot.look)
  }

  const startParty = (event: React.FormEvent) => {
    event.preventDefault()
    if (!birthday) return
    const checked = cleanBirthdayName(name)
    if (checked.error !== null) {
      setError(checked.error)
      return
    }
    const result = birthday.start(checked.name)
    if (!result.ok) {
      setError(result.error)
      return
    }
    // Stand in front of the cake on the Vama Sundari Park Clock Tower terrace if not already beside it.
    if (!atTable) stepToCake()
    close()
  }

  return (
    <div ref={root} className="grid gap-4">
      {active && (
        <section aria-label="celebration in progress" className="grid gap-3 rounded-xl border border-[#ffcf4a]/35 bg-[#ffcf4a]/10 p-3.5">
          <div className="flex items-start gap-2.5">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-[#ffcf4a]/20 text-[#ffcf4a]">
              {active.stage === 'lit' ? <Flame size={18} /> : active.stage === 'cut' ? <PartyPopper size={18} /> : <Cake size={18} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[#ffcf4a]">
                {active.name ? `happy birthday, ${active.name}` : 'happy birthday'}
              </p>
              <p className="text-xs leading-snug text-white/80">{STAGE_TEXT[active.stage]}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {atTable ? (
              <button
                type="button"
                onClick={() => {
                  birthday?.advance()
                  close()
                }}
                className={`${button.main} flex-1`}
              >
                {STAGE_ACTION[active.stage]}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  stepToCake()
                  close()
                }}
                className={`${button.main} flex-1`}
              >
                go to the cake
              </button>
            )}
          </div>
        </section>
      )}

      <form onSubmit={startParty} className="grid gap-3">
        <div>
          <label htmlFor="ssn-birthday-name" className="mb-1 block text-xs text-white/75">
            {active ? 'or start a birthday for someone else' : 'whose birthday is it?'}
          </label>
          <input
            id="ssn-birthday-name"
            value={name}
            onChange={event => {
              setName(event.target.value)
              if (error) setError('')
            }}
            maxLength={MAX_BIRTHDAY_NAME}
            placeholder="type a name (optional)"
            autoComplete="off"
            className={field}
          />
        </div>

        {(myName || friends.length > 0) && (
          <div className="grid gap-1.5">
            <p className="text-xs text-white/60">quick pick from campus</p>
            <div className="flex flex-wrap gap-1.5">
              {myName && (
                <button
                  type="button"
                  onClick={() => {
                    setName(myName.slice(0, MAX_BIRTHDAY_NAME))
                    if (error) setError('')
                  }}
                  className={`min-h-9 touch-manipulation rounded-lg border px-2.5 text-xs transition-colors ${name === myName ? 'border-[#ffcf4a] bg-[#ffcf4a]/15 text-[#ffcf4a]' : 'border-white/25 text-white/85 hover:bg-white/10'} ${focus}`}
                >
                  {myName} (me)
                </button>
              )}
              {friends.map(friend => (
                <button
                  key={friend.ref}
                  type="button"
                  onClick={() => {
                    setName(friend.name.slice(0, MAX_BIRTHDAY_NAME))
                    if (error) setError('')
                  }}
                  className={`min-h-9 touch-manipulation rounded-lg border px-2.5 text-xs transition-colors ${name === friend.name ? 'border-[#ffcf4a] bg-[#ffcf4a]/15 text-[#ffcf4a]' : 'border-white/25 text-white/85 hover:bg-white/10'} ${focus}`}
                >
                  {friend.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="text-xs leading-snug text-white/70">
          puts out a cake, lit candles, balloons and confetti on the vama sundari park clock tower steps. everybody on this campus sees it.
        </p>

        <p role="alert" className="text-xs leading-snug text-[#ffb0a5] empty:hidden">{error}</p>

        <button type="submit" className={`${button.main} w-full`}>
          {inPark ? 'light the candles' : 'go to clock tower & celebrate'}
        </button>
      </form>
    </div>
  )
}
