/* Replaced with a content-versioned asset list by wellfedOffline() at build time. */
const PRECACHE = /* wellfed-precache */ null
const APP_SCOPE = self.registration.scope
const APP_SHELL_URL = new URL('./', APP_SCOPE).toString()
const SCOPE_PATH = new URL(APP_SCOPE).pathname
const CACHE_PREFIX = `wellfed:${SCOPE_PATH}:`
const CACHE_NAME = `${CACHE_PREFIX}${PRECACHE?.version ?? 'unbuilt'}`
const CORE_ASSETS = (PRECACHE?.assets ?? ['./']).map((asset) =>
  new URL(asset, APP_SCOPE).toString(),
)

const canCache = (response) =>
  response && response.ok && (response.type === 'basic' || response.type === 'cors')

const cacheResponse = async (request, response) => {
  if (!canCache(response)) return
  const cache = await caches.open(CACHE_NAME)
  await cache.put(request, response.clone())
}

const navigationResponse = async (request) => {
  const cache = await caches.open(CACHE_NAME)
  try {
    const response = await fetch(request)
    if (response.ok) {
      await cacheResponse(request, response)
      return response
    }
    return (await cache.match(request)) || (await cache.match(APP_SHELL_URL)) || response
  } catch {
    return (await cache.match(request)) || (await cache.match(APP_SHELL_URL)) || Response.error()
  }
}

const assetResponse = async (request, event) => {
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(request)
  const refresh = fetch(request).then(async (response) => {
    await cacheResponse(request, response)
    return response
  })
  if (cached) {
    event.waitUntil(refresh.catch(() => undefined))
    return cached
  }
  return refresh.catch(() => Response.error())
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)
    try {
      // Installation succeeds only after HTML and every built JS/CSS asset exist.
      await cache.addAll(CORE_ASSETS.map((url) => new Request(url, { cache: 'reload' })))
    } catch (error) {
      await caches.delete(CACHE_NAME)
      throw error
    }
  })())
  // Existing sessions finish with their current worker; reopening the app
  // activates the complete new build without mixing asset generations.
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return

  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return
  // Personal pool responses must never enter the app-shell cache.
  if (url.pathname.startsWith(`${SCOPE_PATH}api/`)) return

  event.respondWith(event.request.mode === 'navigate'
    ? navigationResponse(event.request)
    : assetResponse(event.request, event))
})
