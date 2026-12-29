import type { Board } from '@/lib/ssn-live/protocol'

export const clockTime = (milliseconds: number) => {
  const tenths = Math.round(milliseconds / 100)
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`
}

export const hourOfDay = (hour: number) => {
  const minutes = Math.floor((((hour % 24) + 24) % 24) * 60)
  const h = Math.floor(minutes / 60)
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

export const scoreText = (board: Board, value: number) =>
  board === 'attendance' ? clockTime(value) : board === 'coffee' ? `${value} of 12` : board === 'cricket' ? `${value} runs` : `${value} pts`
