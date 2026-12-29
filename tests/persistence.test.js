import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import {
  createWellFedPersistence,
  openJournalDatabase,
  readJournalSnapshot,
  writeJournalSnapshot,
} from '../src/utils/persistence'
import { defaultSettings } from '../src/data/nutrients'
import { normalizeBackup, setCachedSnapshot } from '../src/utils/storage'
import { LocalPoolStore } from '../server/local-pool.mjs'

const memoryStorage = () => {
  const data = new Map()
  return {
    fail: false,
    getItem: (key) => data.get(key) ?? null,
    setItem(key, value) {
      if (this.fail)
        throw new Error(
          'Storage quota exceeded. Export your journal before closing.',
        )
      data.set(key, value)
    },
    removeItem: (key) => data.delete(key),
  }
}
const snapshot = (waterMl = 0) => ({
  days: { '2026-06-15': { date: '2026-06-15', waterMl, events: [] } },
  settings: structuredClone(defaultSettings),
})
let storage
const services = []
beforeEach(() => {
  storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
  setCachedSnapshot(null)
})
afterEach(() => {
  services.splice(0).forEach((service) => service.close())
  vi.unstubAllGlobals()
  setCachedSnapshot(null)
})

describe('journal persistence', () => {
  it('migrates V1 browser data once and shares StrictMode load work', async () => {
    storage.setItem('wellfed_days_v1', JSON.stringify(snapshot(1000).days))
    storage.setItem('wellfed_settings_v1', JSON.stringify(defaultSettings))
    const indexedDB = new IDBFactory()
    const service = createWellFedPersistence({
      indexedDB,
      storage,
      pool: false,
    })
    services.push(service)
    const first = service.load()
    expect(service.load()).toBe(first)
    expect((await first).days['2026-06-15'].waterMl).toBe(1000)
    expect(service.status()).toMatchObject({ phase: 'saved', local: true })
    await service.save(snapshot(1250))
    // A development refresh must not reapply the original 1000 ml snapshot.
    expect((await service.load()).days['2026-06-15'].waterMl).toBe(1250)
    const reopened = createWellFedPersistence({
      indexedDB,
      storage,
      pool: false,
    })
    services.push(reopened)
    expect((await reopened.load()).days['2026-06-15'].waterMl).toBe(1250)
    // The original migration source remains available for recovery.
    expect(
      JSON.parse(storage.getItem('wellfed_days_v1'))['2026-06-15'].waterMl,
    ).toBe(1000)
  })

  it('prefers the newer V2 fallback when IndexedDB becomes available later', async () => {
    storage.setItem('wellfed_days_v1', JSON.stringify(snapshot(250).days))
    const fallback = createWellFedPersistence({
      indexedDB: null,
      storage,
      pool: false,
    })
    services.push(fallback)
    await fallback.load()
    await fallback.save(snapshot(1000))
    const upgraded = createWellFedPersistence({
      indexedDB: new IDBFactory(),
      storage,
      pool: false,
    })
    services.push(upgraded)
    expect((await upgraded.load()).days['2026-06-15'].waterMl).toBe(1000)
    expect(
      JSON.parse(storage.getItem('wellfed_days_v1'))['2026-06-15'].waterMl,
    ).toBe(250)
  })

  it('rejects a stale transaction instead of overwriting another tab', async () => {
    const indexedDB = new IDBFactory()
    const database = await openJournalDatabase(indexedDB)
    await writeJournalSnapshot(database, snapshot(250), 0)
    await writeJournalSnapshot(database, snapshot(500), 1)
    await expect(
      writeJournalSnapshot(database, snapshot(750), 1),
    ).rejects.toThrow('Another WellFed tab')
    expect(
      (await readJournalSnapshot(database)).days['2026-06-15'].waterMl,
    ).toBe(500)
    database.close()
  })

  it('preserves corrupt legacy bytes and blocks an automatic overwrite', async () => {
    storage.setItem('wellfed_days_v1', '{broken json')
    const service = createWellFedPersistence({
      indexedDB: new IDBFactory(),
      storage,
      pool: false,
    })
    services.push(service)
    expect(await service.load()).toMatchObject({
      readOnly: true,
      source: 'memory',
    })
    expect((await service.save(snapshot(500))).phase).toBe('error')
    expect(storage.getItem('wellfed_days_v1')).toBe('{broken json')
  })

  it('reports a failed save without falsely claiming durable success', async () => {
    const service = createWellFedPersistence({
      initial: snapshot(250),
      indexedDB: null,
      storage,
      pool: false,
    })
    services.push(service)
    await service.load()
    storage.fail = true
    expect(await service.save(snapshot(500))).toMatchObject({
      phase: 'error',
      local: false,
    })
    expect(
      JSON.parse(storage.getItem('wellfed_snapshot_v2')).days['2026-06-15']
        .waterMl,
    ).toBe(250)
  })

  it('recovers from corrupt saved bytes only after preserving a quarantine copy', async () => {
    storage.setItem('wellfed_days_v1', '{broken json')
    const service = createWellFedPersistence({
      indexedDB: new IDBFactory(),
      storage,
      pool: false,
    })
    services.push(service)
    expect((await service.load()).readOnly).toBe(true)
    const recovered = await service.recover(snapshot(750))
    expect(recovered).toMatchObject({
      readOnly: false,
      status: { phase: 'saved', local: true },
    })
    expect(recovered.days['2026-06-15'].waterMl).toBe(750)
    expect(
      (await service.recoveryArchive()).rawBrowserStorage.wellfed_days_v1,
    ).toBe('{broken json')
    expect(storage.getItem('wellfed_days_v1')).toBe('{broken json')
    expect((await service.save(snapshot(1000))).phase).toBe('saved')
  })

  it('does not overwrite a corrupt fallback when quarantine preservation fails', async () => {
    storage.setItem('wellfed_snapshot_v2', '{broken snapshot')
    const service = createWellFedPersistence({
      indexedDB: null,
      storage,
      pool: false,
    })
    services.push(service)
    await service.load()
    storage.fail = true
    await expect(service.recover(snapshot(750))).rejects.toThrow('quota')
    expect(storage.getItem('wellfed_snapshot_v2')).toBe('{broken snapshot')
    expect(service.status().phase).toBe('error')
  })

  it('leaves browser data saved when the local companion is unavailable', async () => {
    const service = createWellFedPersistence({
      initial: snapshot(250),
      indexedDB: new IDBFactory(),
      storage,
      pool: true,
      fetch: vi.fn().mockRejectedValue(new Error('Offline')),
    })
    services.push(service)
    await service.load()
    expect(await service.save(snapshot(500))).toMatchObject({
      phase: 'saved',
      local: true,
      pool: false,
    })
  })

  it('preserves both conflicting copies until the user explicitly chooses one', async () => {
    const store = new LocalPoolStore(':memory:')
    try {
      store.write({
        snapshot: snapshot(750),
        expectedRevision: 0,
        requestId: 'server-starting-copy',
      })
      storage.setItem('wellfed_days_v1', JSON.stringify(snapshot(250).days))
      storage.setItem('wellfed_settings_v1', JSON.stringify(defaultSettings))
      const fetch = async (_url, options) =>
        new Response(
          JSON.stringify(
            options.method === 'PUT'
              ? store.write(JSON.parse(options.body))
              : store.read(),
          ),
        )
      const service = createWellFedPersistence({
        indexedDB: new IDBFactory(),
        storage,
        pool: true,
        fetch,
      })
      services.push(service)
      expect((await service.load()).days['2026-06-15'].waterMl).toBe(250)
      expect(service.status().phase).toBe('conflict')
      expect(store.read().snapshot.days['2026-06-15'].waterMl).toBe(750)
      expect((await service.usePoolVersion()).days['2026-06-15'].waterMl).toBe(
        750,
      )
      expect((await service.recoveryBackup()).days['2026-06-15'].waterMl).toBe(
        250,
      )
      expect(
        (await service.recoveryArchive()).previousRecord.days['2026-06-15']
          .waterMl,
      ).toBe(250)
    } finally {
      store.close()
    }
  })

  it('retries an interrupted pool response with its original idempotency key', async () => {
    const store = new LocalPoolStore(':memory:')
    let interrupted = false
    try {
      const fetch = async (_url, options) => {
        if (options.method !== 'PUT')
          return new Response(JSON.stringify(store.read()))
        const result = store.write(JSON.parse(options.body))
        if (!interrupted) {
          interrupted = true
          throw new Error('The response was interrupted after commit.')
        }
        return new Response(JSON.stringify(result))
      }
      const service = createWellFedPersistence({
        initial: snapshot(250),
        indexedDB: new IDBFactory(),
        storage,
        pool: true,
        fetch,
      })
      services.push(service)
      await service.load()
      expect(store.read().revision).toBe(1)
      expect(await service.save(snapshot(500))).toMatchObject({
        phase: 'saved',
        pool: true,
      })
      expect(store.read()).toMatchObject({
        revision: 2,
        snapshot: { days: { '2026-06-15': { waterMl: 500 } } },
      })
    } finally {
      store.close()
    }
  })

  it.each(['fetch', 'body'])(
    'bounds a hanging pool %s without blocking later local commits',
    async (stage) => {
      let hanging = false
      let lastSignal
      const fetch = vi.fn(async (_url, options) => {
        lastSignal = options.signal
        if (hanging) {
          if (stage === 'fetch') return new Promise(() => {})
          return { ok: true, status: 200, json: () => new Promise(() => {}) }
        }
        return new Response(
          JSON.stringify({
            app: 'WellFed',
            version: 2,
            revision: options.method === 'PUT' ? 1 : 0,
            snapshot: null,
          }),
        )
      })
      const service = createWellFedPersistence({
        initial: snapshot(250),
        indexedDB: new IDBFactory(),
        storage,
        pool: true,
        fetch,
        poolTimeoutMs: 20,
      })
      services.push(service)
      await service.load()
      hanging = true
      const first = service.save(snapshot(500))
      const next = service.save(snapshot(750))
      expect(await first).toMatchObject({
        phase: 'saved',
        local: true,
        pool: false,
      })
      expect(await next).toMatchObject({
        phase: 'saved',
        local: true,
        pool: false,
      })
      expect(service.snapshot().days['2026-06-15'].waterMl).toBe(750)
      expect(lastSignal.aborted).toBe(true)
      // The brief offline backoff avoids making every queued local edit wait again.
      expect(fetch).toHaveBeenCalledTimes(3)
    },
  )

  it('serializes pool selection, recovery, and browser selection behind pending autosaves', async () => {
    const store = new LocalPoolStore(':memory:')
    let release
    let started
    const pending = new Promise((resolve) => {
      started = resolve
    })
    let delay = false
    let getCount = 0
    try {
      const fetch = async (_url, options) => {
        if (options.method !== 'PUT') {
          getCount += 1
          return new Response(JSON.stringify(store.read()))
        }
        if (delay) {
          delay = false
          started()
          await new Promise((resolve) => {
            release = resolve
          })
        }
        return new Response(
          JSON.stringify(store.write(JSON.parse(options.body))),
        )
      }
      const service = createWellFedPersistence({
        initial: snapshot(250),
        indexedDB: new IDBFactory(),
        storage,
        pool: true,
        fetch,
      })
      services.push(service)
      await service.load()
      delay = true
      const saving = service.save(snapshot(500))
      await pending
      const selectingPool = service.usePoolVersion()
      const restoring = service.recover(snapshot(750))
      const selectingBrowser = service.keepBrowserVersion(snapshot(1000))
      expect(getCount).toBe(1)
      release()
      await saving
      expect((await selectingPool).days['2026-06-15'].waterMl).toBe(500)
      expect((await restoring).days['2026-06-15'].waterMl).toBe(750)
      expect((await selectingBrowser).days['2026-06-15'].waterMl).toBe(1000)
      expect(store.read().snapshot.days['2026-06-15'].waterMl).toBe(1000)
    } finally {
      store.close()
    }
  })

  it.each(['pool', 'browser'])(
    'preserves the unsaved UI copy after a stale-tab conflict when choosing %s',
    async (choice) => {
      const store = new LocalPoolStore(':memory:')
      const indexedDB = new IDBFactory()
      try {
        const fetch = async (_url, options) =>
          new Response(
            JSON.stringify(
              options.method === 'PUT'
                ? store.write(JSON.parse(options.body))
                : store.read(),
            ),
          )
        const first = createWellFedPersistence({
          initial: snapshot(250),
          indexedDB,
          storage,
          pool: true,
          fetch,
        })
        const other = createWellFedPersistence({
          indexedDB,
          storage,
          pool: true,
          fetch,
        })
        services.push(first, other)
        await first.load()
        await other.load()
        await other.save(snapshot(500))
        expect((await first.save(snapshot(750))).phase).toBe('conflict')
        if (choice === 'browser') {
          expect(
            (await first.keepBrowserVersion()).days['2026-06-15'].waterMl,
          ).toBe(750)
          expect(store.read().snapshot.days['2026-06-15'].waterMl).toBe(750)
        } else {
          expect(
            (await first.usePoolVersion()).days['2026-06-15'].waterMl,
          ).toBe(500)
          expect(
            (await first.recoveryBackup()).days['2026-06-15'].waterMl,
          ).toBe(750)
        }
        expect(
          (await first.recoveryArchive()).previousRecord.days['2026-06-15']
            .waterMl,
        ).toBe(500)
      } finally {
        store.close()
      }
    },
  )

  it('rejects an invalid restore before replacing current records', () => {
    expect(() =>
      normalizeBackup({ app: 'WellFed', version: 1, days: [], settings: {} }),
    ).toThrow('days object')
    expect(() =>
      normalizeBackup({
        app: 'WellFed',
        version: 1,
        days: { '2026-06-15': { events: [null] } },
      }),
    ).toThrow('not valid records')
    expect(
      normalizeBackup({ app: 'WellFed', version: 1, ...snapshot(750) }).days[
        '2026-06-15'
      ].waterMl,
    ).toBe(750)
  })
})

it.each([true, false])(
  'isolates profiles, fallback keys and the primary pool (IndexedDB %s)',
  async (enabled) => {
    const indexedDB = enabled ? new IDBFactory() : null
    const fetch = vi.fn()
    const open = (profile) => {
      const service = createWellFedPersistence({
        profile,
        storage,
        indexedDB,
        pool: profile !== 'original',
        fetch,
      })
      services.push(service)
      return service
    }
    const owner = open('original')
    await owner.load()
    await owner.save(snapshot(1234))
    const guest = open('guest')
    expect((await guest.load()).days).toEqual({})
    await guest.save(snapshot(42))
    expect((await open('guest').load()).days['2026-06-15'].waterMl).toBe(42)
    expect((await open('original').load()).days['2026-06-15'].waterMl).toBe(
      1234,
    )
    expect(fetch).not.toHaveBeenCalled()
  },
)
