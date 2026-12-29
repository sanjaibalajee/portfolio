import type { Avatar } from '@/lib/ssn-live/avatar'

const SKIN = ['#f0d2b4', '#e2b990', '#d0a071', '#bd8859', '#a26d47', '#8a583a', '#6f432b', '#4e2f20']
const HAIR = ['#17120f', '#2a1c14', '#4a3020', '#7a3418', '#8d8a86', '#caa45e', '#2f5fb8', '#d4609a']
const TOP = ['#ecebe4', '#1f1f23', '#24345c', '#8fbbe0', '#1f8a86', '#3f8a57', '#a6d04a', '#e8c53a', '#e8792b', '#cf3b32', '#7a2530', '#e58fb0', '#7a4fa8', '#b9a6e0', '#7a5a3c', '#8b8d90']
/** Whole-body fun, as one shape in one colour, in the avatar's own order. */
const COSTUMES: [string, string][] = [
  ['', ''], ['#9a6b3f', 'M10 40V20l4-9 5 5h10l5-5 4 9v20z'], ['#d99a4a', 'M6 38 24 8l18 30z'], ['#eef1f4', 'M10 44V22a14 14 0 0 1 28 0v22l-5-4-4 4-5-4-5 4-4-4z'],
  ['#9fb0bb', 'M10 12h28v24H10zM23 5h2v7h-2zM14 36h20v10H14z'], ['#1f7f8a', 'M24 6 42 26 34 46H14L6 26z'], ['#b56a34', 'M12 8h24l-4 38H16z'], ['#e9edf0', 'M24 6a17 17 0 0 1 17 17v23H7V23A17 17 0 0 1 24 6z'],
  ['#e8792b', 'M21 5h6l11 35h4v6H6v-6h4z'], ['#cf3b32', 'M24 7a11 11 0 0 1 11 11v8l7 20H6l7-20v-8A11 11 0 0 1 24 7z'], ['#d8a04c', 'M24 6 44 42H4z'], ['#5d9a4a', 'M14 10h22l6 9-9 7v20H11V18z'],
]

/** A small portrait of someone's avatar: head, hair, whatever they wear on it, and the colour of their top. Decoration, so it has no words. */
export function Face({ avatar, size = 40, dim = false }: { avatar: Avatar; size?: number; dim?: boolean }) {
  const skin = SKIN[avatar.skin] ?? SKIN[3]
  const hair = HAIR[avatar.hairColour] ?? HAIR[0]
  const top = TOP[avatar.topColour] ?? TOP[2]
  const { hair: style, wear, face } = avatar
  const [suit, shape] = COSTUMES[avatar.costume] ?? COSTUMES[0]
  const covered = style === 13 || style === 14
  const long = [6, 7, 8, 9].includes(style)
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className={`shrink-0 rounded-full bg-[#5f7f8c] ${dim ? 'opacity-45 grayscale' : ''}`}>
      <g>
        {!shape && long && <path d={style === 9 ? 'M12 21a12 12 0 0 1 24 0v11H12z' : style === 6 ? 'M32 12c8 1 7 14 4 19-1-7-3-10-6-12z' : style === 8 ? 'M29 14c8 3 8 14 6 25h-4z' : 'M11 21a13 13 0 0 1 26 0v18H11z'} fill={hair} />}
        {!shape && (style === 5 || style === 11) && <circle cx="24" cy={style === 5 ? 8.5 : 7.5} r="4.8" fill={hair} />}
        {!shape && style === 10 && <circle cx="24" cy="17" r="14.5" fill={hair} />}
        {shape ? <path d={shape} fill={suit} /> : (
          <>
            <path d="M6 49c0-9 7-13 18-13s18 4 18 13z" fill={top} />
            <path d="M20 30h8v7a4 4 0 0 1-8 0z" fill={skin} />
            <path d="M20 33.5c2.4 1.6 5.6 1.6 8 0V35c-2.4 1.8-5.6 1.8-8 0z" opacity=".2" />
          </>
        )}
        {covered && !shape && <path d={style === 13 ? 'M24 7c9 0 13 7 13 15 0 9-3 16-13 16S11 31 11 22C11 14 15 7 24 7z' : 'M12 18C11 7 17 4 24 4s13 3 12 14c-4-3-20-3-24 0z'} fill={style === 13 ? top : '#b5651d'} />}
        <ellipse cx="24" cy="22.5" rx={shape ? 7.5 : 9.3} ry={shape ? 8 : 11} fill={skin} />
        {!shape && !covered && style !== 15 && style !== 10 && (
          <path fill={hair} d={
            style === 4 ? 'M15 18c0-6 4-9 9-9s9 3 9 9c-3-4-15-4-18 0z'
              : style === 12 ? 'M14 19l-1-8 4 3 1-7 4 5 2-7 3 7 4-5 0 7 4-3-1 8c-4-5-16-5-20 0z'
              : style === 1 ? 'M14 20c-1-9 4-12.5 10-12.5S35 11 34 20c-2-4-5-6-13-6-3 0-5 2-7 6z'
              : style === 2 || style === 3 ? 'M13.5 20c-2-8 2-10 4-11 3-3 10-3 13 0 3 1 6 4 4 11-2-2-2-4-4-4-3 1-5-1-7 0-3 1-7 0-10 4z'
              : 'M14 20c-1-9 4-12.5 10-12.5S35 11 34 20c-1-4-3-6-10-6s-9 2-10 6z'} />
        )}
        <g fill="#1c1410">
          {face === 3 ? <path d="M18 22.5h4v1.2h-4zM26 22.5h4v1.2h-4z" /> : <><circle cx="20" cy="22.5" r="1.35" /><circle cx="28" cy="22.5" r="1.35" /></>}
        </g>
        {face === 5 ? <circle cx="24" cy="28.5" r="1.8" fill="#5b2a22" /> : <path d={face === 1 ? 'M20 27h8c-.5 3-2 4-4 4s-3.5-1-4-4z' : face === 2 || face === 3 ? 'M21 28.5h6' : 'M20.5 27.5c1.5 1.9 5.5 1.9 7 0'} fill={face === 1 ? '#fff' : 'none'} stroke="#5b2a22" strokeWidth="1.2" strokeLinecap="round" />}
        {face === 6 && !shape && <path d="M15 24c.5 9 4 11 9 11s8.5-2 9-11c-1 3-3 4-9 4s-8-1-9-4z" fill={hair} opacity=".92" />}
        {face === 7 && !shape && <path d="M19.5 27c1.5-1.8 7.5-1.8 9 0-2.5.8-6.5.8-9 0z" fill={hair} />}
        {(wear === 1 || wear === 2) && <g fill={wear === 2 ? '#17191d' : 'none'} stroke="#17191d" strokeWidth="1.2"><rect x="16" y="20" width="6.5" height="5" rx="2" /><rect x="25.5" y="20" width="6.5" height="5" rx="2" /><path d="M22.5 21.5h3" /></g>}
        {wear === 3 && <path d="M13.5 17C14 9 18 7 24 7s10 2 10.5 10H40v2H13.5z" fill="#c8553d" />}
        {wear === 4 && <path d="M13 23C12 9 36 9 35 23" fill="none" stroke="#e9b949" strokeWidth="2.5" />}
        {wear === 4 && <path d="M11.5 20h4v7h-4zM32.5 20h4v7h-4z" fill="#22262b" />}
        {wear === 5 && <circle cx="33" cy="14" r="3.2" fill="#f3f0e6" stroke="#e9b949" />}
        {wear === 6 && <path d="M17 11 24 1l7 10z" fill="#d4609a" stroke="#ffe08a" />}
        {wear === 7 && <path d="M15 12V4l5 4 4-6 4 6 5-4v8z" fill="#ffcf4a" />}
        {wear === 8 && <path d="M13 32c6 4 16 4 22 0v5c-6 4-16 4-22 0z" fill="#cf3b32" />}
        {wear === 9 && <path d="M12.5 20C12 9 17 6 24 6s12 3 11.5 14z" fill="#3a5a8c" />}
        {wear === 10 && <path d="m24 4 15 5.5L24 15 9 9.5zM37 10v7" fill="#1d1e24" stroke="#1d1e24" />}
        {wear === 11 && <path d="M15.5 25h17c0 6-4 9-8.5 9s-8.5-3-8.5-9z" fill="#8fbbe0" />}
      </g>
    </svg>
  )
}
