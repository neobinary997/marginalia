import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import {cache, cacheKey, createService} from '../extension/cache.js'
import {endpoint, permissionFor, generateText} from '../extension/api.js'

const post = {kind:'post', id:'123', text:'Agents are here.'}
const model = {baseUrl:'https://example.com/v1', apiKey:'mock-key', model:'demo'}

test('API 地址区分根地址、路径、完整端点和本机端口', () => {
  for (const url of ['https://example.com', model.baseUrl, model.baseUrl + '/chat/completions/']) {
    assert.equal(endpoint(url).href,'https://example.com/v1/chat/completions')
  }
  assert.equal(endpoint('https://example.com/api/').pathname, '/api/chat/completions')
  assert.equal(permissionFor('http://localhost:1234/v1'), 'http://localhost/*')
  assert.equal(endpoint('http://127.0.0.1:1234').port,'1234')
  for (const bad of ['http://example.com','https://*/','https://u:p@example.com','https://example.com?q=1','invalid']) {
    assert.throws(() => endpoint(bad))
  }
})

test('模型收到明确区分的正文和语境，禁止重定向和网站凭据', async () => {
  const item = {...post,context:{quote:'Technology'}}
  const result = await generateText(model,item, async (url, options) => {
    assert.equal(options.headers.Authorization,'Bearer mock-key')
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    const data = JSON.parse(options.body)
    assert.equal(data.model, 'demo')
    assert.deepEqual(JSON.parse(data.messages[1].content), {text:post.text,context:item.context})
    return Response.json({choices:[{message:{content:' 智能体来了。 '}}]})
  })
  assert.equal(result,'智能体来了。')
})

test('错误响应不回显敏感信息，拒绝空译文与截断结果', async () => {
  await assert.rejects(generateText(model,post,async () => new Response('sensitive',{status:401})),
    e => e.message.includes('API Key') && !e.message.includes('sensitive'))
  await assert.rejects(generateText(model,post,async () => Response.json({})),/有效译文/)
  await assert.rejects(generateText(model,post,async () => Response.json({choices:[{finish_reason:'length'}]})),/截断/)
})

test('原文编辑、不同推文和不同划词语境分开缓存，详情页可复用整条译文', async () => {
  const key = await cacheKey(post)
  assert.equal(key,await cacheKey({...post,context:{parent:'Context'}}))
  assert.notEqual(key,await cacheKey({...post,text:'Changed'}))
  assert.notEqual(key,await cacheKey({...post,id:'987'}))
  const selected = {...post,kind:'selection'}
  assert.notEqual(await cacheKey({...selected,context:{before:'A'}}),await cacheKey({...selected,context:{before:'B'}}))
})

test('解读缓存区分任务和上下文，划词与整帖使用不同的解读要求', async () => {
  const item = {...post, task:'explain', context:{parent:'AI tools'}}
  assert.notEqual(await cacheKey(item), await cacheKey(post))
  assert.notEqual(await cacheKey(item), await cacheKey({...item,context:{parent:'Travel'}}))
  assert.equal(await cacheKey({...item,context:undefined}), await cacheKey({...item,context:{}}))
  const prompts = []
  for (const kind of ['post','selection']) {
    await generateText(model,{...item, kind},async (_, options) => {
      const {messages} = JSON.parse(options.body)
      prompts.push(messages[0].content)
      assert.deepEqual(JSON.parse(messages[1].content),{text:post.text,context:item.context})
      return Response.json({choices:[{message:{content:'智能体'}}]})
    })
  }
  assert.match(prompts[0], /推测/)
  assert.match(prompts[1], /只解释选区/)
  await assert.rejects(generateText(model,item,async () => Response.json({})), /有效解读/)
})

test('仅点击时翻译，合并并发，重启服务与切换模型后恢复，重译失败保留原结果', async () => {
  await cache.clear()
  let calls = 0
  const service = createService(async () => '译文' + ++calls)
  assert.equal(await service.read(post),undefined)
  assert.equal(calls,0)
  const pair = await Promise.all([service.request(post), service.request(post)])
  assert.equal(calls,1)
  assert.deepEqual(pair.map(result => result.value), ['译文1','译文1'])
  assert.equal(pair.filter(result => result.reused).length, 1)
  const another = createService(async () => { throw new Error('offline') })
  assert.deepEqual(await another.request(post),{value:'译文1', reused:true})
  await assert.rejects(another.request(post,true), /offline/)
  assert.equal(await another.read(post),'译文1')
  await service.request(post,true)
  assert.equal(await another.read(post),'译文2')
  await another.clear()
  assert.equal(await service.read(post),undefined)
})

test('清空时仍在处理的请求不能写回缓存', async () => {
  const started = Promise.withResolvers()
  const pending = Promise.withResolvers()
  const service = createService(() => { started.resolve(); return pending.promise })
  const task = service.request(post)
  await started.promise
  await service.clear()
  pending.resolve('过期')
  await assert.rejects(task,/清除/)
  assert.equal(await service.read(post),undefined)
})
