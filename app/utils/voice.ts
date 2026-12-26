// Rule-based active <-> passive converter for English sentences.
// It looks for: subject + verb group + object (+ the rest of the sentence),
// and uses the compromise NLP library to tag and conjugate verbs it does not know.

import nlp from 'compromise'

// base: [past, past participle]
const IRREGULAR: Record<string, [string, string]> = {
  arise: ['arose', 'arisen'], awake: ['awoke', 'awoken'], bear: ['bore', 'born'],
  beat: ['beat', 'beaten'], become: ['became', 'become'], begin: ['began', 'begun'],
  bend: ['bent', 'bent'], bet: ['bet', 'bet'], bind: ['bound', 'bound'], bite: ['bit', 'bitten'],
  bleed: ['bled', 'bled'], blow: ['blew', 'blown'], break: ['broke', 'broken'], breed: ['bred', 'bred'],
  bring: ['brought', 'brought'], broadcast: ['broadcast', 'broadcast'], build: ['built', 'built'],
  burn: ['burnt', 'burnt'], burst: ['burst', 'burst'], buy: ['bought', 'bought'], cast: ['cast', 'cast'],
  catch: ['caught', 'caught'], choose: ['chose', 'chosen'], cling: ['clung', 'clung'], come: ['came', 'come'],
  cost: ['cost', 'cost'], creep: ['crept', 'crept'], cut: ['cut', 'cut'], deal: ['dealt', 'dealt'],
  dig: ['dug', 'dug'], do: ['did', 'done'], draw: ['drew', 'drawn'], dream: ['dreamt', 'dreamt'],
  drink: ['drank', 'drunk'], drive: ['drove', 'driven'], eat: ['ate', 'eaten'], fall: ['fell', 'fallen'],
  feed: ['fed', 'fed'], feel: ['felt', 'felt'], fight: ['fought', 'fought'], find: ['found', 'found'],
  fly: ['flew', 'flown'], forbid: ['forbade', 'forbidden'], forget: ['forgot', 'forgotten'],
  forgive: ['forgave', 'forgiven'], freeze: ['froze', 'frozen'], get: ['got', 'got'], give: ['gave', 'given'],
  go: ['went', 'gone'], grind: ['ground', 'ground'], grow: ['grew', 'grown'], hang: ['hung', 'hung'],
  have: ['had', 'had'], hear: ['heard', 'heard'], hide: ['hid', 'hidden'], hit: ['hit', 'hit'],
  hold: ['held', 'held'], hurt: ['hurt', 'hurt'], keep: ['kept', 'kept'], know: ['knew', 'known'],
  lay: ['laid', 'laid'], lead: ['led', 'led'], leave: ['left', 'left'], lend: ['lent', 'lent'],
  let: ['let', 'let'], light: ['lit', 'lit'], lose: ['lost', 'lost'], make: ['made', 'made'],
  mean: ['meant', 'meant'], meet: ['met', 'met'], pay: ['paid', 'paid'], put: ['put', 'put'],
  quit: ['quit', 'quit'], read: ['read', 'read'], ride: ['rode', 'ridden'], ring: ['rang', 'rung'],
  rise: ['rose', 'risen'], run: ['ran', 'run'], say: ['said', 'said'], see: ['saw', 'seen'],
  seek: ['sought', 'sought'], sell: ['sold', 'sold'], send: ['sent', 'sent'], set: ['set', 'set'],
  sew: ['sewed', 'sewn'], shake: ['shook', 'shaken'], shoot: ['shot', 'shot'], show: ['showed', 'shown'],
  shut: ['shut', 'shut'], sing: ['sang', 'sung'], sink: ['sank', 'sunk'], sit: ['sat', 'sat'],
  slay: ['slew', 'slain'], sleep: ['slept', 'slept'], slide: ['slid', 'slid'], speak: ['spoke', 'spoken'],
  spend: ['spent', 'spent'], spin: ['spun', 'spun'], split: ['split', 'split'], spread: ['spread', 'spread'],
  stand: ['stood', 'stood'], steal: ['stole', 'stolen'], stick: ['stuck', 'stuck'], sting: ['stung', 'stung'],
  strike: ['struck', 'struck'], swear: ['swore', 'sworn'], sweep: ['swept', 'swept'], swim: ['swam', 'swum'],
  swing: ['swung', 'swung'], take: ['took', 'taken'], teach: ['taught', 'taught'], tear: ['tore', 'torn'],
  tell: ['told', 'told'], think: ['thought', 'thought'], throw: ['threw', 'thrown'],
  understand: ['understood', 'understood'], upset: ['upset', 'upset'], wake: ['woke', 'woken'],
  wear: ['wore', 'worn'], weave: ['wove', 'woven'], win: ['won', 'won'], wind: ['wound', 'wound'],
  withdraw: ['withdrew', 'withdrawn'], write: ['wrote', 'written'],
}

// Common regular verbs, so the converter can tell verbs from nouns.
const REGULAR = `accept add admire admit adopt advise allow announce answer appoint appreciate arrange arrest ask
attack attend avoid bake ban beg believe blame boil book borrow bother brush burn call carry change chase
chat check cheer chop clean clear climb close collect comb command complete cook copy correct count cover
crash create cross cry damage dance decide decorate defeat defend deliver demand deny describe design
destroy develop discover discuss dislike divide drag dress drop dry earn employ enjoy enter examine
explain export fetch fill finish fire fix fold follow force form fry grab greet guard guide hand handle
hate heat help hire hope hug hunt hurry identify ignore imagine import improve include inform inspect
interview introduce invent invite iron join jump kick kill kiss knock label laugh learn lift like listen
load lock look love manage mark marry measure mend milk miss mix move need notice obey offer open order
organize own pack paint park pass peel pick plan plant play plow polish pour praise prefer prepare
present press prevent print produce promise protect provide publish pull punish push question raise
reach receive record recycle refuse reject remember remove rent repair repeat replace reply report
rescue respect return rob roll rub ruin save scold scrub search select serve share shout sign smell
solve sort start steer stop store study submit supply support surprise surround taste test thank tidy
touch tow train translate trap travel treat trust try type use visit wait walk want warn wash watch
water welcome wipe worry wrap answer`.split(/\s+/).filter(Boolean)

const VERBS = new Set<string>([...Object.keys(IRREGULAR), ...REGULAR])

const PAST_TO_BASE: Record<string, string> = {}
const PP_TO_BASE: Record<string, string> = {}
for (const [base, [past, pp]] of Object.entries(IRREGULAR)) {
  if (!(past in PAST_TO_BASE)) PAST_TO_BASE[past] = base
  if (!(pp in PP_TO_BASE)) PP_TO_BASE[pp] = base
}
// "read" and "lay" etc. are ambiguous; keep base readings sensible.
PAST_TO_BASE['lay'] = 'lie'

const DOUBLE = new Set(
  'stop plan drop admit prefer rob grab shop chat hug jog rub beg ban tap nod pat ship slip trip skip hop step chop drag trap submit scrub'.split(' '),
)

const DETERMINERS = new Set(
  'the a an my your his her its our their this that these those some every each any no one two three four five many several'.split(' '),
)
const SUBJ_PRONOUNS = ['i', 'you', 'he', 'she', 'it', 'we', 'they']
const OBJ_PRONOUNS = ['me', 'you', 'him', 'her', 'it', 'us', 'them']
const S2O: Record<string, string> = { i: 'me', you: 'you', he: 'him', she: 'her', it: 'it', we: 'us', they: 'them' }
const O2S: Record<string, string> = { me: 'I', you: 'you', him: 'he', her: 'she', it: 'it', us: 'we', them: 'they' }
const MODALS = new Set('will would can could shall should may might must'.split(' '))
const BE = new Set(['am', 'is', 'are', 'was', 'were'])
const STOP_WORDS = new Set(
  `in on at with to from for into onto under over near behind beside between through during after before
  since until about across along around against without by yesterday today tonight tomorrow now
  every last next quickly slowly carefully happily loudly quietly well badly again already often always
  and but or because when while if so then here there daily weekly`.split(/\s+/).filter(Boolean),
)

const REL = new Set(['that', 'which', 'who'])
const CONJ = new Set(['and', 'but', 'or', 'so', 'because', 'while', 'when', 'although', 'whereas', 'yet'])
// Nouns where "in which" reads better than "by which" ("a model in which LLMs are used").
const IN_WHICH = new Set(
  'model system platform process method approach scheme framework program programme project business service app application network marketplace market structure plan setup way'.split(' '),
)

// ---------- compromise (NLP library) helpers ----------
// compromise tags words in context, so verbs that are not in the lists above
// can still be found and conjugated.

type Conj = { Infinitive?: string; PastTense?: string; PresentTense?: string; Gerund?: string }
const conjCache = new Map<string, Conj | null>()
function conj(w: string): Conj | null {
  if (conjCache.has(w)) return conjCache.get(w) ?? null
  let c: Conj | null = null
  try {
    c = ((nlp(`they ${w}`).verbs() as any).conjugate()[0] as Conj) ?? null
  } catch {
    c = null
  }
  conjCache.set(w, c)
  return c
}

let CTX_VERBS = new Set<string>()
let CTX_COMMON_PLURALS = new Set<string>()
function setContext(words: string[]) {
  CTX_VERBS = new Set()
  CTX_COMMON_PLURALS = new Set()
  try {
    const terms = nlp(words.join(' ')).terms().json() as any[]
    for (const t of terms) {
      const term = t.terms?.[0]
      const tags: string[] = term?.tags ?? []
      if (tags.includes('Verb') && !tags.includes('Copula') && !tags.includes('Modal') && !tags.includes('Auxiliary')) {
        CTX_VERBS.add(String(term.normal ?? t.text).toLowerCase())
      }
      if (tags.includes('Plural') && !tags.includes('ProperNoun') && !tags.includes('Acronym')) {
        CTX_COMMON_PLURALS.add(String(term.normal ?? t.text).toLowerCase())
      }
    }
  } catch {
    // ignore: fall back to the word lists
  }
}

// ---------- verb form helpers ----------

function baseFromEd(w: string): string {
  if (w.endsWith('ied')) return w.slice(0, -3) + 'y'
  const cands = [w.slice(0, -1), w.slice(0, -2), w.slice(0, -3)]
  for (const c of cands) if (VERBS.has(c)) return c
  // doubled consonant: stopped -> stop
  if (w.length > 4 && w[w.length - 3] === w[w.length - 4]) return w.slice(0, -3)
  const c = conj(w)
  if (c?.Infinitive && c.PastTense === w) return c.Infinitive
  return w.slice(0, -2)
}

function baseFromPP(w: string): string | null {
  if (w in PP_TO_BASE) return PP_TO_BASE[w]
  if (w in PAST_TO_BASE) return PAST_TO_BASE[w]
  if (w.endsWith('ed')) return baseFromEd(w)
  return null
}

function baseFromS(w: string): string | null {
  const special: Record<string, string> = { has: 'have', does: 'do', goes: 'go' }
  if (w in special) return special[w]
  if (w.endsWith('ies') && VERBS.has(w.slice(0, -3) + 'y')) return w.slice(0, -3) + 'y'
  if (w.endsWith('es') && VERBS.has(w.slice(0, -2))) return w.slice(0, -2)
  if (w.endsWith('s') && VERBS.has(w.slice(0, -1))) return w.slice(0, -1)
  return null
}

function baseFromIng(w: string): string | null {
  if (!w.endsWith('ing') || w.length < 5) return null
  const stem = w.slice(0, -3)
  if (stem.endsWith('y') && VERBS.has(stem.slice(0, -1) + 'ie')) return stem.slice(0, -1) + 'ie'
  for (const c of [stem, stem + 'e', stem.slice(0, -1)]) if (VERBS.has(c)) return c
  if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) return stem.slice(0, -1)
  return stem
}

function past(base: string): string {
  if (base in IRREGULAR) return IRREGULAR[base][0]
  if (base.endsWith('e')) return base + 'd'
  if (/[^aeiou]y$/.test(base)) return base.slice(0, -1) + 'ied'
  if (DOUBLE.has(base)) return base + base[base.length - 1] + 'ed'
  return base + 'ed'
}

function pp(base: string): string {
  if (base in IRREGULAR) return IRREGULAR[base][1]
  return past(base)
}

function ing(base: string): string {
  if (base.endsWith('ie')) return base.slice(0, -2) + 'ying'
  if (base.endsWith('e') && !base.endsWith('ee') && base !== 'be') return base.slice(0, -1) + 'ing'
  if (DOUBLE.has(base)) return base + base[base.length - 1] + 'ing'
  return base + 'ing'
}

function third(base: string): string {
  if (base === 'have') return 'has'
  if (base === 'be') return 'is'
  if (/(s|x|z|ch|sh|o)$/.test(base)) return base + 'es'
  if (/[^aeiou]y$/.test(base)) return base.slice(0, -1) + 'ies'
  return base + 's'
}

// What a word could be as a main verb, and in which form.
type VerbForm = 'base' | 's' | 'past' | 'pp' | 'ing'
function verbReadings(w: string): { base: string; form: VerbForm }[] {
  const out: { base: string; form: VerbForm }[] = []
  if (VERBS.has(w)) out.push({ base: w, form: 'base' })
  const s = baseFromS(w)
  if (s) out.push({ base: s, form: 's' })
  const p = w in PAST_TO_BASE ? PAST_TO_BASE[w] : w.endsWith('ed') ? baseFromEd(w) : null
  if (p) out.push({ base: p, form: 'past' })
  if (w in PP_TO_BASE) out.push({ base: PP_TO_BASE[w], form: 'pp' })
  const g = baseFromIng(w)
  if (g && VERBS.has(g)) out.push({ base: g, form: 'ing' })
  if (out.length === 0 && CTX_VERBS.has(w)) {
    const c = conj(w)
    if (c?.Infinitive) {
      VERBS.add(c.Infinitive)
      const form: VerbForm =
        w === c.PastTense ? 'past' : w === c.Gerund ? 'ing' : w === c.PresentTense && w !== c.Infinitive ? 's' : 'base'
      out.push({ base: c.Infinitive, form })
    }
  }
  return out
}

function isVerbish(w: string): boolean {
  const lw = w.toLowerCase()
  return MODALS.has(lw) || BE.has(lw) || ['has', 'have', 'had', 'do', 'does', 'did'].includes(lw) ||
    verbReadings(lw).some((r) => r.form !== 'ing')
}

// ---------- noun phrases ----------

// Common nouns that often start a sentence without a determiner ("Tea is liked by Mary").
const COMMON_NOUNS = new Set(
  `tea coffee milk water juice rice bread food meat fish fruit football cricket hockey tennis chess music
  homework money english urdu math maths science history art news information work paper glass wood
  dinner lunch breakfast tea food water letters books cars credits publishers students children people
  furniture equipment software data research advice knowledge traffic weather salt sugar oil gold`.split(/\s+/).filter(Boolean),
)

type NP = { words: string[]; pronoun?: string; proper: boolean }

function isCap(w: string) {
  return /^[A-Z]/.test(w)
}

// Read a noun phrase starting at i. Returns the phrase and the next index.
function readSubject(words: string[], i: number): { np: NP; next: number } | null {
  if (i >= words.length) return null
  const w = words[i]
  const lw = w.toLowerCase()
  if (SUBJ_PRONOUNS.includes(lw)) return { np: { words: [w], pronoun: lw, proper: lw === 'i' }, next: i + 1 }
  let j = i
  if (DETERMINERS.has(lw)) {
    j = i + 1
    // need at least one word after the determiner before the verb
    if (j >= words.length) return null
    j++
    while (j < words.length && !isVerbish(words[j]) && words[j].toLowerCase() !== 'and' && !REL.has(words[j].toLowerCase())) j++
    // "The cat and the dog chased..."
    if (j < words.length && words[j].toLowerCase() === 'and') {
      const more = readSubject(words, j + 1)
      if (more) return { np: { words: [...words.slice(i, j + 1), ...more.np.words], proper: false }, next: more.next }
    }
    return { np: { words: words.slice(i, j), proper: false }, next: j }
  }
  if (isCap(w) && !COMMON_NOUNS.has(lw) && !(i === 0 && CTX_COMMON_PLURALS.has(lw))) {
    j = i + 1
    while (j < words.length && isCap(words[j]) && !isVerbish(words[j])) j++
    let np: NP = { words: words.slice(i, j), proper: true }
    if (j < words.length && words[j].toLowerCase() === 'and') {
      const more = readSubject(words, j + 1)
      if (more) return { np: { words: [...np.words, 'and', ...more.np.words], proper: true }, next: more.next }
    }
    return { np, next: j }
  }
  // bare plural noun etc: "Dogs chase cats"
  j = i + 1
  while (j < words.length && !isVerbish(words[j]) && !REL.has(words[j].toLowerCase())) j++
  return { np: { words: words.slice(i, j), proper: false }, next: j }
}

// Object (or agent) phrase after the verb: stop at a preposition / time word.
function readObject(words: string[], i: number, pronouns: string[]): { np: NP; next: number } | null {
  if (i >= words.length) return null
  const w = words[i]
  const lw = w.toLowerCase()
  if (pronouns.includes(lw)) {
    return { np: { words: [w], pronoun: lw, proper: false }, next: i + 1 }
  }
  if (STOP_WORDS.has(lw) && !DETERMINERS.has(lw)) return null
  let j = i + 1
  if (isCap(w) && !DETERMINERS.has(lw)) {
    while (j < words.length && isCap(words[j])) j++
  } else {
    while (j < words.length && !STOP_WORDS.has(words[j].toLowerCase()) && !DETERMINERS.has(words[j].toLowerCase()) && !REL.has(words[j].toLowerCase())) j++
  }
  let np: NP = { words: words.slice(i, j), proper: isCap(w) && !DETERMINERS.has(lw) }
  if (j < words.length && words[j].toLowerCase() === 'and') {
    const more = readObject(words, j + 1, pronouns)
    if (more) {
      np = { words: [...np.words, 'and', ...more.np.words], proper: false }
      j = more.next
    }
  }
  return { np, next: j }
}

function isPlural(np: NP): boolean {
  if (np.pronoun) return ['we', 'they', 'us', 'them', 'you'].includes(np.pronoun)
  if (np.words.some((w) => w.toLowerCase() === 'and')) return true
  const first = np.words[0].toLowerCase()
  if (['these', 'those', 'many', 'several', 'some', 'two', 'three', 'four', 'five'].includes(first)) return true
  if (['a', 'an', 'this', 'that', 'every', 'each', 'one'].includes(first)) return false
  const last = np.words[np.words.length - 1].toLowerCase()
  const irregularPlural = ['people', 'children', 'men', 'women', 'mice', 'feet', 'teeth', 'geese', 'police']
  if (irregularPlural.includes(last)) return true
  return /[^s]s$/.test(last) && !/(ss|us|is)$/.test(last)
}

function npText(np: NP, asCase: 'subject' | 'object', atStart: boolean): string {
  if (np.pronoun) {
    const p = asCase === 'subject' ? (O2S[np.pronoun] ?? (np.pronoun === 'i' ? 'I' : np.pronoun)) : (S2O[np.pronoun] ?? np.pronoun)
    return p
  }
  const words = [...np.words]
  if (!np.proper && atStart === false && isCap(words[0]) && DETERMINERS.has(words[0].toLowerCase())) {
    words[0] = words[0].toLowerCase()
  }
  return words.join(' ')
}

function lowerFirstIfCommon(np: NP): NP {
  if (np.pronoun || np.proper) return np
  const words = [...np.words]
  words[0] = words[0].toLowerCase()
  return { ...np, words }
}

function beFor(np: NP, tense: 'present' | 'past'): string {
  const isI = np.pronoun === 'i' || np.pronoun === 'me'
  if (tense === 'present') return isI ? 'am' : isPlural(np) ? 'are' : 'is'
  return isI ? 'was' : isPlural(np) ? 'were' : 'was'
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function join(parts: string[]) {
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
}

// Skip over a relative clause that starts at i ("that uses LLMs", "who wrote the book",
// "that he wrote"). Returns the index just after it.
function skipRelative(words: string[], i: number): number {
  const lw = (k: number) => (words[k] ?? '').toLowerCase()
  let j = i + 1
  // object relative: "the book that he wrote"
  const inner = readSubject(words, j)
  if (inner && inner.next < words.length && !isVerbish(words[j]) && isVerbish(words[inner.next])) j = inner.next
  const aux = new Set([...MODALS, ...BE, 'has', 'have', 'had', 'do', 'does', 'did', 'not', 'be', 'been', 'being'])
  while (j < words.length && aux.has(lw(j))) j++
  if (j < words.length && isVerbish(words[j])) j++
  const obj = readObject(words, j, OBJ_PRONOUNS)
  if (obj && j > i + 1) {
    // stop where the main clause's verb starts ("the bike | broke the window")
    let end = obj.next
    for (let k = j + 1; k < obj.next; k++) {
      const w = lw(k)
      if (CTX_VERBS.has(w) || MODALS.has(w) || BE.has(w)) { end = k; break }
    }
    j = end
  }
  return j
}

// ---------- active -> passive ----------

type Tense =
  | 'present' | 'past' | 'presentCont' | 'pastCont' | 'presentPerfect' | 'pastPerfect' | 'modal' | 'modalPerfect'

export type Result = { ok: true; text: string } | { ok: false; text: string; reason: string }

function splitPunct(sentence: string): { body: string; punct: string } {
  const m = sentence.trim().match(/^(.*?)([.!?]*)$/s)
  const body = (m?.[1] ?? sentence).trim().replace(/,/g, '')
  const punct = m?.[2] || '.'
  return { body, punct: punct.includes('?') ? '?' : punct.includes('!') ? '!' : '.' }
}

function passiveClause(words: string[]): Result {
  const sentence = words.join(' ')
  if (words.length < 3) return { ok: false, text: sentence.trim(), reason: 'This sentence has no object, so it cannot be made passive.' }

  const subj = readSubject(words, 0)
  if (!subj) return { ok: false, text: sentence.trim(), reason: 'Could not find the subject.' }
  let i = subj.next
  const lw = (k: number) => (words[k] ?? '').toLowerCase()

  // "The boy who stole the bike broke the window": keep "who stole the bike" with the subject.
  if (REL.has(lw(i))) {
    const rel = skipRelative(words, i)
    if (rel > i) {
      subj.np = { words: words.slice(0, rel), proper: subj.np.proper, pronoun: undefined }
      i = rel
    }
  }

  let tense: Tense | null = null
  let modal = ''
  let negative = false
  let base: string | null = null

  const takeNot = () => {
    if (lw(i) === 'not' || lw(i) === "n't") { negative = true; i++ }
  }

  if (MODALS.has(lw(i))) {
    modal = lw(i); i++; takeNot()
    if (lw(i) === 'have') { i++; base = baseFromPP(lw(i)); tense = 'modalPerfect'; i++ }
    else { base = VERBS.has(lw(i)) ? lw(i) : null; tense = 'modal'; i++ }
  } else if (BE.has(lw(i))) {
    const be = lw(i); i++; takeNot()
    base = baseFromIng(lw(i))
    if (!base) return { ok: false, text: sentence.trim(), reason: 'This looks like it may already be passive, or has no action verb.' }
    tense = be === 'was' || be === 'were' ? 'pastCont' : 'presentCont'
    i++
  } else if (lw(i) === 'has' || lw(i) === 'have' || lw(i) === 'had') {
    const h = lw(i)
    const nextBase = baseFromPP(lw(i + 1)) ?? (lw(i + 1) === 'not' ? baseFromPP(lw(i + 2)) : null)
    if (nextBase) {
      i++; takeNot()
      base = baseFromPP(lw(i)); i++
      tense = h === 'had' ? 'pastPerfect' : 'presentPerfect'
    } else {
      base = 'have'; tense = h === 'had' ? 'past' : 'present'; i++
    }
  } else if (lw(i) === 'do' || lw(i) === 'does' || lw(i) === 'did') {
    const d = lw(i); i++; takeNot()
    base = VERBS.has(lw(i)) ? lw(i) : null; i++
    tense = d === 'did' ? 'past' : 'present'
  } else {
    const r = verbReadings(lw(i))
    const pick = r.find((x) => x.form === 'past') ?? r.find((x) => x.form === 's') ?? r.find((x) => x.form === 'base')
    if (pick) {
      base = pick.base
      tense = pick.form === 'past' ? 'past' : 'present'
      // "read", "put", "cut": same form for present and past; assume past
      if (pick.form === 'base' && r.some((x) => x.form === 'past') && !isPlural(subj.np) && subj.np.pronoun !== 'i' && subj.np.pronoun !== 'you') tense = 'past'
      i++
    }
  }

  if (!base || !tense) return { ok: false, text: sentence.trim(), reason: 'Could not find the main verb.' }

  const obj = readObject(words, i, OBJ_PRONOUNS)
  if (!obj) return { ok: false, text: sentence.trim(), reason: 'This verb has no object, so it cannot be made passive.' }
  let rest = words.slice(obj.next)
  let objNp = obj.np
  // "the mouse that ate the cheese": the relative clause stays with its noun.
  if (rest.length && REL.has(rest[0].toLowerCase()) && !objNp.pronoun) {
    const end = skipRelative(words, obj.next)
    objNp = { ...objNp, words: [...objNp.words, ...words.slice(obj.next, end)] }
    rest = words.slice(end)
  }

  const newSubj = lowerFirstIfCommon(objNp)
  const part = pp(base)
  const not = negative ? 'not' : ''
  let verb: string[]
  switch (tense) {
    case 'present': verb = [beFor(newSubj, 'present'), not, part]; break
    case 'past': verb = [beFor(newSubj, 'past'), not, part]; break
    case 'presentCont': verb = [beFor(newSubj, 'present'), not, 'being', part]; break
    case 'pastCont': verb = [beFor(newSubj, 'past'), not, 'being', part]; break
    case 'presentPerfect': verb = [isPlural(newSubj) || newSubj.pronoun === 'i' || newSubj.pronoun === 'me' ? 'have' : 'has', not, 'been', part]; break
    case 'pastPerfect': verb = ['had', not, 'been', part]; break
    case 'modal': verb = [modal, not, 'be', part]; break
    case 'modalPerfect': verb = [modal, not, 'have been', part]; break
  }

  const agent = 'by ' + npText(lowerFirstIfCommon(subj.np), 'object', false)
  // Put "by ..." right after the verb, unless the rest is a second object ("given a book").
  const restStartsWithNoun = rest.length > 0 && !STOP_WORDS.has(rest[0].toLowerCase())
  const subjText = npText(newSubj, 'subject', true)
  const parts = restStartsWithNoun
    ? [subjText, ...verb, ...rest, agent]
    : [subjText, ...verb, agent, ...rest]
  return { ok: true, text: join(parts) }
}

// ---------- passive -> active ----------

function activeClause(words: string[]): Result {
  const sentence = words.join(' ')
  const lw = (k: number) => (words[k] ?? '').toLowerCase()

  const subj = readSubject(words, 0)
  if (!subj) return { ok: false, text: sentence.trim(), reason: 'Could not find the subject.' }
  let i = subj.next
  let negative = false
  let tense: Tense | null = null
  let modal = ''
  const takeNot = () => {
    if (lw(i) === 'not') { negative = true; i++ }
  }

  if (MODALS.has(lw(i))) {
    modal = lw(i); i++; takeNot()
    if (lw(i) === 'be') { tense = 'modal'; i++ }
    else if (lw(i) === 'have' && lw(i + 1) === 'been') { tense = 'modalPerfect'; i += 2 }
  } else if (lw(i) === 'has' || lw(i) === 'have' || lw(i) === 'had') {
    const h = lw(i); i++; takeNot()
    if (lw(i) === 'been') { tense = h === 'had' ? 'pastPerfect' : 'presentPerfect'; i++ }
  } else if (BE.has(lw(i))) {
    const be = lw(i); i++; takeNot()
    const pastBe = be === 'was' || be === 'were'
    if (lw(i) === 'being') { tense = pastBe ? 'pastCont' : 'presentCont'; i++ }
    else tense = pastBe ? 'past' : 'present'
  }

  if (!tense) return { ok: false, text: sentence.trim(), reason: 'This does not look like a passive sentence (no "is/was/been ... + past participle").' }
  const base = baseFromPP(lw(i))
  if (!base) return { ok: false, text: sentence.trim(), reason: 'Could not find the past participle (like "eaten" or "chased").' }
  i++

  // Find "by" + agent
  const byAt = words.findIndex((w, k) => k >= i && w.toLowerCase() === 'by')
  let agent: NP
  let middle: string[]
  let tail: string[]
  if (byAt >= 0) {
    const a = readObject(words, byAt + 1, [...OBJ_PRONOUNS, ...SUBJ_PRONOUNS])
    if (!a) return { ok: false, text: sentence.trim(), reason: 'Could not read who did the action after "by".' }
    agent = a.np
    middle = words.slice(i, byAt)
    tail = words.slice(a.next)
    // "by the boy who stole the bike": keep the relative clause with the agent.
    if (tail.length && REL.has(tail[0].toLowerCase()) && !agent.pronoun) {
      const end = skipRelative(words, a.next)
      agent = { ...agent, words: [...agent.words, ...words.slice(a.next, end)] }
      tail = words.slice(end)
    }
  } else {
    agent = { words: ['someone'], proper: false }
    middle = words.slice(i)
    tail = []
  }

  const agentSubj: NP = agent.pronoun
    ? { ...agent, pronoun: (O2S[agent.pronoun] ?? agent.pronoun).toLowerCase() }
    : lowerFirstIfCommon(agent)
  const plural = isPlural(agentSubj)
  const isI = agentSubj.pronoun === 'i'
  const third3 = !plural && !isI && agentSubj.pronoun !== 'you'
  const not = negative

  let verb: string[]
  switch (tense) {
    case 'present':
      verb = not ? [third3 ? 'does' : 'do', 'not', base] : [third3 ? third(base) : base]; break
    case 'past':
      verb = not ? ['did', 'not', base] : [past(base)]; break
    case 'presentCont':
      verb = [isI ? 'am' : plural || agentSubj.pronoun === 'you' ? 'are' : 'is', not ? 'not' : '', ing(base)]; break
    case 'pastCont':
      verb = [plural || agentSubj.pronoun === 'you' ? 'were' : 'was', not ? 'not' : '', ing(base)]; break
    case 'presentPerfect':
      verb = [third3 ? 'has' : 'have', not ? 'not' : '', pp(base)]; break
    case 'pastPerfect':
      verb = ['had', not ? 'not' : '', pp(base)]; break
    case 'modal':
      verb = [modal, not ? 'not' : '', base]; break
    case 'modalPerfect':
      verb = [modal, not ? 'not' : '', 'have', pp(base)]; break
  }

  let agentText: string
  if (agentSubj.pronoun) agentText = agentSubj.pronoun === 'i' ? 'I' : agentSubj.pronoun
  else agentText = agentSubj.words.join(' ')

  const objText = npText(lowerFirstIfCommon(subj.np), 'object', false)
  return { ok: true, text: join([agentText, ...verb, objText, ...middle, ...tail]) }
}

// ---------- longer sentences ----------

function looksLikeClause(words: string[]): boolean {
  const s = readSubject(words, 0)
  if (!s || s.next >= words.length) return false
  let i = s.next
  if (REL.has(words[i].toLowerCase())) i = skipRelative(words, i)
  return i < words.length && isVerbish(words[i])
}

function anFor(w: string) {
  if (/^[A-Z0-9]{2,}/.test(w)) return 'AEFHILMNORSX8'.includes(w[0]) ? 'an' : 'a'
  return /^[aeiou]/i.test(w) ? 'an' : 'a'
}

// "Cerdita is B2B model that ..." -> "Cerdita is a B2B model that ..."
function addArticle(before: string[]): string[] {
  const linking = new Set([...BE, 'becomes', 'became', 'seems', 'remains'])
  let b = -1
  for (let k = before.length - 1; k >= 0; k--) if (linking.has(before[k].toLowerCase())) { b = k; break }
  if (b < 0 || b + 1 >= before.length) return before
  const next = before[b + 1]
  const last = before[before.length - 1]
  if (DETERMINERS.has(next.toLowerCase()) || isPlural({ words: [last], proper: false })) return before
  if (SUBJ_PRONOUNS.includes(next.toLowerCase()) || OBJ_PRONOUNS.includes(next.toLowerCase())) return before
  return [...before.slice(0, b + 1), anFor(next), ...before.slice(b + 1)]
}

// Flip only the relative clause: "a model that uses LLMs" -> "a model in which LLMs are used".
function passiveRelative(words: string[]): string | null {
  for (let r = 1; r < words.length - 1; r++) {
    const rp = words[r].toLowerCase()
    if (!REL.has(rp) || !isVerbish(words[r + 1])) continue
    const ante = words[r - 1]
    const plural = isPlural({ words: [ante], proper: false })
    const pron = rp === 'who' ? (plural ? 'they' : 'he') : plural ? 'they' : 'it'
    const end = skipRelative(words, r)
    const res = passiveClause([pron, ...words.slice(r + 1, end)])
    if (!res.ok) continue
    const byAgent = new RegExp(`\\bby ${S2O[pron]}\\b`)
    if (!byAgent.test(res.text)) continue
    const text = join([res.text.replace(byAgent, '')])
    const lead = rp === 'who' ? 'by whom' : IN_WHICH.has(ante.toLowerCase()) ? 'in which' : 'by which'
    return join([...addArticle(words.slice(0, r)), lead, text, ...words.slice(end)])
  }
  return null
}

// "a model in which LLMs are used" -> "a model that uses LLMs".
function activeRelative(words: string[]): string | null {
  for (let p = 1; p < words.length - 2; p++) {
    const a = words[p].toLowerCase()
    const b = words[p + 1].toLowerCase()
    if (!((a === 'by' || a === 'in') && (b === 'which' || b === 'whom'))) continue
    const ante = words[p - 1]
    const plural = isPlural({ words: [ante], proper: false })
    const pron = b === 'whom' ? (plural ? 'them' : 'him') : plural ? 'them' : 'it'
    const res = activeClause([...words.slice(p + 2), 'by', pron])
    if (!res.ok) continue
    const first = res.text.split(' ')[0]
    if (!['it', 'he', 'they'].includes(first.toLowerCase())) continue
    const rel = b === 'whom' ? 'who' : 'that'
    return join([...words.slice(0, p), rel + res.text.slice(first.length)])
  }
  return null
}

function convertWords(words: string[], mode: 'passive' | 'active'): Result {
  const core = mode === 'passive' ? passiveClause : activeClause
  // Compound sentences: "She cooked dinner and he washed the dishes."
  for (let k = 1; k < words.length - 1; k++) {
    if (!CONJ.has(words[k].toLowerCase())) continue
    const left = words.slice(0, k)
    const right = words.slice(k + 1)
    if (looksLikeClause(left) && looksLikeClause(right)) {
      const L = convertWords(left, mode)
      const R = convertWords(right, mode)
      const text = join([L.text, words[k].toLowerCase(), R.text])
      if (L.ok || R.ok) return { ok: true, text }
      return { ok: false, text, reason: (L as any).reason }
    }
  }
  const whole = core(words)
  if (whole.ok) return whole
  const rel = mode === 'passive' ? passiveRelative(words) : activeRelative(words)
  if (rel) return { ok: true, text: rel }
  return whole
}

function convertSentence(sentence: string, mode: 'passive' | 'active'): Result {
  const { body, punct } = splitPunct(sentence)
  if (punct === '?') return { ok: false, text: sentence.trim(), reason: 'Questions are not supported yet.' }
  const words = body.split(/\s+/).filter(Boolean)
  if (!words.length) return { ok: false, text: sentence.trim(), reason: 'Empty sentence.' }
  setContext(words)
  const r = convertWords(words, mode)
  if (!r.ok) return { ok: false, text: sentence.trim(), reason: r.reason }
  return { ok: true, text: capitalize(r.text) + punct }
}

export function toPassive(sentence: string): Result {
  return convertSentence(sentence, 'passive')
}

export function toActive(sentence: string): Result {
  return convertSentence(sentence, 'active')
}

// ---------- many sentences ----------

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean)
}

export function convertText(text: string, mode: 'passive' | 'active') {
  const fn = mode === 'passive' ? toPassive : toActive
  const results = splitSentences(text).map((s) => ({ input: s, ...fn(s) }))
  return results
}
