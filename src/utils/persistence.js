import {
  normalizeBackup,
  normalizeSettings,
  readLegacySnapshot,
  setCachedSnapshot,
} from './storage'

const DATABASE_NAME = 'wellfed-journal'
const STORE_NAME = 'snapshots'
const FALLBACK_KEY = 'wellfed_snapshot_v2'

export class PersistenceConflict extends Error {
  constructor(message) {
    super(message)
    this.name = 'PersistenceConflict'
  }
}

const copy = (value) => structuredClone(value)
const payload = (value) =>
  normalizeBackup({
    app: 'WellFed',
    version: 2,
    days: value.days ?? {},
    settings: normalizeSettings(value.settings),
  })
const same = (left, right) =>
  JSON.stringify(payload(left)) === JSON.stringify(payload(right))
const requestId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(36).slice(2)}`

export const openJournalDatabase = (
  factory = globalThis.indexedDB,
  name = DATABASE_NAME,
) =>
  new Promise((resolve, reject) => {
    if (!factory) {
      reject(new Error('IndexedDB is unavailable.'))
      return
    }
    const request = factory.open(name, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'key' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () =>
      reject(request.error ?? new Error('The journal database could not open.'))
    request.onblocked = () =>
      reject(
        new Error(
          'Another WellFed tab is blocking the journal database. Close it and retry.',
        ),
      )
  })

export const readJournalSnapshot = (database) =>
  new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).get('current')
    request.onsuccess = () => resolve(request.result ?? null)
    request.onerror = () => reject(request.error)
  })

// The revision check and write share one transaction, including across tabs.
export const writeJournalSnapshot = (
  database,
  snapshot,
  expectedRevision,
  metadata = {},
) =>
  new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.get('current')
    let result
    let conflict
    request.onsuccess = () => {
      const current = request.result
      if ((current?.revision ?? 0) !== expectedRevision) {
        conflict = new PersistenceConflict(
          'Another WellFed tab has newer records. Export your changes, then reload before saving again.',
        )
        transaction.abort()
        return
      }
      result = {
        key: 'current',
        app: 'WellFed',
        version: 2,
        ...copy(payload(snapshot)),
        ...metadata,
        revision: expectedRevision + 1,
        savedAt: new Date().toISOString(),
      }
      store.put(result)
    }
    transaction.oncomplete = () => resolve(result)
    transaction.onerror = () =>
      reject(
        conflict ??
          transaction.error ??
          new Error('The journal could not be saved.'),
      )
    transaction.onabort = () =>
      reject(
        conflict ??
          transaction.error ??
          new Error('The journal save was interrupted.'),
      )
  })

const updateJournalMetadata = (database, revision, metadata) =>
  new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.get('current')
    request.onsuccess = () => {
      if (request.result?.revision === revision)
        store.put({ ...request.result, ...metadata })
    }
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
  })

const browserStorage = () => {
  try {
    return globalThis.localStorage
  } catch {
    return null
  }
}

export const createWellFedPersistence = ({
  initial = { days: {}, settings: {} },
  onStatus = () => {},
  indexedDB: databaseFactory = globalThis.indexedDB,
  profile = 'original',
  storage: browser = browserStorage(),
  fetch: fetcher = globalThis.fetch?.bind(globalThis),
  pool: usePool = Boolean(import.meta.env?.DEV),
  poolTimeoutMs = 3000,
} = {}) => {
  // The original journal keeps its legacy keys and the single-user SQLite mirror.
  const primary = profile === 'original'
  const pool = primary && usePool
  const storage =
    primary || !browser
      ? browser
      : {
          getItem: (key) => browser.getItem(profile + ':' + key),
          setItem: (key, value) => browser.setItem(profile + ':' + key, value),
        }
  const databaseName = primary ? DATABASE_NAME : DATABASE_NAME + '-' + profile
  let database = null
  let current = { ...payload(initial), revision: 0, poolRevision: 0 }
  let currentStatus = {
    phase: 'loading',
    local: false,
    pool: false,
    message: 'Opening your journal…',
  }
  let poolAvailable = false
  let loaded = false
  let blocked = false
  let queue = Promise.resolve()
  let loadPromise = null
  let closeTimer
  let pendingPoolWrite = null
  let latestAttempted = copy(payload(initial))
  let nextPoolRetryAt = 0

  const publish = (status) => {
    currentStatus = { ...currentStatus, ...status }
    onStatus({ ...currentStatus })
    return { ...currentStatus }
  }
  const localRead = async () => {
    if (database) return readJournalSnapshot(database)
    const raw = storage?.getItem(FALLBACK_KEY)
    return raw ? JSON.parse(raw) : null
  }
  const localWrite = async (snapshot, metadata = {}) => {
    if (database) {
      current = await writeJournalSnapshot(
        database,
        snapshot,
        current.revision,
        { poolRevision: current.poolRevision ?? 0, ...metadata },
      )
    } else {
      if (!storage)
        throw new Error(
          'Browser storage is unavailable. Export a backup before closing this tab.',
        )
      const write = () => {
        const raw = storage.getItem(FALLBACK_KEY)
        const saved = raw ? JSON.parse(raw) : null
        if ((saved?.revision ?? 0) !== current.revision) {
          throw new PersistenceConflict(
            'Another tab has newer records. Export your changes, then reload.',
          )
        }
        const next = {
          key: 'current',
          app: 'WellFed',
          version: 2,
          ...copy(payload(snapshot)),
          revision: current.revision + 1,
          poolRevision: current.poolRevision ?? 0,
          savedAt: new Date().toISOString(),
          ...metadata,
        }
        storage.setItem(FALLBACK_KEY, JSON.stringify(next))
        current = next
      }
      if (globalThis.navigator?.locks) {
        // Release the lock even on runtimes that retain it when a callback throws.
        const failure = await globalThis.navigator.locks.request(
          databaseName + '-save',
          () => {
            try {
              write()
            } catch (error) {
              return error
            }
          },
        )
        if (failure) throw failure
      } else write()
    }
    if (primary) setCachedSnapshot(current)
    return current
  }
  const setPoolRevision = async (revision) => {
    current = { ...current, poolRevision: revision }
    if (database)
      await updateJournalMetadata(database, current.revision, {
        poolRevision: revision,
      })
    else if (storage) {
      const raw = storage.getItem(FALLBACK_KEY)
      if (raw && JSON.parse(raw).revision === current.revision)
        storage.setItem(FALLBACK_KEY, JSON.stringify(current))
    }
  }
  const preserveConflictCopy = async () => {
    const recovery = {
      ...copy(current),
      ...copy(latestAttempted),
      key: 'before-conflict',
      savedAt: new Date().toISOString(),
    }
    if (database) {
      return new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite')
        const store = transaction.objectStore(STORE_NAME)
        const request = store.get('current')
        let revision
        request.onsuccess = () => {
          revision = request.result?.revision ?? 0
          const archiveKey = `quarantine-${requestId()}`
          store.put(recovery)
          store.put({
            key: archiveKey,
            app: 'WellFedRecovery',
            version: 1,
            savedAt: recovery.savedAt,
            editingCopy: copy(latestAttempted),
            previousRecord: request.result ?? null,
          })
          store.put({ key: 'quarantine-latest', archiveKey })
        }
        transaction.oncomplete = () => resolve(revision)
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () =>
          reject(
            transaction.error ??
              new Error('The previous browser copy could not be preserved.'),
          )
      })
    } else {
      const raw = storage?.getItem(FALLBACK_KEY)
      storage?.setItem('wellfed_conflict_backup_v2', JSON.stringify(recovery))
      const archiveKey = `wellfed_quarantine-${requestId()}`
      storage?.setItem(
        archiveKey,
        JSON.stringify({
          app: 'WellFedRecovery',
          version: 1,
          savedAt: recovery.savedAt,
          editingCopy: copy(latestAttempted),
          rawBrowserStorage: raw ? { [FALLBACK_KEY]: raw } : {},
        }),
      )
      storage?.setItem('wellfed_quarantine_latest_v2', archiveKey)
      return raw ? JSON.parse(raw).revision : 0
    }
  }
  const captureRawStorage = () => {
    const raw = {}
    for (const key of [
      'wellfed_days_v1',
      'wellfed_settings_v1',
      FALLBACK_KEY,
      'wellfed_restore_safety_backup_v1',
    ]) {
      const value = storage?.getItem(key)
      if (value != null) raw[key] = value
    }
    return raw
  }
  const recoverNow = async (snapshot) => {
    publish({
      phase: 'saving',
      message: 'Preserving the previous storage and restoring your backup…',
    })
    try {
      const archiveKey = `quarantine-${requestId()}`
      const archive = {
        app: 'WellFedRecovery',
        version: 1,
        savedAt: new Date().toISOString(),
        rawBrowserStorage: captureRawStorage(),
      }
      if (database) {
        current = await new Promise((resolve, reject) => {
          const transaction = database.transaction(STORE_NAME, 'readwrite')
          const store = transaction.objectStore(STORE_NAME)
          const request = store.get('current')
          let replacement
          request.onsuccess = () => {
            const previous = request.result ?? null
            // The quarantine and active replacement either both commit or neither does.
            store.put({ ...archive, key: archiveKey, previousRecord: previous })
            store.put({ key: 'quarantine-latest', archiveKey })
            replacement = {
              key: 'current',
              app: 'WellFed',
              version: 2,
              ...copy(snapshot),
              revision:
                (Number.isSafeInteger(previous?.revision)
                  ? previous.revision
                  : 0) + 1,
              poolRevision: current.poolRevision ?? 0,
              savedAt: new Date().toISOString(),
            }
            store.put(replacement)
          }
          transaction.oncomplete = () => resolve(replacement)
          transaction.onerror = () =>
            reject(
              transaction.error ??
                new Error('The recovery copy could not be preserved.'),
            )
          transaction.onabort = () =>
            reject(
              transaction.error ??
                new Error(
                  'Recovery was interrupted; the previous storage was preserved.',
                ),
            )
        })
      } else {
        if (!storage)
          throw new Error(
            'Browser storage is unavailable. Keep the backup file and try another browser.',
          )
        // Preserve first; quota/access failure must leave the active bytes untouched.
        storage.setItem(`wellfed_${archiveKey}`, JSON.stringify(archive))
        storage.setItem('wellfed_quarantine_latest_v2', `wellfed_${archiveKey}`)
        const replacement = {
          key: 'current',
          app: 'WellFed',
          version: 2,
          ...copy(snapshot),
          revision: 1,
          poolRevision: current.poolRevision ?? 0,
          savedAt: new Date().toISOString(),
        }
        storage.setItem(FALLBACK_KEY, JSON.stringify(replacement))
        current = replacement
      }
      blocked = false
      loaded = true
      pendingPoolWrite = null
      if (primary) setCachedSnapshot(current)
      latestAttempted = copy(payload(current))
      if (pool && fetcher) {
        try {
          await pushPool()
          publish({
            phase: 'saved',
            local: true,
            pool: true,
            message:
              'Backup restored and saved to your private local pool. Previous storage is preserved in a recovery archive.',
          })
        } catch (error) {
          publish({
            phase: error instanceof PersistenceConflict ? 'conflict' : 'saved',
            local: true,
            pool: false,
            message:
              error instanceof PersistenceConflict
                ? error.message
                : 'Backup restored on this device. The private pool will retry on your next save.',
          })
        }
      } else
        publish({
          phase: 'saved',
          local: true,
          pool: false,
          message:
            'Backup restored. Previous storage is preserved in a recovery archive.',
        })
      return {
        ...copy(payload(current)),
        readOnly: false,
        status: { ...currentStatus },
      }
    } catch (error) {
      publish({
        phase: 'error',
        local: false,
        pool: false,
        message: `Recovery did not replace your active storage. ${error.message}`,
      })
      throw error
    }
  }
  const poolRequest = async (method = 'GET', body) => {
    const controller = new AbortController()
    let timer
    const timeout = new Promise((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(
          new Error(
            'The private pool took too long to respond. Your browser copy is safe.',
          ),
        )
      }, poolTimeoutMs)
    })
    try {
      return await Promise.race([
        (async () => {
          const response = await fetcher('/api/wellfed/state', {
            method,
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              'X-WellFed-Client': 'local-app-v1',
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
          })
          if (response.status === 409)
            throw new PersistenceConflict(
              'The private pool has newer records. Your browser copy is safe; choose which copy to continue with.',
            )
          if (!response.ok)
            throw new Error(
              'The private pool is unavailable. Your browser copy is safe.',
            )
          const state = await response.json()
          if (
            state.app !== 'WellFed' ||
            state.version !== 2 ||
            !Number.isSafeInteger(state.revision)
          ) {
            throw new Error(
              'The private pool returned an unsupported response.',
            )
          }
          return state
        })(),
        timeout,
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  const pushPool = async () => {
    const desired = copy(payload(current))
    const sendPending = async () => {
      const saved = await poolRequest('PUT', pendingPoolWrite)
      pendingPoolWrite = null
      await setPoolRevision(saved.revision)
    }
    // An interrupted response is retried with the same ID before newer changes.
    if (pendingPoolWrite) await sendPending()
    pendingPoolWrite = {
      expectedRevision: current.poolRevision ?? 0,
      requestId: requestId(),
      snapshot: desired,
    }
    await sendPending()
    poolAvailable = true
    nextPoolRetryAt = 0
  }
  const saveNow = async (snapshot) => {
    if (!loaded || blocked) {
      return publish({
        phase: 'error',
        message:
          'The saved journal has not loaded safely. Export a backup and reload before saving.',
        local: false,
      })
    }
    publish({ phase: 'saving', message: 'Saving your journal…' })
    try {
      await localWrite(snapshot)
    } catch (error) {
      return publish({
        phase: error instanceof PersistenceConflict ? 'conflict' : 'error',
        local: false,
        pool: false,
        message: error.message,
      })
    }
    if (pool && fetcher && Date.now() >= nextPoolRetryAt) {
      try {
        await pushPool()
        return publish({
          phase: 'saved',
          local: true,
          pool: true,
          message: 'Saved on this device and in your private local pool.',
        })
      } catch (error) {
        if (error instanceof PersistenceConflict)
          return publish({
            phase: 'conflict',
            local: true,
            pool: false,
            message: error.message,
          })
        poolAvailable = false
        nextPoolRetryAt = Date.now() + 10000
        return publish({
          phase: 'saved',
          local: true,
          pool: false,
          message:
            'Saved on this device. The private pool will retry on your next save.',
        })
      }
    }
    return publish({
      phase: 'saved',
      local: true,
      pool: false,
      message: 'Saved on this device.',
    })
  }

  return {
    status: () => ({ ...currentStatus }),
    snapshot: () => copy(payload(current)),
    load() {
      clearTimeout(closeTimer)
      // Fast Refresh can re-run the React loading effect on the same service.
      // Return its latest edits, never the first resolved migration snapshot.
      if (loaded)
        return Promise.resolve({
          ...copy(payload(latestAttempted ?? current)),
          revision: current.revision,
          source: blocked
            ? 'memory'
            : poolAvailable
              ? 'private-pool'
              : database
                ? 'indexeddb'
                : 'browser-backup',
          ...(blocked ? { readOnly: true } : {}),
        })
      if (loadPromise) return loadPromise
      loadPromise = (async () => {
        publish({ phase: 'loading', message: 'Opening your journal…' })
        try {
          try {
            database = await openJournalDatabase(databaseFactory, databaseName)
          } catch {
            database = null
          }
          let record = await localRead()
          let existed = Boolean(record)
          if (!record) {
            const legacy = readLegacySnapshot(storage)
            existed = legacy.exists
            current = {
              ...payload(legacy.exists ? legacy : initial),
              revision: 0,
              poolRevision: 0,
            }
          } else {
            if (
              record.app !== 'WellFed' ||
              record.version !== 2 ||
              !Number.isSafeInteger(record.revision)
            )
              throw new Error(
                'The saved journal has an unsupported format. Export a backup before resetting storage.',
              )
            current = { ...record, ...payload(record) }
          }
          let poolConflict = false
          if (pool && fetcher) {
            try {
              const remote = await poolRequest()
              poolAvailable = true
              if (
                remote.snapshot &&
                (!existed || same(current, remote.snapshot))
              ) {
                if (!existed || !same(current, remote.snapshot)) {
                  await localWrite(remote.snapshot, {
                    poolRevision: remote.revision,
                  })
                  record = current
                } else await setPoolRevision(remote.revision)
              } else if (
                remote.snapshot &&
                remote.revision !== (current.poolRevision ?? 0)
              ) {
                poolConflict = true
              } else {
                current.poolRevision = remote.revision
              }
            } catch (error) {
              if (error instanceof PersistenceConflict) poolConflict = true
              else {
                poolAvailable = false
                nextPoolRetryAt = Date.now() + 10000
              }
            }
          }
          if (!record) await localWrite(current)
          loaded = true
          if (primary) setCachedSnapshot(current)
          latestAttempted = copy(payload(current))
          if (poolConflict)
            publish({
              phase: 'conflict',
              local: true,
              pool: false,
              message:
                'This browser and the private pool have different records. Both copies are preserved. Choose a copy before syncing.',
            })
          else if (poolAvailable) {
            try {
              await pushPool()
              publish({
                phase: 'saved',
                local: true,
                pool: true,
                message: 'Saved on this device and in your private local pool.',
              })
            } catch (error) {
              publish({
                phase:
                  error instanceof PersistenceConflict ? 'conflict' : 'saved',
                local: true,
                pool: false,
                message: error.message,
              })
            }
          } else
            publish({
              phase: 'saved',
              local: true,
              pool: false,
              message: 'Saved on this device.',
            })
          return {
            ...copy(payload(current)),
            revision: current.revision,
            source: poolAvailable
              ? 'private-pool'
              : database
                ? 'indexeddb'
                : 'browser-backup',
          }
        } catch (error) {
          blocked = true
          loaded = true
          publish({
            phase: 'error',
            local: false,
            pool: false,
            message: `Your existing storage was left untouched. ${error.message}`,
          })
          return {
            ...copy(payload(initial)),
            revision: 0,
            source: 'memory',
            readOnly: true,
          }
        }
      })()
      return loadPromise
    },
    save(snapshot) {
      const captured = copy(payload(snapshot))
      latestAttempted = captured
      queue = queue.then(
        () => saveNow(captured),
        () => saveNow(captured),
      )
      return queue
    },
    recover(snapshot) {
      const captured = copy(payload(snapshot))
      queue = queue.then(
        () => recoverNow(captured),
        () => recoverNow(captured),
      )
      return queue
    },
    usePoolVersion() {
      const action = async () => {
        if (!pool || !fetcher)
          throw new Error('The private pool is not connected.')
        const remote = await poolRequest()
        if (!remote.snapshot)
          throw new Error('The private pool does not contain a journal yet.')
        const preservedRevision = await preserveConflictCopy()
        pendingPoolWrite = null
        current.revision = preservedRevision
        await localWrite(remote.snapshot, { poolRevision: remote.revision })
        latestAttempted = copy(payload(current))
        publish({
          phase: 'saved',
          local: true,
          pool: true,
          message:
            'Loaded the private pool copy. Previous pool revisions remain in the local history.',
        })
        return copy(payload(current))
      }
      queue = queue.then(action, action)
      return queue
    },
    keepBrowserVersion(snapshot) {
      const selected = copy(payload(snapshot ?? latestAttempted))
      const action = async () => {
        if (!pool || !fetcher)
          throw new Error('The private pool is not connected.')
        const remote = await poolRequest()
        current.poolRevision = remote.revision
        await recoverNow(selected)
        if (currentStatus.phase === 'saved')
          publish({
            phase: 'saved',
            local: true,
            pool: currentStatus.pool,
            message:
              'The browser copy is saved. Earlier copies remain in the recovery archive and private pool history.',
          })
        return copy(payload(current))
      }
      queue = queue.then(action, action)
      return queue
    },
    async recoveryBackup() {
      let record
      if (database) {
        record = await new Promise((resolve, reject) => {
          const request = database
            .transaction(STORE_NAME, 'readonly')
            .objectStore(STORE_NAME)
            .get('before-conflict')
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
      } else {
        const raw = storage?.getItem('wellfed_conflict_backup_v2')
        record = raw ? JSON.parse(raw) : null
      }
      return record
        ? {
            app: 'WellFed',
            version: 2,
            exportedAt: new Date().toISOString(),
            ...copy(payload(record)),
          }
        : null
    },
    async recoveryArchive() {
      if (database) {
        return new Promise((resolve, reject) => {
          const store = database
            .transaction(STORE_NAME, 'readonly')
            .objectStore(STORE_NAME)
          const index = store.get('quarantine-latest')
          index.onerror = () => reject(index.error)
          index.onsuccess = () => {
            if (!index.result?.archiveKey) return resolve(null)
            const request = store.get(index.result.archiveKey)
            request.onsuccess = () => resolve(request.result ?? null)
            request.onerror = () => reject(request.error)
          }
        })
      }
      const key = storage?.getItem('wellfed_quarantine_latest_v2')
      const raw = key ? storage?.getItem(key) : null
      return raw ? JSON.parse(raw) : null
    },
    close() {
      closeTimer = setTimeout(() => database?.close(), 0)
    },
  }
}
