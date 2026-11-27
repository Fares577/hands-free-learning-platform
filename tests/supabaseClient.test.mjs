import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { rm, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { after, test } from 'node:test'
import ts from 'typescript'

const testDirectory = dirname(fileURLToPath(import.meta.url))
const modulePath = resolve(testDirectory, `.supabase-client-${process.pid}.mjs`)
const source = await readFile(resolve(testDirectory, '../src/auth/supabaseClient.ts'), 'utf8')
await writeFile(modulePath, ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
const { createSupabaseAuthClient } = await import(pathToFileURL(modulePath).href)
after(() => rm(modulePath, { force: true }))

test('Supabase Auth accepts HTTPS remotely and HTTP only on loopback', () => {
  for (const url of ['http://localhost:54321', 'http://127.0.0.1:54321', 'http://[::1]:54321', 'https://project.supabase.co']) {
    assert.doesNotThrow(() => createSupabaseAuthClient({ url, anonKey: 'test-publishable-key' }), url)
  }
  for (const url of ['http://project.supabase.co', 'http://192.168.1.25:54321', 'ftp://localhost']) {
    assert.throws(() => createSupabaseAuthClient({ url, anonKey: 'test-publishable-key' }), /configuration is invalid/, url)
  }
})
