import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const assetsDirectory = join(process.cwd(), 'dist', 'assets')
const demoHtml = join(process.cwd(), 'dist', 'demo.html')

try {
  await readFile(demoHtml)
  assert.fail('The local demo HTML must not be emitted in the production build.')
} catch (error) {
  if (error?.code !== 'ENOENT') throw error
}

const assets = await readdir(assetsDirectory, { withFileTypes: true })
const javascriptFiles = assets.filter((asset) => asset.isFile() && asset.name.endsWith('.js'))
assert.ok(javascriptFiles.length > 0, 'The production build should contain JavaScript assets.')

const demoOnlyMarkers = ['prog-q1', 'math-q1', 'computer-q1', 'correctAnswer']
for (const asset of javascriptFiles) {
  const contents = await readFile(join(assetsDirectory, asset.name), 'utf8')
  for (const marker of demoOnlyMarkers) {
    assert.equal(contents.includes(marker), false, `${marker} must not appear in production asset ${asset.name}`)
  }
}

console.log(`Production demo isolation passed across ${javascriptFiles.length} JavaScript assets.`)
