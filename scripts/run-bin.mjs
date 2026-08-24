import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

export function runPackageBin(packageName, args) {
  const manifestPath = require.resolve(`${packageName}/package.json`)
  const manifest = require(manifestPath)
  const bins = typeof manifest.bin === 'string' ? { [packageName]: manifest.bin } : manifest.bin
  const entry = bins?.[Object.keys(bins)[0]]
  if (entry === undefined) throw new Error(`${packageName} declares no executable`)
  const result = spawnSync(process.execPath, [new URL(entry, `file:///${manifestPath.replaceAll('\\', '/')}`).pathname.slice(1), ...args], {
    cwd: process.cwd(),
    stdio: 'inherit',
  })
  if (result.error !== undefined) throw result.error
  if (result.status !== 0) process.exitCode = result.status ?? 1
}
