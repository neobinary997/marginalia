import { execFileSync } from 'node:child_process'
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const source = resolve('extension')
const output = resolve('dist')
const manifest = JSON.parse(readFileSync(join(source, 'manifest.json'), 'utf8'))
if (!/^\d+(?:\.\d+){0,3}$/.test(manifest.version)) {
  throw new Error('Invalid manifest version')
}

// Only ship runtime assets. Keep local experiments, screenshots and backups out of the ZIP.
const files = new Set([
  'manifest.json',
  'api.js',
  'cache.js',
  'sites.js',
  'web.js',
  'options.js',
  'options.css',
  manifest.background.service_worker,
  manifest.action.default_popup,
  ...manifest.content_scripts.flatMap(script => [...script.js, ...(script.css ?? [])]),
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon ?? {})
])
for (const file of files) {
  if (!/^(?:[\w-]+\/)*[\w-]+\.(?:js|css|html|png|json)$/.test(file)) {
    throw new Error('Unexpected extension path: ' + file)
  }
  let path = source
  let stat
  for (const component of file.split('/')) {
    path = join(path, component)
    stat = lstatSync(path)
    if (stat.isSymbolicLink()) throw new Error('Unexpected symlink: ' + file)
  }
  if (!stat.isFile()) throw new Error('Expected a file: ' + file)
}

mkdirSync(output, { recursive: true })
const temp = mkdtempSync(join(output, '.package-'))
const archive = join(temp, 'extension.zip')
const destination = join(output, 'marginalia-' + manifest.version + '.zip')
try {
  execFileSync('zip', ['-q', '-X', archive, ...files], { cwd: source })
  execFileSync('zip', ['-q', '-X', archive, 'LICENSE'])
  files.add('LICENSE')
  execFileSync('unzip', ['-tq', archive])
  const entries = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trim().split('\n')
  if (entries.length !== files.size || entries.some(file => !files.has(file))) {
    throw new Error('Unexpected ZIP contents')
  }
  // Keep the old releases/latest/download URL usable during the rename.
  const release = join(output, 'release')
  mkdirSync(release, { recursive: true })
  const assets = ['marginalia.zip', 'marginalia-x.zip']
  for (const name of assets) copyFileSync(archive, join(temp, name))
  for (const name of assets) renameSync(join(temp, name), join(release, name))
  renameSync(archive, destination)
  console.log(destination)
} finally {
  rmSync(temp, { recursive: true, force: true })
}
