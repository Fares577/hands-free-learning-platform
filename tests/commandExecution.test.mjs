import assert from 'node:assert/strict'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { after, test } from 'node:test'
import ts from 'typescript'

const directory = dirname(fileURLToPath(import.meta.url))
const registryPath = resolve(directory, '../src/voice/commandRegistry.ts')
const executionPath = resolve(directory, '../src/voice/commandExecution.ts')
const registryOutput = resolve(directory, `.registry-${process.pid}.mjs`)
const executionOutput = resolve(directory, `.execution-${process.pid}.mjs`)
const registrySource = await readFile(registryPath, 'utf8')
const executionSource = await readFile(executionPath, 'utf8')
await writeFile(registryOutput, ts.transpile(registrySource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
await writeFile(executionOutput, ts.transpile(executionSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }).replace("'./commandRegistry'", `'./.registry-${process.pid}.mjs'`), 'utf8')
const { CommandExecutionGuard, runCommand } = await import(pathToFileURL(executionOutput).href)
after(async () => Promise.all([unlink(registryOutput).catch(() => {}), unlink(executionOutput).catch(() => {})]))

test('duplicate speech results are suppressed briefly without blocking later repeated intent', () => {
  const guard = new CommandExecutionGuard()
  assert.equal(guard.shouldExecute('courses', 'افتح مقرراتي', 1000), true)
  assert.equal(guard.shouldExecute('courses', 'افتح مقرراتي', 1500), false)
  assert.equal(guard.shouldExecute('courses', 'افتح مقرراتي', 2301), true)
  assert.equal(guard.shouldExecute('schedule', 'افتح الجدول', 2302), true)
})

test('command registry dispatches navigation, Back, Cancel, Help, and stop through action handlers', () => {
  const calls = []
  const handlers = Object.fromEntries(['navigate', 'stop-listening', 'help', 'available-commands', 'back', 'cancel'].map((action) => [action, (intent) => { calls.push([action, intent]); return action }]))
  for (const intent of ['home', 'back', 'cancel', 'help', 'stop-listening']) runCommand(intent, handlers)
  assert.deepEqual(calls.map(([action]) => action), ['navigate', 'back', 'cancel', 'help', 'stop-listening'])
})
