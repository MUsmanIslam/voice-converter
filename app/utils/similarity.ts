// Similarity checker: compares a suspect text with an original, sentence by sentence,
// and flags exact copies, near copies, sentences whose voice was changed, and sentences
// reworded with synonyms. Detection only: nothing here rewrites the user's text.

import { splitSentences, toActive, toPassive } from './voice.ts'

// Groups of words that mean much the same thing. Used only to recognise rewording.
const SYNONYM_GROUPS = `
use utilize utilise employ apply
show demonstrate display reveal indicate illustrate
help assist aid support
make create build construct produce generate develop
big large huge major substantial significant considerable
small little minor tiny slight
important crucial essential vital key critical significant
method approach technique procedure way strategy
result outcome finding consequence
study research investigation examination analysis
examine analyse analyze investigate inspect assess evaluate review
check verify confirm validate test
begin start commence initiate launch
end finish complete conclude finalize
get obtain acquire gain receive
give provide supply offer grant deliver
need require demand necessitate
choose select pick opt
change alter modify adjust amend
increase raise boost expand grow rise
decrease reduce lower cut lessen diminish decline
problem issue difficulty challenge
answer response reply
ask query question inquire enquire
buy purchase
sell vend
fast quick rapid swift speedy
slow gradual sluggish
easy simple straightforward
hard difficult challenging tough
correct accurate right precise exact
wrong incorrect inaccurate erroneous
main primary principal chief central core
also additionally furthermore moreover besides
but however yet nevertheless nonetheless
so therefore thus hence consequently
because since as
often frequently regularly commonly
usually typically generally normally
whole entire complete full total
part portion section segment component piece
goal aim objective purpose target
idea concept notion
plan scheme design proposal
system framework platform structure
company firm business organisation organization enterprise
customer client user
user consumer customer
pay compensate remunerate reimburse
money funds payment cash capital
cost price fee charge expense
record log register document note
store save keep hold retain
find discover locate identify detect
detect spot catch notice identify
prevent stop block avoid hinder
allow permit enable let
keep maintain preserve retain sustain
include contain comprise incorporate encompass
explain describe clarify outline
say state declare mention claim assert
think believe consider reckon
understand comprehend grasp
improve enhance better upgrade refine
reliable dependable trustworthy
trust rely depend
connect link join attach couple
separate split divide detach
remove delete eliminate erase discard
add append insert attach
send transmit forward dispatch
call invoke request
run execute perform carry
work function operate
decide determine resolve settle
compare contrast match
measure assess gauge quantify
calculate compute estimate
data information details facts
text content material wording
source origin
author writer creator
publisher publishing house
copy duplicate replicate reproduce
original authentic genuine initial
new novel fresh recent modern
old previous former earlier prior past
later subsequent following next
each every
many numerous several various multiple
few limited
enough sufficient adequate
clear obvious evident plain apparent
possible feasible viable potential
likely probable
benefit advantage gain merit
risk danger threat hazard
error mistake fault flaw
rule regulation policy guideline
law legislation statute
agreement contract deal arrangement
license licence permit authorization
owner holder proprietor
right entitlement claim
fair just equitable reasonable
amount quantity sum total
share portion proportion part
rate ratio
level degree extent
area field domain sector region
step stage phase
task job duty assignment
tool instrument utility device
feature function capability characteristic
quality standard grade
value worth
view see observe watch
look appear seem
keep continue persist remain
try attempt endeavour endeavor
reach achieve attain accomplish
handle manage deal process
control manage govern regulate
lead guide direct head
follow pursue track
move transfer shift relocate
place put position set
cover address handle tackle
focus concentrate centre center
suggest propose recommend advise
expect anticipate predict forecast
appear emerge arise
happen occur
cause trigger induce
effect impact influence
affect influence impact
relevant pertinent applicable related
similar alike comparable
different distinct dissimilar diverse
same identical equal
specific particular certain
general broad overall
common shared mutual
basic fundamental elementary
advanced sophisticated complex
complex complicated intricate
strong robust powerful sturdy
weak fragile feeble
safe secure protected
private confidential personal
public open
early premature
late delayed overdue
quickly rapidly swiftly fast speedily
slowly gradually
mostly mainly largely chiefly primarily
only solely merely just exclusively
almost nearly practically virtually
about approximately roughly around
very highly extremely really
approve accept endorse authorize authorise sanction
manager supervisor boss
team group crew squad
write compose draft author
report account summary
shop store
house home residence dwelling
child kid youngster
car vehicle automobile
buy acquire
want wish desire
like enjoy
happy glad pleased joyful
sad unhappy sorrowful
angry annoyed irritated furious
`.trim().split('\n').map((l) => l.trim().split(/\s+/)).filter((g) => g.length > 1)

const STOP = new Set(`a an the and or but if then so of to in on at by for with from into onto over under about as is are was were be been being am
it its this that these those there here which who whom whose what when where why how not no nor do does did done has have had having
will would can could shall should may might must i you he she we they me him her us them my your his our their than too very also
each every any some all both either neither such own other another more most less least only just`.split(/\s+/))

// Light stemmer: enough to treat "checks", "checked" and "checking" as one word.
function stem(w: string): string {
  let s = w.toLowerCase()
  if (s.length > 4 && s.endsWith('ies')) return s.slice(0, -3) + 'y'
  if (s.length > 6 && s.endsWith('ings')) s = s.slice(0, -1)
  if (s.length > 5 && s.endsWith('ing')) s = s.slice(0, -3)
  else if (s.length > 4 && s.endsWith('ed')) s = s.slice(0, -2)
  else if (s.length > 4 && s.endsWith('es') && /(s|x|z|ch|sh)es$/.test(s)) s = s.slice(0, -2)
  else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1)
  if (s.length > 3 && s[s.length - 1] === s[s.length - 2] && !/[lsz]/.test(s[s.length - 1])) s = s.slice(0, -1)
  if (s.length > 3 && s.endsWith('e')) s = s.slice(0, -1)
  return s
}

// Map every stem to a group id, so synonyms compare as equal.
const GROUP_OF = new Map<string, Set<number>>()
SYNONYM_GROUPS.forEach((g, i) => {
  for (const w of g) {
    const st = stem(w)
    if (!GROUP_OF.has(st)) GROUP_OF.set(st, new Set())
    GROUP_OF.get(st)!.add(i)
  }
})

function areSynonyms(a: string, b: string): boolean {
  const ga = GROUP_OF.get(a)
  const gb = GROUP_OF.get(b)
  if (!ga || !gb) return false
  for (const x of ga) if (gb.has(x)) return true
  return false
}

export function tokens(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9]+(?:['’][a-z]+)?/g) ?? []).map((t) => t.replace(/['’]s$/, ''))
}

function content(s: string): string[] {
  return tokens(s).filter((t) => !STOP.has(t)).map(stem)
}

// The word as written for a stem, for showing synonym pairs.
function surface(s: string, st: string): string {
  return tokens(s).find((t) => !STOP.has(t) && stem(t) === st) ?? st
}

// Dice score over content words; synonyms count as a match when allowed.
function dice(a: string[], b: string[], withSynonyms: boolean): { score: number; synPairs: [string, string][] } {
  if (!a.length || !b.length) return { score: 0, synPairs: [] }
  const left = [...b]
  let hits = 0
  const rest: string[] = []
  for (const w of a) {
    const k = left.indexOf(w)
    if (k >= 0) { hits++; left.splice(k, 1) } else rest.push(w)
  }
  const synPairs: [string, string][] = []
  if (withSynonyms) {
    for (const w of rest) {
      const k = left.findIndex((x) => areSynonyms(w, x))
      if (k >= 0) { hits++; synPairs.push([w, left[k]]); left.splice(k, 1) }
    }
  }
  return { score: (2 * hits) / (a.length + b.length), synPairs }
}

// Word order similarity (longest common subsequence of all words).
function seqSim(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0
  const m = a.length
  const n = b.length
  let prev = new Array(n + 1).fill(0)
  for (let i = 1; i <= m; i++) {
    const cur = new Array(n + 1).fill(0)
    for (let j = 1; j <= n; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1])
    prev = cur
  }
  return (2 * prev[n]) / (m + n)
}

// Share of the suspect's 3-word sequences that also appear in the original.
function trigramContainment(s: string[], o: string[]): number {
  if (s.length < 3) return s.join(' ') === o.join(' ') ? 1 : 0
  const grams = new Set<string>()
  for (let i = 0; i + 2 < o.length; i++) grams.add(o.slice(i, i + 3).join(' '))
  let hit = 0
  for (let i = 0; i + 2 < s.length; i++) if (grams.has(s.slice(i, i + 3).join(' '))) hit++
  return hit / (s.length - 2)
}

export type Flag = 'exact' | 'near' | 'voice' | 'synonyms' | 'partial' | 'none'

export type Word = { text: string; kind: 'same' | 'synonym' | 'new' }

export type Pair = {
  suspect: string
  original: string | null
  score: number
  flags: Flag[]
  words: Word[]
  synonyms: [string, string][]
}

export type Report = {
  pairs: Pair[]
  total: number
  matched: number
  counts: Record<Flag, number>
}

function voiceForms(s: string): string[] {
  const out: string[] = []
  // Also try with a small first letter, so "Duplicate payment is ..." is not read as a name.
  const lower = s.charAt(0).toLowerCase() + s.slice(1)
  for (const f of [toActive, toPassive]) {
    for (const v of lower === s ? [s] : [s, lower]) {
      try {
        const r = f(v)
        if (r.ok && r.text.toLowerCase() !== v.toLowerCase()) out.push(r.text)
      } catch {
        // ignore: the converter could not read this sentence
      }
    }
  }
  return out
}

// "is prevented by", "will be used by", "has been checked by" ...
function isPassive(s: string): boolean {
  return /\b(am|is|are|was|were|be|been|being)\s+(\w+ly\s+)?\w+(ed|en|wn|nt|ung|ught|lt|ade|one|ilt|old|ept|ound)\b[^.]*\bby\b/i.test(s)
}

// Mark each word of the suspect sentence as the same, a synonym, or new.
function markWords(suspect: string, original: string): Word[] {
  const oStems = new Set(content(original))
  const oAll = new Set(tokens(original))
  const parts = suspect.split(/(\s+)/)
  return parts.map((p) => {
    const t = tokens(p)[0]
    if (!t || STOP.has(t) || oAll.has(t)) return { text: p, kind: 'same' as const }
    const st = stem(t)
    if (oStems.has(st)) return { text: p, kind: 'same' as const }
    for (const o of oStems) if (areSynonyms(st, o)) return { text: p, kind: 'synonym' as const }
    return { text: p, kind: 'new' as const }
  })
}

// Each line (paragraph, table cell) is split into sentences on its own.
export function sentencesOf(text: string): string[] {
  return text.split(/\n+/).flatMap((l) => splitSentences(l)).filter((x) => /[a-z]/i.test(x))
}

export async function compareTexts(
  originalText: string,
  suspectText: string,
  onProgress?: (f: number) => void,
): Promise<Report> {
  const origs = sentencesOf(originalText)
  const sus = sentencesOf(suspectText)
  const origContent = origs.map(content)
  const origTokens = origs.map(tokens)
  const pairs: Pair[] = []

  const exactIndex = new Map<string, number>()
  origTokens.forEach((t, j) => { if (!exactIndex.has(t.join(' '))) exactIndex.set(t.join(' '), j) })

  for (let i = 0; i < sus.length; i++) {
    const s = sus[i]
    const ex = exactIndex.get(tokens(s).join(' '))
    if (ex !== undefined && tokens(s).length) {
      pairs.push({ suspect: s, original: origs[ex], score: 100, flags: ['exact'], words: [{ text: s, kind: 'same' }], synonyms: [] })
      continue
    }
    const sc = content(s)
    const st = tokens(s)
    // Best original sentence: by content words with synonyms counted.
    let best = -1
    let bestScore = 0
    for (let j = 0; j < origs.length; j++) {
      const d = dice(sc, origContent[j], true).score
      if (d > bestScore) { bestScore = d; best = j }
    }
    if (best < 0 || bestScore < 0.35 || sc.length === 0) {
      pairs.push({ suspect: s, original: null, score: Math.round(bestScore * 100), flags: ['none'], words: [{ text: s, kind: 'same' }], synonyms: [] })
    } else {
      const o = origs[best]
      const ot = origTokens[best]
      const flags: Flag[] = []
      const plain = dice(sc, origContent[best], false).score
      const withSyn = dice(sc, origContent[best], true)
      const seq = seqSim(st, ot)
      let score = withSyn.score
      let synPairs = withSyn.synPairs
      let voiceFormText = ''

      if (st.join(' ') === ot.join(' ')) flags.push('exact')
      else {
        // Voice changed: turning the suspect back to the other voice brings it much closer to the original.
        let voiceSeq = 0
        let voiceForm = ''
        voiceFormText = ''
        if (withSyn.score >= 0.6) {
          for (const f of voiceForms(s)) {
            const v = seqSim(tokens(f), ot)
            if (v > voiceSeq) { voiceSeq = v; voiceForm = f }
          }
        }
        const passiveSwitch = isPassive(s) !== isPassive(o) && withSyn.score >= 0.85
        if ((voiceForm && voiceSeq >= 0.8 && voiceSeq > seq + 0.1) || passiveSwitch) {
          flags.push('voice')
          const vs = dice(content(voiceForm || s), origContent[best], true)
          score = Math.max(score, vs.score)
          synPairs = vs.synPairs
          voiceFormText = voiceForm
        }
        if (synPairs.length && withSyn.score - plain >= 0.05 && score >= 0.6) flags.push('synonyms')
        if (!flags.length && trigramContainment(st, ot) >= 0.6 && seq >= 0.8) flags.push('near')
        if (!flags.length) flags.push(score >= 0.75 ? 'near' : 'partial')
      }
      const shown = synPairs.map(([a2, b2]) => [surface(s, a2) === a2 && voiceFormText ? surface(voiceFormText, a2) : surface(s, a2), surface(o, b2)] as [string, string])
      pairs.push({ suspect: s, original: o, score: Math.round(score * 100), flags, words: markWords(s, o), synonyms: shown })
    }
    if (onProgress && i % 10 === 0) {
      onProgress((i + 1) / sus.length)
      await new Promise((r) => setTimeout(r, 0))
    }
  }

  const counts: Record<Flag, number> = { exact: 0, near: 0, voice: 0, synonyms: 0, partial: 0, none: 0 }
  for (const p of pairs) for (const f of p.flags) counts[f]++
  onProgress?.(1)
  return { pairs, total: pairs.length, matched: pairs.filter((p) => !p.flags.includes('none')).length, counts }
}
