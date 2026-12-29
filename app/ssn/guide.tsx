'use client'

import { ArrowLeft, ArrowUp, Camera, Hand, Map as MapIcon, MapPin, Maximize, Menu, MessageCircle, type LucideIcon } from 'lucide-react'
import { campusGuideUrl, githubUrl } from '@/lib/site'
import type { KeyId } from '@/lib/ssn-world/controls-keys'
import { KeyList } from './key-list'
import { CapInline } from './keys'
import { SCREEN, type Button } from './menu'
import { PANELS } from './panels'
import { focus } from './ui'

const LINK = `underline underline-offset-2 ${focus}`
/** Room for a thumb without pushing the lines apart. */
const TALL = 'in-data-[hands=touch]:py-3.5'
const ICONS: Record<string, LucideIcon> = { jump: ArrowUp, emotes: Hand, map: MapIcon, goto: MapPin, menu: Menu, full: Maximize, leave: ArrowLeft, chat: MessageCircle, photo: Camera }
/** Buttons that are words on the screen, drawn here as the same words. */
const WORDS: Record<string, string> = { view: 'fpp', walk: 'w a s d', semester: 'sem 1', status: '9:40', look: 'drag' }
const KEYED = new Set(['act', 'emotes', 'view', 'photo', 'map', 'goto', 'menu', 'chat', 'semester', 'avatar', 'people', 'music', 'games'])

/** A small drawing of the button as it looks on the screen, so it can be matched by eye. */
function Sample({ id, icon: Panel }: { id: string; icon?: Button['icon'] }) {
  const Icon = ICONS[id]
  const look = id === 'act' ? 'bg-[#ffcf4a] text-neutral-950' : id === 'stick' ? 'rounded-full! border-white/40' : 'bg-white/5'
  return (
    <span aria-hidden="true" className={`grid h-9 w-[3.5rem] shrink-0 place-items-center rounded-lg border border-white/20 text-xs font-semibold ${look}`}>
      {Panel ? <Panel size={17} /> : Icon ? <Icon size={17} strokeWidth={1.75} /> : id === 'stick' ? <span className="size-3.5 rounded-full bg-white/70" /> : id === 'act' ? 'do it' : WORDS[id]}
    </span>
  )
}

function Line({ id, name, note, icon }: Button) {
  return (
    <li className="flex items-center gap-3 border-b border-white/10 py-2 leading-snug">
      <Sample id={id} icon={icon} />
      <span className="min-w-0 flex-1"><span className="font-semibold">{name}</span><span className="block text-xs text-white/70">{note}</span></span>
      {KEYED.has(id) && <CapInline id={id as KeyId} />}
    </li>
  )
}

/** What's all this: every button on the screen with its name and one line, then how to move, the game, and the credits. */
export function Guide({ touch }: { touch: boolean }) {
  const hands = touch ? 'touch' : 'keys'
  const dock: Button[] = PANELS.map(({ id, label, note, icon }) => ({ id, name: label, note, icon }))
  return (
    <>
      <p className="text-white/75">every button on the screen, in the order you will meet them. nothing here needs learning: press things and see.</p>
      <div className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {SCREEN.map(({ title, buttons }) => (
          <section key={title} aria-label={title} className="break-inside-avoid">
            <h3 className="mb-0.5 text-white/65">{title}</h3>
            <ul>
              {(title === 'with other people' ? [...dock, ...buttons] : buttons).filter(({ on }) => !on || on === hands).map(each => <Line key={each.id} {...each} />)}
            </ul>
          </section>
        ))}
      </div>

      {touch ? (
        <section aria-label="a few more tricks" className="mt-6">
          <h3 className="mb-1.5 text-white/65">a few more tricks</h3>
          <ul className="grid list-disc gap-1.5 pl-5">
            <li>push up past the ring and let go, and you keep running. touch it to stop.</li>
            <li>tap the ground twice to walk there by yourself.</li>
            <li>hold the emote button, slide to one, let go.</li>
            <li>the big map takes you anywhere: tap a spot, then go there or walk there.</li>
          </ul>
        </section>
      ) : (
        <details className="mt-6">
          <summary className={`flex min-h-11 cursor-pointer items-center rounded text-white/75 hover:text-white ${focus}`}>every key <span aria-hidden="true" className="ml-1.5">▾</span></summary>
          <div className="mt-2"><KeyList /></div>
        </details>
      )}

      <section aria-label="about" className="mt-5 border-t border-white/10 pt-4">
        <p className="text-white/65">
          made by <a className={`${LINK} ${TALL}`} href={githubUrl} target="_blank" rel="noopener">sanjai balajee</a>, who was late to class here from 2021 to 2025. an unofficial model, from map data and photos. not affiliated with the college. the trees are guesses.
        </p>
        <p className="mt-3 text-white/65">
          know the campus better than this? <a className={`${LINK} ${TALL}`} href={campusGuideUrl} target="_blank" rel="noopener">help build it</a>. half the jobs need no code.
        </p>
        <p className="mt-3 text-white/65">
          map data © <a className={`${LINK} ${TALL}`} href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL). buildings, trees and ground traced from Esri World Imagery. weather from <a className={`${LINK} ${TALL}`} href="https://open-meteo.com/">open-meteo</a>.
        </p>
      </section>
    </>
  )
}
