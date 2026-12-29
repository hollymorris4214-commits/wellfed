import { backup, DatabaseSync } from 'node:sqlite'
import { existsSync, linkSync, mkdirSync, unlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { isIP } from 'node:net'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import process from 'node:process'

const MAX_BYTES = 16 * 1024 * 1024
const EVENT_COLLECTIONS = [
  'events',
  'bodyEvents',
  'bowelEvents',
  'hydrationEvents',
  'glp1Doses',
  'bodyCompositionEntries',
  'healthCheckpoints',
]
const object = (value) =>
  value && typeof value === 'object' && !Array.isArray(value)
const canonical = (value) =>
  JSON.stringify(value, (_key, item) => {
    if (object(item))
      return Object.fromEntries(
        Object.keys(item)
          .sort()
          .map((key) => [key, item[key]]),
      )
    return item
  })

export const validatePoolSnapshot = (snapshot) => {
  if (
    !object(snapshot) ||
    !object(snapshot.days) ||
    !object(snapshot.settings)
  ) {
    throw new Error('The journal must contain days and settings objects.')
  }
  const checkNumbers = (value) => {
    if (typeof value === 'number' && !Number.isFinite(value))
      throw new Error('The journal contains an invalid number.')
    if (Array.isArray(value)) value.forEach(checkNumbers)
    else if (object(value)) Object.values(value).forEach(checkNumbers)
  }
  checkNumbers(snapshot)
  const identifiers = new Set()
  for (const [date, day] of Object.entries(snapshot.days)) {
    const actual = new Date(`${date}T12:00:00Z`)
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(actual.getTime()) ||
      actual.toISOString().slice(0, 10) !== date ||
      !object(day)
    ) {
      throw new Error('A journal day has an invalid date or format.')
    }
    for (const key of EVENT_COLLECTIONS) {
      if (day[key] === undefined) continue
      if (!Array.isArray(day[key]))
        throw new Error(`The ${key} records must be an array.`)
      for (const entry of day[key]) {
        if (!object(entry))
          throw new Error('A journal entry has an invalid format.')
        if (entry.id) {
          if (identifiers.has(entry.id))
            throw new Error(
              'Duplicate record IDs were found. The pool was not changed.',
            )
          identifiers.add(entry.id)
        }
      }
    }
  }
  return { days: snapshot.days, settings: snapshot.settings }
}

export class PoolConflict extends Error {
  constructor() {
    super(
      'The private pool has newer records. Reload or choose the browser copy explicitly.',
    )
    this.name = 'PoolConflict'
  }
}

export class LocalPoolStore {
  constructor(filename) {
    if (filename !== ':memory:')
      mkdirSync(dirname(filename), { recursive: true })
    this.database = new DatabaseSync(filename)
    this.database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS journal (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        revision INTEGER NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS history (
        revision INTEGER PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS requests (
        request_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        revision INTEGER NOT NULL
      );
    `)
  }

  read() {
    const row = this.database
      .prepare(
        'SELECT revision, payload, updated_at FROM journal WHERE singleton = 1',
      )
      .get()
    return {
      app: 'WellFed',
      version: 2,
      revision: row?.revision ?? 0,
      snapshot: row ? JSON.parse(row.payload) : null,
      updatedAt: row?.updated_at ?? null,
    }
  }

  write({ snapshot, expectedRevision, requestId }) {
    const clean = validatePoolSnapshot(snapshot)
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
      throw new Error('A valid expected revision is required.')
    if (
      typeof requestId !== 'string' ||
      requestId.length < 8 ||
      requestId.length > 160
    )
      throw new Error('A valid request ID is required.')
    const serialized = canonical(clean)
    if (Buffer.byteLength(serialized) > MAX_BYTES)
      throw new Error(
        'The journal is too large for one sync. Export a backup before continuing.',
      )
    this.database.exec('BEGIN IMMEDIATE')
    try {
      const prior = this.database
        .prepare('SELECT payload, revision FROM requests WHERE request_id = ?')
        .get(requestId)
      const current = this.read()
      if (prior) {
        if (prior.payload !== serialized)
          throw new Error(
            'A request ID cannot be reused for different records.',
          )
        this.database.exec('COMMIT')
        // A retry acknowledges its original revision; it never advances over a later write.
        return {
          ...current,
          revision: prior.revision,
          snapshot: clean,
          duplicate: true,
        }
      }
      if (current.revision !== expectedRevision) throw new PoolConflict()
      if (current.snapshot && canonical(current.snapshot) === serialized) {
        this.database
          .prepare(
            'INSERT INTO requests(request_id, payload, revision) VALUES (?, ?, ?)',
          )
          .run(requestId, serialized, current.revision)
        this.database.exec('COMMIT')
        return { ...current, unchanged: true }
      }
      const revision = current.revision + 1
      const now = new Date().toISOString()
      this.database
        .prepare(
          'INSERT INTO history(revision, payload, updated_at) VALUES (?, ?, ?)',
        )
        .run(revision, serialized, now)
      this.database
        .prepare(
          `INSERT INTO journal(singleton, revision, payload, updated_at) VALUES (1, ?, ?, ?)
        ON CONFLICT(singleton) DO UPDATE SET revision=excluded.revision, payload=excluded.payload, updated_at=excluded.updated_at`,
        )
        .run(revision, serialized, now)
      this.database
        .prepare(
          'INSERT INTO requests(request_id, payload, revision) VALUES (?, ?, ?)',
        )
        .run(requestId, serialized, revision)
      this.database.exec('COMMIT')
      return this.read()
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
  }

  backup() {
    const state = this.read()
    return {
      app: 'WellFed',
      version: 2,
      exportedAt: new Date().toISOString(),
      revision: state.revision,
      days: state.snapshot?.days ?? {},
      settings: state.snapshot?.settings ?? {},
    }
  }

  close() {
    this.database.close()
  }
}

export const resolveWellFedDataDirectory = ({
  environment = process.env,
  homeDirectory = homedir(),
  platform = process.platform,
} = {}) => {
  if (environment.WELLFED_DATA_DIR) return resolve(environment.WELLFED_DATA_DIR)
  if (platform === 'win32')
    return join(
      environment.LOCALAPPDATA || join(homeDirectory, 'AppData', 'Local'),
      'WellFed',
    )
  if (platform === 'darwin')
    return join(homeDirectory, 'Library', 'Application Support', 'WellFed')
  return join(
    environment.XDG_DATA_HOME || join(homeDirectory, '.local', 'share'),
    'WellFed',
  )
}

// SQLite's backup API includes WAL contents and yields a consistent snapshot.
// The source database, WAL, and shared-memory files are never moved or removed.
export const migrateLegacyPool = async ({ legacyFilename, filename }) => {
  if (
    resolve(legacyFilename) === resolve(filename) ||
    existsSync(filename) ||
    !existsSync(legacyFilename)
  )
    return false
  mkdirSync(dirname(filename), { recursive: true })
  const temporary = join(
    dirname(filename),
    `wellfed-migration-${randomUUID()}.sqlite`,
  )
  const source = new DatabaseSync(legacyFilename, { readOnly: true })
  try {
    await backup(source, temporary)
  } finally {
    source.close()
  }
  const verification = new DatabaseSync(temporary, { readOnly: true })
  try {
    const result = verification.prepare('PRAGMA quick_check').get()
    if (result.quick_check !== 'ok')
      throw new Error(
        'The legacy pool backup did not pass its integrity check. The original database is unchanged.',
      )
  } finally {
    verification.close()
  }
  try {
    // An exclusive hard link publishes the completed file atomically and cannot
    // replace a database another WellFed process has already created.
    linkSync(temporary, filename)
  } catch (error) {
    if (error.code === 'EEXIST') {
      unlinkSync(temporary)
      return false
    }
    throw new Error(
      `The legacy pool could not be installed safely. Its original and backup were preserved. ${error.message}`,
    )
  }
  unlinkSync(temporary)
  return true
}

const loopback = (host) => {
  const normalized = String(host ?? '')
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
  return (
    normalized === 'localhost' ||
    normalized === '::1' ||
    (isIP(normalized) === 4 && normalized.startsWith('127.'))
  )
}

export const isAllowedPoolRequest = (request) => {
  let host
  try {
    host = new URL(`http://${request.headers.host}`).hostname
  } catch {
    return false
  }
  if (!loopback(host)) return false
  const address = request.socket?.remoteAddress
  if (address && !loopback(address.replace(/^::ffff:/, ''))) return false
  if (request.headers['x-wellfed-client'] !== 'local-app-v1') return false
  if (
    request.headers['sec-fetch-site'] &&
    !['same-origin', 'none'].includes(request.headers['sec-fetch-site'])
  )
    return false
  const origin = request.headers.origin
  if (origin) {
    try {
      const parsed = new URL(origin)
      if (
        !['http:', 'https:'].includes(parsed.protocol) ||
        parsed.host !== request.headers.host ||
        !loopback(parsed.hostname)
      )
        return false
    } catch {
      return false
    }
  }
  return true
}

const send = (response, code, value) => {
  response.statusCode = code
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.end(JSON.stringify(value))
}

const readBody = async (request) => {
  let size = 0
  const chunks = []
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BYTES) throw new Error('The sync request is too large.')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export const createLocalPoolMiddleware =
  (store) => async (request, response, next) => {
    const path = request.url?.split('?')[0]
    if (!path?.startsWith('/api/wellfed/')) return next()
    if (!isAllowedPoolRequest(request))
      return send(response, 403, {
        error:
          'The private pool accepts same-origin requests from this computer only.',
      })
    try {
      if (path === '/api/wellfed/state' && request.method === 'GET')
        return send(response, 200, store.read())
      if (path === '/api/wellfed/backup' && request.method === 'GET')
        return send(response, 200, store.backup())
      if (path === '/api/wellfed/state' && request.method === 'PUT') {
        if (!request.headers['content-type']?.startsWith('application/json'))
          return send(response, 415, { error: 'Use application/json.' })
        return send(response, 200, store.write(await readBody(request)))
      }
      return send(response, 404, { error: 'Unknown local pool endpoint.' })
    } catch (error) {
      return send(response, error instanceof PoolConflict ? 409 : 400, {
        error: error.message,
      })
    }
  }

// This plugin has no production hooks: private records never enter the static build.
export const wellfedLocalPool = ({ dataDirectory } = {}) => ({
  name: 'wellfed-private-local-pool',
  apply: 'serve',
  async configureServer(server) {
    if (server.config.mode === 'test') return
    const directory = dataDirectory ?? resolveWellFedDataDirectory()
    const filename = join(directory, 'wellfed.sqlite')
    await migrateLegacyPool({
      legacyFilename: join(server.config.root, '.local', 'wellfed.sqlite'),
      filename,
    })
    const store = new LocalPoolStore(filename)
    server.middlewares.use(createLocalPoolMiddleware(store))
    server.httpServer?.once('close', () => store.close())
  },
})
