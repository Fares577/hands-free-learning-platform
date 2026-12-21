import { expect, test, type Page, type TestInfo } from '@playwright/test'

type BrowserDiagnostics = {
  pageErrors: string[]
  consoleErrors: string[]
  failedRequests: { url: string; error: string }[]
  badLocalResponses: { url: string; status: number }[]
  scriptRequests: string[]
  scriptBodies: string[]
  navigations: string[]
}

const diagnosticsByPage = new WeakMap<Page, BrowserDiagnostics>()

test.beforeEach(async ({ page }) => {
  // The app imports its Arabic font from Google Fonts. Keep browser tests local and
  // deterministic when that external font service is unreachable; font metrics are
  // not part of these route and interaction assertions.
  await page.route(/https?:\/\/fonts\.(?:googleapis|gstatic)\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  )
})

function watchBrowser(page: Page): BrowserDiagnostics {
  const diagnostics: BrowserDiagnostics = {
    pageErrors: [], consoleErrors: [], failedRequests: [], badLocalResponses: [], scriptRequests: [], scriptBodies: [], navigations: [],
  }
  diagnosticsByPage.set(page, diagnostics)

  page.on('pageerror', (error) => diagnostics.pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') diagnostics.consoleErrors.push(message.text())
  })
  page.on('request', (request) => {
    if (request.resourceType() === 'script') diagnostics.scriptRequests.push(request.url())
  })
  page.on('requestfailed', (request) => diagnostics.failedRequests.push({
    url: request.url(),
    error: request.failure()?.errorText ?? 'unknown request failure',
  }))
  page.on('response', async (response) => {
    if (response.request().resourceType() !== 'script' || !response.ok()) return
    try { diagnostics.scriptBodies.push(await response.text()) } catch { /* Vite may close a response while the page navigates. */ }
  })
  page.on('response', (response) => {
    const url = response.url()
    const local = ['127.0.0.1', 'localhost'].includes(new URL(url).hostname)
    if (local && response.status() >= 400) diagnostics.badLocalResponses.push({ url, status: response.status() })
  })
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) diagnostics.navigations.push(frame.url())
  })
  return diagnostics
}

function isLocalUrl(url: string): boolean {
  const parsed = new URL(url)
  return ['127.0.0.1', 'localhost'].includes(parsed.hostname)
}

async function attachDiagnostics(page: Page, testInfo: TestInfo) {
  const diagnostics = diagnosticsByPage.get(page)
  if (!diagnostics) return

  await testInfo.attach('browser-console-and-network.json', {
    body: JSON.stringify(diagnostics, null, 2),
    contentType: 'application/json',
  })
  expect(diagnostics.pageErrors, 'unexpected uncaught page errors').toEqual([])
  const fontRequestWasBlocked = diagnostics.failedRequests.some(({ url }) => /fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(url))
  const unexpectedConsoleErrors = diagnostics.consoleErrors.filter((message) =>
    !/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(message)
      && !(fontRequestWasBlocked && /Failed to load resource: net::ERR_NETWORK_ACCESS_DENIED/i.test(message)),
  )
  expect(unexpectedConsoleErrors, 'unexpected browser console errors').toEqual([])
  expect(diagnostics.failedRequests.filter((request) => isLocalUrl(request.url)), 'failed local app/Supabase requests').toEqual([])
  expect(diagnostics.badLocalResponses, 'local app/Supabase HTTP errors').toEqual([])
}

test.afterEach(async ({ page }, testInfo) => attachDiagnostics(page, testInfo))

test('the normal route opens authentication without requesting demo code or answer keys', async ({ page }) => {
  const diagnostics = watchBrowser(page)
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible()
  await expect(page.getByRole('link', { name: /استعراض الواجهة التجريبية/ })).toHaveAttribute('href', '/demo.html')
  await expect(page.getByRole('button', { name: 'إعداد التحكم الصوتي' })).toHaveCount(0)
  await expect(page).toHaveURL(/\/$/)

  await expect.poll(() => diagnostics.scriptBodies.length).toBeGreaterThan(0)
  expect(diagnostics.scriptRequests.some((url) => /\/src\/(demo\.tsx|App\.tsx|data\/demoData\.ts)/.test(url))).toBe(false)
  expect(diagnostics.scriptBodies.join('\n')).not.toMatch(/prog-q1|math-q1|computer-q1|correctAnswer/)
})

test('the dedicated demo route stays on demo.html while navigating and opening an assessment', async ({ page }) => {
  const diagnostics = watchBrowser(page)
  await page.goto('/demo.html')

  await expect(page.getByRole('status')).toContainText('وضع العرض التجريبي دون حساب')
  await expect(page.getByRole('heading', { name: /صباح الخير يا مريم/ })).toBeVisible()
  await expect(page).toHaveURL(/\/demo\.html$/)

  await page.getByRole('button', { name: /مقرراتي/ }).click()
  await expect(page.getByRole('heading', { name: 'مقرراتي الدراسية' })).toBeVisible()
  await page.getByRole('button', { name: 'تفاصيل المقرر' }).first().click()
  await expect(page.locator('[data-page="courses"] h1')).toBeVisible()
  await expect(page).toHaveURL(/\/demo\.html$/)
  await page.getByRole('button', { name: 'العودة إلى المقررات' }).click()
  await expect(page.getByRole('heading', { name: 'مقرراتي الدراسية' })).toBeVisible()

  await page.getByRole('button', { name: 'عرض الاختبارات' }).click()
  await expect(page.getByRole('heading', { name: 'الاختبارات التجريبية' })).toBeVisible()
  await page.getByRole('button', { name: 'ابدأ الاختبار' }).first().click()
  await expect(page.locator('[data-page="exams"] h1')).toBeVisible()
  await expect(page).toHaveURL(/\/demo\.html$/)
  expect(diagnostics.navigations.some((url) => /\?mode=demo(?:&|$)/.test(url))).toBe(false)
})

test('demo navigation is keyboard operable and visible controls have accessible names', async ({ page }) => {
  watchBrowser(page)
  await page.goto('/demo.html')
  await expect(page.getByRole('heading', { name: /صباح الخير يا مريم/ })).toBeVisible()

  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'العودة إلى الحسابات' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'مساحة تعلّم، الصفحة الرئيسية' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'الرئيسية' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /مقرراتي/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'مقرراتي الدراسية' })).toBeVisible()

  const unnamedControls = await page.locator('button, a[href], input:not([type="hidden"]), select, textarea').evaluateAll((elements) => {
    const visible = (element: Element) => {
      const style = getComputedStyle(element)
      return style.display !== 'none' && style.visibility !== 'hidden' && (element as HTMLElement).getClientRects().length > 0
    }
    return elements.filter((element) => {
      if (!visible(element)) return false
      const control = element as HTMLElement & { labels?: NodeListOf<HTMLLabelElement> }
      const labelledBy = control.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => document.getElementById(id)?.textContent?.trim()).join(' ')
      const labelText = [...(control.labels ?? [])].map((label) => label.textContent?.trim()).filter(Boolean).join(' ')
      const name = control.getAttribute('aria-label') || labelledBy || labelText || control.getAttribute('title') || control.innerText?.trim()
      return !name
    }).map((element) => ({ tag: element.tagName.toLowerCase(), type: element.getAttribute('type'), html: element.outerHTML.slice(0, 180) }))
  })
  expect(unnamedControls, 'visible interactive controls should expose an accessible name').toEqual([])
})

test('assistive controls disclose voice privacy and announce head tracking state without dwell chatter', async ({ page }) => {
  watchBrowser(page)
  await page.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.goto('/demo.html')

  await page.getByRole('button', { name: 'اختبار تتبّع الرأس' }).click()
  await expect(page.locator('.head-sr-only[aria-live="polite"]')).toHaveCount(1)
  await expect(page.locator('.head-focus-readout')).not.toHaveAttribute('aria-live', /.+/)
  await expect(page.locator('.head-dwell-track')).toHaveAttribute('role', 'progressbar')
  await page.getByRole('button', { name: 'إغلاق الاختبار' }).click()

  await page.getByRole('button', { name: 'اختبار التحكم الصوتي' }).click()
  const privacy = page.locator('#voice-privacy')
  const enableButton = page.getByRole('button', { name: 'تفعيل التحكم الصوتي' })
  await expect(privacy).toBeVisible()
  await expect(privacy).toContainText('خدمة خارجية')
  await expect(privacy).toContainText('لا يحفظ التطبيق تسجيلًا صوتيًا في قاعدة بياناته')
  await expect(enableButton).toHaveAttribute('aria-describedby', 'voice-privacy')
  await page.getByRole('button', { name: 'إغلاق اختبار التحكم الصوتي' }).click()

  await page.getByRole('button', { name: 'الرئيسية' }).click()
  await expect(page.getByText('غير متاحة حاليًا')).toBeVisible()
  await expect(page.getByRole('switch', { name: 'التغذية الراجعة الصوتية، غير متاحة حاليًا' })).toBeDisabled()
})

test('head tracking asks for camera permission only after explicit start and reports denial', async ({ page }) => {
  await page.addInitScript(() => {
    const counters = window as Window & { __cameraRequests?: number }
    counters.__cameraRequests = 0
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => { counters.__cameraRequests = (counters.__cameraRequests ?? 0) + 1; throw new DOMException('Camera permission denied', 'NotAllowedError') } },
    })
  })
  watchBrowser(page)
  await page.goto('/demo.html')
  await page.getByRole('button', { name: 'اختبار تتبّع الرأس' }).click()
  expect(await page.evaluate(() => (window as Window & { __cameraRequests?: number }).__cameraRequests)).toBe(0)

  await page.getByRole('button', { name: 'بدء الكاميرا' }).click()
  await expect(page.locator('.head-error')).toContainText('لم يُسمح باستخدام الكاميرا')
  await expect(page.getByText('تم رفض إذن الكاميرا').first()).toBeVisible()
  expect(await page.evaluate(() => (window as Window & { __cameraRequests?: number }).__cameraRequests)).toBe(1)
})

test('speech recognition starts only after the user presses enable and stops when its panel closes', async ({ page }) => {
  await page.addInitScript(() => {
    const windowWithSpeechCounters = window as Window & { __speechStarts?: number; __speechStops?: number; __speechAborts?: number }
    windowWithSpeechCounters.__speechStarts = 0
    windowWithSpeechCounters.__speechStops = 0
    windowWithSpeechCounters.__speechAborts = 0
    class MockSpeechRecognition {
      onstart: (() => void) | null = null
      onend: (() => void) | null = null
      onresult: ((event: unknown) => void) | null = null
      onerror: ((event: unknown) => void) | null = null
      start() { windowWithSpeechCounters.__speechStarts = (windowWithSpeechCounters.__speechStarts ?? 0) + 1; this.onstart?.() }
      stop() { windowWithSpeechCounters.__speechStops = (windowWithSpeechCounters.__speechStops ?? 0) + 1 }
      abort() { windowWithSpeechCounters.__speechAborts = (windowWithSpeechCounters.__speechAborts ?? 0) + 1; this.onend?.() }
    }
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: MockSpeechRecognition })
  })
  watchBrowser(page)
  await page.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.goto('/demo.html')
  await page.getByRole('button', { name: 'اختبار التحكم الصوتي' }).click()
  await expect(page.getByRole('button', { name: 'تفعيل التحكم الصوتي' })).toBeEnabled()
  expect(await page.evaluate(() => (window as Window & { __speechStarts?: number }).__speechStarts)).toBe(0)

  await page.getByRole('button', { name: 'تفعيل التحكم الصوتي' }).click()
  await expect.poll(() => page.evaluate(() => (window as Window & { __speechStarts?: number }).__speechStarts)).toBe(1)
  await page.getByRole('button', { name: 'إغلاق اختبار التحكم الصوتي' }).click()
  expect(await page.evaluate(() => (window as Window & { __speechStops?: number }).__speechStops)).toBe(1)
  expect(await page.evaluate(() => (window as Window & { __speechAborts?: number }).__speechAborts)).toBe(0)
})

test('successful voice navigation hides the panel, preserves live recognition, and allows reopening', async ({ page }, testInfo) => {
  testInfo.setTimeout(60_000)
  await page.addInitScript(() => {
    const browser = window as Window & {
      __speechStarts?: number
      __speechStops?: number
      __speechAborts?: number
      __speechActive?: boolean
      __emitSpeech?: (transcript: string) => void
    }
    browser.__speechStarts = 0
    browser.__speechStops = 0
    browser.__speechAborts = 0
    browser.__speechActive = false
    class MockSpeechRecognition {
      static current: MockSpeechRecognition | null = null
      onstart: (() => void) | null = null
      onend: (() => void) | null = null
      onresult: ((event: unknown) => void) | null = null
      onerror: ((event: unknown) => void) | null = null
      constructor() { MockSpeechRecognition.current = this }
      start() {
        browser.__speechStarts = (browser.__speechStarts ?? 0) + 1
        browser.__speechActive = true
        this.onstart?.()
      }
      stop() {
        browser.__speechStops = (browser.__speechStops ?? 0) + 1
        browser.__speechActive = false
        this.onend?.()
      }
      abort() {
        browser.__speechAborts = (browser.__speechAborts ?? 0) + 1
        browser.__speechActive = false
        this.onend?.()
      }
    }
    browser.__emitSpeech = (transcript) => MockSpeechRecognition.current?.onresult?.({
      resultIndex: 0,
      results: [{ 0: { transcript }, isFinal: true }],
    })
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: MockSpeechRecognition })
  })
  watchBrowser(page)
  await page.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.goto('/demo.html')
  await page.getByRole('button', { name: 'اختبار التحكم الصوتي' }).click()
  await page.getByRole('button', { name: 'تفعيل التحكم الصوتي' }).click()
  await expect(page.locator('.voice-status-card')).toHaveClass(/is-listening/)

  await page.evaluate(() => {
    const emit = (window as Window & { __emitSpeech?: (transcript: string) => void }).__emitSpeech
    emit?.('افتح مقرراتي')
    emit?.('افتح مقرراتي')
  })
  await expect(page.getByRole('heading', { name: 'مقرراتي الدراسية' })).toBeVisible()
  await expect(page.locator('.voice-page')).toBeHidden()
  expect(await page.evaluate(() => ({
    starts: (window as Window & { __speechStarts?: number }).__speechStarts,
    stops: (window as Window & { __speechStops?: number }).__speechStops,
    active: (window as Window & { __speechActive?: boolean }).__speechActive,
  }))).toEqual({ starts: 1, stops: 0, active: true })

  await page.getByRole('button', { name: 'اختبار التحكم الصوتي' }).click()
  await expect(page.locator('.voice-page')).toBeVisible()
  await expect(page.locator('.voice-history li')).toHaveCount(1)
  await expect(page.locator('.voice-status-card')).toHaveClass(/is-listening/)

  for (const [phrase, heading] of [
    ['افتح الاختبارات', 'الاختبارات التجريبية'],
    ['افتح تقدمي', 'تقدمي الدراسي'],
    ['ارجع للرئيسية', /صباح الخير يا مريم/],
  ] as const) {
    await page.evaluate((text) => (window as Window & { __emitSpeech?: (transcript: string) => void }).__emitSpeech?.(text), phrase)
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
    await expect(page.locator('.voice-page')).toBeHidden()
    expect(await page.evaluate(() => (window as Window & { __speechActive?: boolean }).__speechActive)).toBe(true)
  }

  await page.getByRole('button', { name: 'اختبار التحكم الصوتي' }).click()
  await expect(page.locator('.voice-page')).toBeVisible()
  await expect(page.locator('.voice-status-card')).toHaveClass(/is-listening/)
  await page.getByRole('button', { name: 'إيقاف طارئ للصوت والكاميرا' }).click()
  await expect(page.getByRole('button', { name: 'تفعيل التحكم الصوتي' })).toBeEnabled()
  expect(await page.evaluate(() => ({
    active: (window as Window & { __speechActive?: boolean }).__speechActive,
    stops: (window as Window & { __speechStops?: number }).__speechStops,
  }))).toEqual({ active: false, stops: 1 })
})

test('speech recognition denial stops the microphone and a later permission grant can recover', async ({ page }) => {
  await page.addInitScript(() => {
    const counters = window as Window & { __speechStarts?: number }
    counters.__speechStarts = 0
    class DeniedSpeechRecognition {
      onstart: (() => void) | null = null
      onend: (() => void) | null = null
      onresult: ((event: unknown) => void) | null = null
      onerror: ((event: { error: string }) => void) | null = null
      start() {
        counters.__speechStarts = (counters.__speechStarts ?? 0) + 1
        if (counters.__speechStarts === 1) queueMicrotask(() => this.onerror?.({ error: 'not-allowed' }))
        else this.onstart?.()
      }
      stop() {}
      abort() { this.onend?.() }
    }
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: DeniedSpeechRecognition })
  })
  watchBrowser(page)
  await page.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.goto('/demo.html')
  await page.getByRole('button', { name: 'اختبار التحكم الصوتي' }).click()
  await page.getByRole('button', { name: 'تفعيل التحكم الصوتي' }).click()

  await expect(page.locator('.voice-error')).toContainText('لم يُسمح باستخدام الميكروفون')
  await expect(page.getByRole('button', { name: 'تفعيل التحكم الصوتي' })).toBeEnabled()
  await expect(page.getByText('الميكروفون يحتاج إلى إذن.')).toBeVisible()

  await page.getByRole('button', { name: 'تفعيل التحكم الصوتي' }).click()
  await expect(page.locator('.voice-status-card')).toHaveClass(/is-listening/)
  await expect(page.locator('.voice-error')).toHaveCount(0)
  expect(await page.evaluate(() => (window as Window & { __speechStarts?: number }).__speechStarts)).toBe(2)
})

test('emergency stop immediately disables an active voice session', async ({ page }) => {
  await page.addInitScript(() => {
    const counters = window as Window & { __speechStarts?: number; __speechStops?: number }
    counters.__speechStarts = 0
    counters.__speechStops = 0
    class MockSpeechRecognition {
      onstart: (() => void) | null = null
      onend: (() => void) | null = null
      onresult: ((event: unknown) => void) | null = null
      onerror: ((event: unknown) => void) | null = null
      start() { counters.__speechStarts = (counters.__speechStarts ?? 0) + 1; this.onstart?.() }
      stop() { counters.__speechStops = (counters.__speechStops ?? 0) + 1; this.onend?.() }
      abort() { this.onend?.() }
    }
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: MockSpeechRecognition })
  })
  watchBrowser(page)
  await page.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.goto('/demo.html')
  await page.getByRole('button', { name: 'اختبار التحكم الصوتي' }).click()
  await page.getByRole('button', { name: 'تفعيل التحكم الصوتي' }).click()
  expect(await page.evaluate(() => (window as Window & { __speechStarts?: number }).__speechStarts)).toBe(1)

  await page.getByRole('button', { name: 'إيقاف طارئ للصوت والكاميرا' }).click()
  await expect(page.getByRole('button', { name: 'تفعيل التحكم الصوتي' })).toBeEnabled()
  await expect(page.getByText('تم إرسال أمر الإيقاف إلى الميكروفون والكاميرا.')).toBeVisible()
  expect(await page.evaluate(() => (window as Window & { __speechStops?: number }).__speechStops)).toBe(1)
})

test('closed mobile navigation is skipped by keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/demo.html')

  const returnLink = page.getByRole('link', { name: 'العودة إلى الحسابات' })
  const menuButton = page.getByRole('button', { name: 'فتح القائمة' })
  const sidebar = page.locator('#demo-sidebar')
  await expect(sidebar).toHaveAttribute('aria-hidden', 'true')
  expect(await sidebar.evaluate((element) => (element as HTMLElement).inert)).toBe(true)
  await returnLink.focus()
  await page.keyboard.press('Tab')

  await expect(menuButton).toBeFocused()

  await page.keyboard.press('Enter')
  const closeButton = page.getByRole('button', { name: 'إغلاق القائمة' })
  await expect(closeButton).toHaveAttribute('aria-expanded', 'true')
  expect(await sidebar.evaluate((element) => (element as HTMLElement).inert)).toBe(false)
  await expect(sidebar.getByRole('link', { name: 'مساحة تعلّم، الصفحة الرئيسية' })).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
  await expect(menuButton).toBeFocused()

  await menuButton.click()
  await sidebar.getByRole('button', { name: /مقرراتي/ }).click()
  await expect(page.getByRole('heading', { name: 'مقرراتي الدراسية' })).toBeVisible()
  await expect(menuButton).toBeFocused()
  expect(await sidebar.evaluate((element) => (element as HTMLElement).inert)).toBe(true)

  await page.setViewportSize({ width: 1024, height: 900 })
  await expect(sidebar).toBeVisible()
  expect(await sidebar.evaluate((element) => (element as HTMLElement).inert)).toBe(false)

  await page.evaluate(() => { document.documentElement.dir = 'ltr' })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => sidebar.evaluate((element) => element.getBoundingClientRect().right)).toBeLessThanOrEqual(0)
  await menuButton.click()
  await expect.poll(() => sidebar.evaluate((element) => element.getBoundingClientRect().left)).toBeGreaterThanOrEqual(0)
  await page.keyboard.press('Escape')
  await expect(menuButton).toBeFocused()
})

test('mobile navigation remains operable by touch', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.goto('/demo.html')

  await page.locator('.mobile-menu').tap()
  const sidebar = page.locator('#demo-sidebar')
  expect(await sidebar.evaluate((element) => (element as HTMLElement).inert)).toBe(false)
  await sidebar.getByRole('button', { name: /مقرراتي/ }).tap()
  await expect(page.getByRole('heading', { name: 'مقرراتي الدراسية' })).toBeVisible()
  expect(await sidebar.evaluate((element) => (element as HTMLElement).inert)).toBe(true)

  await context.close()
})

test('authentication and demo reflow without horizontal overflow at target widths', async ({ page }) => {
  for (const route of ['/', '/demo.html']) {
    await page.goto(route, { waitUntil: 'domcontentloaded' })
    for (const width of [320, 390, 720, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(page.getByRole('heading').first()).toBeVisible()
      const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(documentWidth, `${route} at ${width}px`).toBeLessThanOrEqual(width)
    }
  }

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/demo.html', { waitUntil: 'commit' })
  await expect(page.getByRole('heading').first()).toBeVisible()
  const sidebarTransitionDuration = await page.locator('#demo-sidebar').evaluate((element) => getComputedStyle(element).transitionDuration)
  expect(Number.parseFloat(sidebarTransitionDuration)).toBeLessThan(0.001)
})
