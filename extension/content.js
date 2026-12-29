(() => {
  const {units, article, describe, contextFor, selection} = xReader
  const panels = new Map()
  let floating
  let scanTimer

  const styles = new CSSStyleSheet()
  styles.replaceSync(`
    :host { display:block; text-align:left; direction:ltr; min-width:0; }
    section { font:15px/1.55 system-ui,sans-serif; color:inherit; cursor:auto; }
    section.popup { background:Canvas; color:CanvasText; color-scheme:light dark;
      box-shadow:0 8px 26px #17253126,0 2px 5px #1725310d; border:1px solid #8796a74d; border-radius:13px;
      padding:8px 13px; max-width:min(370px,82vw); max-height:45vh; overflow:auto; }
    section.popup.dark { background:#1b2733; color:#f2f6fb; color-scheme:dark; }
    section.popup.light { background:white; color:#102030; color-scheme:light; }
    .tools { display:flex; gap:14px; align-items:center; flex-wrap:wrap; min-height:25px; }
    section.reading { border-radius:24px; padding:8px 17px; font-size:13px; font-weight:500;
      font-variant-numeric:tabular-nums; user-select:none; }
    .reading span::before { content:''; display:inline-block; width:7px; height:7px; margin:0 7px 2px 0;
      background:#1d9bf0; border-radius:50%; }
    .reading button:last-child { color:inherit; }
    button { padding:0; background:none; border:0; font:500 13px/24px system-ui,sans-serif;
      color:color-mix(in srgb,#1d9bf0 76%,currentColor); cursor:pointer; }
    button:hover { text-decoration:underline; }
    button:focus-visible { outline:2px solid currentColor; outline-offset:2px; border-radius:3px; }
    button:disabled { opacity:.7; cursor:progress; }
    .result { white-space:pre-wrap; overflow-wrap:anywhere; user-select:text; }
    .result:not(:empty) { margin:4px 0 6px; padding:1px 0 1px 11px; border-left:2px solid #1d9bf080; }
    .note { margin:6px 0 9px; padding:9px 13px 11px; border-radius:12px;
      background:color-mix(in srgb,#199989 8%,transparent); font-size:14px; }
    .note header { display:flex; align-items:center; gap:9px; margin-bottom:4px; font-size:13px; }
    .note strong { color:color-mix(in srgb,#079d88 56%,currentColor); }
    .note small { opacity:.75; font-size:12px; }
    .note button { margin-left:auto; }
    .note p { margin:0; white-space:pre-wrap; overflow-wrap:anywhere; user-select:text; line-height:1.65; }
    .note .error { margin-top:4px; }
    .error { font-size:13px; color:inherit; overflow-wrap:anywhere; }
  `)
  const reading = createReadingMode(panels, styles, themeFor, dismiss)

  async function send(message) {
    let response
    try {
      response = await chrome.runtime.sendMessage(message)
    } catch {
      throw new Error('扩展连接已断开，请刷新页面。')
    }
    if (!response?.ok) throw new Error(response?.error || '操作失败，请重试。')
    return response
  }

  function panel(item, node, rect, theme) {
    const popup = !node
    const host = document.createElement('x-reader-ui')
    const shadow = host.attachShadow({mode: 'closed'})
    shadow.adoptedStyleSheets = [styles]
    const box = document.createElement('section')
    box.lang = 'zh-CN'
    const bar = document.createElement('div')
    const result = document.createElement('div')
    const error = document.createElement('div')
    const note = document.createElement('div')
    note.className = 'note'
    note.setAttribute('aria-live', 'polite')
    bar.className = 'tools'
    result.className = 'result'
    result.setAttribute('aria-live', 'polite')
    error.className = 'error'
    error.setAttribute('role', 'status')
    box.append(bar, result, error, note)
    shadow.append(box)
    for (const event of ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'keydown', 'keyup']) {
      box.addEventListener(event, e => e.stopPropagation())
    }

    let value = ''
    let closed = false
    let busy = false
    let checked = false
    let entry
    let sequence = 0
    let message = ''
    const explanation = {value: '', warning: '', busy: false, open: false}
    function button(label, action, disabled = false, parent = bar) {
      const el = document.createElement('button')
      el.type = 'button'
      el.textContent = label
      el.disabled = disabled
      el.addEventListener('click', event => {
        event.preventDefault()
        if (event.isTrusted) action()
      })
      parent.append(el)
      return el
    }

    function updateEntry() {
      if (node && reading.available(node)) {
        if (!entry) {
          entry = button('译读本帖', () => reading.start(node))
          entry.title = '随滚动翻译本帖及回复，每批最多 20 条，缓存不占额度'
        }
      } else {
        entry?.remove()
        entry = undefined
      }
    }

    function payload() {
      return node ? {...item, context: contextFor(node, reading.scope)} : item
    }

    async function explain(force = false) {
      if (explanation.busy) return
      explanation.busy = explanation.open = true
      explanation.warning = ''
      render()
      try {
        const response = await send({type: 'explain', item: payload(), force})
        explanation.value = response.value
        explanation.warning = response.warning
      } catch (e) {
        explanation.warning = e.message
      }
      explanation.busy = false
      if (host.isConnected && (!node || same(describe(node), item))) render()
    }

    function renderExplanation() {
      const {open, busy, value, warning} = explanation
      note.hidden = !open
      if (!open && !value && !busy) {
        const trigger = button('帮我理解', () => explain())
        trigger.title = '用 AI 解释术语和语境，未缓存时会单独请求模型'
      } else {
        const toggle = button(open ? '收起解读' : '展开解读', () => {
          explanation.open = !open
          render()
        })
        toggle.setAttribute('aria-expanded', String(open))
      }
      if (!open) return note.replaceChildren()
      const header = document.createElement('header')
      const title = document.createElement('strong')
      title.textContent = 'AI 解读'
      const hint = document.createElement('small')
      hint.textContent = '仅供参考'
      header.append(title, hint)
      if (busy) button('解读中…', null, true, header)
      else button(value ? '重新解读' : '重试解读', () => explain(!!value), false, header)
      const text = document.createElement('p')
      text.textContent = value
      note.replaceChildren(header, text)
      if (warning) {
        const detail = document.createElement('div')
        detail.className = 'error'
        detail.textContent = warning
        note.append(detail)
      }
    }

    function render() {
      bar.replaceChildren()
      entry = undefined
      result.textContent = closed ? '' : value
      error.textContent = message
      if (busy) button('翻译中…', null, true)
      else if (value) {
        button(closed ? '展开译文' : '收起译文', () => { closed = !closed; render() })
        button('重新翻译', () => load(true, true))
      } else {
        const partial = node?.querySelector('button, [data-testid="tweet-text-show-more-link"]')
        button(message ? '重试' : popup ? '翻译选中内容' : partial ? '翻译可见部分' : '翻译成中文', () => load(true))
      }
      renderExplanation()
      if (message || (explanation.open && explanation.warning)) {
        button('设置', () => send({type: 'settings'}).catch(e => {
          message = e.message
          render()
        }))
      }
      updateEntry()
      if (popup) {
        button('关闭', dismiss)
        const {width, height} = host.getBoundingClientRect()
        const left = Math.max(8, Math.min(rect.left, innerWidth - width - 10))
        const top = rect.bottom + height + 12 < innerHeight ? rect.bottom + 7 : Math.max(8, rect.top - height - 7)
        Object.assign(host.style, {left: left + 'px', top: top + 'px'})
      }
    }

    async function load(active, force = false) {
      const token = ++sequence
      if (active) {
        busy = true
        message = ''
        render()
      }
      let response
      try {
        response = await send({type: active ? 'translate' : 'read', item: active ? payload() : item, force})
      } catch (e) {
        response = {warning: e.message}
      }
      if (!host.isConnected || sequence !== token) return response
      checked = true
      busy = false
      if (response.value) {
        value = response.value
        closed = false
      }
      message = response.warning || ''
      render()
      if (node) reading.schedule()
      return response
    }

    if (popup) {
      box.className = 'popup ' + theme
      box.setAttribute('role', 'dialog')
      box.setAttribute('aria-label', '旁译 · 划词翻译与解读')
      box.addEventListener('keydown', event => {
        if (event.key === 'Escape') dismiss()
      })
      Object.assign(host.style, {position: 'fixed', zIndex: '2147483647', width: 'max-content'})
      document.body.append(host)
    } else {
      host.style.color = getComputedStyle(node).color
      node.after(host)
      reading.observe(node, item)
      load(false)
    }
    render()
    return {host, item, updateEntry, ready: () => checked && !busy && !value, translate: () => load(true)}
  }

  function same(a, b) {
    return a && b && a.kind === b.kind && a.id === b.id && a.text === b.text
  }

  const dirty = new Set()
  function flush() {
    scanTimer = null
    for (const [node, current] of panels) {
      if (!node.isConnected || !node.matches(units) || node.nextElementSibling !== current.host) {
        reading.unobserve(node)
        current.host.remove()
        panels.delete(node)
        if (node.isConnected && node.matches(units)) dirty.add(node)
      }
    }
    for (const node of dirty) {
      if (!node.isConnected || !node.matches(units)) continue
      const item = describe(node)
      const current = panels.get(node)
      if (same(current?.item, item)) {
        current.updateEntry()
        continue
      }
      reading.unobserve(node)
      current?.host.remove()
      panels.delete(node)
      if (item) panels.set(node, panel(item, node))
    }
    dirty.clear()
    reading.schedule()
  }

  function collect(root) {
    if (root.matches?.(units)) dirty.add(root)
    root.querySelectorAll?.(units).forEach(node => dirty.add(node))
  }
  const observer = new MutationObserver(changes => {
    let removed = false
    for (const change of changes) {
      const element = change.target.nodeType === 1 ? change.target : change.target.parentElement
      if (!element) continue
      for (const child of change.addedNodes) if (child.nodeType === 1) collect(child)
      if (change.removedNodes.length) removed = true
      const unit = element.closest(units)
      if (unit) dirty.add(unit)
      else if (change.type === 'attributes' || [...change.addedNodes].some(n => n.nodeName === 'A' || n.nodeName === 'TIME')) {
        collect(element.closest(article) || element)
      }
    }
    if ((dirty.size || removed) && !scanTimer) scanTimer = setTimeout(flush, 55)
  })
  observer.observe(document.body, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['data-href', 'href', 'lang', 'data-testid']
  })
  collect(document)
  flush()

  function dismiss() {
    floating?.host.remove()
    floating = undefined
  }

  // X's chosen theme can differ from the OS theme used by the toolbar.
  function themeFor(el) {
    const color = getComputedStyle(el.closest(units) || el).color
    const rgb = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/)
    if (!rgb) return ''
    const [, r, g, b] = rgb
    return r * 0.21 + g * 0.72 + b * 0.07 > 155 ? 'dark' : 'light'
  }

  function showSelection() {
    const selected = getSelection()
    const text = selected?.toString().trim()
    if (!text || !selected.rangeCount || selected.isCollapsed) return
    const range = selected.getRangeAt(0)
    const item = selection(range, text, reading.scope)
    if (!item) return
    dismiss()
    const start = range.startContainer
    floating = panel(item, null, range.getBoundingClientRect(), themeFor(start.nodeType === 1 ? start : start.parentElement))
  }
  document.addEventListener('pointerdown', e => {
    if (e.target !== floating?.host) dismiss()
  }, true)
  document.addEventListener('pointerup', e => {
    if (e.button === 0 && e.target !== floating?.host) requestAnimationFrame(showSelection)
  }, true)
  document.addEventListener('keyup', e => {
    if (e.key === 'Escape') dismiss()
    else if (e.key === 'Shift') showSelection()
  })
  window.addEventListener('scroll', dismiss, {passive: true})
  window.addEventListener('resize', dismiss)
  chrome.runtime.onMessage.addListener(message => {
    if (message.type !== 'cleared') return
    reading.exit()
    dismiss()
    for (const current of panels.values()) current.host.remove()
    panels.clear()
    collect(document)
    flush()
  })
})()
