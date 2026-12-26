// Replace words in English text with synonyms that fit the sentence.
// compromise works out each word's part of speech and form; the dictionary supplies the synonyms.

import nlp from 'compromise'

export type Pos = 'n' | 'v' | 'a' | 'r'
export type Thesaurus = Record<string, Partial<Record<Pos, string>>>

export type SynonymOptions = {
  /** Pick a random synonym instead of the best one. */
  randomize?: boolean
  /** Chance (0-1) that a word gets replaced. Default 1. */
  probability?: number
  /** Words to leave alone. A base form ("buy") also covers its other forms ("bought"). */
  ignore?: string[]
  /** Synonyms never to use. */
  exclude?: string[]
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
go goes going went gone let lets got please thing things`.split(/\s+/),
)

// Tags from compromise that mean "leave this word alone".
const SKIP_TAGS = [
  'ProperNoun', 'Pronoun', 'Possessive', 'Determiner', 'Preposition', 'Conjunction', 'Auxiliary', 'Copula',
  'Modal', 'Negative', 'Hyphenated', 'PhrasalVerb', 'Particle', 'Acronym', 'Abbreviation', 'Value', 'Date',
  'Url', 'Email', 'HashTag', 'AtMention', 'Emoji', 'Emoticon', 'SlashedTerm',
]

// A verb followed by one of these is usually a fixed pair: "look for", "wait for", "give up".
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
    const lists = pos ? [entry[pos] ?? ''] : Object.values(entry)
    return [...new Set(lists.flatMap((list) => list.split(' ').filter(Boolean)))]
  }

  /** Replace words and report what changed. */
  function replaceWithDetails(text: string, options: SynonymOptions = {}): { text: string; replacements: Replacement[] } {
    const { randomize = false, probability = 1, ignore = [], exclude = [], custom = {}, random = Math.random } = options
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
      if (!/^[a-z]{2,}$/.test(lower) || STOP_WORDS.has(lower) || ignored.has(lower)) return
      if (next?.text === '') return // first half of a contraction such as "don't"
      if (text.slice(index, index + word.length) !== word) return
      if (term.tags.includes('Verb') && !/[^\s]/.test(term.post) && VERB_PARTNERS.has(next?.text.toLowerCase())) return

      const info = analyse(lower, term.tags)
      if (!info || ignored.has(info.base)) return
      const choices = (own.get(info.base) ?? getSynonyms(info.base, info.pos))
        .filter((s) => !excluded.has(s.toLowerCase()))
        .map(info.inflect)
        .filter((s): s is string => !!s && s.toLowerCase() !== lower)
        .map((s) => matchCase(word, s))
      if (!choices.length || random() >= probability) return

      const to = choices[randomize ? Math.floor(random() * choices.length) : 0]!
      replacements.push({ from: word, to, index, choices })
    })

    return { text: applyReplacements(text, replacements), replacements }
  }

  /** Same as replaceWithDetails, but returns only the new text. */
  const replaceSynonyms = (text: string, options?: SynonymOptions) => replaceWithDetails(text, options).text

  return { replaceSynonyms, replaceWithDetails, getSynonyms }
}
