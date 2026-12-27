// X stores the publication instant separately from its changing relative label.
// Keep the original link, <time> and text node so X can still update them.
(() => {
  const options = {
    year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }
  const utc = new Intl.DateTimeFormat('zh-CN', {...options, timeZone: 'UTC'})
  let local = new Intl.DateTimeFormat('zh-CN', options)
  const saved = new WeakMap()
  const tooltip = '[role="tooltip"] [data-testid="HoverLabel"]'
  const linkSelector = 'a[href*="/status/"]'

  function timestamp(raw) {
    // Only use an absolute instant. Date.parse alone normalizes February 30.
    if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(raw)) return NaN
    const instant = Date.parse(raw)
    if (Number.isFinite(instant) && Number(raw.slice(8, 10)) > 28) {
      const date = raw.slice(0, 10)
      if (!new Date(date).toISOString().startsWith(date)) return NaN
    }
    return instant
  }

  function update(time) {
    const link = time.closest(linkSelector)
    const previous = saved.get(time)
    const instant = timestamp(time.dateTime)
    const text = time.firstChild
    if (!Number.isFinite(instant) || !time.closest('article, [role="article"]') ||
        !(link || time.closest('[data-href*="/status/"], [data-testid="tweet"]')) ||
        time.closest('[data-testid="tweetText"], [contenteditable="true"]') ||
        time.childNodes.length !== 1 || text.nodeType !== Node.TEXT_NODE) {
      if (previous) {
        if (text?.data === previous.label) text.data = previous.original
        if (previous.link?.getAttribute('aria-label') === previous.label) {
          previous.link.setAttribute('aria-label', previous.aria)
        }
        saved.delete(time)
      }
      return
    }

    const label = local.format(instant).slice(0, -3)
    const aria = link?.getAttribute('aria-label')
    saved.set(time, {
      instant, label, link,
      original: text.data === previous?.label ? previous.original : text.data,
      aria: previous?.link === link && aria === previous?.label ? previous.aria : aria
    })
    if (text.data !== label) text.data = label
    if (aria != null && aria !== label) link.setAttribute('aria-label', label)
  }

  // Reuse X's hover bubble instead of stacking a second browser tooltip on it.
  function updateTooltip(element) {
    const target = document.querySelector(linkSelector + ':hover time[datetime]')
    const record = saved.get(target)
    if (!record) return
    const text = (element.firstElementChild || element).firstChild
    if (text?.nodeType !== Node.TEXT_NODE || !/\d{1,2}:\d{2}/.test(text.data)) return
    const {instant} = record
    const label = '本地时间　' + local.format(instant) + '\nUTC 时间　' + utc.format(instant)
    if (text.data !== label) {
      element.style.whiteSpace = 'pre'
      element.style.lineHeight = '1.5'
      text.data = label
    }
  }

  function scan(root) {
    if (root.matches?.('time')) update(root)
    root.querySelectorAll('time[datetime]').forEach(update)
    if (root.matches?.(tooltip)) updateTooltip(root)
    root.querySelectorAll(tooltip).forEach(updateTooltip)
  }

  new MutationObserver(changes => {
    for (const change of changes) {
      const el = change.target.nodeType === Node.TEXT_NODE ? change.target.parentElement : change.target
      if (!el?.isConnected || el.nodeType !== Node.ELEMENT_NODE) continue
      if (el.matches('time')) update(el)
      else if (change.type === 'attributes') {
        if (el.matches('a')) el.querySelectorAll('time[datetime]').forEach(update)
      } else {
        for (const child of change.addedNodes) if (child.nodeType === Node.ELEMENT_NODE) scan(child)
        const label = el.closest(tooltip)
        if (label) updateTooltip(label)
      }
    }
  }).observe(document.body, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['datetime', 'href', 'aria-label']
  })

  function refreshZone() {
    const current = new Intl.DateTimeFormat('zh-CN', options)
    if (current.resolvedOptions().timeZone === local.resolvedOptions().timeZone) return
    local = current
    scan(document)
  }
  window.addEventListener('focus', refreshZone)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshZone()
  })
  scan(document)
})()
