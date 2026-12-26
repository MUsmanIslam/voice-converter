// Replace words in English text with synonyms that fit the sentence.
// compromise works out each word's part of speech and form; the dictionary supplies the synonyms.

import nlp from 'compromise'

export type Pos = 'n' | 'v' | 'a' | 'r'
/** Synonyms by part of speech. `vt` holds verb synonyms that need an object: "eat an apple", not "eat". */
export type Thesaurus = Record<string, Partial<Record<Pos | 'vt', string>>>

export type SynonymOptions = {
  /** Pick a random synonym instead of the best one. */
  randomize?: boolean
  /** Chance (0-1) that a word gets replaced. Default 1. */
  probability?: number
  /** Words to leave alone. A base form ("buy") also covers its other forms ("bought"). */
  ignore?: string[]
  /** Synonyms never to use. */
  exclude?: string[]
  /** Also change small linking words such as "very" and "because". */
  linkingWords?: boolean
  /** Your own synonyms by base form. These win over the dictionary. */
  custom?: Record<string, string[]>
  /** Random source, for repeatable results. */
  random?: () => number
}

/** `index` is the word's position in the original text. `choices` are all synonyms that fit, best first. */
export type Replacement = { from: string; to: string; index: number; choices: string[] }

const { noun, verb, adjective } = (nlp as any).methods().two.transform
const model = (nlp as any).model()

// Words that carry grammar rather than meaning, or that rarely have a safe synonym.
const STOP_WORDS = new Set(
  `a an the and or but if so as at by for from in into of off on onto out over to up with about than then
i me my we us our you your he him his she her it its they them their this that these those
am is are was were be been being do does did done doing have has had having can could will would shall
should may might must not no yes very too just also only even still well much many more most less least
some any all both each few other such own same here there when where why how what which who one ones
go goes going went gone let lets got please thing things later`.split(/\s+/),
)

// Linking words with a safe swap, and the neighbours that make the swap wrong ("how many", "many of").
const LINKING: Record<string, { to: string[]; notAfter?: string; notBefore?: string }> = {
  very: { to: ['extremely', 'highly', 'really'], notAfter: 'the this that', notBefore: 'much same first last' },
  many: { to: ['numerous', 'countless'], notAfter: 'how so as too very not', notBefore: 'of more' },
  because: { to: ['since', 'as'], notAfter: 'just only', notBefore: 'of' },
  but: { to: ['yet', 'though'], notAfter: 'nothing all anything everything none', notBefore: 'also' },
  also: { to: ['additionally'], notAfter: 'but' },
  although: { to: ['though'] },
  though: { to: ['although'], notAfter: 'even as' },
  while: { to: ['whilst'], notAfter: 'a the' },
  until: { to: ['till'] },
  every: { to: ['each'], notBefore: 'other single' },
  several: { to: ['various'], notBefore: 'of' },
  therefore: { to: ['thus', 'consequently'] },
  however: { to: ['nevertheless'], notBefore: 'much many' },
  perhaps: { to: ['maybe', 'possibly'] },
  maybe: { to: ['perhaps', 'possibly'] },
  under: { to: ['beneath', 'below'] },
  near: { to: ['beside'], notBefore: 'to' },
  quite: { to: ['fairly', 'rather'], notAfter: 'not' },
  enough: { to: ['sufficient'], notBefore: 'to of for' },
}

// Tags from compromise that mean "leave this word alone".
const SKIP_TAGS = [
  'ProperNoun', 'Pronoun', 'Possessive', 'Determiner', 'Preposition', 'Conjunction', 'Auxiliary', 'Copula',
  'Modal', 'Negative', 'Hyphenated', 'PhrasalVerb', 'Particle', 'Acronym', 'Abbreviation', 'Value', 'Date',
  'Url', 'Email', 'HashTag', 'AtMention', 'Emoji', 'Emoticon', 'SlashedTerm',
]

// A verb followed by one of these is usually a fixed pair: "look for", "wait for", "give up".
// These pairs do have a safe swap for the verb.
const VERB_PAIRS: Record<string, string> = {
  'look for': 'search hunt', 'search for': 'look hunt', 'talk to': 'speak', 'talk about': 'speak', 'speak to': 'talk',
  'speak about': 'talk', 'walk to': 'stroll', 'go to': 'travel', 'start to': 'begin', 'begin to': 'start',
  'want to': 'wish', 'try to': 'attempt', 'continue to': 'proceed', 'move to': 'relocate', 'turn into': 'transform',
  'learn about': 'read', 'shout at': 'yell', 'yell at': 'shout', 'laugh at': 'giggle', 'arrive at': 'appear',
}
const VERB_PARTNERS = new Set('for to at of on off up out with about after into'.split(' '))

const syllables = (word: string) => word.replace(/e$/, '').match(/[aeiouy]+/g)?.length ?? 1
// "bigger" and "happier" are words, "beautifuler" is not, and "littler" sounds odd.
const takesEr = (word: string) => word !== 'little' && (syllables(word) === 1 || (syllables(word) === 2 && word.endsWith('y')))

function conjugate(word: string, form: string): string {
  const forms = verb.conjugate(word, model)
  return form === 'Participle' ? forms.Participle ?? forms.PastTense : forms[form]
}

type Analysis = { pos: Pos; base: string; inflect: (s: string) => string | null }

// A word's part of speech, its base form, and how to put a synonym into the same form.
// Returns null when the word can't be replaced safely.
function analyse(word: string, tags: string[]): Analysis | null {
  const has = (tag: string) => tags.includes(tag)
  const same = (s: string) => s
  if (SKIP_TAGS.some(has)) return null

  if (has('Verb')) {
    if (has('Infinitive')) return { pos: 'v', base: word, inflect: same }
    const tense = ['Gerund', 'PastTense', 'PresentTense'].find(has)
    if (!tense) return null
    const base = verb.toInfinitive(word, model, tense)
    const form = [tense, 'Participle'].find((f) => conjugate(base, f) === word)
    return form ? { pos: 'v', base, inflect: (s) => conjugate(s, form) } : null
  }
  if (has('Noun')) {
    if (!has('Plural')) return { pos: 'n', base: word, inflect: same }
    return { pos: 'n', base: noun.toSingular(word, model), inflect: (s) => noun.toPlural(s, model) }
  }
  if (has('Comparative')) {
    return {
      pos: 'a',
      base: adjective.fromComparative(word, model),
      inflect: (s) => (takesEr(s) ? adjective.toComparative(s, model) : null),
    }
  }
  if (has('Superlative')) {
    return {
      pos: 'a',
      base: adjective.fromSuperlative(word, model),
      inflect: (s) => (takesEr(s) ? adjective.toSuperlative(s, model) : null),
    }
  }
  if (has('Adjective')) return { pos: 'a', base: word, inflect: same }
  if (has('Adverb')) return { pos: 'r', base: word, inflect: same }
  return null
}

function matchCase(source: string, target: string): string {
  if (source.length > 1 && source === source.toUpperCase()) return target.toUpperCase()
  if (source[0] !== source[0]!.toLowerCase()) return target[0]!.toUpperCase() + target.slice(1)
  return target
}

function startsWithVowelSound(word: string): boolean {
  const w = word.toLowerCase()
  if (/^(hour|honest|honou?r|heir)/.test(w)) return true
  if (/^(uni(?![nmd])|use|usu|util|eu|ubiq|one$|once)/.test(w)) return false
  return /^[aeiou]/.test(w)
}

type Swap = Pick<Replacement, 'from' | 'to' | 'index'>
export type Edit = { start: number; end: number; text: string }

/** The exact edits for some replacements, with "a" changed to "an" (and back) in front of them where needed. */
export function toEdits(text: string, replacements: Swap[]): Edit[] {
  const edits: Edit[] = []
  let last = 0
  for (const r of replacements) {
    const end = r.index + r.from.length
    if (r.to !== r.from) {
      const m = text.slice(last, r.index).match(/(?:^|[^\p{L}\p{N}'’-])(an?)(\s+)$/iu)
      if (m) {
        const start = r.index - m[2]!.length - m[1]!.length
        const article = matchCase(m[1]!, startsWithVowelSound(r.to) ? 'an' : 'a')
        if (article !== m[1]) edits.push({ start, end: start + m[1]!.length, text: article })
      }
      edits.push({ start: r.index, end, text: r.to })
    }
    last = end
  }
  return edits
}

/** Put replacements into the text. */
export function applyReplacements(text: string, replacements: Swap[]): string {
  let out = ''
  let last = 0
  for (const e of toEdits(text, replacements)) {
    out += text.slice(last, e.start) + e.text
    last = e.end
  }
  return out + text.slice(last)
}

export function createSynonymReplacer(thesaurus: Thesaurus) {
  /** Synonyms for a base-form word, best first. `pos`: n(oun), v(erb), a(djective) or r (adverb). */
  function getSynonyms(word: string, pos?: Pos): string[] {
    const key = String(word ?? '').toLowerCase()
    if (!Object.hasOwn(thesaurus, key)) return []
    const entry = thesaurus[key]!
    const lists = pos ? [entry[pos] ?? ''] : (['n', 'v', 'a', 'r'] as Pos[]).map((p) => entry[p] ?? '')
    return [...new Set(lists.flatMap((list) => list.split(' ').filter(Boolean)))]
  }

  /** Replace words and report what changed. */
  function replaceWithDetails(text: string, options: SynonymOptions = {}): { text: string; replacements: Replacement[] } {
    const { randomize = false, probability = 1, ignore = [], exclude = [], linkingWords = false, custom = {}, random = Math.random } = options
    if (typeof text !== 'string' || !text.trim()) return { text: text ?? '', replacements: [] }

    const ignored = new Set(ignore.map((w) => w.toLowerCase()))
    const excluded = new Set(exclude.map((w) => w.toLowerCase()))
    const own = new Map(Object.entries(custom).map(([k, v]) => [k.toLowerCase(), v]))
    const terms = (nlp(text).json({ offset: true }) as any[]).flatMap((s) => s.terms)
    const replacements: Replacement[] = []

    terms.forEach((term, i) => {
      const word: string = term.text
      const lower = word.toLowerCase()
      const index: number = term.offset?.start
      const next = terms[i + 1]
      if (!/^[a-z]{2,}$/.test(lower) || ignored.has(lower)) return
      if (next?.text === '') return // first half of a contraction such as "don't"
      if (text.slice(index, index + word.length) !== word) return

      const pick = (found: string[]) => {
        const choices = found
          .filter((s) => !excluded.has(s.toLowerCase()) && s.toLowerCase() !== lower)
          .map((s) => matchCase(word, s))
        if (!choices.length || random() >= probability) return
        replacements.push({ from: word, to: choices[randomize ? Math.floor(random() * choices.length) : 0]!, index, choices })
      }

      const link = linkingWords && !own.has(lower) && Object.hasOwn(LINKING, lower) ? LINKING[lower] : undefined
      if (link) {
        const near = (list: string | undefined, t: any) => !!t && !!list?.split(' ').includes(t.text.toLowerCase())
        if (!near(link.notAfter, terms[i - 1]) && !near(link.notBefore, next)) pick(link.to)
        return
      }
      if (term.tags.includes('Verb') && !/[^\s]/.test(term.post) && VERB_PARTNERS.has(next?.text.toLowerCase())) {
        const pair = analyse(lower, term.tags)
        const verbs = pair && !ignored.has(pair.base) && !term.tags.includes('Auxiliary') ? VERB_PAIRS[`${pair.base} ${next.text.toLowerCase()}`] : undefined
        if (verbs) pick(verbs.split(' ').map(pair!.inflect).filter((s): s is string => !!s))
        return
      }
      if (STOP_WORDS.has(lower)) return
      if (/^ask/.test(lower) && /^(an?|questions?|many|some)$/i.test(next?.text ?? '')) return // "ask a question" is not "request a question"

      const info = analyse(lower, term.tags)
      if (!info || ignored.has(info.base)) return
      const hasObject = info.pos === 'v' && next && !/[^\s]/.test(term.post)
        && ['Determiner', 'Possessive', 'Adjective', 'Noun'].some((t) => next.tags.includes(t)) && !next.tags.includes('Pronoun')
      const withObject = hasObject && Object.hasOwn(thesaurus, info.base) ? thesaurus[info.base]!.vt : undefined
      const bases = own.get(info.base) ?? withObject?.split(' ').filter(Boolean) ?? getSynonyms(info.base, info.pos)
      pick([...new Set(bases)].filter((s) => !excluded.has(s)).map(info.inflect).filter((s): s is string => !!s))
    })

    return { text: applyReplacements(text, replacements), replacements }
  }

  /** Same as replaceWithDetails, but returns only the new text. */
  const replaceSynonyms = (text: string, options?: SynonymOptions) => replaceWithDetails(text, options).text

  return { replaceSynonyms, replaceWithDetails, getSynonyms }
}
