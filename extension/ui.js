// Shared by the closed shadow roots. The page never supplies icon markup or styles.
globalThis.xReaderUI = (() => {
  const paths = {
    translate: 'M2 5h12M8 2v3m3 0c0 5-3 9-9 12m3-9q2 5 6 7m1 6 5-12 5 12m-8-4h6',
    explain: 'M10 4c.8 6.5 2.5 8.2 9 9-6.5.8-8.2 2.5-9 9-.8-6.5-2.5-8.2-9-9 6.5-.8 8.2-2.5 9-9ZM19 1v6m-3-3h6',
    lines: 'M3 5h18M3 10h18M3 15h10M3 20h9m4-4 3 3 3-3',
    more: 'M4 12h.1m7.9 0h.1m7.9 0h.1',
    chevron: 'm5 9 7 7 7-7',
    refresh: 'M20 10a8.3 8.3 0 1 0-.6 6M20 4v6h-6',
    pause: 'M6 4h4v16H6zm8 0h4v16h-4z',
    play: 'M6 3l14 9-14 9z',
    grip: 'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
    corner: 'M5 19 19 5M12 19l7-7',
    pin: 'm14 3 7 7m-6-6-6 5-4 1 9 9 1-4 5-6M9.5 14.5 3 21',
    close: 'm6 6 12 12M6 18 18 6'
  }

  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg')
    const path = document.createElementNS(ns, 'path')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('class', name)
    svg.setAttribute('aria-hidden', 'true')
    path.setAttribute('d', paths[name])
    svg.append(path)
    return svg
  }

  function iconButton(button, symbol, label) {
    button.classList.add('round')
    button.setAttribute('aria-label', label)
    button.title = label
    button.replaceChildren(icon(symbol))
  }

  // Keep the pointer on the selected line, even when the window edge shifts the bubble.
  function place(host, box, rect, unit, occupied) {
    const gap = 11
    const below = innerHeight - rect.bottom - gap - 8
    const above = rect.top - gap - 8
    box.style.maxHeight = ''
    const {width, height} = host.getBoundingClientRect()
    const flip = height > below && above > below
    const center = (rect.left + rect.right) / 2
    const column = unit?.getBoundingClientRect()
    const preferred = column && column.width >= width
      ? Math.max(column.left - 10, Math.min(center - width / 2, column.right - width + 10))
      : center - width / 2
    const x = Math.max(8, Math.min(preferred, innerWidth - width - 8))
    const space = Math.max(80, flip ? above : below)
    if (height > space) box.style.maxHeight = space + 'px'
    const h = Math.min(height, space)
    const aboveY = rect.top - gap - h
    const belowY = rect.bottom + gap
    const y = Math.max(8, Math.min(flip ? aboveY : belowY, innerHeight - h - 8))
    // Prefer the selected line, then nearby free space along pinned edges.
    // If the viewport is full, keep the new window on top and draggable.
    const fits = ([left, top]) => left >= 8 && top >= 8 &&
      left + width <= innerWidth - 8 && top + h <= innerHeight - 8 &&
      (top + h <= rect.top || top >= rect.bottom || left + width <= rect.left || left >= rect.right) &&
      occupied.every(r => left + width + 8 <= r.left || left >= r.right + 8 ||
        top + h + 8 <= r.top || top >= r.bottom + 8)
    let position = [x, y]
    if (occupied.length && !fits(position)) {
      const candidates = [[x, flip ? belowY : aboveY]]
      for (const r of occupied) {
        candidates.push([x, r.bottom + 8], [x, r.top - h - 8], [r.right + 8, y], [r.left - width - 8, y])
      }
      const distance = ([a,b]) => Math.abs(a - x) + Math.abs(b - y)
      position = candidates.sort((a,b) => distance(a) - distance(b)).find(fits) || position
    }
    const [left, top] = position
    host.style.left = left + 'px'
    host.style.top = top + 'px'
    box.classList.toggle('offset', left !== x || (top !== aboveY && top !== belowY))
    box.classList.toggle('above', top < rect.top)
    box.style.setProperty('--pointer', Math.max(20, Math.min(width - 20, center - left)) + 'px')
  }

  // Once moved or pinned, keep viewport coordinates through async results,
  // task switches and resizes instead of anchoring to an old text selection.
  function movable(host, box, bar, sizeSource) {
    let drag
    function move(left, top) {
      box.classList.add('detached')
      box.style.maxHeight = 'calc(100vh - 16px)'
      const {width, height} = host.getBoundingClientRect()
      host.style.left = Math.max(8, Math.min(left, innerWidth - width - 8)) + 'px'
      host.style.top = Math.max(8, Math.min(top, innerHeight - height - 8)) + 'px'
    }
    function keepPosition() {
      const {left, top} = host.getBoundingClientRect()
      move(left, top)
    }
    const grip = document.createElement('span')
    grip.className = 'grip'
    grip.title = '按住拖动浮窗'
    grip.append(icon('grip'))
    bar.prepend(grip)
    const corner = document.createElement('span')
    corner.className = 'resize'
    corner.title = '按住拖动调整浮窗大小'
    corner.append(icon('corner'))
    box.append(corner)

    function start(event) {
      if (drag || event.button !== 0 || event.target.closest('button')) return
      event.preventDefault()
      const handle = event.currentTarget
      handle.setPointerCapture(event.pointerId)
      drag = {id:event.pointerId, x:event.clientX, y:event.clientY, rect:host.getBoundingClientRect()}
      handle.classList.add('dragging')
    }
    function update(event) {
      if (!drag || event.pointerId !== drag.id) return
      const {left, top, width, height} = drag.rect
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      if (event.currentTarget === bar) return move(left + dx, top + dy)
      // Keep the opposite corner anchored, even near the viewport edge.
      box.classList.add('detached')
      box.style.maxHeight = 'calc(100vh - 16px)'
      box.style.width = Math.min(innerWidth - left - 8, Math.max(284, width + dx)) + 'px'
      box.style.height = Math.min(innerHeight - top - 8, Math.max(88, height + dy)) + 'px'
      sizeSource()
    }
    function stop(event) {
      if (!drag || event.pointerId !== drag.id) return
      drag = undefined
      event.currentTarget.classList.remove('dragging')
    }
    for (const handle of [bar, corner]) {
      handle.addEventListener('pointerdown', start)
      handle.addEventListener('pointermove', update)
      for (const type of ['pointerup','pointercancel','lostpointercapture']) handle.addEventListener(type, stop)
    }
    return keepPosition
  }

  const styles = new CSSStyleSheet()
  styles.replaceSync(`
    :host { display:block; min-width:0; direction:ltr; text-align:left; }
    *, *::before, *::after { box-sizing:border-box; }
    [hidden] { display:none !important; }
    section, [data-theme=light] {
      --ink:#151922; --sub:#586577; --blue:#1163c9; --paper:#fff; --soft:#f1f4f8;
      --tint:#eff5ff; --edge:#14294418; --shadow:#162c481a; --danger:#b42b3e;
      color-scheme:light;
    }
    .dark, [data-theme=dark] {
      --ink:#f4f6fa; --sub:#b0bdce; --blue:#88bfff; --paper:#202732; --soft:#2b3340;
      --tint:#1e2e45; --edge:#ffffff1c; --shadow:#0005; --danger:#ff9ba5;
      color-scheme:dark;
    }
    section { font:15px/1.62 -apple-system,BlinkMacSystemFont,"PingFang SC",system-ui,sans-serif;
      color:inherit; letter-spacing:normal; cursor:auto; }
    svg { display:block; width:16px; height:16px; flex:none; fill:none; stroke:currentColor;
      stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; }
    svg.more, svg.grip { stroke-width:3.4; }
    svg.chevron { width:12px; height:12px; stroke-width:2.2; }
    [aria-expanded=true] .chevron { transform:rotate(180deg); }
    button { display:inline-flex; align-items:center; justify-content:center; gap:5px;
      border:0; background:none; color:var(--sub); font:inherit; font-size:13px; font-weight:500;
      line-height:1.3; min-height:30px; padding:3px 5px; cursor:pointer; border-radius:9px;
      white-space:nowrap; }
    button.round { width:30px; height:30px; padding:0; border-radius:50%; flex:none; }
    button.primary, button[aria-pressed=true], .note strong, .lines { color:var(--blue); }
    button:hover:enabled, button[aria-pressed=true] { background:var(--tint); color:var(--blue); }
    button:focus-visible { outline:2px solid var(--blue); outline-offset:1px; }
    button:disabled { opacity:.68; cursor:progress; }
    .tools, .extras, .reading, .note header { display:flex; flex-wrap:wrap; align-items:center; gap:3px 8px; }
    .inline .tools { margin:3px 0 0 -5px; }
    .inline .tools .lines { color:inherit; }
    .inline .result:not(:empty) { margin:9px 0 0; }
    .result, .note p, .error { white-space:pre-wrap; overflow-wrap:anywhere; user-select:text; }
    .extras { width:fit-content; max-width:100%; padding:3px 6px; border-radius:12px; background:var(--soft); }
    .note { color:var(--ink); font-size:14px; line-height:1.65; margin:7px 0 5px;
      border-radius:13px; background:linear-gradient(115deg,var(--tint),var(--soft)); padding:11px 14px 12px; }
    .note header { margin-bottom:4px; font-size:12px; }
    .note strong { display:inline-flex; align-items:center; gap:5px; font-weight:600; }
    .note small { font-size:12px; color:var(--sub); margin-left:auto; }
    .note p { margin:0; }
    .error:not(:empty) { font-size:13px; color:var(--danger); margin:5px 0; }
    .popup { position:relative; background:var(--paper); color:var(--ink);
      box-shadow:0 10px 27px var(--shadow),0 2px 7px var(--shadow),0 0 0 1px var(--edge);
      max-width:calc(100vw - 16px); border-radius:17px; }
    .selection { display:flex; flex-direction:column; width:min(320px,calc(100vw - 16px)); padding-bottom:14px; }
    .selection:not(.expanded):has(.source[hidden]) {
      width:auto !important; height:auto !important; max-width:min(350px,calc(100vw - 16px)); padding-bottom:0; }
    .selection:not(.expanded):has(.source[hidden]) .resize { display:none; }
    .selection .resize { position:absolute; bottom:0; right:0; width:22px; height:22px;
      display:grid; place-items:center; cursor:nwse-resize; color:var(--sub);
      touch-action:none; user-select:none; opacity:.72; }
    .selection .resize:hover, .selection .resize.dragging { color:var(--blue); opacity:1; }
    .selection .resize svg { stroke-width:2.3; }
    .selection::before { content:""; position:absolute; width:12px; height:12px; left:var(--pointer);
      top:-6px; transform:translateX(-50%) rotate(45deg); background:var(--paper);
      border-top:1px solid var(--edge); border-left:1px solid var(--edge); border-radius:3px 0 0 0; }
    .selection.above::before { top:auto; bottom:-6px; transform:translateX(-50%) rotate(225deg); }
    .selection.detached::before, .selection.offset::before { display:none; }
    .selection .tools { gap:3px; position:sticky; top:0; padding-top:6px; background:var(--paper);
      border-radius:8px 8px 0 0; cursor:grab; user-select:none; touch-action:none; }
    .selection .tools.dragging { cursor:grabbing; }
    .selection span.grip { display:grid; place-items:center; min-width:20px; height:30px; color:var(--sub); }
    .selection .tools button:not(.round) { padding:4px 8px; }
    .selection .tools button.pin { margin-left:auto; }
    .selection .tools button.pin[aria-pressed=true] svg { fill:currentColor; }
    .selection .body { flex:auto; padding:0 8px 6px; overflow:auto; overscroll-behavior:contain; }
    .expanded .body { padding:0 11px 1px; }
    .expanded .tools { padding-top:9px; }
    .selection .source { display:flex; align-items:flex-start; gap:8px; margin:7px 5px 1px;
      padding-bottom:8px; border-bottom:1px solid var(--edge); color:var(--sub); }
    .source span { flex:none; padding:1px 5px; border-radius:5px; background:var(--soft); font-size:12px; }
    .source p { margin:0; flex:1; min-width:0; font-size:14px; line-height:1.55;
      white-space:pre-wrap; overflow-wrap:anywhere; text-align:start; user-select:text; }
    .source:not(.full) p { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:3; overflow:hidden; }
    .source button { flex:none; min-height:23px; width:23px; color:var(--blue); }
    .selection .output { padding:6px 5px 0; display:flex; align-items:flex-start; gap:4px; }
    .selection .result { flex:1; min-width:0; padding-top:2px; }
    .selection .short { font-size:17px; font-weight:600; }
    .selection .note { background:none; margin:0; padding:4px 0 0; flex:1; min-width:0; }
    .reading { background:linear-gradient(155deg,var(--paper),var(--soft)); justify-content:center;
      font-size:13px; font-weight:500; padding:6px 7px 6px 15px; gap:9px; border-radius:26px;
      font-variant-numeric:tabular-nums; user-select:none; }
    .reading .lines { width:18px; height:18px; }
    .reading small { margin-left:8px; font-size:12px; color:var(--sub); }
    .reading button.action { border-radius:20px; background:linear-gradient(#217efa,#0761d8); color:white; }
    .reading button.action:not(.round) { padding:4px 12px; }
    .reading button.action:hover { filter:brightness(1.08); }
    .reading .action svg { fill:currentColor; stroke:none; }
    @media (prefers-reduced-motion:no-preference) {
      button { transition:background-color .14s,color .14s; }
      .popup,.note,.extras { animation:appear .14s ease-out; }
      @keyframes appear { from { opacity:0; translate:0 2px; } }
    }
    @media (forced-colors:active) { .popup, .extras, .note { outline:1px solid CanvasText; } }
  `)
  return {styles, icon, iconButton, place, movable}
})()
