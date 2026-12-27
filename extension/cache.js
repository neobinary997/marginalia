let connection

function openDatabase() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('x-reader', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('translations')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    }).catch(error => {
      connection = undefined
      throw error
    })
  }
  return connection
}

async function transaction(mode, action) {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('translations', mode)
    const request = action(tx.objectStore('translations'))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error)
  })
}

export const cache = {
  count: () => transaction('readonly', store => store.count()),
  get: key => transaction('readonly', store => store.get(key)),
  set: (key, value) => transaction('readwrite', store => store.put(value, key)),
  clear: () => transaction('readwrite', store => store.clear())
}

export async function cacheKey({kind, id, text, context, task}) {
  // Preserve old translation keys. An explanation always depends on its context.
  const identity = task === 'explain'
    ? ['explain', kind, id, text, context ?? {}]
    : [kind, id, text, kind === 'selection' ? context : null]
  const bytes = new TextEncoder().encode(JSON.stringify(identity))
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('')
}

// Clearing the cache also invalidates outstanding writes, including forced refreshes.
export function createService(run, store = cache) {
  const pending = new Map()
  let generation = 0
  return {
    async clear() {
      generation++
      pending.clear()
      await store.clear()
    },
    async read(item) {
      return store.get(await cacheKey(item))
    },
    async request(item, force = false) {
      const epoch = generation
      const key = await cacheKey(item)
      if (epoch !== generation) throw new Error('缓存已清除。')
      if (pending.has(key)) return {...await pending.get(key), reused: true}
      const job = (async () => {
        if (!force) {
          const saved = await store.get(key)
          if (saved) return {value: saved, reused: true}
        }
        if (epoch !== generation) throw new Error('缓存已清除。')
        const value = await run(item)
        if (epoch !== generation) throw new Error('缓存已清除。')
        try {
          await store.set(key, value)
        } catch {
          return {value, warning: '本地缓存写入失败，结果仅在本次显示。'}
        }
        return {value}
      })()
      pending.set(key, job)
      try {
        return await job
      } finally {
        if (pending.get(key) === job) pending.delete(key)
      }
    }
  }
}
