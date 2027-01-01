import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {JSDOM} from 'jsdom'

const html = readFileSync(new URL('../extension/options.html', import.meta.url), 'utf8')
const settle = () => new Promise(resolve => setImmediate(resolve))
let instance = 0

async function popup(t, initial = {}) {
  const {window} = new JSDOM(html)
  const doc = window.document
  const settings = {enabled: false, blocked: [], hostname: 'docs.example.org', kind: 'web', ...initial}
  const requests = []
  const changes = []
  let granted = false
  t.after(() => {
    window.close()
    delete globalThis.document
    delete globalThis.chrome
  })
  globalThis.document = doc
  globalThis.chrome = {
    storage: {local: {async get() { return {} }}},
    permissions: {async request({origins}) {
      requests.push(origins)
      return granted
    }},
    runtime: {async sendMessage(message) {
      if (message.type === 'count') return {count: 0}
      if (message.type === 'setSites') {
        changes.push(message)
        if ('enabled' in message) settings.enabled = message.enabled
        else if (message.blocked) settings.blocked.push(message.hostname)
        else settings.blocked = settings.blocked.filter(host => host !== message.hostname)
      }
      return {ok: true, ...settings}
    }}
  }
  await import('../extension/options.js?instance=' + ++instance)
  await settle()
  const get = selector => doc.querySelector(selector)
  const click = async selector => {
    get(selector).click()
    await settle()
  }
  return {get, click, requests, changes, grant() { granted = true }}
}

test('首次开启直接申请全站权限，拒绝时保持关闭，关闭时不再申请', async t => {
  const {get, click, requests, changes, grant} = await popup(t)
  const toggle = get('#webToggle')
  toggle.click()
  assert.deepEqual(requests, [['https://*/*', 'http://*/*']])
  await settle()
  assert.equal(toggle.getAttribute('aria-checked'), 'false')
  assert.match(get('#sitesStatus').textContent, /未授权/)
  assert.deepEqual(changes, [])
  grant()
  await click('#webToggle')
  assert.equal(toggle.getAttribute('aria-checked'), 'true')
  assert.equal(get('#currentSite').hidden, false)
  assert.equal(get('#sitesStatus').textContent, '')
  await click('#webToggle')
  assert.equal(toggle.getAttribute('aria-checked'), 'false')
  assert.equal(get('#currentSite').hidden, true)
  assert.equal(requests.length, 2)
  assert.deepEqual(changes, [{type: 'setSites', enabled: true}, {type: 'setSites', enabled: false}])
})

test('按完整主机名禁用和恢复，列表可恢复其他网站', async t => {
  const {get, click, changes, requests} = await popup(t, {enabled: true, blocked: ['example.org']})
  const toggle = get('#siteToggle')
  assert.equal(toggle.getAttribute('aria-checked'), 'true')
  await click('#siteToggle')
  assert.equal(toggle.getAttribute('aria-checked'), 'false')
  assert.equal(get('#blockedCount').textContent, '2')
  await click('#blockedSites summary')
  assert.ok(get('#blockedSites').open)
  await click('#blockedList button')
  assert.equal(toggle.getAttribute('aria-checked'), 'false')
  await click('#blockedList button')
  assert.equal(toggle.getAttribute('aria-checked'), 'true')
  assert.equal(get('#blockedSites').hidden, true)
  assert.deepEqual(requests, [])
  assert.deepEqual(changes, [
    {type: 'setSites', hostname: 'docs.example.org', blocked: true},
    {type: 'setSites', hostname: 'example.org', blocked: false},
    {type: 'setSites', hostname: 'docs.example.org', blocked: false}
  ])
})

test('X 和受限页面显示说明，隐藏当前站点开关', async t => {
  for (const [kind, note] of [['x', /X 和 Twitter/], ['unsupported', /不支持/]]) {
    await t.test(kind, async t => {
      const {get} = await popup(t, {kind, enabled: true})
      assert.ok(get('#currentSite').hidden)
      assert.match(get('#siteNote').textContent, note)
    })
  }
})

test('站点设置读取失败时仍可编辑模型和外观', async t => {
  const {get} = await popup(t, {ok: false, error: '读取失败'})
  assert.ok(get('#sites').disabled)
  assert.equal(get('#sitesStatus').textContent, '读取失败')
  assert.equal(get('#fields').disabled, false)
  assert.equal(get('#appearance').disabled, false)
})
