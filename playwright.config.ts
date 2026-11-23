import { defineConfig, devices } from '@playwright/test'
import process from 'node:process'

const port = Number(process.env.E2E_PORT)
const runId = process.env.E2E_RUN_ID ?? 'manual'
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Run E2E through npm.cmd run test:e2e to allocate an isolated local port.')
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  outputDir: `test-results/${runId}`,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    browserName: 'chromium',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
})
