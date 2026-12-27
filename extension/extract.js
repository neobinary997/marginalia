// Shared only between the two content scripts in Chrome's isolated world.
const xReader = (() => {
  const tweet = ':is([data-testid="tweetText"], article div[lang].whitespace-pre-wrap[dir="auto"])'
  const bio = ':is([data-testid="UserDescription"], main [class*="profile-avatar-size"] > div.whitespace-pre-wrap[dir="auto"])'
  const article = 'article'
  const units = tweet + ', ' + bio
  const status = /\/(?:[\w]+|i\/web)\/status\/(\d+)/
  const pathId = path => path.match(status)?.[1]
  const mainColumn = '[data-testid="primaryColumn"], main'

  function postPath(root) {
    return root?.dataset.href || root?.parentElement?.dataset.href ||
      root?.querySelector('a[href*="/status/"]:is(:has(time),[id$="-time"],.active)')?.pathname || ''
  }
  const postId = root => pathId(postPath(root))

  function plain(element) {
    if (!element) return ''
    const clone = element.cloneNode(true)
    clone.querySelectorAll('x-reader-ui, button, [data-testid="tweet-text-show-more-link"], [aria-hidden="true"]:not(img)').forEach(el => el.remove())
    clone.querySelectorAll('img[alt]').forEach(el => el.replaceWith(el.alt))
    clone.querySelectorAll('br').forEach(el => el.replaceWith('\n'))
    return clone.textContent.trim()
  }

  function describe(node) {
    const text = plain(node)
    if (!text) return null
    if (node.matches(bio)) {
      const profile = node.closest('[data-testid="UserCell"]')?.querySelector('a[href^="/"]')?.pathname
        || location.pathname
      return {kind: 'bio', id: profile.split('/')[1].toLowerCase() || profile, text}
    }
    const root = node.closest(article)
    const quoted = root && root.querySelector(tweet) !== node
    const card = node.closest('[role="link"], [data-href*="/status/"]')
    const quoteId = card && root?.contains(card) ? postId(card) : null
    const id = postId(root)
    if (quoteId) return {kind: 'post', id: quoteId, text}
    if (quoted) return {kind: 'quote', id: id || location.pathname, text}
    return {kind: 'post', id: id || location.pathname, text}
  }

  // A sibling in the feed is not evidence of a reply. Restrict inference to
  // the open thread and its visible author links, never a random previous post.
  function parentText(root, context) {
    const thread = pathId(location.pathname)
    const column = root.closest(mainColumn)
    if (!thread || !column) return ''
    const timeline = root.closest('section, [role=region]') || column
    const posts = [...timeline.querySelectorAll(article)]
    const focused = posts.find(el => postId(el) === thread)
    if (!focused) return ''
    const index = posts.indexOf(root)
    if (focused === root) {
      const previous = posts[index - 1]
      if (previous && postId(previous)) return plain(previous.querySelector(tweet))
      return ''
    }
    if (index <= posts.indexOf(focused)) return ''
    // New X groups a reply chain in a single list item under the focal post.
    const group = root.closest('li')
    if (group && focused.closest('li')?.parentElement === group.parentElement) {
      const chain = [...group.querySelectorAll(article)]
      const offset = chain.indexOf(root)
      if (offset > 0) return plain(chain[offset - 1].querySelector(tweet))
      if (offset === 0 && group !== focused.closest('li')) return plain(focused.querySelector(tweet))
    }
    const handle = postPath(focused).split('/')[1]
    if (!handle) return ''
    const links = [...root.querySelectorAll('a[href]')]
    const references = links.some(link => !link.closest(tweet + ', [data-testid="User-Name"], [role="link"]')
      && link.pathname.toLowerCase() === '/' + handle.toLowerCase()
      && link.textContent.trim().startsWith('@'))
    const text = plain(focused.querySelector(tweet))
    if (references) return text
    const cell = root.closest('[data-testid="cellInnerDiv"]')
    if (text && cell && focused.closest('[data-testid="cellInnerDiv"]')?.parentElement === cell.parentElement) {
      context.thread = text.slice(0, 1800)
    }
    return ''
  }

  function contextFor(node) {
    const root = node.closest(article)
    const context = {}
    if (!root || root.querySelector(tweet) !== node) return context
    const quote = plain(root.querySelectorAll(tweet)[1])
    const parent = parentText(root, context)
    if (quote) context.quote = quote.slice(0, 1800)
    if (parent) context.parent = parent.slice(0, 1800)
    return context
  }

  function selection(range, text) {
    const start = range.startContainer
    const el = start.nodeType === 1 ? start : start.parentElement
    if (!el || el.closest('input,textarea,[contenteditable]:not([contenteditable="false"]),x-reader-ui')) return null
    const unit = el.closest(units)
    const block = el.closest(units + ',p,li,blockquote,pre,h1,h2,h3,[lang]') || el
    const source = unit && describe(unit)
    const context = unit ? contextFor(unit) : {}
    if (block.contains(range.endContainer) && !block.matches('body,main,html,article')) {
      const paragraph = plain(block)
      const prefix = range.cloneRange()
      prefix.selectNodeContents(block)
      prefix.setEnd(range.startContainer, range.startOffset)
      const position = prefix.toString().trimStart().length
      const offset = paragraph.startsWith(text, position) ? position : paragraph.indexOf(text)
      if (offset !== -1 && paragraph !== text) {
        context.before = paragraph.slice(Math.max(0, offset - 450), offset)
        context.after = paragraph.slice(offset + text.length, offset + text.length + 450)
      }
    }
    return {kind: 'selection', id: source ? source.kind + ':' + source.id : location.pathname, text, context}
  }

  return {units, article, describe, contextFor, selection}
})()
