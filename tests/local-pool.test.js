import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { LocalPoolStore, isAllowedPoolRequest, migrateLegacyPool, resolveWellFedDataDirectory, validatePoolSnapshot, wellfedLocalPool } from '../server/local-pool.mjs'

const stores = []
const createStore = () => {
  const store = new LocalPoolStore(':memory:')
  stores.push(store)
  return store
}
const snapshot = (waterMl = 250) => ({
  days: { '2026-06-15': { date: '2026-06-15', waterMl, events: [{ id: 'event-1', name: 'A saved entry' }] } },
  settings: {},
})
afterEach(() => stores.splice(0).forEach((store) => store.close()))

const temporaryDirectory = () => mkdtempSync(join(tmpdir(), 'wellfed-pool-test-'))
const removeTemporaryDirectory = (directory) => {
  const absolute = resolve(directory)
  if (!absolute.startsWith(resolve(tmpdir(), 'wellfed-pool-test-'))) throw new Error('Unexpected test cleanup path.')
  rmSync(absolute, { recursive: true, force: true })
}

describe('private local pool', () => {
  it('uses revision checks and makes retries idempotent', () => {
    const store = createStore()
    const request = { snapshot: snapshot(), expectedRevision: 0, requestId: 'retry-request-1' }
    expect(store.write(request).revision).toBe(1)
    expect(store.write(request)).toMatchObject({ revision: 1, duplicate: true })
    expect(store.read().revision).toBe(1)
    expect(() => store.write({ ...request, snapshot: snapshot(500), requestId: 'another-request' })).toThrow('newer records')
    expect(store.backup().days['2026-06-15'].waterMl).toBe(250)
  })

  it('retains prior snapshots and does not rewrite unchanged saves', () => {
    const store = createStore()
    store.write({ snapshot: snapshot(), expectedRevision: 0, requestId: 'first-request' })
    expect(store.write({ snapshot: snapshot(), expectedRevision: 1, requestId: 'same-content-request' })).toMatchObject({ revision: 1, unchanged: true })
    store.write({ snapshot: snapshot(500), expectedRevision: 1, requestId: 'changed-request' })
    const first = store.database.prepare('SELECT payload FROM history WHERE revision = 1').get()
    expect(JSON.parse(first.payload).days['2026-06-15'].waterMl).toBe(250)
    expect(store.read().snapshot.days['2026-06-15'].waterMl).toBe(500)
  })

  it('rejects duplicate IDs and impossible day keys before committing', () => {
    const invalid = snapshot()
    invalid.days['2026-06-15'].events.push({ id: 'event-1' })
    expect(() => validatePoolSnapshot(invalid)).toThrow('Duplicate record IDs')
    expect(() => validatePoolSnapshot({ days: { '2026-02-31': {} }, settings: {} })).toThrow('invalid date')
    const hydration = snapshot()
    hydration.days['2026-06-15'].hydrationEvents = [{ id: 'event-1', amountMl: 250 }]
    expect(() => validatePoolSnapshot(hydration)).toThrow('Duplicate record IDs')
  })

  it('permits only explicit same-origin loopback app requests', () => {
    const request = {
      headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'x-wellfed-client': 'local-app-v1', 'sec-fetch-site': 'same-origin' },
      socket: { remoteAddress: '127.0.0.1' },
    }
    expect(isAllowedPoolRequest(request)).toBe(true)
    expect(isAllowedPoolRequest({ ...request, headers: { ...request.headers, origin: 'https://example.com' } })).toBe(false)
    expect(isAllowedPoolRequest({ ...request, headers: { ...request.headers, host: 'rebound.example:5173' } })).toBe(false)
    expect(isAllowedPoolRequest({ ...request, headers: { host: '127.0.0.1:5173' } })).toBe(false)
    expect(isAllowedPoolRequest({ ...request, socket: { remoteAddress: '192.168.1.12' } })).toBe(false)
  })

  it('uses app-data storage outside the checkout with an explicit directory override', () => {
    const homeDirectory = resolve(tmpdir(), 'wellfed-home')
    const localAppData = join(homeDirectory, 'AppData', 'Local')
    expect(resolveWellFedDataDirectory({ environment: { LOCALAPPDATA: localAppData }, homeDirectory, platform: 'win32' })).toBe(join(localAppData, 'WellFed'))
    expect(resolveWellFedDataDirectory({ environment: {}, homeDirectory, platform: 'win32' })).toBe(join(localAppData, 'WellFed'))
    expect(resolveWellFedDataDirectory({ environment: {}, homeDirectory, platform: 'darwin' })).toBe(join(homeDirectory, 'Library', 'Application Support', 'WellFed'))
    expect(resolveWellFedDataDirectory({ environment: {}, homeDirectory, platform: 'linux' })).toBe(join(homeDirectory, '.local', 'share', 'WellFed'))
    expect(resolveWellFedDataDirectory({ environment: { WELLFED_DATA_DIR: homeDirectory } })).toBe(homeDirectory)
  })

  it('migrates a live WAL database using a verified backup without removing the source', async () => {
    const directory = temporaryDirectory()
    const legacyFilename = join(directory, 'legacy', 'wellfed.sqlite')
    const filename = join(directory, 'app-data', 'wellfed.sqlite')
    const legacy = new LocalPoolStore(legacyFilename)
    let migrated
    try {
      legacy.write({ snapshot: snapshot(750), expectedRevision: 0, requestId: 'migration-record' })
      expect(await migrateLegacyPool({ legacyFilename, filename })).toBe(true)
      migrated = new LocalPoolStore(filename)
      expect(migrated.read().snapshot.days['2026-06-15'].waterMl).toBe(750)
      expect(legacy.read().snapshot.days['2026-06-15'].waterMl).toBe(750)
      expect(existsSync(legacyFilename)).toBe(true)
      expect(await migrateLegacyPool({ legacyFilename, filename })).toBe(false)
    } finally {
      migrated?.close()
      legacy.close()
      removeTemporaryDirectory(directory)
    }
  })

  it('does not overwrite an existing app-data pool or instantiate a database during plugin construction', async () => {
    const directory = temporaryDirectory()
    const legacyFilename = join(directory, 'legacy.sqlite')
    const filename = join(directory, 'app-data.sqlite')
    const legacy = new LocalPoolStore(legacyFilename)
    const existing = new LocalPoolStore(filename)
    try {
      legacy.write({ snapshot: snapshot(250), expectedRevision: 0, requestId: 'legacy-record' })
      existing.write({ snapshot: snapshot(1000), expectedRevision: 0, requestId: 'existing-record' })
      expect(await migrateLegacyPool({ legacyFilename, filename })).toBe(false)
      expect(existing.read().snapshot.days['2026-06-15'].waterMl).toBe(1000)
      const target = join(directory, 'unused-build-directory')
      const plugin = wellfedLocalPool({ dataDirectory: target })
      expect(plugin.apply).toBe('serve')
      expect(existsSync(target)).toBe(false)
      await plugin.configureServer({ config: { root: directory, mode: 'test' } })
      expect(existsSync(target)).toBe(false)
    } finally {
      legacy.close()
      existing.close()
      removeTemporaryDirectory(directory)
    }
  })
})
