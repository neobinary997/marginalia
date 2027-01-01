import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {JSDOM} from 'jsdom'

const scripts = ['web.js','ui.js','content.js'].map(file =>
  readFileSync(new URL('../extension/' + file, import.meta.url), 'utf8')).join('\n;')

function fixture(t, html) {
  const {window} = new JSDOM(html, {url:'https://docs.example.org/guide', runScripts:'outside-only', pretendToBeVisual:true})
  t.after(() => window.close())
  const doc = window.document
  const messages = [], listeners = new Set(), shadows = new WeakMap()
  const attach = window.Element.prototype.attachShadow
  window.Element.prototype.attachShadow = function (options) {
    const shadow = attach.call(this, options)
    shadows.set(this,shadow)
    return shadow
  }
  window.CSSStyleSheet.prototype.replaceSync = () => {}
  window.Range.prototype.getBoundingClientRect = () => new window.DOMRect(40, 50, 100, 20)
  window.chrome = {runtime:{
    onMessage: {addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn)},
    async sendMessage(msg) {
      if (msg.type === 'appearance') return {ok:true, appearance:'light'}
      messages.push(msg)
      return {ok:true, value:msg.type === 'translate' ? '译文' : '解释'}
    }
  }}
  const inject = async () => {
    window.eval(scripts.replaceAll('event.isTrusted','true'))
    await new Promise(resolve => setImmediate(resolve))
  }
  const select = (selector, end) => {
    const range = doc.createRange()
    range.selectNodeContents(doc.querySelector(selector))
    if (end) range.setEndAfter(doc.querySelector(end))
    window.getSelection().removeAllRanges()
    window.getSelection().addRange(range)
    doc.dispatchEvent(new window.KeyboardEvent('keyup', {key:'Shift'}))
  }
  const popup = () => shadows.get(doc.querySelector('x-reader-ui'))
  const click = label => [...popup().querySelectorAll('button')].find(button => button.textContent === label).click()
  const notify = type => listeners.forEach(fn => fn({type}))
  return {window, doc, messages, listeners, inject, select, popup, click, notify}
}

test('普通网页仅划词，重复注入不叠加，点击后才发送选区和可见段落语境', async t => {
  const page = fixture(t, '<article><div data-testid="tweetText">Not a post</div><p>Agent vs <em>Agent</em> in <b>AI</b><span hidden>secret</span><span style="display:none">hidden</span><textarea>editor</textarea></p></article>')
  await page.inject()
  await page.inject()
  assert.equal(page.listeners.size, 1)
  assert.equal(page.popup(), undefined)
  page.select('em')
  assert.equal(page.messages.length, 0)
  assert.match(page.popup().textContent,/翻译帮我理解/)
  page.click('翻译')
  page.click('帮我理解')
  assert.deepEqual(page.messages.map(m => m.type), ['translate','explain'])
  for (const {item} of page.messages) {
    assert.deepEqual({...item.context}, {before:'Agent vs ',after:' in AI'})
    assert.equal(item.text, 'Agent')
    assert.equal(item.kind, 'selection')
  }
  page.notify('cleared')
  assert.equal(page.popup(), undefined)
  page.select('em')
  assert.ok(page.popup())
  page.notify('disableWeb')
  assert.equal(page.listeners.size, 0)
  page.select('em')
  assert.equal(page.popup(), undefined)
  await page.inject()
  page.select('em')
  assert.ok(page.popup())
})

test('跳过编辑区、密码框、跨编辑区选区，跨段时不附加语境', async t => {
  const page = fixture(t, '<p><b>start</b> <span contenteditable>edit</span> <i>end</i></p><p><u>next</u></p><input type="password">')
  await page.inject()
  page.select('span')
  assert.equal(page.popup(), undefined)
  page.select('b','i')
  assert.equal(page.popup(), undefined)
  page.doc.querySelector('input').focus()
  page.select('i')
  assert.equal(page.popup(), undefined)
  page.doc.querySelector('input').blur()
  page.select('i','u')
  page.click('翻译')
  assert.deepEqual({...page.messages[0].item.context}, {})
})

test('动态加载的段落只取选区前后各 450 字符，Esc 关闭浮窗', async t => {
  const page = fixture(t, '<main></main>')
  await page.inject()
  page.doc.querySelector('main').innerHTML = '<p>' + 'A'.repeat(500) + '<b>phrase</b>' + 'B'.repeat(500) + '</p>'
  page.select('b')
  page.click('帮我理解')
  const {before,after} = page.messages[0].item.context
  assert.equal(before,'A'.repeat(450))
  assert.equal(after,'B'.repeat(450))
  page.doc.dispatchEvent(new page.window.KeyboardEvent('keyup',{key:'Escape'}))
  assert.equal(page.popup(), undefined)
})

test('折叠内容、透明文字和隐藏容器不进入划词语境', async t => {
  const page = fixture(t, '<div>Visible <b>Agent</b><details><summary>More</summary><span>private</span></details><span style="opacity:0">secret</span><span style="content-visibility:hidden">hidden</span> end</div>')
  await page.inject()
  page.select('b')
  page.click('翻译')
  assert.deepEqual({...page.messages[0].item.context}, {before:'Visible ', after:' end'})
})
