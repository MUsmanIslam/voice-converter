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

test('changes a verb pair only when the pair is safe', () => {
  assert.equal(replaceSynonyms('He is looking for it.'), 'He is searching for it.')
  assert.equal(replaceSynonyms('She gave up.'), 'She gave up.')
})

test('uses object-only synonyms only before an object', () => {
  assert.equal(replaceSynonyms('John eats an apple.'), 'John consumes an apple.')
  assert.equal(replaceSynonyms('It is time to eat.'), 'It is time to eat.')
  assert.match(replaceSynonyms('He runs a hotel.'), /^He operates a/)
})

test('changes linking words only when asked, and only where they fit', () => {
  const on = { linkingWords: true }
  assert.equal(replaceSynonyms('She is very happy.'), 'She is very glad.')
  assert.equal(replaceSynonyms('She is very happy.', on), 'She is extremely glad.')
  assert.match(replaceSynonyms('How many people came?', on), /^How many /)
  assert.match(replaceSynonyms('It fell because of the rain.', on), /because of/)
})

test('changes most words in everyday sentences', () => {
  assert.equal(replaceSynonyms('She cooked dinner and he washed the dishes.'), 'She prepared supper and he cleaned the plates.')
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

// ---- Word files ----
const { default: JSZip } = await import('jszip')
const xmldom = (await import('@xmldom/xmldom')) as any
const { replaceSynonymsInDocx } = await import('../app/utils/docxEdit.ts')
const { default: careful } = await import('../app/data/document-synonyms.json', { with: { type: 'json' } })

const run = (t: string, props = '') => `<w:r>${props}<w:t xml:space="preserve">${t}</w:t></w:r>`
const para = (inner: string, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${inner}</w:p>`

async function convertBody(body: string, ignore?: string[]) {
  const zip = new JSZip()
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`, { createFolders: false })
  const r = await replaceSynonymsInDocx(await zip.generateAsync({ type: 'uint8array' }), createSynonymReplacer(careful as Thesaurus), { ignore }, undefined, xmldom)
  assert.ok(!Object.values((await JSZip.loadAsync(r.data)).files).some((f) => f.dir))
  const xml = await (await JSZip.loadAsync(r.data)).file('word/document.xml')!.async('string')
  return { ...r, xml, text: xml.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').trim() }
}

test('Word: changes words and keeps bold, even when a word is split between runs', async () => {
  const bold = '<w:rPr><w:b/></w:rPr>'
  const r = await convertBody(para(run('This is a ') + run('huge', bold) + run(' step that hel') + run('ps the whole team.', bold)))
  assert.equal(r.text, 'This is an enormous step that assists the entire team.')
  assert.equal(r.xml.match(/<w:b\/>/g)?.length, 2)
  assert.match(r.xml, /<w:b\/><\/w:rPr><w:t xml:space="preserve">enormous<\/w:t>/)
  assert.equal(r.converted, 3)
})

test('Word: leaves headings, quotes, citations, code and references alone', async () => {
  const body = [
    para(run('We show how to build a huge and useful tool'), 'Heading1'),
    para(run('She said “we build huge things” and left the room.')),
    para(run('The team was there [CITE: build huge things] and (build huge, 2023) again.')),
    para(run('The value is stored in build_huge and huge=build for them.')),
    para(run('References')),
    para(run('Smith, J. (2020). How to build a huge and useful thing quickly.')),
  ].join('')
  const r = await convertBody(body)
  assert.equal(r.converted, 0, JSON.stringify(r.changes))
})

test('Word: keeps key terms and the words you list', async () => {
  const line = para(run('The method was used here and it is quite huge.'))
  assert.match((await convertBody(line)).text, /approach .* enormous/)
  assert.match((await convertBody(line, ['method'])).text, /method .* enormous/)
  assert.match((await convertBody(line.repeat(4))).text, /^(The method was used here and it is quite huge\.\n?){4}$/)
})
