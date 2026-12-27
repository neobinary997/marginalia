import { endpoint, permissionFor } from './api.js'

const form = document.querySelector('#settings')
const fields = document.querySelector('#fields')
const address = document.querySelector('#baseUrl')
const model = document.querySelector('#model')
const key = document.querySelector('#apiKey')
const status = document.querySelector('#status')
const clear = document.querySelector('#clear')
const dialog = document.querySelector('#confirmClear')
const cacheStatus = document.querySelector('#cacheStatus')
let keyOrigin

function show(element, message, state = '') {
  element.textContent = message
  element.dataset.state = state
}

function origin() {
  try {
    return endpoint(address.value.trim()).origin
  } catch {
    return null
  }
}

async function load() {
  try {
    const { config } = await chrome.storage.local.get('config')
    address.value = config?.baseUrl ?? ''
    model.value = config?.model ?? ''
    key.value = config?.apiKey ?? ''
    keyOrigin = origin()
    fields.disabled = false
  } catch {
    show(status, '无法读取设置，请重新打开设置弹窗。', 'error')
  }
}

form.addEventListener('input', event => {
  show(status, '')
  if (event.target === key) keyOrigin = origin()
  if (event.target !== address || !key.value) return
  const nextOrigin = origin()
  if (nextOrigin && nextOrigin !== keyOrigin) {
    key.value = ''
    keyOrigin = null
    show(status, '服务地址已更换，已清空旧密钥。请填写新服务的密钥。')
  }
})

form.addEventListener('submit', async event => {
  event.preventDefault()
  const test = event.submitter?.id === 'test'
  const config = { baseUrl: address.value.trim(), model: model.value.trim(), apiKey: key.value.trim() }
  fields.disabled = true
  try {
    const url = endpoint(config.baseUrl)
    if (!config.model) throw new Error('请填写模型名称。')
    if (config.apiKey && url.origin !== keyOrigin) {
      key.value = ''
      throw new Error('请为当前服务重新填写密钥。')
    }
    show(status, '正在申请服务访问权限…')
    const granted = await chrome.permissions.request({ origins: [permissionFor(config.baseUrl)] })
    if (!granted) throw new Error('请允许访问该服务地址后再试。')
    if (test) {
      show(status, '正在测试连接…')
      const result = await chrome.runtime.sendMessage({ type: 'test', config })
      if (!result?.ok) throw new Error(result?.error || '连接测试失败，请检查服务设置。')
      show(status, '连接成功。点击「保存设置」应用当前配置。', 'success')
    } else {
      await chrome.storage.local.set({ config })
      show(status, '设置已保存。', 'success')
    }
  } catch (error) {
    show(status, error.message || '操作失败，请重试。', 'error')
  } finally {
    fields.disabled = false
  }
})

clear.addEventListener('click', () => {
  dialog.returnValue = ''
  dialog.showModal()
})

dialog.addEventListener('close', async () => {
  if (dialog.returnValue !== 'clear') return
  clear.disabled = true
  show(cacheStatus, '正在清空缓存…')
  try {
    const result = await chrome.runtime.sendMessage({ type: 'clear' })
    if (!result?.ok) throw new Error(result?.error || '清空失败，请重试。')
    show(cacheStatus, '已清空所有本地译文。', 'success')
  } catch (error) {
    show(cacheStatus, error.message || '清空失败，请重试。', 'error')
  } finally {
    clear.disabled = false
  }
})

load()
