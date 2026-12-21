import assert from 'node:assert/strict'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { test, after } from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/education/studentVoiceActions.ts', import.meta.url), 'utf8')
const generated = new URL(`./.studentVoiceActions-${process.pid}.mjs`, import.meta.url)
await writeFile(generated, ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }))
const { itemAtPosition, adjacentItem } = await import(generated.href)
after(() => unlink(generated).catch(() => {}))

const lessons = [{ id: 'a', title: 'الأول' }, { id: 'b', title: 'الثاني' }, { id: 'c', title: 'الثالث' }]

test('positional voice selection uses the visible one-based list and rejects missing positions', () => {
  assert.equal(itemAtPosition([], 1), null)
  assert.equal(itemAtPosition(lessons, 1), lessons[0])
  assert.equal(itemAtPosition(lessons, 3), lessons[2])
  assert.equal(itemAtPosition(lessons.slice(0, 2), 3), null)
  assert.equal(itemAtPosition(lessons, 0), null)
  assert.equal(itemAtPosition(lessons, 1.5), null)
})

test('lesson navigation follows list order and never wraps or selects a missing current item', () => {
  assert.equal(adjacentItem([], 'a', 1), null)
  assert.equal(adjacentItem(lessons, 'b', -1), lessons[0])
  assert.equal(adjacentItem(lessons, 'b', 1), lessons[2])
  assert.equal(adjacentItem(lessons, 'a', -1), null)
  assert.equal(adjacentItem(lessons, 'c', 1), null)
  assert.equal(adjacentItem(lessons, 'missing', 1), null)
})
