import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { wellfedOffline } from './offline-plugin.mjs'

const source = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8')
const temporaryDirectories = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) =>
    rm(directory, { recursive: true, force: true })))
})

async function buildFixture(scriptContent = 'console.log("app")') {
  const root = await mkdtemp(path.join(tmpdir(), 'wellfed-offline-test-'))
  temporaryDirectories.push(root)
  await mkdir(path.join(root, 'dist', 'assets'), { recursive: true })
  await Promise.all([
    writeFile(path.join(root, 'dist', 'index.html'), '<script src="assets/app.js"></script>'),
    writeFile(path.join(root, 'dist', 'assets', 'app.js'), scriptContent),
    writeFile(path.join(root, 'dist', 'assets', 'app.css'), 'body { color: black }'),
    writeFile(path.join(root, 'dist', 'assets', 'app.js.map'), '{}'),
    writeFile(path.join(root, 'dist', 'manifest.webmanifest'), '{}'),
    writeFile(path.join(root, 'dist', 'sw.js'), source),
  ])
  const plugin = wellfedOffline()
  plugin.configResolved({ root, build: { outDir: 'dist' } })
  await plugin.closeBundle()
  const worker = await readFile(path.join(root, 'dist', 'sw.js'), 'utf8')
  return JSON.parse(worker.match(/const PRECACHE = ([^\r\n]+)/)[1])
}

function workerFixture() {
  const events = new Map()
  const cacheEntries = new Map()
  const deleted = []
  const addAll = vi.fn(async (urls) => {
    for (const request of urls) cacheEntries.set(request.url, new Response(`cached:${request.url}`))
  })
  const cache = {
    addAll,
    put: vi.fn(async (request, response) => cacheEntries.set(request.url ?? request, response)),
    match: vi.fn(async (request) => cacheEntries.get(request.url ?? request)),
  }
  const keys = ['other-app', 'wellfed:/elsewhere/:old', 'wellfed:/wellfed/:old', 'wellfed:/wellfed/:test']
  const fetch = vi.fn(() => Promise.reject(new Error('offline')))
  vm.runInNewContext(source.replace('/* wellfed-precache */ null', JSON.stringify({
    version: 'test', assets: ['./', 'assets/app.js', 'assets/app.css'],
  })), {
    URL,
    Request,
    Response,
    fetch,
    self: {
      registration: { scope: 'https://example.test/wellfed/' },
      location: { origin: 'https://example.test' },
      clients: { claim: vi.fn(async () => undefined) },
      addEventListener: (type, handler) => events.set(type, handler),
    },
    caches: {
      open: async () => cache,
      keys: async () => keys,
      delete: async (key) => deleted.push(key),
    },
  })
  const dispatch = async (type, request) => {
    const pending = []
    let response
    events.get(type)({
      request,
      waitUntil: (promise) => pending.push(promise),
      respondWith: (promise) => { response = promise },
    })
    const result = await response
    await Promise.all(pending)
    return result
  }
  return { dispatch, cacheEntries, deleted, addAll, fetch }
}

describe('complete build precache', () => {
  it('includes first-load JS, CSS, HTML and public assets, with a content version', async () => {
    const first = await buildFixture()
    expect(first.assets).toEqual(['./', 'assets/app.css', 'assets/app.js', 'index.html', 'manifest.webmanifest'])
    expect(first.version).toHaveLength(20)
    const changed = await buildFixture('console.log("new build")')
    expect(changed.version).not.toBe(first.version)
  })
})

describe('offline worker lifecycle', () => {
  it('installs the complete app and reopens HTML, JS and CSS without a network', async () => {
    const worker = workerFixture()
    await worker.dispatch('install')
    expect(worker.addAll.mock.calls[0][0].map((request) => request.url)).toEqual([
      'https://example.test/wellfed/',
      'https://example.test/wellfed/assets/app.js',
      'https://example.test/wellfed/assets/app.css',
    ])
    expect(worker.addAll.mock.calls[0][0].every((request) => request.cache === 'reload')).toBe(true)
    for (const [relative, mode] of [['', 'navigate'], ['assets/app.js', 'cors'], ['assets/app.css', 'cors']]) {
      const response = await worker.dispatch('fetch', {
        method: 'GET', url: `https://example.test/wellfed/${relative}`, mode,
      })
      expect(await response.text()).toContain('cached:')
    }
  })

  it('cleans only older generations belonging to this WellFed scope', async () => {
    const worker = workerFixture()
    await worker.dispatch('activate')
    expect(worker.deleted).toEqual(['wellfed:/wellfed/:old'])
  })

  it('leaves private API and unrelated app requests outside the cache', async () => {
    const worker = workerFixture()
    for (const url of ['https://example.test/wellfed/api/pool', 'https://example.test/other/app.js']) {
      expect(await worker.dispatch('fetch', { method: 'GET', mode: 'cors', url })).toBeUndefined()
    }
    expect(worker.fetch).not.toHaveBeenCalled()
  })
})
