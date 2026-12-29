// The allowance belongs to one explicit click, in one tab and one discussion.
function createReadingMode(panels, themeFor, dismissSelection) {
  const {styles, icon, iconButton} = xReaderUI
  const limit = 20
  const parallel = 2
  let session
  let timer
  let path = location.pathname

  function updateEntries() {
    for (const panel of panels.values()) panel.updateEntry()
  }

  function exit() {
    if (!session) return
    clearTimeout(timer)
    timer = undefined
    session.observer?.disconnect()
    session.host.remove()
    session = undefined
    dismissSelection()
    updateEntries()
  }

  function routeChanged() {
    if (path === location.pathname) return
    path = location.pathname
    if (session) exit()
    else updateEntries()
  }

  function schedule() {
    routeChanged()
    if (session && (!session.host.isConnected || !session.scope.list.isConnected)) return exit()
    if (!session || session.paused || document.hidden || session.used >= limit || timer) return
    timer = setTimeout(pump, 50)
  }

  function positionBar() {
    if (!session) return
    const {scope, host} = session
    const side = innerWidth - scope.list.getBoundingClientRect().right >= 300
    Object.assign(host.style, side
      ? {right:'24px', left:'auto', bottom:'82px', transform:'none'}
      : {right:'auto', left:'50%', bottom:'16px', transform:'translateX(-50%)'})
  }

  function display(s) {
    const full = s.used >= limit
    let state = '译读中'
    if (s.paused) state = s.failed ? '出错已暂停' : '已暂停'
    if (full) state = s.pending ? '处理中' : '本批已满'
    s.label.textContent = state
    s.count.textContent = s.used + ' / ' + limit
    if (full) {
      s.action.classList.remove('round')
      s.action.removeAttribute('aria-label')
      s.action.removeAttribute('title')
      s.action.textContent = '继续 ' + limit + ' 条'
    } else {
      iconButton(s.action, s.paused ? 'play' : 'pause', s.paused ? '恢复' : '暂停')
    }
    s.action.disabled = full && s.pending > 0
  }

  function start(node) {
    routeChanged()
    const scope = xReader.discussion(node)
    if (!scope || session) return
    const host = document.createElement('x-reader-ui')
    Object.assign(host.style, {position:'fixed',
      zIndex:'2147483645', width:'max-content', maxWidth:'calc(100vw - 16px)'})
    const shadow = host.attachShadow({mode: 'closed'})
    shadow.adoptedStyleSheets = [styles]
    const box = document.createElement('section')
    box.lang = 'zh-CN'
    box.className = 'popup reading ' + themeFor(node)
    box.setAttribute('aria-label', '旁译 · 译读模式')
    const status = document.createElement('span')
    status.setAttribute('role', 'status')
    status.title = '本批新请求数，含处理中和失败的请求。缓存不计入。'
    const label = document.createElement('span')
    const count = document.createElement('small')
    status.append(label, count)
    const action = document.createElement('button')
    action.className = 'action'
    const stop = document.createElement('button')
    iconButton(stop, 'close', '退出')
    box.append(icon('lines'), status, action, stop)
    for (const type of ['click', 'pointerdown', 'pointerup', 'keydown', 'keyup']) {
      box.addEventListener(type, event => event.stopPropagation())
    }
    shadow.append(box)
    document.body.append(host)
    const s = session = {scope, host, box, label, count, action, used:0, pending:0, seen:new Set()}
    positionBar()
    action.addEventListener('click', event => {
      if (!event.isTrusted || s !== session) return
      if (s.used >= limit) {
        if (s.pending) return
        s.used = 0
        s.paused = false
      } else s.paused = !s.paused
      s.failed = false
      display(s)
      schedule()
    })
    stop.addEventListener('click', event => {
      if (event.isTrusted && s === session) exit()
    })
    if (window.IntersectionObserver) {
      s.observer = new IntersectionObserver(schedule)
      for (const element of panels.keys()) s.observer.observe(element)
    }
    updateEntries()
    display(s)
    schedule()
  }

  async function submit(s, panel) {
    // Reserve before yielding, even for failures. Only a confirmed cache hit
    // or a request shared with another reader can give a slot back.
    s.seen.add(panel.item.id)
    s.used++
    s.pending++
    display(s)
    const response = await panel.translate()
    if (session !== s) return
    s.pending--
    if (response.reused) s.used--
    if (!response.value) s.paused = s.failed = true
    display(s)
    schedule()
  }

  function pump() {
    timer = undefined
    routeChanged()
    const s = session
    if (!s || s.paused || document.hidden || s.pending >= parallel || s.used >= limit) return
    if (!s.host.isConnected || !s.scope.list.isConnected) return exit()
    const posts = xReader.discussionPosts(s.scope)
    const visible = []
    for (const [node, panel] of panels) {
      if (!panel.ready() || !node.isConnected || s.seen.has(panel.item.id)) continue
      const rect = node.getBoundingClientRect()
      if (rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth ||
          !rect.width || !rect.height || getComputedStyle(node).visibility !== 'visible') continue
      if (posts.has(node) && xReader.readable(node, panel.item)) visible.push({panel, top:rect.top})
    }
    for (const {panel} of visible.sort((a,b) => a.top - b.top)) {
      if (s.pending >= parallel || s.used >= limit) break
      if (!s.seen.has(panel.item.id)) submit(s, panel)
    }
  }

  window.navigation?.addEventListener('currententrychange', routeChanged)
  window.addEventListener('popstate', routeChanged)
  window.addEventListener('pagehide', exit)
  window.addEventListener('scroll', schedule, {passive:true})
  window.addEventListener('resize', () => { positionBar(); schedule() })
  document.addEventListener('visibilitychange', schedule)
  return {
    start, exit, schedule,
    refreshTheme() {
      if (session) session.box.className = 'popup reading ' + themeFor(session.scope.list.querySelector('article') || session.scope.list)
    },
    get scope() {
      if (path === location.pathname && session?.host.isConnected && session.scope.list.isConnected) {
        return session.scope
      }
    },
    available: node => !session && !!xReader.discussion(node),
    observe(node, item) {
      if (!session) return
      session.observer?.observe(node)
      // Refresh after an edit, expansion or remount, even while paused.
      const {scope} = session
      if (item.id !== scope.id) return
      const current = xReader.discussion(node)
      if (current?.list === scope.list) scope.thread = current.thread
    },
    unobserve: node => session?.observer?.unobserve(node)
  }
}
