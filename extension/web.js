// Ordinary pages only. Use the actual range so repeated words, inline links
// and emphasis do not change which occurrence supplies the context.
function webSelection(range, text) {
  const editor = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], x-reader-ui'
  const element = node => node.nodeType === 1 ? node : node.parentElement
  const start = element(range.startContainer)
  const end = element(range.endContainer)
  if (!start || !end || document.designMode === 'on' || document.activeElement?.closest(editor) ||
      start.closest(editor) || end.closest(editor)) return
  const common = element(range.commonAncestorContainer)
  if (!common || [...common.querySelectorAll(editor)].some(el => range.intersectsNode(el))) return

  const context = {}
  const block = start.closest('p, li, blockquote, pre, h1, h2, h3, h4, h5, h6, dd, dt, td, th, figcaption, div')
  // Never use a whole page or multiple paragraphs as background. Skip hidden
  // content, scripts and form fields, even when nested inside the paragraph.
  if (block && block.contains(end) && !block.querySelector('p, li, div, section, article')) {
    const ignored = editor + ', script, style, noscript, template, [hidden], [aria-hidden="true"], details:not([open])'
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === 3) return NodeFilter.FILTER_ACCEPT
        if (node.matches(ignored)) return NodeFilter.FILTER_REJECT
        const style = getComputedStyle(node)
        return style.display === 'none' || style.visibility !== 'visible' ||
          style.opacity === '0' || style.contentVisibility === 'hidden'
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP
      }
    })
    let before = '', after = ''
    for (let node = walker.nextNode(); node && after.length < 450; node = walker.nextNode()) {
      if (node === range.startContainer) before += node.data.slice(0, range.startOffset)
      else if (range.comparePoint(node, node.length) < 0) before += node.data
      if (node === range.endContainer) after += node.data.slice(range.endOffset)
      else if (range.comparePoint(node, 0) > 0) after += node.data
    }
    if (before || after) {
      context.before = before.slice(-450)
      context.after = after.slice(0, 450)
    }
  }
  return {kind: 'selection', text, context}
}
