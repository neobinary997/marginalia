import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../scripts/package.mjs', import.meta.url))

test('安装包只包含运行文件，重复打包替换旧内容，缺失资源时保留上次成功结果', t => {
  const root = mkdtempSync(join(tmpdir(), 'marginalia-package-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const extension = join(root, 'extension')
  const source = new URL('../extension/', import.meta.url)
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', source), 'utf8'))
  const archive = join(root, 'dist', 'marginalia-x-' + manifest.version + '.zip')
  const expected = [
    'manifest.json', 'api.js', 'cache.js', 'sites.js', 'web.js', 'options.js', 'options.css',
    manifest.background.service_worker, manifest.action.default_popup,
    ...manifest.content_scripts.flatMap(entry => entry.js),
    ...Object.values(manifest.icons)
  ]
  mkdirSync(join(extension, 'icons'), { recursive: true })
  const license = new URL('../LICENSE', import.meta.url)
  copyFileSync(license, join(root, 'LICENSE'))
  for (const name of expected) {
    copyFileSync(new URL(name, source), join(extension, name))
  }
  for (const name of ['.env', '.DS_Store', 'private.key', 'config.json', 'backup.js', 'old.zip', 'icons/.hidden.png']) {
    writeFileSync(join(extension, name), 'fixture')
  }

  const pack = () => execFileSync(process.execPath, [script], { cwd: root })
  const entries = () => execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trim().split('\n').sort()
  pack()
  assert.deepEqual(entries(), [...expected, 'LICENSE'].sort())
  assert.deepEqual(execFileSync('unzip', ['-p', archive, 'LICENSE']), readFileSync(license))
  for (const name of expected) {
    assert.deepEqual(execFileSync('unzip', ['-p', archive, name]), readFileSync(join(extension, name)))
  }

  execFileSync('zip', ['-q', archive, 'backup.js'], { cwd: extension })
  assert.ok(entries().includes('backup.js'))
  pack()
  assert.deepEqual(entries(), [...expected, 'LICENSE'].sort())
  const previous = readFileSync(archive)
  rmSync(join(extension, manifest.background.service_worker))
  assert.notEqual(spawnSync(process.execPath, [script], { cwd: root }).status, 0)
  assert.deepEqual(readFileSync(archive), previous)
})
