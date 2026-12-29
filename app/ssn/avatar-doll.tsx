import { AVATAR_PARTS, type Avatar } from '@/lib/ssn-live/avatar'
import { PALETTE } from '@/lib/ssn-world/dressing-store'

/**
 * A flat drawing of an avatar, for the small pictures in the outfit panel: each choice is shown on your own character,
 * cropped to the part it changes. Plain svg, so sixteen of them cost nothing and need no graphics card.
 */
export type Crop = 'all' | 'head' | 'top' | 'legs' | 'feet'
const CROPS: Record<Crop, string> = { all: '-16 -22 132 204', head: '20 -2 60 60', top: '14 36 72 72', legs: '10 90 80 86', feet: '24 136 52 44' }

const INK = '#17120f'
const GOLD = '#d9a93a'
const WHITE = '#f1ede2'

/** Towards white above 0, towards black below. */
function shade(hex: string, k: number) {
  const to = k > 0 ? 255 : 0
  const mix = (at: number) => Math.round(parseInt(hex.slice(at, at + 2), 16) * (1 - Math.abs(k)) + to * Math.abs(k)).toString(16).padStart(2, '0')
  return `#${mix(1)}${mix(3)}${mix(5)}`
}

type Look = { skin: string; hair: string; top: string; bottom: string; wide: number }

function Face({ kind, y = 28, size = 1, hair }: { kind: string; y?: number; size?: number; hair: string }) {
  const eye = kind === 'surprised' ? 2.6 : 1.9
  const mouth = y + 7 * size
  return (
    <g>
      {[-1, 1].map(side => (
        <g key={side}>
          <ellipse cx={50 + side * 5.5 * size} cy={y - 1} rx={eye * size} ry={(kind === 'sleepy' ? 0.7 : eye) * size} fill={INK} />
          {kind !== 'calm' && <rect x={50 + side * 5.5 * size - 2.6} y={y - 5.6 - (kind === 'smug' && side > 0 ? 1.8 : kind === 'surprised' ? 1.2 : 0)} width={5.2} height={1} rx={0.5} fill={hair} transform={kind === 'sleepy' ? `rotate(${side * 14} ${50 + side * 5.5} ${y - 5})` : undefined} />}
        </g>
      ))}
      {kind === 'grin' ? <rect x={50 - 4.5 * size} y={mouth - 1.6} width={9 * size} height={3.4 * size} rx={1.6} fill={WHITE} stroke="#5a2620" strokeWidth={0.6} />
        : kind === 'surprised' ? <ellipse cx={50} cy={mouth} rx={1.9 * size} ry={2.5 * size} fill="#3a1512" />
        : kind === 'smug' ? <path d={`M${50 - 3.5 * size} ${mouth + 0.6} L${50 + 4 * size} ${mouth - 1.4}`} stroke="#5a2620" strokeWidth={1.3} strokeLinecap="round" />
        : kind === 'calm' || kind === 'sleepy' || kind === 'moustache' ? <path d={`M${50 - 2.6 * size} ${mouth} h${5.2 * size}`} stroke="#5a2620" strokeWidth={1.2} strokeLinecap="round" />
        : <path d={`M${50 - 4 * size} ${mouth - 1} q${4 * size} ${4 * size} ${8 * size} 0`} stroke="#5a2620" strokeWidth={1.3} fill="none" strokeLinecap="round" />}
      {kind === 'moustache' && <path d={`M43.5 ${y + 4.6} q6.5 -3.4 13 0 q-6.5 1.6 -13 0z`} fill={hair} />}
    </g>
  )
}

function Hair({ kind, colour, streak }: { kind: string; colour: string; streak: boolean }) {
  if (kind === 'bald') return null
  const cap = <path d="M35 27 Q34 11 50 11 Q66 11 65 27 Q62 18 50 18 Q38 18 35 27z" fill={colour} />
  const front: Record<string, React.ReactNode> = {
    short: cap, long: cap, plait: cap, ponytail: cap, bob: cap,
    'side part': <path d="M35 27 Q34 11 50 11 Q66 11 65 27 Q63 17 55 16 Q44 24 35 27z" fill={colour} />,
    messy: <path d="M35 27 Q33 14 38 13 L37 8 L43 11 L46 5 L51 10 L56 5 L58 11 L64 9 L62 14 Q67 16 65 27 Q62 18 50 18 Q38 18 35 27z" fill={colour} />,
    curly: <g fill={colour}>{[[37, 20], [41, 13], [48, 10], [55, 10], [61, 14], [64, 21], [36, 27], [65, 27]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={5} />)}</g>,
    buzz: <path d="M35.5 25 Q35 12 50 12 Q65 12 64.5 25 Q61 16.5 50 16.5 Q39 16.5 35.5 25z" fill={shade(colour, 0.25)} />,
    bun: <g fill={colour}><circle cx={50} cy={8} r={6} />{cap}</g>,
    'man bun': <g fill={colour}><circle cx={56} cy={8} r={4.5} />{cap}</g>,
    afro: <path d="M35 27 Q36 16 50 16 Q64 16 65 27 Q62 20 50 20 Q38 20 35 27z" fill={colour} />,
    spikes: <path d="M35 27 Q34 15 37 14 L38 6 L43 12 L46 3 L50 11 L54 3 L57 12 L62 6 L63 14 Q66 15 65 27 Q62 18 50 18 Q38 18 35 27z" fill={colour} />,
  }
  return (
    <>
      {front[kind]}
      {streak && <path d="M41 17 q3 -5 8 -5 l-1 4z" fill={PALETTE.hairColour[5]} />}
    </>
  )
}

function HairBehind({ kind, colour }: { kind: string; colour: string }) {
  const back: Record<string, React.ReactNode> = {
    long: <path d="M34 24 Q33 60 38 70 L62 70 Q67 60 66 24z" fill={colour} />,
    bob: <path d="M33 22 Q30 44 37 46 L63 46 Q70 44 67 22z" fill={colour} />,
    plait: <g fill={colour}><path d="M61 30 q10 18 5 50 l-5 0 q4 -30 -3 -50z" /><circle cx={64} cy={82} r={2.4} fill="#c93a30" /></g>,
    ponytail: <path d="M62 16 q14 8 8 36 q-5 -12 -10 -30z" fill={colour} />,
    afro: <circle cx={50} cy={23} r={22} fill={colour} />,
    curly: <circle cx={50} cy={24} r={18} fill={colour} />,
  }
  return <>{back[kind] ?? null}</>
}

function Wear({ kind, top }: { kind: string; top: string }) {
  if (kind === 'glasses') return <g fill="none" stroke="#1d1d21" strokeWidth={1.3}><circle cx={44.5} cy={27} r={4} /><circle cx={55.5} cy={27} r={4} /><path d="M48.5 27 h3 M40.5 26 l-5 -1 M59.5 26 l5 -1" /></g>
  if (kind === 'sunglasses') return <g fill="#141417"><rect x={39.5} y={24} width={9.5} height={6} rx={2} /><rect x={51} y={24} width={9.5} height={6} rx={2} /><rect x={48} y={25} width={4} height={1.4} /></g>
  if (kind === 'cap') return <g><path d="M34 22 Q34 8 50 8 Q66 8 66 22z" fill="#c93a30" /><path d="M34 22 h40 q2 3 -3 3 h-37z" fill="#a82c24" /></g>
  if (kind === 'headphones') return <g><path d="M33 28 Q32 6 50 6 Q68 6 67 28" fill="none" stroke="#26262b" strokeWidth={2.4} /><rect x={30} y={22} width={6} height={12} rx={3} fill="#c93a30" /><rect x={64} y={22} width={6} height={12} rx={3} fill="#c93a30" /></g>
  if (kind === 'flower') return <g>{[[63, 16], [66.5, 13], [66, 18.5], [62.5, 12.5]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={2.8} fill="#f6f1e4" />)}<circle cx={64.5} cy={15.2} r={1.7} fill="#e8792b" /></g>
  if (kind === 'party hat') return <g><path d="M41 14 L53 -14 L61 13z" fill="#e8bf3a" /><path d="M45.5 4 L57 5.5 M43.5 9 L59 10" stroke="#c93a30" strokeWidth={1.6} /><circle cx={53} cy={-15} r={3} fill="#e089a6" /></g>
  if (kind === 'crown') return <g><path d="M37 14 L37 3 L43.5 9 L50 0 L56.5 9 L63 3 L63 14z" fill={GOLD} /><circle cx={50} cy={10} r={1.8} fill="#c93a30" /></g>
  if (kind === 'scarf') return <g fill={shade(top, top === PALETTE.topColour[9] ? 0.5 : -0.35)}><rect x={40} y={43} width={20} height={7} rx={3} /><rect x={53} y={47} width={7} height={22} rx={2} /></g>
  if (kind === 'helmet') return <g><path d="M31 30 Q30 5 50 5 Q70 5 69 30 L66 34 L34 34z" fill="#27375c" /><rect x={36} y={22} width={28} height={9} rx={3} fill="#111418" /></g>
  if (kind === 'graduation cap') return <g><path d="M36 17 Q36 10 50 10 Q64 10 64 17z" fill="#17171a" /><path d="M28 10 L50 3 L72 10 L50 17z" fill="#17171a" /><path d="M50 10 L67 12 L67 21" stroke={GOLD} strokeWidth={1} fill="none" /><circle cx={67} cy={22} r={1.6} fill={GOLD} /></g>
  if (kind === 'mask') return <g><path d="M38 28 Q50 26 62 28 L61 38 Q50 44 39 38z" fill="#9fc4dc" /><path d="M38 29 l-4 -3 M62 29 l4 -3" stroke={WHITE} strokeWidth={0.8} /></g>
  return null
}

function Carry({ kind, behind }: { kind: string; behind: boolean }) {
  if (behind) {
    if (kind === 'backpack') return <g><rect x={30} y={50} width={40} height={42} rx={7} fill="#2c3446" /></g>
    if (kind === 'guitar') return <g><rect x={62} y={18} width={5} height={50} fill="#3a2416" transform="rotate(28 50 70)" /><ellipse cx={42} cy={82} rx={15} ry={18} fill="#b7742f" transform="rotate(28 50 70)" /></g>
    if (kind === 'drafter') return <g transform="rotate(24 50 70)"><rect x={44} y={24} width={10} height={86} rx={2} fill="#1c1d22" /><rect x={42} y={22} width={14} height={5} fill="#e8bf3a" /></g>
    return null
  }
  if (kind === 'backpack') return <g fill="#20263a"><rect x={36} y={50} width={3.2} height={30} /><rect x={60.8} y={50} width={3.2} height={30} /></g>
  if (kind === 'guitar' || kind === 'drafter') return <path d="M36 52 L64 96" stroke="#1d1d21" strokeWidth={2.6} />
  if (kind === 'tote bag') return <g><path d="M24 54 L22 96 M28 54 L30 96" stroke="#c9b98f" strokeWidth={1.2} /><rect x={15} y={94} width={22} height={26} rx={2} fill="#e3d6b5" /><circle cx={26} cy={107} r={4} fill="#c93a30" /></g>
  if (kind === 'cricket bat') return <g><rect x={20} y={104} width={9} height={46} rx={2} fill="#d9b27c" /><rect x={22.7} y={86} width={3.6} height={20} fill="#27375c" /></g>
  if (kind === 'umbrella') return <g><path d="M24.5 96 L24.5 160" stroke="#8f969b" strokeWidth={1.6} /><path d="M20 112 L24.5 158 L29 112z" fill="#17171a" /></g>
  if (kind === 'camera') return <g><path d="M42 52 L46 76 M58 52 L54 76" stroke="#26262b" strokeWidth={1.2} /><rect x={41} y={74} width={18} height={12} rx={2} fill="#1d1d21" /><circle cx={50} cy={80} r={4} fill="#3f5f8a" stroke="#111114" strokeWidth={1.4} /></g>
  if (kind === 'football') return <g><circle cx={80} cy={100} r={11} fill={WHITE} stroke="#1d1d21" strokeWidth={1} /><path d="M80 95 l5 3.5 -2 6 h-6 l-2 -6z" fill="#1d1d21" /></g>
  if (kind === 'balloon') return <g><path d="M24 100 Q14 50 12 8" stroke="#d8d6cf" strokeWidth={0.8} fill="none" /><ellipse cx={11} cy={-6} rx={12} ry={14.5} fill="#c93a30" /><ellipse cx={7} cy={-11} rx={3} ry={4.5} fill="#e8776e" /></g>
  return null
}

function Shoes({ kind, skin }: { kind: string; skin: string }) {
  return (
    <g>
      {[39.5, 60.5].map(x => {
        if (kind === 'barefoot' || kind === 'sandals' || kind === 'slippers') {
          return (
            <g key={x}>
              <ellipse cx={x} cy={169} rx={6.5} ry={4} fill={skin} />
              {kind !== 'barefoot' && <rect x={x - 7.5} y={171.4} width={15} height={2.6} rx={1.2} fill={kind === 'slippers' ? '#2f6fd0' : '#5b4533'} />}
              {kind !== 'barefoot' && <path d={`M${x - 6} 170 L${x} 165.5 L${x + 6} 170`} stroke={kind === 'slippers' ? '#e9eef5' : '#3a2a1e'} strokeWidth={1.7} fill="none" />}
            </g>
          )
        }
        const [upper, sole] = kind === 'sneakers' ? ['#e9e6dd', '#c93a30'] : kind === 'sports shoes' ? ['#a9c94a', '#f1ede2'] : ['#3a2a1e', '#1d1512']
        return (
          <g key={x}>
            {kind === 'boots' && <rect x={x - 5.6} y={150} width={11.2} height={18} fill={upper} />}
            <path d={`M${x - 7.5} 172 Q${x - 8} 163 ${x} 163 Q${x + 8} 163 ${x + 7.5} 172z`} fill={upper} />
            <rect x={x - 8} y={171} width={16} height={3} rx={1.4} fill={sole} />
          </g>
        )
      })}
    </g>
  )
}

function Legs({ kind, look, draped }: { kind: string; look: Look; draped: boolean }) {
  const bare = kind === 'skirt' || kind === 'veshti' || draped
  const leg = (x: number) => (
    <g key={x}>
      <rect x={x - 5.5} y={98} width={11} height={68} rx={4} fill={bare || kind === 'shorts' ? look.skin : look.bottom} />
      {kind === 'shorts' && !draped && <rect x={x - 6.4} y={98} width={12.8} height={30} rx={3} fill={look.bottom} />}
      {kind === 'joggers' && !draped && <rect x={x - 6} y={158} width={12} height={6} rx={2} fill={shade(look.bottom, -0.3)} />}
      {kind === 'jeans' && !draped && <rect x={x - 5.5} y={160} width={11} height={4} fill={shade(look.bottom, 0.3)} />}
    </g>
  )
  return (
    <g>
      {[39.5, 60.5].map(leg)}
      {!draped && kind === 'skirt' && <path d={`M${50 - 15 * look.wide} 97 L${50 + 15 * look.wide} 97 L74 138 L26 138z`} fill={look.bottom} />}
      {!draped && kind === 'veshti' && <g><path d={`M${50 - 15 * look.wide} 97 L${50 + 15 * look.wide} 97 L67 160 L33 160z`} fill={look.bottom} /><rect x={33} y={156} width={34} height={4} fill={GOLD} /><path d="M56 98 L59 158" stroke={shade(look.bottom, -0.15)} strokeWidth={1.6} /></g>}
    </g>
  )
}

function Top({ kind, look }: { kind: string; look: Look }) {
  const w = look.wide
  const cloth = kind === 'lab coat' ? WHITE : kind === 'workshop khaki' ? '#b59f73' : kind === 'cricket whites' ? '#f2eedf' : kind === 'saree' ? shade(look.top, -0.3) : look.top
  const long = ['kurta', 'hoodie', 'salwar', 'lab coat', 'blazer', 'crop jacket', 'cricket whites'].includes(kind)
  const hem = kind === 'kurta' ? 128 : kind === 'salwar' ? 142 : kind === 'lab coat' ? 138 : kind === 'crop jacket' ? 80 : kind === 'saree' ? 82 : 101
  const [shoulder, waist] = [20 * w, 15 * w]
  const dark = shade(cloth, -0.28)
  return (
    <g>
      {(kind === 'crop jacket' || kind === 'saree') && <path d={`M${50 - waist} 76 h${waist * 2} v26 h${-waist * 2}z`} fill={kind === 'saree' ? look.skin : WHITE} />}
      {kind === 'saree' && <g><path d={`M${50 - waist} 97 h${waist * 2} L73 164 L27 164z`} fill={look.top} /><rect x={27} y={160} width={46} height={4} fill={GOLD} /></g>}
      {[-1, 1].map(side => (
        <g key={side}>
          <rect x={50 + side * (shoulder + 4) - 4.6} y={50} width={9.2} height={52} rx={4.4} fill={long ? cloth : look.skin} />
          {!long && <rect x={50 + side * (shoulder + 4) - 5.2} y={49} width={10.4} height={21} rx={4.4} fill={cloth} />}
          {kind === 'football jersey' && <rect x={50 + side * (shoulder + 4) - 5.2} y={66} width={10.4} height={3.4} fill={WHITE} />}
          <circle cx={50 + side * (shoulder + 4)} cy={103} r={4.6} fill={look.skin} />
        </g>
      ))}
      <path d={`M${50 - shoulder} 50 Q50 44 ${50 + shoulder} 50 L${50 + waist + (hem > 101 ? 3 : 0)} ${hem} L${50 - waist - (hem > 101 ? 3 : 0)} ${hem}z`} fill={cloth} />
      {kind === 'checked shirt' && <g stroke={dark} strokeWidth={1.3}>{[62, 74, 86].map(y => <path key={y} d={`M${50 - shoulder + 1} ${y} H${50 + shoulder - 1}`} />)}{[-9, 0, 9].map(x => <path key={x} d={`M${50 + x * w} 50 V100`} />)}</g>}
      {['checked shirt', 'workshop khaki', 'lab coat'].includes(kind) && <path d="M43 47 L50 55 L57 47 L55 45 L50 50 L45 45z" fill={shade(cloth, 0.2)} stroke={dark} strokeWidth={0.5} />}
      {(kind === 'kurta' || kind === 'salwar') && <path d="M50 49 V78" stroke={shade(cloth, 0.35)} strokeWidth={2} />}
      {kind === 'salwar' && <path d={`M${50 - shoulder + 2} 50 L${50 + waist} 96 L${50 + waist - 7} 98 L${50 - shoulder - 2} 56z`} fill={shade(look.top, look.top === PALETTE.topColour[0] ? -0.4 : 0.45)} />}
      {kind === 'hoodie' && <g><path d="M39 49 Q50 62 61 49 Q50 42 39 49z" fill={dark} /><rect x={38} y={82} width={24} height={11} rx={3} fill={dark} /><path d="M47 54 V68 M53 54 V68" stroke={WHITE} strokeWidth={0.9} /></g>}
      {kind === 'football jersey' && <g fill={WHITE}><path d="M43 47 Q50 55 57 47 L55 45.5 Q50 51 45 45.5z" /><text x={50} y={84} fontSize={17} fontWeight={800} textAnchor="middle" fontFamily="Georgia, serif">7</text></g>}
      {kind === 'saree' && <g><path d={`M${50 + shoulder - 5} 47 L${50 + shoulder + 1} 52 L${50 - waist} 100 L${50 - waist} 86z`} fill={look.top} /><path d={`M${50 + shoulder - 5} 47 L${50 - waist} 86`} stroke={GOLD} strokeWidth={2} /></g>}
      {kind === 'lab coat' && <g><path d="M50 55 V138" stroke="#c9c5ba" strokeWidth={1.2} /><rect x={54} y={66} width={9} height={9} fill="#dedad0" /><rect x={56} y={62} width={1.4} height={8} fill="#2f6fd0" /><rect x={36} y={106} width={9} height={10} fill="#dedad0" /></g>}
      {kind === 'workshop khaki' && <g fill="#9c8a66"><rect x={37} y={62} width={9} height={9} /><rect x={54} y={62} width={9} height={9} /></g>}
      {kind === 'blazer' && <g><path d="M45 47 L50 80 L55 47z" fill={WHITE} /><path d="M49 52 L50 78 L51 52z" fill="#7a2530" stroke="#7a2530" strokeWidth={1.6} /><path d="M44 46 L50 82 L41 62z M56 46 L50 82 L59 62z" fill={dark} /></g>}
      {kind === 'crop jacket' && <path d="M50 49 V80" stroke={dark} strokeWidth={1.4} />}
      {kind === 'cricket whites' && <g fill="none" stroke={look.top === PALETTE.topColour[0] ? '#27375c' : look.top} strokeWidth={2}><path d="M43 46.5 L50 58 L57 46.5" /><path d={`M${50 - waist} 99 H${50 + waist}`} /></g>}
    </g>
  )
}

function Costume({ kind, avatar, look }: { kind: string; avatar: Avatar; look: Look }) {
  const face = AVATAR_PARTS.face[avatar.face]
  const feet = (colour: string, y = 150) => <g fill={colour}><rect x={38} y={y} width={8} height={170 - y} rx={3} /><rect x={54} y={y} width={8} height={170 - y} rx={3} /><ellipse cx={42} cy={171} rx={7} ry={3.4} /><ellipse cx={58} cy={171} rx={7} ry={3.4} /></g>
  const hands = (colour: string, y: number, out: number) => <g fill={colour}><circle cx={50 - out} cy={y} r={5} /><circle cx={50 + out} cy={y} r={5} /></g>
  if (kind === 'mongoose mascot') return <g>{feet('#8a6a48', 130)}<path d="M66 120 Q96 124 92 96" stroke="#8a6a48" strokeWidth={9} fill="none" strokeLinecap="round" /><ellipse cx={50} cy={98} rx={25} ry={42} fill="#8a6a48" /><ellipse cx={50} cy={102} rx={16} ry={30} fill="#e3cfa6" />{hands('#8a6a48', 96, 28)}<circle cx={35} cy={10} r={6} fill="#8a6a48" /><circle cx={65} cy={10} r={6} fill="#8a6a48" /><ellipse cx={50} cy={28} rx={20} ry={18} fill="#8a6a48" /><ellipse cx={50} cy={35} rx={9} ry={7} fill="#e3cfa6" /><circle cx={50} cy={31} r={2.6} fill="#2a1a12" /><circle cx={42} cy={24} r={2.4} fill={INK} /><circle cx={58} cy={24} r={2.4} fill={INK} /></g>
  if (kind === 'dosa') return <g>{feet('#3a2a1e', 140)}<ellipse cx={50} cy={84} rx={56} ry={62} fill="#d9953a" stroke="#a96422" strokeWidth={5} />{[[24, 60, 8], [80, 100, 11], [30, 118, 6], [72, 44, 5]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#c27c2a" />)}{hands(look.skin, 96, 54)}<ellipse cx={50} cy={56} rx={14} ry={15} fill={look.skin} /><Face kind={face} y={56} hair={INK} /></g>
  if (kind === 'ghost of internals') return <g><path d="M30 30 Q30 4 50 4 Q70 4 70 30 L84 166 L74 158 L64 168 L50 158 L36 168 L26 158 L16 166z" fill="#ecebe4" /><ellipse cx={42} cy={30} rx={4} ry={6.5} fill={INK} /><ellipse cx={58} cy={30} rx={4} ry={6.5} fill={INK} /><ellipse cx={50} cy={46} rx={3.4} ry={5} fill={INK} /><g transform="rotate(-8 24 108)"><rect x={12} y={94} width={22} height={28} fill={WHITE} stroke="#c9c5ba" strokeWidth={0.6} /><circle cx={23} cy={104} r={5} fill="none" stroke="#c93a30" strokeWidth={1.4} /><path d="M16 116 h14" stroke="#c93a30" strokeWidth={1.4} /></g></g>
  if (kind === 'robot') return <g><g fill="#9aa3ab"><rect x={36} y={104} width={11} height={62} /><rect x={53} y={104} width={11} height={62} /><rect x={13} y={52} width={10} height={48} /><rect x={77} y={52} width={10} height={48} /><rect x={26} y={50} width={48} height={52} rx={3} /><rect x={32} y={10} width={36} height={30} rx={3} /></g><g fill="#4a535c"><rect x={34} y={164} width={15} height={9} /><rect x={51} y={164} width={15} height={9} /><rect x={46} y={40} width={8} height={10} /><rect x={11} y={96} width={14} height={9} /><rect x={75} y={96} width={14} height={9} /></g><rect x={36} y={17} width={28} height={12} fill="#1d2228" /><circle cx={43} cy={23} r={3} fill="#5ad1e6" /><circle cx={57} cy={23} r={3} fill="#5ad1e6" /><rect x={34} y={58} width={32} height={22} fill="#1d2228" /><circle cx={41} cy={66} r={2.6} fill="#c93a30" /><circle cx={50} cy={66} r={2.6} fill="#e8bf3a" /><circle cx={59} cy={66} r={2.6} fill="#3f8a57" /><path d="M50 10 V0" stroke="#4a535c" strokeWidth={1.6} /><circle cx={50} cy={-2} r={3} fill="#c93a30" /></g>
  if (kind === 'peacock') return <g>{Array.from({ length: 9 }, (_, i) => <g key={i} transform={`rotate(${(i - 4) * 20} 50 96)`}><rect x={44} y={-14} width={12} height={110} rx={6} fill={i % 2 ? '#2f8a5a' : '#3fa06a'} /><ellipse cx={50} cy={-4} rx={6} ry={8} fill="#1f4fa0" /><ellipse cx={50} cy={-4} rx={3} ry={4} fill={GOLD} /></g>)}{feet(GOLD, 132)}<ellipse cx={50} cy={100} rx={20} ry={36} fill="#1f4fa0" /><rect x={45} y={40} width={10} height={30} fill="#1f4fa0" /><circle cx={50} cy={30} r={13} fill="#1f4fa0" /><path d="M46 34 L50 44 L54 34z" fill={GOLD} /><circle cx={45} cy={27} r={3} fill={WHITE} /><circle cx={55} cy={27} r={3} fill={WHITE} /><circle cx={45} cy={27} r={1.5} fill={INK} /><circle cx={55} cy={27} r={1.5} fill={INK} /></g>
  if (kind === 'chai glass') return <g>{feet('#3a2a1e', 138)}<path d="M18 22 H82 L70 140 H30z" fill="#b8743a" /><path d="M18 22 H82 L80.4 40 H19.6z" fill="#f0e2c4" /><rect x={16} y={16} width={68} height={7} rx={2} fill="#dfe9ec" /><rect x={29} y={138} width={42} height={6} fill="#8f969b" />{hands(look.skin, 90, 36)}<Face kind={face} y={80} size={1.5} hair={INK} /></g>
  if (kind === 'astronaut') return <g><g fill="#e9e9e4"><rect x={35} y={100} width={13} height={64} rx={5} /><rect x={52} y={100} width={13} height={64} rx={5} /><rect x={12} y={52} width={13} height={48} rx={6} /><rect x={75} y={52} width={13} height={48} rx={6} /><rect x={26} y={48} width={48} height={58} rx={10} /><circle cx={50} cy={26} r={23} /></g><g fill="#c9cdd2"><ellipse cx={41.5} cy={169} rx={9} ry={5} /><ellipse cx={58.5} cy={169} rx={9} ry={5} /><circle cx={18.5} cy={102} r={7} /><circle cx={81.5} cy={102} r={7} /></g><rect x={26} y={98} width={48} height={4} fill="#e8792b" /><rect x={40} y={62} width={20} height={14} rx={2} fill="#8f969b" /><ellipse cx={50} cy={27} rx={17} ry={15} fill="#16202a" /><path d="M56 17 q7 3 6 10" stroke="#7fb2dd" strokeWidth={2.4} fill="none" strokeLinecap="round" /></g>
  if (kind === 'traffic cone') return <g>{feet('#2b3b5c', 150)}<path d="M46 -8 H54 L82 142 H18z" fill="#ee6a1f" /><path d="M36.6 42 H63.4 L67.6 64 H32.4z M26.6 96 H73.4 L77.2 116 H22.8z" fill={WHITE} /><rect x={8} y={140} width={84} height={9} rx={2} fill="#2a2a2e" />{hands(look.skin, 92, 34)}<Face kind={face} y={80} size={1.35} hair={INK} /></g>
  if (kind === 'superhero') return <g><path d="M30 50 H70 L80 140 H20z" fill="#e8bf3a" /><Legs kind="jeans" look={{ ...look, bottom: '#1f7a78' }} draped={false} /><rect x={33} y={140} width={13} height={28} rx={3} fill="#7a2530" /><rect x={54} y={140} width={13} height={28} rx={3} fill="#7a2530" /><Shoes kind="boots" skin={look.skin} /><Top kind="kurta" look={{ ...look, top: '#1f7a78' }} /><rect x={34} y={96} width={32} height={6} fill="#7a2530" /><path d="M50 62 L58 72 L50 82 L42 72z" fill="#e8bf3a" /><rect x={45} y={42} width={10} height={9} fill={look.skin} /><circle cx={50} cy={28} r={15} fill={look.skin} /><Hair kind={AVATAR_PARTS.hair[avatar.hair]} colour={look.hair} streak={false} /><Face kind={face} hair={look.hair} /><rect x={35} y={23} width={30} height={8} rx={4} fill="#17171a" /><ellipse cx={44.5} cy={27} rx={3} ry={1.8} fill={WHITE} /><ellipse cx={55.5} cy={27} rx={3} ry={1.8} fill={WHITE} /></g>
  if (kind === 'samosa') return <g>{feet('#3a2a1e', 150)}<path d="M50 -6 Q56 -6 60 2 L104 138 Q106 150 94 150 H6 Q-6 150 -4 138 L40 2 Q44 -6 50 -6z" fill="#cf9440" stroke="#b57428" strokeWidth={4} /><path d="M2 140 q12 -8 24 0 q12 -8 24 0 q12 -8 24 0 q12 -8 24 0" stroke="#b57428" strokeWidth={3} fill="none" />{hands(look.skin, 100, 46)}<Face kind={face} y={92} size={1.5} hair={INK} /></g>
  if (kind === 'inflatable dinosaur') return <g><path d="M34 130 Q-12 140 -10 100 Q4 124 36 108z" fill="#5d9a3c" /><rect x={30} y={120} width={16} height={46} rx={7} fill="#5d9a3c" /><rect x={54} y={120} width={16} height={46} rx={7} fill="#5d9a3c" /><ellipse cx={38} cy={169} rx={11} ry={5} fill="#5d9a3c" /><ellipse cx={62} cy={169} rx={11} ry={5} fill="#5d9a3c" /><ellipse cx={50} cy={94} rx={29} ry={46} fill="#5d9a3c" /><ellipse cx={54} cy={100} rx={17} ry={32} fill="#cfe0a0" /><path d="M40 40 Q40 -6 64 -8 L96 -6 Q104 -4 102 8 L98 20 H64 Q62 44 60 52z" fill="#5d9a3c" /><path d="M66 12 H100 L98 20 H66z" fill="#cfe0a0" />{[70, 77, 84, 91].map(x => <path key={x} d={`M${x} 12 l3 5 l3 -5z`} fill={WHITE} />)}<circle cx={70} cy={0} r={4.4} fill={WHITE} /><circle cx={71.5} cy={0} r={2.2} fill={INK} /><ellipse cx={50} cy={60} rx={10} ry={8} fill="#22301a" /><ellipse cx={50} cy={60} rx={7} ry={6} fill={look.skin} /><circle cx={47.5} cy={59} r={1} fill={INK} /><circle cx={52.5} cy={59} r={1} fill={INK} /><ellipse cx={76} cy={76} rx={9} ry={4} fill="#5d9a3c" transform="rotate(20 76 76)" /></g>
  return null
}

export function Doll({ avatar, crop = 'all', className }: { avatar: Avatar; crop?: Crop; className?: string }) {
  const look: Look = {
    skin: PALETTE.skin[avatar.skin], top: PALETTE.topColour[avatar.topColour], bottom: PALETTE.bottomColour[avatar.bottomColour],
    hair: avatar.hairColour === 5 ? PALETTE.hairColour[1] : PALETTE.hairColour[avatar.hairColour],
    wide: [0.9, 1, 1.12][avatar.build],
  }
  const [hair, top, carry, costume] = [AVATAR_PARTS.hair[avatar.hair], AVATAR_PARTS.top[avatar.top], AVATAR_PARTS.carry[avatar.carry], AVATAR_PARTS.costume[avatar.costume]]
  const tall = [0.94, 1, 1.05][avatar.height]
  return (
    <svg viewBox={CROPS[crop]} className={className} aria-hidden="true" focusable="false">
      <g transform={crop === 'all' ? `translate(50 174) scale(${tall}) translate(-50 -174)` : undefined}>
        {costume !== 'none' ? <Costume kind={costume} avatar={avatar} look={look} /> : (
          <>
            <Carry kind={carry} behind />
            <HairBehind kind={hair} colour={look.hair} />
            <Legs kind={AVATAR_PARTS.bottom[avatar.bottom]} look={look} draped={top === 'saree'} />
            <Shoes kind={AVATAR_PARTS.shoes[avatar.shoes]} skin={look.skin} />
            <rect x={45} y={40} width={10} height={11} fill={shade(look.skin, -0.08)} />
            <Top kind={top} look={look} />
            <circle cx={34.6} cy={28.5} r={2.6} fill={look.skin} />
            <circle cx={65.4} cy={28.5} r={2.6} fill={look.skin} />
            <ellipse cx={50} cy={28} rx={15} ry={16.5} fill={look.skin} />
            {AVATAR_PARTS.face[avatar.face] === 'beard' && <path d="M35.5 28 Q36 46 50 46 Q64 46 64.5 28 Q60 36 50 35 Q40 36 35.5 28z" fill={shade(look.hair, -0.35)} />}
            <Face kind={AVATAR_PARTS.face[avatar.face]} hair={shade(look.hair, -0.2)} />
            <Hair kind={hair} colour={look.hair} streak={avatar.hairColour === 5} />
            <Wear kind={AVATAR_PARTS.wear[avatar.wear]} top={look.top} />
            <Carry kind={carry} behind={false} />
          </>
        )}
      </g>
    </svg>
  )
}
