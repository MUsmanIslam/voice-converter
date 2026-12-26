import assert from 'node:assert/strict'
import { test } from 'node:test'
import thesaurus from '../app/data/thesaurus.json' with { type: 'json' }
import { applyReplacements, createSynonymReplacer, type Thesaurus } from '../app/utils/synonyms.ts'

const { replaceSynonyms, replaceWithDetails, getSynonyms } = createSynonymReplacer(thesaurus as Thesaurus)
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

test('replaces words and keeps their form', () => {
  const cases: [string, string][] = [
    ['She is happy.', 'She is glad.'],
    ['He bought it.', 'He purchased it.'],
    ['She is buying it.', 'She is purchasing it.'],
    ['He buys it.', 'He purchases it.'],
    ['They started early.', 'They began early.'],
    ['The children laughed.', 'The kids chuckled.'],
    ['a BIG tree', 'a LARGE tree'],
    ['Big trees', 'Large trees'],
    ['A smaller tree', 'A tinier tree'],
  ]
  for (const [input, expected] of cases) assert.equal(replaceSynonyms(input), expected)
})

test('chooses by part of speech', () => {
  assert.match(replaceSynonyms('They passed the test.'), /the trial/)
  assert.match(replaceSynonyms('We need to test it.'), /to check/)
})

test('keeps fixed verb pairs together', () => {
  assert.equal(replaceSynonyms('He is looking for it.'), 'He is looking for it.')
})

test('never builds words like "beautifuler"', () => {
  assert.equal(replaceSynonyms('A prettier tree.', { custom: { pretty: ['beautiful'] } }), 'A prettier tree.')
})

test('fixes a / an', () => {
  const custom = { big: ['enormous'], old: ['unique'], quick: ['honest'] }
  assert.equal(replaceSynonyms('A big tree.', { custom }), 'An enormous tree.')
  assert.equal(replaceSynonyms('It was an old tree.', { custom }), 'It was a unique tree.')
  assert.match(replaceSynonyms('It was a quick tree.', { custom }), /an honest/)
})

test('leaves these alone', () => {
  for (const text of [
    "I don't, can't and won't.", 'He is in it and I am on a.', 'https://happy.com/big', 'big@happy.com', '#happy @quick',
    'café naïve', 'mp3 h264', 'constructor toString __proto__', '你好 🎉', '', '   ',
  ]) assert.equal(replaceSynonyms(text), text)
  assert.match(replaceSynonyms('I met John Smith in Paris.'), /John Smith in Paris\.$/)
  assert.equal(replaceSynonyms(null as any), '')
})

test('options', () => {
  assert.equal(replaceSynonyms('A happy child.', { probability: 0, random: () => 0 }), 'A happy child.')
  assert.equal(replaceSynonyms('He bought it.', { ignore: ['BUY'] }), 'He bought it.')
  assert.equal(replaceSynonyms('She is happy.', { exclude: ['glad'] }), 'She is joyful.')
  assert.equal(replaceSynonyms('He bought it.', { custom: { Buy: ['order'] } }), 'He ordered it.')

  const random = seeded(7)
  let hits = 0
  const seen = new Set<string>()
  for (let i = 0; i < 1000; i++) {
    if (replaceSynonyms('happy', { probability: 0.5, random }) !== 'happy') hits++
    seen.add(replaceSynonyms('She is happy.', { randomize: true, random }))
  }
  assert.ok(hits > 430 && hits < 570, `${hits} of 1000`)
  assert.equal(seen.size, getSynonyms('happy', 'a').length)
})

test('random text: spacing and punctuation survive, positions are right', () => {
  const parts = ['happy', "don't", '“', '”', '\n', '  ', 'a', 'an', 'BIG', '🎉', 'é', 'https://x.y/z', '(', '...', '—',
    'dogs', '1st', '$5', '<b>', '&amp;', "O'Neil", '\\', '$&', 'big-time', '\r\n', '\t']
  const random = seeded(42)
  for (let i = 0; i < 5000; i++) {
    const text = Array.from({ length: 1 + Math.floor(random() * 9) }, () => parts[Math.floor(random() * parts.length)])
      .join(random() < 0.7 ? ' ' : '')
    assert.equal(replaceSynonyms(text, { probability: 0 }), text)
    const { replacements } = replaceWithDetails(text, { randomize: true, random })
    for (const r of replacements) assert.equal(text.slice(r.index, r.index + r.from.length), r.from)
    assert.equal(applyReplacements(text, replacements.map((r) => ({ ...r, to: r.from }))), text)
  }
})

test('dictionary has only clean single words', () => {
  for (const [word, entry] of Object.entries(thesaurus as Thesaurus)) {
    for (const s of Object.values(entry).flatMap((l) => l.split(' ').filter(Boolean))) {
      assert.match(s, /^[a-z]{2,}$/)
      assert.notEqual(s, word)
    }
  }
})
