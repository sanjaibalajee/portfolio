import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aloneOnPage } from '../../app/ssn/alone'

class Element {
  inert = false
  parentElement: Element | null = null
  children: Element[] = []
  constructor(readonly tagName: string, ...children: Element[]) {
    this.children = children
    for (const each of children) each.parentElement = this
  }
}

test('only the campus can be reached while it is up, and everything else comes back after', () => {
  const page = globalThis as unknown as Record<string, unknown>
  const [campus, footer, skip, nav, script] = [new Element('DIV'), new Element('FOOTER'), new Element('A'), new Element('NAV'), new Element('SCRIPT')]
  const already = new Element('ASIDE')
  already.inert = true
  const main = new Element('MAIN', campus, footer)
  const body = new Element('BODY', skip, nav, main, script, already)
  const before = [page.document, page.HTMLElement]
  Object.assign(page, { document: { body }, HTMLElement: Element })
  const undo = aloneOnPage(campus as unknown as HTMLElement)
  assert.deepEqual([skip, nav, footer].map(each => each.inert), [true, true, true])
  assert.deepEqual([campus, main, body, script].map(each => each.inert), [false, false, false, false])
  undo()
  assert.deepEqual([skip, nav, footer].map(each => each.inert), [false, false, false])
  assert.equal(already.inert, true, 'what was out of reach before stays so')
  Object.assign(page, { document: before[0], HTMLElement: before[1] })
})
