import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const MARKER = '/* wellfed-precache */ null'

async function listAssets(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true })
  const groups = await Promise.all(entries.map(async (entry) => {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    return entry.isDirectory()
      ? listAssets(path.join(directory, entry.name), relative)
      : [relative]
  }))
  return groups.flat().sort()
}

/** Turn the built app, including public files, into one atomic offline shell. */
export function wellfedOffline() {
  let config
  return {
    name: 'wellfed-offline',
    apply: 'build',
    enforce: 'post',
    configResolved(resolved) {
      config = resolved
    },
    async closeBundle() {
      const output = path.resolve(config.root, config.build.outDir)
      const workerPath = path.join(output, 'sw.js')
      const worker = await readFile(workerPath, 'utf8')
      if (!worker.includes(MARKER)) {
        throw new Error('WellFed service-worker precache marker is missing.')
      }
      const files = (await listAssets(output))
        .filter((file) => file !== 'sw.js' && !file.endsWith('.map'))
      const hash = createHash('sha256').update(worker)
      for (const file of files) {
        hash.update(file).update(await readFile(path.join(output, file)))
      }
      const manifest = {
        version: hash.digest('hex').slice(0, 20),
        assets: ['./', ...files.map((file) => file.split('/').map(encodeURIComponent).join('/'))],
      }
      await writeFile(workerPath, worker.replace(MARKER, JSON.stringify(manifest)), 'utf8')
    },
  }
}

export default wellfedOffline
