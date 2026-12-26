/**
 * Builds app/data/thesaurus.json by merging four sources. Run once: see package.json next to this file
 *
 *   WordNet 3.1  senses, parts of speech and how often each sense is used
 *   moby         a huge but noisy thesaurus, used only to confirm WordNet's suggestions
 *   synonyms     a small thesaurus, also used only to confirm
 *   SUBTLEX      word frequencies, so common words win over obscure ones
 *   cuss         words that must never be suggested
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { cuss } from 'cuss';

const require = createRequire(import.meta.url);
const DICT = join(dirname(require.resolve('wordnet-db/package.json')), 'dict');
const MAX_PER_POS = 6;
const MIN_SOURCE_COUNT = 20; // how common a word must be to get an entry
const MIN_TARGET_COUNT = 40; // how common a synonym must be to be suggested
const MIN_SCORE = 0.3;
const COMMON_WORDS = 3500; // these have many meanings, so automatic choices must be much surer
const MIN_COMMON_SCORE = 0.55;

// Not in cuss (or rated low there), but wrong to suggest unprompted.
const BLOCKED = new Set(
  ('urinate micturate piddle puddle pee wee defecate stool fornicate copulate screw bang hump ' +
    'bastard bitch tart tramp cripple crippled retard retarded moron imbecile idiot cretin gyp jew negro ' +
    'harlot hooker psychotic loco zillion madman maniac loony lunatic grub midget virgin oriental colored gay lame dumb psycho lunatic crazy mad fat queer fairy pansy crap damn darn ass butt prick cock dick knocker boob tit bonk fag spade').split(' ')
);

const isWord = (w) => /^[a-z]{2,}$/.test(w);
const isAllowed = (w) => isWord(w) && !BLOCKED.has(w) && !(cuss[w] >= 1);

const frequency = new Map();
for (const { word, count } of require('subtlex-word-frequencies')) {
  if (word === word.toLowerCase()) frequency.set(word, count);
}
const mostCommon = new Set([...frequency].sort((a, b) => b[1] - a[1]).slice(0, COMMON_WORDS).map(([w]) => w));
const freq = (w) => frequency.get(w) ?? 0;

const moby = new Map();
const mobyFile = join(dirname(require.resolve('moby/package.json')), 'words.txt');
for (const line of readFileSync(mobyFile, 'utf8').split(/\r?\n/)) {
  const [head, ...rest] = line.split(',');
  if (isWord(head)) moby.set(head, new Set(rest));
}
// How alike two words are: the overlap between their thesaurus entries (0-1)
const similarity = (a, b) => {
  const A = moby.get(a);
  const B = moby.get(b);
  if (!A || !B || !A.has(b) || !B.has(a)) return 0;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / (A.size + B.size - shared);
};
const small = require('synonyms').dictionary;
const inSmall = (a, b) =>
  Object.hasOwn(small, a) && Object.values(small[a]).some((list) => list.includes(b));

const FILES = { n: 'noun', v: 'verb', a: 'adj', r: 'adv' };
const POS_OF_KEY = { 1: 'n', 2: 'v', 3: 'a', 4: 'r', 5: 'a' };

// How often each word is used in each sense: "word|pos|offset" -> count
const senseCount = new Map();
const senseTotal = new Map();
const sensesOf = new Map(); // "word|pos" -> offsets
for (const line of readFileSync(join(DICT, 'index.sense'), 'utf8').split('\n')) {
  const [key, offset, , tag] = line.trim().split(' ');
  if (!offset) continue;
  const [lemma, rest] = key.split('%');
  if (!isWord(lemma)) continue;
  const id = `${lemma}|${POS_OF_KEY[rest[0]]}`;
  const count = Number(tag) + 0.5;
  if (!sensesOf.has(id)) sensesOf.set(id, []);
  sensesOf.get(id).push(offset);
  senseCount.set(`${id}|${offset}`, count);
  senseTotal.set(id, (senseTotal.get(id) ?? 0) + count);
}
const share = (word, pos, offset) =>
  (senseCount.get(`${word}|${pos}|${offset}`) ?? 0) / (senseTotal.get(`${word}|${pos}`) ?? 1);

// Looser links: similar-to and see-also (adjectives), broader term (nouns, verbs)
const RELATION_WEIGHT = { '&': 0.2, '^': 0.3, '@': 0.12 };

// Synsets: "pos|offset" -> { words, related: [[weight, key]] }
const synsets = new Map();
for (const [pos, file] of Object.entries(FILES)) {
  for (const line of readFileSync(join(DICT, `data.${file}`), 'utf8').split('\n')) {
    if (!/^\d{8} /.test(line)) continue;
    const f = line.split(' | ')[0].trim().split(' ');
    const n = parseInt(f[3], 16);
    const words = [];
    for (let i = 0; i < n; i++) {
      const w = f[4 + i * 2].replace(/\((a|p|ip)\)$/, '');
      if (isWord(w)) words.push(w); // capitalised entries are proper names
    }
    const related = [];
    let i = 4 + n * 2;
    const pointers = Number(f[i++]);
    for (let p = 0; p < pointers; p++, i += 4) {
      const weight = RELATION_WEIGHT[f[i]];
      if (weight && f[i + 3] === '0000') related.push([weight, `${f[i + 2] === 's' ? 'a' : f[i + 2]}|${f[i + 1]}`]);
    }
    synsets.set(`${pos}|${f[0]}`, { words, related });
  }
}

// Hand-picked entries. An empty string means "never replace"; "vt" is a verb followed by its object.
const overrides = JSON.parse(readFileSync(new URL('./overrides.json', import.meta.url), 'utf8'));

const out = {};
for (const [id, offsets] of sensesOf) {
  const [word, pos] = id.split('|');
  if (freq(word) < MIN_SOURCE_COUNT || Object.hasOwn(overrides, word)) continue;
  const isCommon = mostCommon.has(word);
  // Skip rare uses: "pitch" as a verb of the sky, "tin" as a verb.
  const total = ['n', 'v', 'a', 'r'].reduce((sum, p) => sum + (senseTotal.get(`${word}|${p}`) ?? 0), 0);
  if (senseTotal.get(id) / total < (isCommon ? 0.6 : 0.35)) continue;
  const scores = new Map();
  const add = (c, value) => {
    if (pos === 'n' && /[^sui]s$/.test(c)) return; // plural: would break "is"/"are"
    if (pos === 'r' && word.endsWith('ly') && !c.endsWith('ly')) return; // "loudly" -> "loud"
    if (c === word || !isAllowed(c) || freq(c) < MIN_TARGET_COUNT) return;
    scores.set(c, (scores.get(c) ?? 0) + value);
  };
  for (const offset of offsets) {
    const p = share(word, pos, offset);
    const synset = synsets.get(`${pos}|${offset}`);
    for (const c of synset.words) add(c, p * (0.35 + 0.65 * share(c, pos, offset)));
    for (const [weight, key] of synset.related) {
      for (const c of synsets.get(key).words) add(c, weight * p * share(c, ...key.split('|')));
    }
  }
  const ranked = [...scores]
    .map(([c, score]) => {
      const alike = similarity(word, c);
      const confirmed =
        (moby.get(word)?.has(c) ? 1 : 0) + (moby.get(c)?.has(word) ? 1 : 0) +
        (inSmall(word, c) || inSmall(c, word) ? 1 : 0);
      const common = Math.min(1, Math.log10(freq(c)) / 3.5);
      return [c, (score * (0.3 + 0.3 * confirmed) + 1.3 * alike) * (0.4 + 0.6 * common)];
    })
    .filter(([, score]) => score >= (isCommon ? MIN_COMMON_SCORE : MIN_SCORE))
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_PER_POS)
    .map(([c]) => c);
  if (ranked.length) (out[word] ??= {})[pos] = ranked.join(' ');
}

for (const [word, entry] of Object.entries(overrides)) {
  out[word] = { ...out[word], ...entry };
}

const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
const target = new URL('../../app/data/thesaurus.json', import.meta.url);
writeFileSync(target, JSON.stringify(sorted));
console.log(`${Object.keys(sorted).length} words written to app/data/thesaurus.json`);
