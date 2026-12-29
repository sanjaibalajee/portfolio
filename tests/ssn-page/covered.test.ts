import assert from 'node:assert/strict'
import test from 'node:test'
import { under } from '../../app/ssn/covered'

const drawer = { left: 880, top: 16, right: 1264, bottom: 704 }

test('a button half under the drawer goes, and one beside it stays', () => {
  assert.equal(under({ left: 840, top: 660, right: 900, bottom: 700 }, [drawer]), true)
  assert.equal(under({ left: 780, top: 660, right: 880, bottom: 700 }, [drawer]), false)
})

test('the cap over a button counts as part of it', () => {
  const panel = { left: 200, top: 100, right: 900, bottom: 654 }
  assert.equal(under({ left: 840, top: 660, right: 900, bottom: 700 }, [panel]), true)
  assert.equal(under({ left: 840, top: 680, right: 900, bottom: 720 }, [panel]), false)
})

test('nothing open covers nothing, and an empty box is never covered', () => {
  assert.equal(under({ left: 840, top: 660, right: 900, bottom: 700 }, []), false)
  assert.equal(under({ left: 900, top: 100, right: 900, bottom: 100 }, [drawer]), false)
})
