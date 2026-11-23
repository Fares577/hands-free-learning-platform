import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import process from 'node:process'

async function findAvailablePort() {
  const server = createServer()
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Could not allocate a local Vite port.')
  await new Promise((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()))
  return address.port
}

const port = await findAvailablePort()
const runId = `${Date.now()}-${randomBytes(3).toString('hex')}`
const baseURL = `http://127.0.0.1:${port}`
const cliPath = resolve('node_modules/@playwright/test/cli.js')
const vite = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: process.cwd(),
  stdio: ['ignore', 'inherit', 'inherit'],
  windowsHide: true,
})

async function waitForVite() {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (vite.exitCode !== null) throw new Error(`Vite exited before becoming ready (${vite.exitCode}).`)
    try {
      const response = await fetch(baseURL)
      if (response.ok) return
    } catch { /* Vite is still starting. */ }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100))
  }
  throw new Error('Timed out waiting for the local Vite server.')
}

function runPlaywright() {
  return new Promise((resolveExit, rejectExit) => {
    const child = spawn(process.execPath, [cliPath, 'test', ...process.argv.slice(2), '--config=playwright.config.ts'], {
      cwd: process.cwd(),
      env: { ...process.env, E2E_PORT: String(port), E2E_RUN_ID: runId },
      stdio: ['ignore', 'inherit', 'inherit'],
      windowsHide: true,
    })
    child.once('error', rejectExit)
    child.once('exit', (code, signal) => resolveExit(code ?? (signal ? 1 : 0)))
  })
}

try {
  await waitForVite()
  process.exitCode = await runPlaywright()
} catch (error) {
  console.error(`Could not complete browser tests: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
} finally {
  vite.kill()
}
