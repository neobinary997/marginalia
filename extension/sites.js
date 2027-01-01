const origins = ['https://*/*', 'http://*/*']
const files = ['web.js', 'ui.js', 'content.js']
const id = 'web-selection'

export function siteOf(address) {
  if (address && /^https?:\/\//i.test(address)) {
    const {hostname, protocol, pathname} = new URL(address)
    if (protocol === 'https:' && /^(www\.)?(x|twitter)\.com$/.test(hostname)) {
      return {kind:'x', hostname}
    }
    if (hostname !== 'chromewebstore.google.com' &&
        !(hostname === 'chrome.google.com' && pathname.startsWith('/webstore'))) {
      return {kind:'web', hostname}
    }
  }
  return {kind:'unsupported', hostname:''}
}

async function settings() {
  const {webSites} = await chrome.storage.local.get('webSites')
  const enabled = webSites?.enabled === true && await chrome.permissions.contains({origins})
  return {enabled, blocked: webSites?.blocked ?? []}
}

export async function allowed(hostname) {
  const {enabled, blocked} = await settings()
  return enabled && !blocked.includes(hostname)
}

async function register({enabled, blocked}) {
  const [existing] = await chrome.scripting.getRegisteredContentScripts({ids:[id]})
  if (!enabled) {
    if (existing) await chrome.scripting.unregisterContentScripts({ids:[id]})
    return
  }
  const excludeMatches = [
    ...chrome.runtime.getManifest().content_scripts[0].matches,
    'https://chromewebstore.google.com/*', 'https://chrome.google.com/webstore*',
    ...blocked.map(host => '*://' + host + '/*')
  ]
  const script = {id, matches:origins, excludeMatches, js:files, runAt:'document_idle'}
  if (existing) await chrome.scripting.updateContentScripts([script])
  else await chrome.scripting.registerContentScripts([script])
}

// Chrome's dynamic registration covers future navigations. Also apply a
// toggle to existing documents, including other windows on the same site.
async function applyToTabs({enabled, blocked}, host) {
  const tabs = await chrome.tabs.query({})
  // Issue commands in order but never queue a settings change behind a frozen
  // tab. A late injection must still pass the background's activation check.
  for (const tab of tabs) {
    if (tab.id == null || tab.discarded) continue
    const {kind, hostname} = siteOf(tab.url)
    if (host && host !== hostname) continue
    if (!enabled || blocked.includes(hostname)) {
      chrome.tabs.sendMessage(tab.id, {type:'disableWeb'}).catch(() => {})
    } else if (kind === 'web') {
      chrome.scripting.executeScript({target:{tabId:tab.id}, files}).catch(() => {})
    }
  }
}

async function update(change) {
  const current = await settings()
  const next = {...current}
  if (change?.type === 'setSites') {
    if (typeof change.enabled === 'boolean') {
      if (change.enabled && !await chrome.permissions.contains({origins})) {
        throw new Error('请先允许访问 HTTP 和 HTTPS 网站。')
      }
      next.enabled = change.enabled
    } else {
      const {hostname, blocked} = change
      if (!hostname || typeof hostname !== 'string' || hostname.includes('*') ||
          new URL('https://' + hostname).hostname !== hostname || typeof blocked !== 'boolean') {
        throw new Error('无效的网站设置。')
      }
      const hosts = new Set(current.blocked)
      if (blocked) hosts.add(hostname)
      else hosts.delete(hostname)
      next.blocked = [...hosts].sort()
    }
  }
  await register(next)
  try {
    await chrome.storage.local.set({webSites:next})
  } catch (error) {
    await register(current)
    throw error
  }
  await applyToTabs(next, change?.hostname)
  return next
}

// Serialize changes from different windows, updates and permission revocation.
let pending = Promise.resolve()
export function syncSites(change) {
  const result = pending.then(() => update(change))
  pending = result.catch(() => {})
  return result
}

export async function siteSettings(message) {
  const state = message.type === 'setSites' ? await syncSites(message) : await settings()
  const [active] = await chrome.tabs.query({active:true, lastFocusedWindow:true})
  return {...state, ...siteOf(active?.url)}
}
