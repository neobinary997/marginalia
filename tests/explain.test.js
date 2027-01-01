import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {JSDOM} from 'jsdom'

const source = file => readFileSync(new URL('../extension/' + file, import.meta.url), 'utf8')
const post = (id, text) => `<li><div role="article" data-href="/user/status/${id}">
  <article role="none"><div dir="auto" class="whitespace-pre-wrap" lang="en">${text}</div></article>
</div></li>`

function fixture(t, html, explain) {
  const {window} = new JSDOM(`<main><ul>${html}</ul></main>`, {
    url: 'https://x.com/user/status/1', runScripts: 'outside-only', pretendToBeVisual: true
  })
  t.after(() => window.close())
  const doc = window.document
  const shadows = new Map()
  const attach = window.Element.prototype.attachShadow
  window.Element.prototype.attachShadow = function (options) {
    const shadow = attach.call(this, options)
    shadows.set(this, shadow)
    return shadow
  }
  window.CSSStyleSheet.prototype.replaceSync = () => {}
  window.Range.prototype.getBoundingClientRect = () => new window.DOMRect(10, 100, 80, 20)
  const calls = []
  let notify
  window.chrome = {runtime: {onMessage: {addListener(fn) {notify=fn}}, async sendMessage(message) {
    if (message.type === 'appearance') return {ok:true, appearance:'auto'}
    calls.push(message)
    if (message.type === 'read') return {ok: true}
    if (message.type === 'translate') return {ok: true, value: '原文的中文译文'}
    if (message.type === 'explain') return explain(message)
    throw new Error('未知请求 ' + message.type)
  }}}
  const scripts = JSON.parse(source('manifest.json')).content_scripts[0].js.map(source)
  // jsdom 不能生成可信点击，保留真实按钮及其事件处理逻辑。
  window.eval(scripts.join('\n;').replaceAll('event.isTrusted', 'true'))
  const panel = host => {
    const shadow = shadows.get(host)
    assert.ok(shadow)
    return {
      get text() {
        const visible = shadow.firstElementChild.cloneNode(true)
        visible.querySelectorAll('[hidden]').forEach(el => el.remove())
        return visible.textContent
      },
      click(label) {
        const buttons = [...shadow.querySelectorAll('button')].filter(el =>
          !el.closest('[hidden]') && (el.getAttribute('aria-label') || el.textContent) === label)
        assert.equal(buttons.length, 1, label)
        buttons[0].click()
      },
      contains: selector => !!shadow.querySelector(selector)
    }
  }
  return {window, doc, panel, notify, requests: () => calls.filter(call => call.type !== 'read')}
}

test('主动解读主帖，按纯文本显示 AI 解读，独立收起和展开译文与解读', async t => {
  const value = '这里的 <b>agent</b> 是指智能体。'
  const page = fixture(t, post(1, 'An agent can use tools.'), () => ({ok: true, value}))
  const panel = page.panel(page.doc.querySelector('article x-reader-ui'))
  await delay(0)
  assert.deepEqual(page.requests(), [])
  panel.click('帮我理解')
  await delay(0)
  const [request] = page.requests()
  assert.equal(request.type, 'explain')
  assert.equal(request.item.text, 'An agent can use tools.')
  assert.ok(!request.force)
  assert.ok(panel.text.includes('AI 解读'))
  assert.ok(panel.text.includes(value))
  assert.ok(!panel.contains('b'))
  panel.click('翻译成中文')
  await delay(0)
  assert.ok(panel.text.includes('原文的中文译文'))
  assert.ok(panel.text.includes(value))
  panel.click('收起解读')
  assert.ok(!panel.text.includes(value))
  assert.ok(panel.text.includes('原文的中文译文'))
  panel.click('展开解读')
  panel.click('收起译文')
  assert.ok(panel.text.includes(value))
  assert.ok(!panel.text.includes('原文的中文译文'))
  panel.click('展开译文')
  assert.ok(panel.text.includes('原文的中文译文'))
  assert.deepEqual(page.requests().map(call => call.type), ['explain', 'translate'])
})

test('解读回复时携带上文，重新解读失败保留旧解读和译文', async t => {
  const page = fixture(t, post(1, 'The model failed again.') + post(2, 'Great job!'), message =>
    message.force ? {ok: false, error: '服务暂时不可用'} : {ok: true, value: '这里可能是在反讽。'})
  const reply = page.panel(page.doc.querySelectorAll('article x-reader-ui')[1])
  await delay(0)
  reply.click('翻译成中文')
  await delay(0)
  reply.click('帮我理解')
  await delay(0)
  const [, request] = page.requests()
  assert.equal(request.item.id, '2')
  assert.equal(request.item.context.parent, 'The model failed again.')
  reply.click('更多操作')
  reply.click('重新解读')
  await delay(0)
  assert.deepEqual(page.requests().map(call => call.type), ['translate', 'explain', 'explain'])
  assert.equal(page.requests()[2].force, true)
  assert.ok(reply.text.includes('服务暂时不可用'))
  assert.ok(reply.text.includes('这里可能是在反讽。'))
  assert.ok(reply.text.includes('原文的中文译文'))
})

test('划词解读只发送选中内容和相关语境，收起后可重新展开', async t => {
  const page = fixture(t, post(1, 'The agent can call tools.'), () => ({ok: true, value: '智能体'}))
  const {window, doc} = page
  const text = doc.querySelector('[lang=en]').firstChild
  const range = doc.createRange()
  range.setStart(text, 4)
  range.setEnd(text, 9)
  window.getSelection().addRange(range)
  doc.dispatchEvent(new window.KeyboardEvent('keyup', {key: 'Shift', bubbles: true}))
  const popup = page.panel(doc.querySelector('body > x-reader-ui'))
  assert.deepEqual(page.requests(), [])
  popup.click('帮我理解')
  await delay(0)
  const [request] = page.requests()
  assert.equal(request.type, 'explain')
  assert.equal(request.item.kind, 'selection')
  assert.equal(request.item.text, 'agent')
  assert.equal(request.item.context.before, 'The ')
  assert.equal(request.item.context.after, ' can call tools.')
  assert.ok(popup.text.includes('AI 解读'))
  popup.click('帮我理解')
  popup.click('帮我理解')
  assert.ok(popup.text.includes('智能体'))
  assert.equal(page.requests().length, 1)
  popup.click('翻译')
  await delay(0)
  assert.ok(popup.text.includes('原文的中文译文'))
  assert.ok(!popup.text.includes('智能体'))
  popup.click('帮我理解')
  assert.ok(popup.text.includes('智能体'))
  assert.equal(page.requests().length, 2)
  page.notify({type:'appearance', appearance:'dark'})
  assert.ok(popup.contains('.selection[data-theme=dark]'))
  popup.click('关闭')
  assert.equal(doc.querySelector('body > x-reader-ui'), null)
  // 点击帖内工具栏时，浏览器仍可能保留原选区。
  doc.querySelector('article x-reader-ui').dispatchEvent(new window.MouseEvent('pointerup', {bubbles:true,button:0}))
  await new Promise(resolve => window.requestAnimationFrame(resolve))
  assert.equal(doc.querySelector('body > x-reader-ui'), null)
})

test('X 上操作帖内翻译和固定第二个划词结果时，旧浮窗仍独立保留', async t => {
  const page = fixture(t, post(1, 'The agent can call tools.'), () => ({ok:true,value:'智能体'}))
  const {doc,window} = page
  const select = (start, end) => {
    const range = doc.createRange()
    const text = doc.querySelector('[lang=en]').firstChild
    range.setStart(text,start)
    range.setEnd(text,end)
    window.getSelection().removeAllRanges()
    window.getSelection().addRange(range)
    doc.dispatchEvent(new window.KeyboardEvent('keyup',{key:'Shift'}))
    return doc.querySelector('body > x-reader-ui:last-child')
  }
  const first = select(4,9)
  page.panel(first).click('帮我理解')
  page.panel(first).click('固定浮窗')
  const inline = doc.querySelector('article x-reader-ui')
  inline.dispatchEvent(new window.MouseEvent('pointerdown',{bubbles:true}))
  page.panel(inline).click('翻译成中文')
  await delay(0)
  assert.ok(first.isConnected)
  assert.ok(page.panel(first).text.includes('智能体'))
  assert.ok(page.panel(inline).text.includes('原文的中文译文'))
  const second = select(19,24)
  assert.notEqual(second,first)
  page.panel(second).click('固定浮窗')
  assert.ok(first.isConnected && second.isConnected)
  assert.equal(doc.querySelectorAll('body > x-reader-ui').length,2)
  assert.ok(page.panel(first).text.includes('原文agent'))
  assert.ok(page.panel(second).text.includes('原文tools'))
  assert.ok(!page.panel(inline).contains('.source'))
  page.notify({type:'appearance', appearance:'dark'})
  for (const host of [first,second]) assert.ok(page.panel(host).contains('.selection[data-theme=dark]'))
  page.panel(first).click('关闭')
  assert.ok(!first.isConnected && second.isConnected)
  page.panel(second).click('翻译')
  await delay(0)
  assert.equal(page.requests().at(-1).item.text,'tools')
  assert.deepEqual(page.requests().map(call=>call.type), ['explain','translate','translate'])
})

test('原文被替换后，旧请求的解读不会显示在新内容下', async t => {
  const pending = Promise.withResolvers()
  const page = fixture(t, post(1, 'Old text'), () => pending.promise)
  const article = page.doc.querySelector('article')
  await delay(0)
  page.panel(article.querySelector('x-reader-ui')).click('帮我理解')
  article.querySelector('[lang=en]').textContent = 'New text'
  await delay(100)
  pending.resolve({ok: true, value: '旧内容的解读'})
  await delay(0)
  assert.ok(!page.panel(article.querySelector('x-reader-ui')).text.includes('旧内容的解读'))
  assert.equal(page.requests().length, 1)
})

test('划词时切换任务不被迟到的解读打断，重复切换不发新请求', async t => {
  const pending = Promise.withResolvers()
  const page = fixture(t, post(1, 'Model latency'), () => pending.promise)
  const {window, doc} = page
  const range = doc.createRange()
  range.selectNodeContents(doc.querySelector('[lang=en]'))
  window.getSelection().addRange(range)
  doc.dispatchEvent(new window.KeyboardEvent('keyup', {key:'Shift'}))
  const popup = page.panel(doc.querySelector('body > x-reader-ui'))
  popup.click('帮我理解')
  popup.click('翻译')
  pending.resolve({ok:true, value:'较晚到达的解读'})
  await delay(0)
  assert.ok(popup.text.includes('原文的中文译文'))
  assert.ok(!popup.text.includes('较晚到达的解读'))
  popup.click('帮我理解')
  assert.ok(popup.text.includes('较晚到达的解读'))
  assert.deepEqual(page.requests().map(call=>call.type), ['explain','translate'])
  popup.click('重新解读')
  assert.equal(page.requests().at(-1).force, true)
  await delay(0)
})

test('同一时间只展开一处更多操作，修改外观不重新请求译文或解读', async t => {
  const page = fixture(t,post(1,'A')+post(2,'B'),()=>({ok:true,value:'解释'}))
  const [first,second] = [...page.doc.querySelectorAll('article x-reader-ui')].map(page.panel)
  first.click('翻译成中文')
  second.click('帮我理解')
  await delay(0)
  first.click('更多操作')
  assert.ok(first.text.includes('重新翻译'))
  assert.ok(!first.text.includes('重新解读'))
  second.click('更多操作')
  assert.ok(!first.text.includes('重新翻译'))
  assert.ok(second.text.includes('重新解读'))
  page.notify({type:'appearance',appearance:'dark'})
  assert.ok(second.contains('.note[data-theme=dark]'))
  assert.deepEqual(page.requests().map(call=>call.type),['translate','explain'])
})

test('译读模式只自动翻译，解读需要另行点击', async t => {
  const page = fixture(t, post(1, 'Topic') + post(2, 'Reply'), () => ({ok: true, value: '解读内容'}))
  page.window.Element.prototype.getBoundingClientRect = () => new page.window.DOMRect(10, 100, 500, 50)
  const panel = page.panel(page.doc.querySelector('article x-reader-ui'))
  panel.click('译读本帖')
  await delay(150)
  assert.deepEqual(page.requests().map(call => call.type), ['translate', 'translate'])
  panel.click('帮我理解')
  await delay(0)
  assert.deepEqual(page.requests().map(call => call.type), ['translate', 'translate', 'explain'])
  assert.ok(panel.text.includes('解读内容'))
})

test('暂存主帖可用于回复解读、划词和手动翻译，不带入推荐区或退出后的请求', async t => {
  const page = fixture(t, post(1, 'Topic') + post(2, 'Is this real?') +
    '<li><h2>More</h2></li>' + post(3, 'Other topic'), () => ({ok: true, value: '解读'}))
  const {doc, window} = page
  const [main, reply, other] = [...doc.querySelectorAll('article x-reader-ui')].map(page.panel)
  main.click('译读本帖')
  const controls = page.panel(doc.querySelector('body > x-reader-ui'))
  controls.click('暂停')
  doc.querySelector('li').remove()
  reply.click('帮我理解')
  other.click('帮我理解')
  reply.click('翻译成中文')
  const range = doc.createRange()
  const text = doc.querySelector('[lang=en]').firstChild
  range.setStart(text, 3)
  range.setEnd(text, 7)
  window.getSelection().addRange(range)
  doc.dispatchEvent(new window.KeyboardEvent('keyup', {key: 'Shift', bubbles: true}))
  page.panel(doc.querySelector('body > x-reader-ui:last-child')).click('帮我理解')
  await delay(0)
  const [explain, unrelated, translation, selection] = page.requests()
  assert.equal(explain.item.context.thread, 'Topic')
  assert.equal(unrelated.item.context.thread, undefined)
  assert.equal(translation.item.context.thread, 'Topic')
  assert.equal(selection.item.context.thread, 'Topic')
  assert.equal(selection.item.context.before, 'Is ')
  controls.click('退出')
  assert.equal(doc.querySelector('body > x-reader-ui'), null)
  reply.click('更多操作')
  reply.click('重新翻译')
  assert.equal(page.requests().at(-1).item.context.thread, undefined)
})
