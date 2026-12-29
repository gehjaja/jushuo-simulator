import test from 'node:test'
import assert from 'node:assert/strict'
import { parseEvent, distortion, rewrite, variantKey } from '../src/core/content.ts'

const original = '今晚八点天文社试拍星空，只关闭操场看台灯十分钟'
const slots = {
  time: '今晚八点',
  event: '天文社试拍星空',
  location: '操场看台',
  impact: '只关闭操场看台灯十分钟',
  modifiers: [] as string[],
}

test('parse the campus announcement into independent slots and preserve its exact wording', () => {
  assert.deepEqual(parseEvent(original), { ...slots, text: original })
  const alternate = parseEvent('晚八点天文社试拍，仅关看台灯 10 分钟')
  assert.equal(alternate.time, '晚八点')
  assert.equal(alternate.location, '看台')
  assert.equal(alternate.impact, '仅关看台灯 10 分钟')
})

test('unrecognized details stay unknown and structured input keeps its qualifiers', () => {
  assert.equal(parseEvent('临时调整').location, '未说明')
  const input = { ...slots, modifiers: ['转述'], text: '社团通知原件' }
  const event = parseEvent(input)
  input.modifiers.push('追加')
  assert.deepEqual(event.modifiers, ['转述'])
  assert.equal(event.text, '社团通知原件')
  assert.throws(() => parseEvent('   '))
  assert.throws(() => parseEvent({ ...slots, time: '' }))
})

test('distortion is 70% slot mismatch, 20% added modifiers, 10% path length, each capped', () => {
  assert.equal(distortion(slots, { ...slots, hop: 0 }).score, 0)
  const altered = { ...slots, time: '明天', impact: '场地关闭', modifiers: ['传闻', '紧急'], hop: 5 }
  const measure = distortion(slots, altered)
  assert.equal(measure.slots, 0.5)
  assert.equal(measure.score, 0.5)
  assert.equal(distortion({ ...slots, modifiers: ['传闻'] }, altered).score, 0.45)
  assert.equal(
    distortion(slots, {
      ...altered,
      location: '礼堂',
      event: '集会',
      modifiers: ['1', '2', '3', '4', '5'],
      hop: 30,
    }).score,
    1,
  )
  assert.equal(variantKey({ ...slots, ...{ hop: 1 } }), variantKey({ ...slots, ...{ hop: 9 } }))
  assert.notEqual(variantKey(slots), variantKey(altered))
})

test('a scope exaggeration does not imply any particular outcome without a known agenda', () => {
  const first = rewrite(slots, 0)
  assert.equal(first.type, '范围扩大')
  assert.equal(first.content.impact, '所在场地全面停用')
  assert.doesNotMatch(first.content.impact, /取消夜跑/)
  const second = rewrite(first.content, 0)
  assert.notEqual(second.type, '后果推断')
  assert.doesNotMatch(second.content.text, /夜跑/)
  for (let i = 0; i < 100; i++) {
    const other = parseEvent('明早图书馆整理书架，借阅暂停')
    const result = rewrite(other, i / 100)
    assert.notEqual(variantKey(result.content), variantKey(other))
    assert.doesNotMatch(result.content.impact, /夜跑/)
  }
})

test('a separated time or qualifier is not mistaken for the event itself', () => {
  const natural = '据说，今晚八点，天文社试拍星空，只关闭操场看台灯十分钟。'
  assert.deepEqual(parseEvent(natural), { ...slots, modifiers: ['据说'], text: natural })
  const notice = parseEvent('明早 08:30，图书馆清点书目；借阅暂停')
  assert.equal(notice.time, '明早 08:30')
  assert.equal(notice.event, '图书馆清点书目')
  assert.equal(notice.impact, '借阅暂停')
})

test('negated closures and unrelated locations do not activate the campus inference', () => {
  for (const impact of ['操场不关灯', '操场并未全部停电', '照明不会全部关闭', '辟谣，全场不会熄灯']) {
    assert.doesNotMatch(rewrite({ ...slots, impact }, 0.3).content.impact, /学校取消夜跑|操场照明全部关闭/)
  }
  const other = rewrite({ ...slots, location: '实验室', impact: '实验室灯全部关闭' }, 0.3)
  assert.doesNotMatch(other.content.impact, /学校取消夜跑|操场照明全部关闭/)
})
