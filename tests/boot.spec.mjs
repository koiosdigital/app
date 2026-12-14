import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { readFileSync, statSync } from 'node:fs'
import { resolve, extname } from 'node:path'

const root = resolve('native-dist')
const types = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.webp': 'image/webp',
}
const server = createServer((req, res) => {
  let file = resolve(root, '.' + req.url.split('?')[0])
  if (!file.startsWith(root + '/') || !statSync(file, { throwIfNoEntry: false })?.isFile())
    file = root + '/index.html'
  res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
  res.end(readFileSync(file))
})
let origin
test.beforeAll(async () => {
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  origin = 'http://127.0.0.1:' + server.address().port
})
test.afterAll(() => server.close())
test.use({
  viewport: { width: 390, height: 844 },
  serviceWorkers: 'block',
  launchOptions: { executablePath: process.env.TEST_CHROMIUM },
})

for (const mode of ['light', 'dark']) {
  test('usable route and one JSON retry in ' + mode + ' mode', async ({ page }) => {
    const token = (sub) =>
      'e30.' +
      Buffer.from(JSON.stringify({ sub: 'test', jti: sub, exp: Date.now() / 1000 + 600 })).toString(
        'base64url',
      ) +
      '.test'
    await page.emulateMedia({ colorScheme: mode })
    await page.addInitScript((value) => {
      localStorage.setItem('CapacitorStorage.access_token', value)
      localStorage.setItem('CapacitorStorage.refresh_token', 'mock')
    }, token('old'))
    const device = {
      id: 'local',
      type: 'MATRX',
      online: true,
      accessLevel: 'OWNER',
      settings: { displayName: 'Test panel', typeSettings: { screenEnabled: true } },
      installationCount: 0,
    }
    const patches = []
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/*', (route) => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.origin === origin) return route.continue()
      const send = (json, status = 200) =>
        route.fulfill({
          json,
          status,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
            'access-control-allow-headers': 'authorization, content-type',
          },
        })
      if (req.method() === 'OPTIONS') return send({})
      if (url.pathname === '/v1/devices') return send([device])
      if (url.pathname === '/v1/transfers/pending') return send([])
      if (url.pathname.endsWith('openid-configuration'))
        return send({ token_endpoint: 'https://mock.invalid/token' })
      if (url.pathname === '/token')
        return send({ access_token: token('new'), token_type: 'Bearer', expires_in: 600 })
      if (req.method() === 'PATCH') {
        patches.push(req.postData())
        return patches.length === 1 ? send({}, 401) : send(device)
      }
      return route.abort()
    })
    await page.goto(origin + '/unknown')
    await expect(
      page.getByRole('heading', { name: 'This link is no longer available' }),
    ).toBeVisible()
    await page.getByRole('link', { name: 'Devices', exact: true }).click()
    await expect(page.locator('[data-route-screen]')).toBeVisible()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await page.getByRole('button', { name: 'On', exact: true }).click()
    await expect.poll(() => patches.length).toBe(2)
    await expect(page.getByRole('button', { name: 'Off', exact: true })).toBeVisible()
    expect(patches[0]).toBeTruthy()
    expect(patches[1]).toEqual(patches[0])
    expect(
      await page.evaluate(() => localStorage.getItem('CapacitorStorage.refresh_token')),
    ).toBeNull()
    expect(
      await page.evaluate(() =>
        performance.getEntriesByType('resource').some((r) => r.name.includes('icons-solid')),
      ),
    ).toBe(false)
    expect(errors).toEqual([])
  })
}

test('store fetches protected images only as they approach the viewport', async ({ page }) => {
  const thumbs = new Set()
  await page.addInitScript(() => {
    const claims = btoa(JSON.stringify({ sub: 'test', exp: Date.now() / 1000 + 600 }))
    sessionStorage.setItem('access_token', 'e30.' + claims + '.test')
  })
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.continue()
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    }
    const send = (json) => route.fulfill({ headers, json })
    if (route.request().method() === 'OPTIONS') return send({})
    if (url.pathname === '/v1/store/patterns') {
      return send({
        data: Array.from({ length: 24 }, (_, i) => ({ uuid: 'item-' + i, name: 'Pattern ' + i })),
        pagination: { total: 24, page: 1, per_page: 24, total_pages: 1 },
      })
    }
    if (url.pathname.endsWith('/thumb.png')) {
      thumbs.add(url.pathname)
      return route.fulfill({
        headers,
        contentType: 'image/png',
        body: readFileSync(root + '/favicon.png'),
      })
    }
    if (url.pathname.endsWith('/live'))
      return send({ online: true, player: { state: 'STOPPED' }, downloads: [], commandResults: [] })
    if (url.pathname.startsWith('/v1/devices/local/tranquil/')) {
      return send({
        delivered: true,
        requestId: 'test',
        patterns: [],
        playlists: [],
        at: Date.now(),
      })
    }
    return route.abort()
  })
  await page.goto(origin + '/tranquil/cloud/local/store')
  const last = page.getByText('Pattern 23', { exact: true })
  await expect(last).toBeAttached()
  await expect.poll(() => thumbs.size).toBeGreaterThan(0)
  expect(thumbs.size).toBeLessThan(24)
  expect(thumbs.has('/v1/store/patterns/item-23/thumb.png')).toBe(false)
  await last.scrollIntoViewIfNeeded()
  await expect.poll(() => thumbs.has('/v1/store/patterns/item-23/thumb.png')).toBe(true)
})

test('a late Matrx search cannot replace the latest results', async ({ page }) => {
  await page.addInitScript(() => {
    const claims = btoa(JSON.stringify({ sub: 'test', exp: Date.now() / 1000 + 600 }))
    sessionStorage.setItem('access_token', 'e30.' + claims + '.test')
  })
  let unblock, started
  const pause = new Promise((resolve) => {
    unblock = resolve
  })
  const first = new Promise((resolve) => {
    started = resolve
  })
  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === origin) return route.continue()
    const send = (json) =>
      route.fulfill({
        json,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'authorization, content-type',
        },
      })
    if (req.method() === 'OPTIONS') return send({})
    if (url.pathname === '/v1/devices/local')
      return send({ id: 'local', type: 'MATRX', settings: {} })
    if (url.pathname === '/v1/apps') {
      const q = url.searchParams.get('search')
      if (q === 'first') {
        started()
        await pause
      }
      return send({
        data: q ? [{ id: q, name: 'Result ' + q, author: 'test' }] : [],
        meta: { page: 1, totalPages: 1, total: 1, limit: 20 },
      })
    }
    return route.abort()
  })
  await page.goto(origin + '/matrx/local/apps')
  await page.getByRole('button', { name: 'Search apps' }).click()
  const box = page.getByPlaceholder('Search apps...')
  await box.fill('first')
  await first
  await box.fill('second')
  await expect(page.getByText('Result second')).toBeVisible()
  unblock()
  await page.waitForLoadState('networkidle')
  await expect(page.getByText('Result second')).toBeVisible()
  await expect(page.getByText('Result first')).toHaveCount(0)
})
