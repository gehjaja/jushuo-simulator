import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { advance, inject, createWorld } from '../src/core/engine.ts'
import { restore, serialize, replay } from '../src/core/snapshot.ts'
import { campusText } from '../src/core/world.ts'
import { chatModel } from '../src/plugins/chat.ts'
import { stepWithModel } from '../src/core/step.ts'

async function localEndpoint(answer: string) {
  const requests: { path: string | undefined; body: string }[] = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    requests.push({ path: req.url, body })
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { content: answer } }] }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('local server')
  return {
    requests,
    endpoint: 'http://127.0.0.1:' + addr.port + '/v1/chat/completions',
    close: () => server.close(),
  }
}

test('an optional chat adapter submits only local observations and records the unaltered completion, never its key', async (t) => {
  const content = {
    event: '拍照',
    time: '今晚',
    location: '操场',
    impact: '看台熄灯',
    modifiers: ['听说'],
    text: '今晚操场拍照，听说看台熄灯。',
  }
  const answer = JSON.stringify({ content, reason: '转述所知' }, null, 2)
  const server = await localEndpoint(answer)
  t.after(() => server.close())
  const dir = await mkdtemp(join(tmpdir(), 'jushuo-model-'))
  const before = advance(inject(createWorld({ population: 10, density: 1, seed: 17 }), campusText))
  await writeFile(join(dir, 'input.json'), serialize(before))
  await promisify(execFile)(
    process.execPath,
    [
      'scripts/with-model.ts',
      '--in',
      join(dir, 'input.json'),
      '--out',
      join(dir, 'result.json'),
      '--steps',
      '1',
    ],
    {
      env: {
        ...process.env,
        JUSHUO_ENDPOINT: server.endpoint,
        JUSHUO_MODEL: 'loopback',
        JUSHUO_API_KEY: 'only-in-headers',
      },
    },
  )
  const saved = await readFile(join(dir, 'result.json'), 'utf8')
  const result = restore(saved)
  assert.ok(server.requests.length > 0)
  assert.equal(result.tick, 2)
  assert.ok(!saved.includes('only-in-headers'))
  for (const req of server.requests) {
    assert.equal(req.path, '/v1/chat/completions')
    const body = JSON.parse(req.body)
    assert.equal(body.model, 'loopback')
    const view = JSON.parse(body.messages[1].content)
    assert.deepEqual(Object.keys(view).sort(), ['beliefs', 'inbox'])
    assert.doesNotMatch(
      body.messages[1].content,
      /"(?:entropy|topics|residents|chain|seed|parent|config|log|commands)"/,
    )
    assert.ok(view.inbox.every((m: { hop: number }) => m.hop === 1))
  }
  const records = result.commands.filter((c) => c.kind === 'model')
  assert.equal(records.length, server.requests.length)
  assert.equal(records[0].output?.raw, answer)
  assert.equal(result.messages.at(-1)?.text, content.text)
  assert.deepEqual(replay(result, 1), before)
  assert.deepEqual(replay(result, 2), result)
})

test('reject malformed text or a plain HTTP remote endpoint before it can affect a simulation', async (t) => {
  assert.throws(() => chatModel({ endpoint: 'http://example.org/v1/chat/completions', model: 'example' }))
  const server = await localEndpoint('没有结构化数据')
  t.after(() => server.close())
  const before = advance(inject(createWorld({ population: 10, density: 1, seed: 17 }), campusText))
  await assert.rejects(stepWithModel(before, chatModel({ endpoint: server.endpoint, model: 'test' })), /JSON/)
  assert.equal(before.tick, 1)
})
