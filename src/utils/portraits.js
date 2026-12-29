const ukMonth = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  month: 'numeric',
})

export function ukSeason(date) {
  const month = Number(ukMonth.format(date))
  return ['winter', 'spring', 'summer', 'autumn'][Math.floor((month % 12) / 3)]
}

export const stockPortraits = ['Original', 'Rowan', 'Hazel', 'Willow'].map(
  (label) => ({
    id: label.toLowerCase(),
    label,
  }),
)

export function portraitSource(profile, pose, base) {
  if (profile?.images) return profile.images[pose] || profile.images.calm
  const prefix =
    profile && !profile.custom && profile.id !== 'original'
      ? profile.id + '-'
      : ''
  return base + 'art/' + prefix + pose + '.webp'
}

// Kept separate from journal snapshots, reports, backups and pool sync.
export async function portraitStore(
  operation,
  database = globalThis.indexedDB,
) {
  const db = await new Promise((resolve, reject) => {
    const open = database.open('wellfed-appearance', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('portraits')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => resolve(open.result)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(
        'portraits',
        operation ? 'readwrite' : 'readonly',
      )
      const store = tx.objectStore('portraits')
      if (operation?.add) store.put(operation.add, operation.add.id)
      if (operation?.remove) store.delete(operation.remove)
      if (operation?.select) store.put(operation.select, 'selected')
      if (operation?.rename)
        store.put(operation.rename.label, 'label:' + operation.rename.id)
      const all = store.getAll()
      const keys = store.getAllKeys()
      const selected = store.get('selected')
      tx.oncomplete = () => {
        const labels = new Map(
          keys.result.map((key, i) => [key, all.result[i]]),
        )
        const profiles = [
          ...stockPortraits,
          ...all.result.filter((item) => item?.images || item?.custom),
        ].map((p) => ({ ...p, label: labels.get('label:' + p.id) || p.label }))
        resolve({
          profiles,
          current:
            profiles.find((p) => p.id === selected.result) || profiles[0],
        })
      }
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
