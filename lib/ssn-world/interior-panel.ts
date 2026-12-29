/**
 * A small card over the picture for things that need more than one line: a page to read, a list to pick from,
 * a box to type in. Made of plain elements and text, never HTML from anywhere else, and styled to sit with the page's own panels.
 */

export type Choice = { text: string; note?: string; run: () => void }
export type Card = {
  title: string
  lines?: string[]
  choices?: Choice[]
  /** A box to type in; the choices under it are whatever `find` returns for what has been typed. */
  search?: { hint: string; find: (query: string) => Choice[] }
}

export type Panel = { show: (card: Card) => void; close: () => void; readonly open: boolean; dispose: () => void }

const BOX = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:6;width:min(24rem,calc(100% - 1.5rem));max-height:80%;overflow-y:auto;'
  + 'box-sizing:border-box;padding:12px 14px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.15);background:rgba(15,20,24,.95);color:#fff;'
  + 'font-size:14px;line-height:1.45;box-shadow:0 20px 50px rgba(0,0,0,.45)'
const BUTTON = 'display:block;width:100%;min-height:44px;margin-top:6px;padding:8px 12px;border-radius:6px;border:1px solid rgba(255,255,255,.15);'
  + 'background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;touch-action:manipulation'

export function createPanel(parent: HTMLElement | null | undefined, onClose: () => void = () => {}): Panel {
  let box: HTMLElement | null = null

  const element = <K extends keyof HTMLElementTagNameMap>(tag: K, style: string, text = '') => {
    const made = document.createElement(tag)
    made.style.cssText = style
    made.textContent = text
    return made
  }
  const close = () => {
    if (!box) return
    box.remove()
    box = null
    onClose()
  }
  const button = ({ text, note, run }: Choice) => {
    const made = element('button', BUTTON, text)
    made.type = 'button'
    if (note) made.appendChild(element('span', 'display:block;font-size:12px;color:rgba(255,255,255,.6)', note))
    made.addEventListener('click', run)
    made.addEventListener('pointerenter', () => (made.style.background = 'rgba(255,255,255,.1)'))
    made.addEventListener('pointerleave', () => (made.style.background = 'transparent'))
    return made
  }

  return {
    show(card) {
      if (!parent) return
      box?.remove()
      const made = element('div', BOX)
      box = made
      made.setAttribute('role', 'dialog')
      made.setAttribute('aria-label', card.title)
      const head = element('div', 'display:flex;align-items:center;gap:8px;margin-bottom:4px')
      head.appendChild(element('strong', 'flex:1;font-weight:600', card.title))
      const leave = element('button', 'min-width:44px;min-height:44px;margin:-8px -10px -8px 0;border:0;background:transparent;color:rgba(255,255,255,.75);font:inherit;font-size:18px;cursor:pointer', '×')
      leave.type = 'button'
      leave.setAttribute('aria-label', 'close')
      leave.addEventListener('click', close)
      head.appendChild(leave)
      made.appendChild(head)
      for (const line of card.lines ?? []) made.appendChild(element('p', 'margin:6px 0;user-select:text', line))
      const list = element('div', '')
      const fill = (choices: Choice[]) => list.replaceChildren(...choices.map(button))
      let field: HTMLInputElement | null = null
      if (card.search) {
        const { hint, find } = card.search
        field = element('input', 'box-sizing:border-box;width:100%;min-height:44px;margin-top:6px;padding:8px 12px;border-radius:6px;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.35);color:inherit;font:inherit')
        field.type = 'search'
        field.placeholder = hint
        field.maxLength = 40
        field.setAttribute('aria-label', hint)
        field.addEventListener('input', () => fill(find(field!.value)))
        made.appendChild(field)
        fill(find(''))
      } else fill(card.choices ?? [])
      made.appendChild(list)
      made.addEventListener('keydown', event => {
        event.stopPropagation()
        if (event.key === 'Escape') return close()
        const digit = /^Digit([1-9])$/.exec(event.code)
        if (digit && !field) list.querySelectorAll('button')[Number(digit[1]) - 1]?.click()
      })
      // Clicks on the card must not reach the canvas under it, which would take the pointer for looking around.
      made.addEventListener('pointerdown', event => event.stopPropagation())
      parent.appendChild(made)
      if (document.pointerLockElement) document.exitPointerLock()
      ;(field ?? list.querySelector('button') ?? leave).focus()
    },
    close,
    get open() {
      return !!box
    },
    dispose: close,
  }
}
