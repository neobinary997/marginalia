import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setImmediate as settle} from 'node:timers/promises'
import {JSDOM} from 'jsdom'

const script = readFileSync(new URL('../extension/time.js', import.meta.url), 'utf8')
const post = (id, timestamp, label = '7h') => `<article>
  <a href="/user/status/${id}" aria-label="${label}"><time datetime="${timestamp}">${label}</time></a>
</article>`

function fixture(t, html, zone = 'Asia/Shanghai') {
  const {window} = new JSDOM('<main>' + html + '</main>', {
    url: 'https://x.com/user/status/1', runScripts: 'outside-only'
  })
  t.after(() => window.close())
  // 模拟浏览器默认时区，同时保留脚本显式指定的 UTC。
  window.Intl.DateTimeFormat = class extends Intl.DateTimeFormat {
    constructor(locale, options) {
      super(locale, {timeZone: zone, ...options})
    }
  }
  return {doc: window.document, start: () => window.eval(script), setZone(next) { zone = next }}
}

test('主帖和回复在原链接内显示上海时间，跨年午夜使用 00 点', t => {
  const {doc, start} = fixture(t, post(1, '2026-12-26T05:47:25.000Z', 'Dec 26') +
    post(2, '2026-12-31T16:00:09Z'))
  const times = [...doc.querySelectorAll('time')]
  const links = times.map(time => time.parentElement)
  const timestamps = times.map(time => time.dateTime)
  const expected = ['2026年12月26日 13:47', '2027年1月1日 00:00']
  start()
  for (const [index, time] of times.entries()) {
    assert.equal(doc.querySelectorAll('time')[index], time)
    assert.equal(time.parentElement, links[index])
    assert.equal(links[index].getAttribute('href'), '/user/status/' + (index + 1))
    assert.equal(time.dateTime, timestamps[index])
    assert.equal(time.textContent, expected[index])
    assert.equal(links[index].getAttribute('aria-label'), expected[index])
  }
})

test('按浏览器时区转换带偏移量的时间，洛杉矶冬季和夏季使用各自的偏移量', t => {
  const {doc, start} = fixture(t, post(1, '2026-01-01T08:30:00+08:00') +
    post(2, '2026-07-01T08:30:00+08:00'), 'America/Los_Angeles')
  start()
  assert.deepEqual([...doc.querySelectorAll('time')].map(time => time.textContent),
    ['2025年12月31日 16:30', '2026年6月30日 17:30'])
})

test('在页面打开期间更改系统时区，重新获得焦点时更新原有时间', t => {
  const {doc, start, setZone} = fixture(t, post(1, '2026-12-26T05:47:25Z'))
  start()
  const time = doc.querySelector('time')
  assert.equal(time.textContent, '2026年12月26日 13:47')
  setZone('America/Los_Angeles')
  doc.defaultView.dispatchEvent(new doc.defaultView.Event('focus'))
  assert.equal(time.textContent, '2026年12月25日 21:47')
})

test('缺失、无效或没有时区的时间保留原文，文章外的日期也保留', t => {
  const {doc, start} = fixture(t, post(1, 'invalid') + post(2, '2026-12-26T05:47:25') +
    post(3, '2026-12-26') + post(4, '2026-13-01T00:00:00Z') + post(7, '2026-02-30T00:00:00Z') +
    '<article><a href="/user/status/5"><time>Now</time></a></article>' +
    '<a href="/user/status/6"><time datetime="2026-12-26T05:47:25Z">Dec 26</time></a>')
  const original = doc.querySelector('main').innerHTML
  start()
  assert.equal(doc.querySelector('main').innerHTML, original)
})

test('动态插入和节点复用后更新时间，X 刷新相对标签时恢复中文显示', async t => {
  const {doc, start} = fixture(t, '')
  start()
  doc.querySelector('main').insertAdjacentHTML('beforeend', post(1, '2026-12-26T05:47:25Z'))
  await settle()
  const time = doc.querySelector('time')
  const link = time.parentElement
  assert.equal(time.textContent, '2026年12月26日 13:47')
  link.setAttribute('href', '/user/status/2')
  time.dateTime = '2026-12-26T22:15:00Z'
  await settle()
  assert.equal(time.textContent, '2026年12月27日 06:15')
  time.firstChild.data = '1h'
  link.setAttribute('aria-label', '1 hour ago')
  await settle()
  assert.equal(time.textContent, '2026年12月27日 06:15')
  assert.equal(link.getAttribute('aria-label'), time.textContent)
  assert.equal(link.getAttribute('href'), '/user/status/2')
  time.removeAttribute('datetime')
  await settle()
  assert.equal(time.textContent, '1h')
  assert.equal(link.getAttribute('aria-label'), '1 hour ago')
})
