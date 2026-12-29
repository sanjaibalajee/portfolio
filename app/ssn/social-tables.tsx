'use client'

import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { CommonRoom, Table } from '@/lib/ssn-world/common-room'
import { drawBoard, drawPin, drawStamp, BOARD_SIZE, NOTE_SIZE } from '@/lib/ssn-world/common-room-art'
import { COIN, COINS, CORNER, LINE, POCKET, STRIKER } from '@/lib/ssn-world/common-room-carrom'
import { BISHOP, inCheck, isWhite, kindOf, KNIGHT, moves, PIECE_NAMES, QUEEN, ROOK, squareName } from '@/lib/ssn-world/common-room-chess'
import { NOTES, PAPERS, STAMPS, type Pin } from '@/lib/ssn-world/common-room-pins'
import { codesOf } from '@/lib/ssn-world/controls-keys'
import { Cap } from './keys'
import { useFrame, type Ticker } from './ticker'
import { button, focus } from './ui'

const small = `min-h-11 touch-manipulation rounded-md border border-white/20 px-3 transition-colors hover:bg-white/10 disabled:opacity-45 ${focus}`

/** The key for leaving whatever you are doing. Nothing on these cards is typed into, so it is never a letter here. */
const STOP = codesOf('stop')

/** Draws again whenever `mark` gives something new. */
function useMark(ticker: Ticker, mark: () => string) {
  const [, set] = useState('')
  useFrame(ticker, () => set(mark()), 60)
}

/** The frame round a game: a card at the bottom on a phone and to the right of the room on anything wider. */
function Card({ title, status, onClose, children }: { title: string; status: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.activeElement
    box.current?.focus({ preventScroll: true })
    // Heard before the page does, for whom Esc is the way to the menu.
    const escape = (event: KeyboardEvent) => {
      const stops = event.code in STOP && !event.ctrlKey && !event.metaKey && !event.altKey
      if ((event.code !== 'Escape' && !stops) || document.querySelector('dialog[open]')) return
      event.preventDefault()
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', escape, true)
    return () => {
      window.removeEventListener('keydown', escape, true)
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [onClose])
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={title} onKeyDown={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}
      className="absolute inset-x-0 bottom-0 z-20 mx-auto flex max-h-[92dvh] w-full max-w-[27rem] flex-col gap-2 overflow-y-auto overscroll-contain rounded-t-2xl border border-white/15 bg-[#0f1418]/95 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] text-sm shadow-2xl outline-none sm:bottom-auto sm:left-auto sm:right-[var(--right)] sm:top-1/2 sm:-translate-y-1/2 sm:rounded-xl [@media(max-height:480px)]:max-w-[38rem]">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1"><h2 className="font-semibold">{title}</h2><p role="status" className="truncate text-xs text-white/75">{status}</p></div>
        <button type="button" onClick={onClose} aria-label="get up" className={`relative -mr-1 grid size-11 touch-manipulation place-items-center rounded-md text-white/75 hover:text-white ${focus}`}><X size={18} aria-hidden="true" /><Cap id="stop" /></button>
      </div>
      {children}
    </div>
  )
}

const SHAPES: Record<number, string> = {
  1: 'M16 5.5a4.5 4.5 0 0 1 2.7 8.1l2 .9v2.2h-1.7l2 7.3h-10l2-7.3h-1.7v-2.2l2-.9A4.5 4.5 0 0 1 16 5.5z',
  2: 'M10 24c0-5 3-6.5 4-10l-4.3 2.6L7.5 14 13 7.5l.5-3L17 7c5 1.5 7 7 6.5 17z',
  3: 'M16 3.5l1.5 2.3C20.5 8 22 10.7 22 13c0 2.5-1.5 4-3.2 5l1.7 6h-9l1.7-6C11.5 17 10 15.5 10 13c0-2.3 1.5-5 4.5-7.2z',
  4: 'M8.5 5h3.4v2.5h2.5V5h3.2v2.5h2.5V5h3.4v6l-2.3 2v8l1.8 3H9l1.8-3v-8l-2.3-2z',
  5: 'M6 8.5l5 5 1.5-8 3.5 7 3.5-7 1.5 8 5-5L23.5 20l.5 4H8l.5-4z',
  6: 'M14.8 3h2.4v2.3h2.3v2.3h-2.3v2.3c4-1.8 8.3-.4 8.3 3.6 0 3-2.5 4.8-3 10.5H9.5c-.5-5.7-3-7.5-3-10.5 0-4 4.3-5.4 8.3-3.6V7.6h-2.3V5.3h2.3z',
}
function Piece({ piece }: { piece: number }) {
  const white = isWhite(piece)
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className="pointer-events-none size-full">
      <path d={SHAPES[kindOf(piece)]} fill={white ? '#fff8e6' : '#2d2320'} stroke={white ? '#4a3524' : '#e9d8b4'} strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M8 25h16v3H8z" fill={white ? '#fff8e6' : '#2d2320'} stroke={white ? '#4a3524' : '#e9d8b4'} strokeWidth="1.1" />
    </svg>
  )
}

function Chess({ room, ticker }: { room: CommonRoom; ticker: Ticker }) {
  const { chess } = room
  useMark(ticker, () => `${chess.game.round} ${chess.game.position.ply} ${chess.game.over} ${chess.words} ${room.against('chess')} ${chess.side}`)
  const [from, setFrom] = useState(-1)
  const [at, setAt] = useState(52)
  const [choosing, setChoosing] = useState<{ from: number; to: number } | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const { position, last, over } = chess.game
  const { board, white } = position
  const mine = (piece: number) => piece > 0 && isWhite(piece) === (chess.side === 0)
  const lifted = chess.myTurn && mine(board[from] ?? 0) ? from : -1
  const targets = new Set(lifted < 0 ? [] : moves(position, lifted).map(({ to }) => to))
  const check = inCheck(position)
  const flip = chess.side === 1
  const other = room.against('chess')

  const press = (square: number) => {
    setAt(square)
    if (lifted >= 0 && targets.has(square)) {
      setFrom(-1)
      if (moves(position, lifted).some(({ to, promote }) => to === square && promote)) return setChoosing({ from: lifted, to: square })
      return void chess.move(lifted, square)
    }
    setFrom(mine(board[square]) && square !== lifted ? square : -1)
  }
  const step = (event: React.KeyboardEvent) => {
    const ways: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const way = ways[event.key]
    if (!way) return
    event.preventDefault()
    const sign = flip ? -1 : 1
    const [x, y] = [Math.max(0, Math.min(7, (at % 8) + way[0] * sign)), Math.max(0, Math.min(7, (at >> 3) + way[1] * sign))]
    setAt(y * 8 + x)
    grid.current?.querySelector<HTMLElement>(`[data-square="${y * 8 + x}"]`)?.focus()
  }

  const status = over ? (over === 'gave up' ? 'resigned, with dignity' : over) : chess.myTurn ? `your move${check ? '. you are in check' : ''}${chess.words ? ` · ${chess.words}` : ''}` : `${other} is thinking${other === 'a regular' ? ', or resting' : ''}`
  return (
    <Card title={`chess, against ${other}`} status={status} onClose={room.leave}>
      <div className="flex flex-col gap-2 [@media(max-height:480px)]:flex-row">
        <div ref={grid} role="grid" aria-label={`chess board, you play ${flip ? 'black' : 'white'}`} onKeyDown={step} className="mx-auto grid aspect-square w-[min(100%,62dvh)] shrink-0 grid-cols-8 overflow-hidden rounded-md border-4 border-[#5a3a22] [@media(max-height:480px)]:w-[74dvh]">
          {Array.from({ length: 64 }, (_, i) => {
            const square = flip ? 63 - i : i
            const piece = board[square]
            const dark = (square + (square >> 3)) % 2 === 1
            const recent = last && (last.from === square || last.to === square)
            const threatened = check && piece > 0 && kindOf(piece) === 6 && isWhite(piece) === white
            const name = `${squareName(square)}${piece ? `, ${isWhite(piece) ? 'white' : 'black'} ${PIECE_NAMES[kindOf(piece)]}` : ''}${targets.has(square) ? ', you can go here' : ''}`
            return (
              <button key={square} type="button" role="gridcell" data-square={square} aria-label={name} aria-selected={lifted === square} tabIndex={at === square ? 0 : -1} onClick={() => press(square)}
                className={`relative aspect-square touch-manipulation p-[4%] focus-visible:z-10 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-[#2f6fd0] ${lifted === square ? 'bg-[#ffcf4a]' : threatened ? 'bg-[#e0705f]' : recent ? (dark ? 'bg-[#a8913f]' : 'bg-[#efdc8a]') : dark ? 'bg-[#8a6442]' : 'bg-[#ecd9b2]'}`}>
                {piece > 0 && <Piece piece={piece} />}
                {targets.has(square) && <span aria-hidden="true" className={`pointer-events-none absolute inset-0 m-auto rounded-full ${piece ? 'size-[88%] border-4 border-[#1f6a5a]/75' : 'size-[30%] bg-[#1f6a5a]/75'}`} />}
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap content-start gap-1.5 [@media(max-height:480px)]:flex-col">
          {choosing ? [QUEEN, ROOK, BISHOP, KNIGHT].map(kind => (
            <button key={kind} type="button" className={small} onClick={() => {
              chess.move(choosing.from, choosing.to, kind)
              setChoosing(null)
            }}>a {PIECE_NAMES[kind]}, please</button>
          )) : over ? <button type="button" className={button.main} onClick={() => chess.again()}>play again</button> : (
            <>
              {other === 'a regular' && <button type="button" className={small} disabled={!chess.canTakeBack} onClick={() => chess.takeBack()}>take it back</button>}
              <button type="button" className={small} disabled={!chess.myTurn} onClick={() => chess.giveUp()}>give up</button>
              <button type="button" className={small} onClick={() => chess.again()}>start over</button>
            </>
          )}
        </div>
      </div>
    </Card>
  )
}

const VIEW = 400
const DISCS = Array.from({ length: COINS + 1 }, (_, i) => (i === COINS ? ['#dcebf4', '#4c7f9c'] : i === 0 ? ['#d2334a', '#7c1626'] : i < 10 ? ['#f7e8c2', '#a3834c'] : ['#3a2d27', '#0f0b09']))

/** The carrom board seen from above, with your own side at the bottom. */
function paintCarrom(c: CanvasRenderingContext2D, { carrom }: CommonRoom) {
  const flip = carrom.side === 1 ? -1 : 1
  const at = (value: number) => ((value * flip + 1) / 2) * VIEW
  const { shown, aim, myTurn } = carrom
  c.fillStyle = '#e8c890'
  c.fillRect(0, 0, VIEW, VIEW)
  c.strokeStyle = '#4b2e19'
  c.lineWidth = 1.5
  const ring = (x: number, y: number, radius: number, fill?: string, edge?: string) => {
    c.beginPath()
    c.arc(at(x), at(y), (radius / 2) * VIEW, 0, Math.PI * 2)
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    if (edge) c.strokeStyle = edge
    c.stroke()
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) ring(x * CORNER, y * CORNER, POCKET, '#1a110b')
  ring(0, 0, 0.24)
  ring(0, 0, 0.05, '#b5392e')
  for (const side of [-1, 1]) for (const across of [true, false]) {
    for (const out of [LINE.out - 0.045, LINE.out + 0.045]) {
      c.beginPath()
      const ends = across ? [[-LINE.reach, out * side], [LINE.reach, out * side]] : [[out * side, -LINE.reach], [out * side, LINE.reach]]
      c.moveTo(at(ends[0][0]), at(ends[0][1]))
      c.lineTo(at(ends[1][0]), at(ends[1][1]))
      c.stroke()
    }
    for (const end of [-LINE.reach, LINE.reach]) ring(across ? end : LINE.out * side, across ? LINE.out * side : end, 0.045, '#b5392e')
  }
  if (myTurn) {
    const [x, y] = [at(shown[COINS * 2]), at(shown[COINS * 2 + 1])]
    const long = 40 + aim.power * 150
    const [tx, ty] = [x + Math.sin(aim.angle) * long, y - Math.cos(aim.angle) * long]
    c.save()
    c.setLineDash([7, 6])
    c.lineWidth = 3
    c.strokeStyle = '#1f6a5a'
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(tx, ty)
    c.stroke()
    c.restore()
    c.fillStyle = '#1f6a5a'
    c.beginPath()
    c.arc(tx, ty, 6, 0, 7)
    c.fill()
  }
  for (let i = 0; i <= COINS; i++) {
    const [x, y] = [shown[i * 2], shown[i * 2 + 1]]
    if (Math.abs(x) > 1.5) continue
    const radius = i === COINS ? STRIKER : COIN
    c.lineWidth = 1.5
    ring(x, y, radius, DISCS[i][0], DISCS[i][1])
    ring(x, y, radius * 0.55, undefined, DISCS[i][1])
  }
}

function Carrom({ room, ticker }: { room: CommonRoom; ticker: Ticker }) {
  const { carrom } = room
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number; what: '' | 'slide' | 'aim' } | null>(null)
  useMark(ticker, () => `${carrom.rack.round} ${carrom.rack.shot} ${carrom.rolling} ${carrom.words} ${carrom.aim.place} ${carrom.aim.angle} ${carrom.aim.power} ${room.against('carrom')} ${carrom.side}`)
  useFrame(ticker, () => {
    const c = canvas.current?.getContext('2d')
    if (!c) return
    c.setTransform(canvas.current!.width / VIEW, 0, 0, canvas.current!.height / VIEW, 0, 0)
    paintCarrom(c, room)
  })

  /** Where on the board a finger is, -1 to 1, with your own side at the bottom. */
  const point = (event: React.PointerEvent) => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
    return { x: ((event.clientX - left) / width) * 2 - 1, y: ((event.clientY - top) / height) * 2 - 1 }
  }
  const move = (event: React.PointerEvent) => {
    const { current } = drag
    if (!current) return
    const { x, y } = point(event)
    if (!current.what) {
      if (Math.hypot(x - current.x, y - current.y) < 0.05) return
      const onLine = Math.abs(current.y - LINE.out) < 0.15
      current.what = onLine && Math.abs(x - current.x) > Math.abs(y - current.y) ? 'slide' : 'aim'
    }
    if (current.what === 'slide') return carrom.setAim({ place: x / LINE.reach })
    // Pulled back like a catapult: the shot goes the other way, harder the further you pull.
    const [px, py] = [carrom.aim.place * LINE.reach, LINE.out]
    const pulled = current.y > 0.45 && Math.hypot(current.x - px, current.y - py) < 0.3
    const [dx, dy] = pulled ? [current.x - x, current.y - y] : [x - px, y - py]
    if (Math.hypot(dx, dy) < 0.03) return
    carrom.setAim({ angle: Math.atan2(dx, -dy), ...(pulled ? { power: Math.min(1, Math.hypot(dx, dy) / 0.55) } : {}) })
  }
  const up = (event: React.PointerEvent) => {
    const { current } = drag
    drag.current = null
    if (!current || !carrom.myTurn) return
    if (current.what) return
    const { x, y } = point(event)
    if (Math.abs(y - LINE.out) < 0.1) carrom.setAim({ place: x / LINE.reach })
    else carrom.setAim({ angle: Math.atan2(x - carrom.aim.place * LINE.reach, LINE.out - y) })
  }

  const { rack, side, aim } = carrom
  const other = room.against('carrom')
  const mine = side ?? 0
  const status = rack.won >= 0 ? (rack.won === side ? 'you win. the powder is yours' : `${other} wins`) : carrom.rolling ? 'rolling' : `${carrom.myTurn ? `your shot. you play ${mine ? 'black' : 'white'}` : `${other} is lining it up`}${carrom.words ? ` · ${carrom.words}` : ''}`
  return (
    <Card title={`carrom, against ${other}`} status={status} onClose={room.leave}>
      <div className="flex flex-col gap-2 [@media(max-height:480px)]:flex-row">
        <canvas ref={canvas} width={VIEW * 2} height={VIEW * 2} role="img" aria-label={`carrom board. ${carrom.left(0)} white and ${carrom.left(1)} black coins left`}
          onPointerDown={event => {
            if (!carrom.myTurn) return
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = { ...point(event), what: '' }
          }} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (drag.current = null)}
          className="mx-auto aspect-square w-[min(100%,46dvh)] sm:w-[min(100%,54dvh)] shrink-0 touch-none rounded-md border-8 border-[#5a3218] [@media(max-height:480px)]:w-[74dvh]" />
        <div className="grid flex-1 content-start gap-2">
          <p className="flex justify-between text-xs text-white/75"><span>white {carrom.left(0)}</span><span>{rack.queen === 'board' ? 'queen on the board' : rack.queen === 'owed' ? 'queen needs covering' : 'queen taken'}</span><span>black {carrom.left(1)}</span></p>
          {rack.won >= 0 ? <button type="button" className={button.main} onClick={() => carrom.again()}>play again</button> : (
            <>
              {([['place', 'place', -1, 1, 0.02], ['aim', 'angle', -1.35, 1.35, 0.01], ['power', 'power', 0.08, 1, 0.02]] as const).map(([label, key, low, high, step]) => (
                <label key={key} className="flex items-center gap-3"><span className="w-12 text-white/75">{label}</span>
                  <input type="range" min={low} max={high} step={step} value={aim[key]} disabled={!carrom.myTurn} onChange={event => carrom.setAim({ [key]: Number(event.target.value) })} className={`h-8 min-w-0 flex-1 touch-pan-y accent-[#ffcf4a] ${focus}`} />
                </label>
              ))}
              <button type="button" className={button.main} disabled={!carrom.myTurn} onClick={() => carrom.shoot()}>shoot</button>
              <p className="text-xs text-white/70">slide the striker along its line, then tap where to aim or pull back from it.</p>
            </>
          )}
        </div>
      </div>
    </Card>
  )
}

function StampIcon({ which, ink }: { which: number; ink: string }) {
  const paint = (canvas: HTMLCanvasElement | null) => {
    const c = canvas?.getContext('2d')
    if (!c) return
    c.setTransform(0.72, 0, 0, 0.72, 32, 32)
    c.clearRect(-60, -60, 120, 120)
    drawStamp(c, which, ink)
  }
  return <canvas ref={paint} width={64} height={64} aria-hidden="true" className="size-8" />
}

function Pins({ room, ticker }: { room: CommonRoom; ticker: Ticker }) {
  const [pick, setPick] = useState<Pick<Pin, 'kind' | 'which'>>({ kind: 'note', which: 0 })
  const [paper, setPaper] = useState(0)
  const [note, setNote] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawn = useRef<readonly Pin[] | null>(null)
  const lean = useRef(0.3)
  useFrame(ticker, () => {
    const c = canvas.current?.getContext('2d')
    if (!c || drawn.current === room.pins) return
    drawn.current = room.pins
    drawBoard(c, room.pins)
  })
  const put = (x: number, y: number) => {
    const pin: Pin = { ...pick, x, y, paper, lean: lean.current }
    lean.current = ((lean.current + 1.37) % 2) - 1
    if (!room.pin(pin)) return
    setNote(pick.kind === 'note' ? 'pinned. everyone here can see it.' : 'stamped, for all to see.')
    const c = canvas.current?.getContext('2d')
    if (c) drawPin(c, pin)
  }
  const inks = ['#ff8f78', '#6fc7cf', '#8fb6ef', '#c99ade', '#e9b949', '#ffffff']
  return (
    <Card title="notice board" status={note || 'choose something, then tap the board'} onClose={room.leave}>
      <div className="flex flex-col gap-2 [@media(max-height:480px)]:flex-row">
        <canvas ref={canvas} width={BOARD_SIZE.wide} height={BOARD_SIZE.high} role="img" aria-label={`the notice board. it says: ${room.pins.filter(pin => pin.kind === 'note').map(pin => NOTES[pin.which]).join('; ')}`}
          onClick={event => {
            const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
            const [hw, hh] = pick.kind === 'note' ? [NOTE_SIZE.wide / 2 + 8, NOTE_SIZE.high / 2 + 8] : [44, 44]
            const [x, y] = [((event.clientX - left) / width) * BOARD_SIZE.wide, ((event.clientY - top) / height) * BOARD_SIZE.high]
            put(Math.max(0, Math.min(1, (x - hw) / (BOARD_SIZE.wide - hw * 2))), Math.max(0, Math.min(1, (y - hh) / (BOARD_SIZE.high - hh * 2))))
          }}
          className="w-full cursor-copy touch-manipulation self-start rounded-md border-4 border-[#8a5a34] [@media(max-height:480px)]:w-[54%]" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div role="group" aria-label="stamps" className="grid shrink-0 grid-cols-6 gap-1 sm:grid-cols-12 [@media(max-height:480px)]:grid-cols-6">
            {STAMPS.map((name, which) => (
              <button key={name} type="button" aria-label={name} aria-pressed={pick.kind === 'stamp' && pick.which === which} onClick={() => setPick({ kind: 'stamp', which })}
                className={`grid h-11 touch-manipulation place-items-center rounded-md hover:bg-white/10 aria-pressed:bg-white/25 ${focus}`}><StampIcon which={which} ink={inks[paper]} /></button>
            ))}
          </div>
          <div role="group" aria-label="colour" className="flex shrink-0 gap-1.5">
            {PAPERS.map((tint, i) => <button key={tint} type="button" aria-label={`colour ${i + 1}`} aria-pressed={paper === i} onClick={() => setPaper(i)} style={{ background: pick.kind === 'note' ? tint : inks[i] }} className={`h-9 flex-1 touch-manipulation rounded-md border-2 border-transparent aria-pressed:border-[#ffcf4a] ${focus}`} />)}
          </div>
          <div role="group" aria-label="notes" className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
            {NOTES.map((words, which) => <button key={words} type="button" aria-pressed={pick.kind === 'note' && pick.which === which} onClick={() => setPick({ kind: 'note', which })} className={`${small} text-left aria-pressed:border-[#ffcf4a] aria-pressed:bg-[#ffcf4a] aria-pressed:text-neutral-950`}>{words}</button>)}
          </div>
          <button type="button" className={`shrink-0 ${button.main}`} onClick={() => put(Math.random(), Math.random())}>put it up anywhere</button>
        </div>
      </div>
    </Card>
  )
}

/** Only the score: the ball is over there, and that is where to look. */
function Pong({ room, ticker }: { room: CommonRoom; ticker: Ticker }) {
  const { pong } = room
  useMark(ticker, () => `${pong.match.serial} ${pong.words} ${pong.best} ${pong.side}`)
  const { match, side, words, best } = pong
  const mine = side ?? 0
  const score = match.wall ? `${Math.max(0, match.hits - 1)}` : `${match.score[mine]} : ${match.score[1 - mine]}`
  const under = match.phase === 'over' ? (match.score[mine] > match.score[1 - mine] ? 'you win. sign the bat' : 'they win. blame the bat') : words || (match.wall ? `you and the wall. best ${best}` : 'first to seven')
  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 top-[calc(var(--top)+3.5rem)] mx-auto w-max max-w-[70vw] rounded-lg bg-[#0f1418]/80 px-4 py-1.5 text-center max-sm:top-[calc(var(--top)+9rem)]">
      <p className="text-2xl font-semibold tabular-nums leading-tight">{score}</p>
      <p className="text-xs text-white/80">{under}</p>
    </div>
  )
}

export default function Tables({ table, room, ticker }: { table: Table | 'pong'; room: CommonRoom; ticker: Ticker }) {
  if (table === 'chess') return <Chess room={room} ticker={ticker} />
  if (table === 'carrom') return <Carrom room={room} ticker={ticker} />
  if (table === 'pins') return <Pins room={room} ticker={ticker} />
  return <Pong room={room} ticker={ticker} />
}
