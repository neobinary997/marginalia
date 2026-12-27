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
    button { padding:0; background:none; border:0; font:500 13px/24px system-ui,sans-serif;
      color:color-mix(in srgb,#1d9bf0 76%,currentColor); cursor:pointer; }
    button:hover { text-decoration:underline; }
    button:focus-visible { outline:2px solid currentColor; outline-offset:2px; border-radius:3px; }
    button:disabled { opacity:.7; cursor:progress; }
    .result { white-space:pre-wrap; overflow-wrap:anywhere; user-select:text; }
    .result:not(:empty) { margin:4px 0 6px; padding:1px 0 1px 11px; border-left:2px solid #1d9bf080; }
    .error { font-size:13px; color:inherit; overflow-wrap:anywhere; }
  `)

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
    bar.className = 'tools'
    result.className = 'result'
    result.setAttribute('aria-live', 'polite')
    error.className = 'error'
    error.setAttribute('role', 'status')
    box.append(bar, result, error)
    shadow.append(box)
    for (const event of ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'keydown', 'keyup']) {
      box.addEventListener(event, e => e.stopPropagation())
    }

    let value = ''
    let closed = false
    let busy = false
    let sequence = 0
    function button(label, action, disabled = false) {
      const el = document.createElement('button')
      el.type = 'button'
      el.textContent = label
      el.disabled = disabled
      el.addEventListener('click', event => {
        event.preventDefault()
        if (event.isTrusted) action()
      })
      bar.append(el)
    }

    function render(message = '') {
      bar.replaceChildren()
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
      if (message) button('设置', () => send({type: 'settings'}).catch(e => render(e.message)))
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
        render()
      }
      let response
      try {
        const payload = active && node ? {...item, context: contextFor(node)} : item
        response = await send({type: active ? 'translate' : 'read', item: payload, force})
      } catch (e) {
        response = {warning: e.message}
      }
      if (!host.isConnected || sequence !== token) return
      busy = false
      if (response.value) {
        value = response.value
        closed = false
      }
      render(response.warning)
    }

    if (popup) {
      box.className = 'popup ' + theme
      box.setAttribute('role', 'dialog')
      box.setAttribute('aria-label', '旁译 · 划词翻译')
      box.addEventListener('keydown', event => {
        if (event.key === 'Escape') dismiss()
      })
      Object.assign(host.style, {position: 'fixed', zIndex: '2147483647', width: 'max-content'})
      document.body.append(host)
    } else {
      host.style.color = getComputedStyle(node).color
      node.after(host)
      load(false)
    }
    render()
    return {host, item}
  }

  function same(a, b) {
    return a && b && a.kind === b.kind && a.id === b.id && a.text === b.text
  }

  const dirty = new Set()
  function flush() {
    scanTimer = null
    for (const [node, current] of panels) {
      if (!node.isConnected || !node.matches(units) || node.nextElementSibling !== current.host) {
        current.host.remove()
        panels.delete(node)
        if (node.isConnected && node.matches(units)) dirty.add(node)
      }
    }
    for (const node of dirty) {
      if (!node.isConnected || !node.matches(units)) continue
      const item = describe(node)
      const current = panels.get(node)
      if (same(current?.item, item)) continue
      current?.host.remove()
      panels.delete(node)
      if (item) panels.set(node, panel(item, node))
    }
    dirty.clear()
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
  function selectionTheme(range) {
    const start = range.startContainer
    const el = start.nodeType === 1 ? start : start.parentElement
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
    const item = selection(range, text)
    if (!item) return
    dismiss()
    floating = panel(item, null, range.getBoundingClientRect(), selectionTheme(range))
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
    dismiss()
    for (const current of panels.values()) current.host.remove()
    panels.clear()
    collect(document)
    flush()
  })
})()
