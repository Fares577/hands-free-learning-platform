import assert from 'node:assert/strict'
import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const testDirectory = dirname(fileURLToPath(import.meta.url))
const root = resolve(testDirectory, '..')
const read = (relativePath) => readFile(resolve(root, relativePath), 'utf8')

function hexToRgb(hex) {
  const clean = hex.replace('#', '')
  const value = parseInt(clean, 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function luminance([r, g, b]) {
  const channel = (v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrastRatio(hexA, hexB) {
  const l1 = luminance(hexToRgb(hexA))
  const l2 = luminance(hexToRgb(hexB))
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function extractCssVars(cssText) {
  const vars = {}
  for (const match of cssText.matchAll(/(--ds-[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[match[1]] = match[2].trim()
  }
  return vars
}

const tempFiles = []
after(async () => {
  await Promise.all(tempFiles.map((filePath) => rm(filePath, { force: true })))
})

async function importUiComponent(relativePath, replacements = {}) {
  const source = await read(relativePath)
  let compiled = ts.transpile(source, {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  })
  for (const [from, to] of Object.entries(replacements)) {
    compiled = compiled.replaceAll(from, to)
  }
  const slug = relativePath.replace(/[^a-z0-9]/gi, '_')
  const outPath = resolve(testDirectory, `.ds-${slug}-${process.pid}.mjs`)
  tempFiles.push(outPath)
  await writeFile(outPath, compiled, 'utf8')
  return import(pathToFileURL(outPath).href)
}

test('design token, base, and component layers are wired and fulfill Calm Academic Precision spec', async () => {
  const [indexCss, tokensCss, baseCss, componentsCss] = await Promise.all([
    read('src/index.css'),
    read('src/styles/tokens.css'),
    read('src/styles/base.css'),
    read('src/styles/components.css'),
  ])

  assert.match(indexCss, /@import '\.\/styles\/tokens\.css';/)
  assert.match(indexCss, /@import '\.\/styles\/base\.css';/)
  assert.match(indexCss, /@import '\.\/styles\/components\.css';/)
  assert.match(tokensCss, /@layer reset, tokens, base, components, utilities;/)
  assert.match(tokensCss, /--ds-text-xs:\s*0\.875rem;/)
  assert.match(tokensCss, /--ds-target-primary:\s*3\.5rem;/)
  assert.match(tokensCss, /--ds-target-secondary:\s*3rem;/)
  assert.match(tokensCss, /:root\[data-contrast='high'\]/)
  assert.match(baseCss, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(baseCss, /\.skip-link/)
  assert.match(componentsCss, /\.ds-button--primary/)
  assert.match(componentsCss, /\.ds-confirm/)
  assert.match(componentsCss, /\.head-target-focus/)
})

test('design system color pairs pass WCAG 2.1 AA contrast thresholds', async () => {
  const tokens = extractCssVars(await read('src/styles/tokens.css'))
  const textPairs = [
    ['--ds-ink-primary', '--ds-bg-surface', 4.5],
    ['--ds-ink-primary', '--ds-bg-canvas', 4.5],
    ['--ds-ink-secondary', '--ds-bg-surface', 4.5],
    ['--ds-ink-muted', '--ds-bg-surface', 4.5],
    ['--ds-ink-muted', '--ds-assistive-soft', 4.5],
    ['--ds-disabled-ink', '--ds-disabled-surface', 4.5],
    ['--ds-success', '--ds-success-soft', 4.5],
    ['--ds-warning', '--ds-warning-soft', 4.5],
    ['--ds-danger', '--ds-danger-soft', 4.5],
    ['--ds-info', '--ds-info-soft', 4.5],
  ]

  for (const [fg, bg, minRatio] of textPairs) {
    const ratio = contrastRatio(tokens[fg], tokens[bg])
    assert.ok(ratio >= minRatio, `${fg} on ${bg} contrast ${ratio.toFixed(2)} < ${minRatio}`)
  }

  for (const bgToken of ['--ds-brand-primary', '--ds-brand-hover', '--ds-assistive-accent', '--ds-danger']) {
    const ratio = contrastRatio('#ffffff', tokens[bgToken])
    assert.ok(ratio >= 4.5, `#ffffff on ${bgToken} contrast ${ratio.toFixed(2)} < 4.5`)
  }

  const borderRatio = contrastRatio(tokens['--ds-border-default'], tokens['--ds-bg-surface'])
  assert.ok(borderRatio >= 3.0, `--ds-border-default UI contrast ${borderRatio.toFixed(2)} < 3.0`)
})

test('production files are decoupled from App.css and root uses LazyMotion + MotionConfig reducedMotion="user"', async () => {
  const productionRoots = ['src/auth', 'src/education', 'src/assistive']
  for (const dir of productionRoots) {
    const entries = await readdir(resolve(root, dir))
    for (const file of entries) {
      if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue
      const content = await read(`${dir}/${file}`)
      assert.equal(/import\s+['"](?:\.\.?\/)+App\.css['"]/.test(content), false, `${dir}/${file} must not import App.css`)
    }
  }

  const [mainTsx, motionProvider, presets] = await Promise.all([
    read('src/main.tsx'),
    read('src/components/ui/MotionProvider.tsx'),
    read('src/components/ui/motionPresets.ts'),
  ])

  assert.match(mainTsx, /MotionProvider/)
  assert.match(motionProvider, /LazyMotion\s+features=\{domAnimation\}\s+strict/)
  assert.match(motionProvider, /MotionConfig\s+reducedMotion="user"/)
  assert.match(presets, /dsFadeSlideProps/)
})

test('reusable Ds* UI components render accessible RTL semantics and lucide-react icons cleanly', async () => {
  const { DsButton } = await importUiComponent('src/components/ui/DsButton.tsx')
  const { DsField } = await importUiComponent('src/components/ui/DsField.tsx')
  const { DsAlert } = await importUiComponent('src/components/ui/DsAlert.tsx')
  const { DsSkeleton } = await importUiComponent('src/components/ui/DsSkeleton.tsx')
  const { MotionProvider } = await importUiComponent('src/components/ui/MotionProvider.tsx')
  const { dsFadeSlideProps } = await importUiComponent('src/components/ui/motionPresets.ts')
  const presetsModuleUrl = basename(tempFiles.at(-1))
  const { DsCard } = await importUiComponent('src/components/ui/DsCard.tsx', {
    './motionPresets': `./${presetsModuleUrl}`,
  })
  const buttonModuleUrl = basename(tempFiles[0])
  const { DsConfirmPanel } = await importUiComponent('src/components/ui/DsConfirmPanel.tsx', {
    './DsButton': `./${buttonModuleUrl}`,
  })

  const buttonHtml = renderToStaticMarkup(createElement(DsButton, { variant: 'primary', busy: true }, 'حفظ'))
  assert.match(buttonHtml, /ds-button--primary ds-button--lg/)
  assert.match(buttonHtml, /aria-busy="true"/)
  assert.match(buttonHtml, /disabled=""/)
  assert.match(buttonHtml, /aria-hidden="true".*<svg/)

  const fieldHtml = renderToStaticMarkup(createElement(DsField, {
    id: 'course-title',
    label: 'عنوان المقرر',
    hint: 'أدخل عنوانًا واضحًا.',
    error: 'الحقل مطلوب.',
  }))
  assert.match(fieldHtml, /for="course-title"/)
  assert.match(fieldHtml, /aria-invalid="true"/)
  assert.match(fieldHtml, /aria-describedby="course-title-hint course-title-error"/)
  assert.match(fieldHtml, /role="alert"/)

  const alertHtml = renderToStaticMarkup(createElement(DsAlert, { variant: 'error', title: 'تنبيه' }, 'تعذر الحفظ.'))
  assert.match(alertHtml, /role="alert"/)
  assert.match(alertHtml, /aria-live="assertive"/)
  assert.match(alertHtml, /ds-alert--error/)

  const skeletonHtml = renderToStaticMarkup(createElement(DsSkeleton, { lines: 2, label: 'جارٍ التحميل…' }))
  assert.match(skeletonHtml, /aria-busy="true"/)
  assert.match(skeletonHtml, /role="status"/)
  assert.match(skeletonHtml, /visually-hidden/)

  const cardHtml = renderToStaticMarkup(createElement(
    MotionProvider,
    null,
    createElement(DsCard, { as: 'section', variant: 'elevated', animate: true }, 'محتوى البطاقة'),
  ))
  assert.match(cardHtml, /<section class="ds-card ds-card--elevated ds-card--pad-md"/)
  assert.ok(dsFadeSlideProps.initial)

  const confirmHtml = renderToStaticMarkup(createElement(DsConfirmPanel, {
    title: 'تأكيد الإجراء',
    description: 'هل تريد المتابعة؟',
    confirmLabel: 'تأكيد',
    onConfirm: () => {},
    onCancel: () => {},
  }))
  assert.match(confirmHtml, /role="alert"/)
  assert.match(confirmHtml, /aria-labelledby=/)
  assert.match(confirmHtml, /تأكيد/)
  assert.match(confirmHtml, /إلغاء/)
})
