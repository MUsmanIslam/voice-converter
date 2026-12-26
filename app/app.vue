<script setup lang="ts">
import { computed, ref } from 'vue'
import { applyReplacements, type Replacement } from '~/utils/synonyms'
import { convertText } from '~/utils/voice'

type Mode = 'passive' | 'active' | 'synonyms'

type Row = { input: string; ok: boolean; text: string; reason?: string }

const input = ref('')
const rows = ref<Row[]>([])
const mode = ref<Mode>('passive')
const copied = ref(false)

const examples: { text: string; mode: Mode }[] = [
  { text: 'The cat chased the mouse.', mode: 'passive' },
  { text: 'Cerdita is a B2B model that uses LLMs to pay credits to publishers.', mode: 'passive' },
  { text: 'She cooked dinner and he washed the dishes.', mode: 'passive' },
  { text: 'The boys are painting the wall.', mode: 'passive' },
  { text: 'We have finished the work.', mode: 'passive' },
  { text: 'You must submit the form.', mode: 'passive' },
  { text: 'The boy who stole the bike broke the window.', mode: 'passive' },
  { text: 'The mouse was chased by the cat.', mode: 'active' },
  { text: 'A song will be sung by her.', mode: 'active' },
  { text: 'The teacher asked the children to write a short story.', mode: 'synonyms' },
]

const rules = [
  { tense: 'Simple present', active: 'She writes a letter.', passive: 'A letter is written by her.', form: 'am / is / are + V3' },
  { tense: 'Present continuous', active: 'She is writing a letter.', passive: 'A letter is being written by her.', form: 'am / is / are + being + V3' },
  { tense: 'Present perfect', active: 'She has written a letter.', passive: 'A letter has been written by her.', form: 'has / have + been + V3' },
  { tense: 'Simple past', active: 'She wrote a letter.', passive: 'A letter was written by her.', form: 'was / were + V3' },
  { tense: 'Past continuous', active: 'She was writing a letter.', passive: 'A letter was being written by her.', form: 'was / were + being + V3' },
  { tense: 'Past perfect', active: 'She had written a letter.', passive: 'A letter had been written by her.', form: 'had + been + V3' },
  { tense: 'Simple future', active: 'She will write a letter.', passive: 'A letter will be written by her.', form: 'will + be + V3' },
  { tense: 'Future perfect', active: 'She will have written a letter.', passive: 'A letter will have been written by her.', form: 'will + have been + V3' },
  { tense: 'Modals', active: 'She can / should / must write a letter.', passive: 'A letter can / should / must be written by her.', form: 'modal + be + V3' },
  { tense: 'Negative', active: 'She does not write letters.', passive: 'Letters are not written by her.', form: 'be + not + V3' },
  { tense: 'Relative clause', active: 'a model that uses LLMs', passive: 'a model in which LLMs are used', form: 'that / which → in which / by which, who → by whom' },
  { tense: 'Joined sentences', active: 'She cooked dinner and he washed the dishes.', passive: 'Dinner was cooked by her and the dishes were washed by him.', form: 'each part is flipped on its own' },
]

// Synonyms
const { load } = useSynonymReplacer()
const amount = ref(100)
const shuffle = ref(false)
const keep = ref('')
const loadingWords = ref(false)
const synonymError = ref('')
const source = ref('') // the text the swaps below belong to
const swaps = ref<Replacement[]>([])

const synonymText = computed(() => applyReplacements(source.value, swaps.value))

// The result cut into plain text and tappable words.
const pieces = computed(() => {
  const out: { text: string; swap?: number }[] = []
  let end = 0
  swaps.value.forEach((s, k) => {
    // Apply the swap to the text before it too, so "a" / "an" is right.
    const slice = source.value.slice(end, s.index + s.from.length)
    const fixed = applyReplacements(slice, [{ ...s, index: s.index - end }])
    out.push({ text: fixed.slice(0, fixed.length - s.to.length) }, { text: s.to, swap: k })
    end = s.index + s.from.length
  })
  out.push({ text: source.value.slice(end) })
  return out.filter((p) => p.text)
})

async function runSynonyms() {
  const text = input.value
  loadingWords.value = true
  synonymError.value = ''
  try {
    const { replaceWithDetails } = await load()
    swaps.value = replaceWithDetails(text, {
      linkingWords: true,
      randomize: shuffle.value,
      probability: amount.value / 100,
      ignore: keep.value.split(/[\s,]+/).filter(Boolean),
    }).replacements
    source.value = text
  } catch {
    source.value = ''
    swaps.value = []
    synonymError.value = 'The synonym dictionary could not be loaded. Check your connection and try again.'
  } finally {
    loadingWords.value = false
  }
}

// Tap a word: next synonym, and after the last one the original word again.
function nextWord(k: number) {
  const s = swaps.value[k]
  if (!s) return
  const all = [...s.choices, s.from]
  s.to = all[(all.indexOf(s.to) + 1) % all.length]!
  copied.value = false
}

function run(m: Mode) {
  mode.value = m
  copied.value = false
  rows.value = []
  if (!input.value.trim()) {
    source.value = ''
    return
  }
  if (m === 'synonyms') return runSynonyms()
  rows.value = convertText(input.value, m) as Row[]
}

function useExample(e: { text: string; mode: Mode }) {
  input.value = e.text
  run(e.mode)
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    run(mode.value)
  }
}

async function copyOut() {
  const text = mode.value === 'synonyms' ? synonymText.value : rows.value.map((r) => r.text).join(' ')
  try {
    await navigator.clipboard.writeText(text)
    copied.value = true
  } catch {
    copied.value = false
  }
}
</script>

<template>
  <main class="wrap">
    <header>
      <h1>Active ⇄ Passive Voice</h1>
      <p class="sub">Paste a sentence and get the passive version. You can also turn a passive sentence back into active, or replace words with synonyms.</p>
    </header>

    <section class="card">
      <label for="in" class="label">Your sentence</label>
      <textarea
        id="in"
        v-model="input"
        rows="4"
        placeholder="e.g. The cat chased the mouse."
        @keydown="onKey"
      />
      <div class="actions">
        <button class="primary" :disabled="!input.trim()" @click="run('passive')">Make passive</button>
        <button class="secondary" :disabled="!input.trim()" @click="run('active')">Make active</button>
        <button class="secondary" :disabled="!input.trim() || loadingWords" @click="run('synonyms')">
          {{ loadingWords ? 'Loading words…' : 'Replace with synonyms' }}
        </button>
      </div>
      <details class="syn-options">
        <summary>Synonym options</summary>
        <label for="amount">Words to change: {{ amount }}%</label>
        <input id="amount" v-model.number="amount" type="range" min="10" max="100" step="10" />
        <label for="keep">Words to keep</label>
        <input id="keep" v-model="keep" type="text" placeholder="e.g. teacher, story" />
        <label class="check"><input v-model="shuffle" type="checkbox" /> Pick random synonyms</label>
      </details>
      <div class="examples">
        <span>Try:</span>
        <button v-for="e in examples" :key="e.text" class="chip" @click="useExample(e)">
          {{ e.text }} <small>→ {{ e.mode }}</small>
        </button>
      </div>
    </section>

    <section v-if="rows.length" class="card out">
      <div class="out-head">
        <span class="label">{{ mode === 'passive' ? 'Passive voice' : 'Active voice' }}</span>
        <button class="copy" @click="copyOut">{{ copied ? 'Copied' : 'Copy' }}</button>
      </div>
      <p class="result">{{ rows.map((r) => r.text).join(' ') }}</p>
      <ul v-if="rows.some((r) => !r.ok)" class="notes">
        <li v-for="r in rows.filter((x) => !x.ok)" :key="r.input">
          Left as it was: “{{ r.input }}”. {{ r.reason }}
        </li>
      </ul>
    </section>

    <section v-if="mode === 'synonyms' && (source || synonymError)" class="card out" aria-live="polite">
      <p v-if="synonymError" class="syn-error">{{ synonymError }}</p>
      <template v-else>
        <div class="out-head">
          <span class="label">Synonyms</span>
          <button class="copy" @click="copyOut">{{ copied ? 'Copied' : 'Copy' }}</button>
        </div>
        <p class="result syn-result"><template v-for="(p, i) in pieces" :key="i"><button
          v-if="p.swap !== undefined"
          class="swap"
          :class="{ same: p.text === swaps[p.swap]?.from }"
          :title="`Original: ${swaps[p.swap]?.from}`"
          @click="nextWord(p.swap)"
        >{{ p.text }}</button><template v-else>{{ p.text }}</template></template></p>
        <p class="hint">
          {{ swaps.length ? 'Tap a highlighted word for another synonym, or to get the original back.' : 'No words were changed.' }}
        </p>
      </template>
    </section>

    <DocxConverter />

    <SimilarityChecker />

    <details class="card rules">
      <summary>Conversion rules for every tense</summary>
      <p class="hint">V3 = past participle (written, eaten, chased). The object becomes the subject, and the old subject moves after "by". Pronouns swap: I → me, he → him, she → her, we → us, they → them.</p>
      <div class="table">
        <div class="row head"><span>Tense</span><span>Active</span><span>Passive</span><span>Passive form</span></div>
        <div v-for="r in rules" :key="r.tense" class="row">
          <span class="tense">{{ r.tense }}</span><span>{{ r.active }}</span><span>{{ r.passive }}</span><span class="form">{{ r.form }}</span>
        </div>
      </div>
      <p class="hint">Can't be made passive: sentences with no object ("She sleeps") and linking verbs on their own ("He is happy"). If a sentence has a "that / which / who" part, only that part is flipped.</p>
    </details>

    <footer>
      Handles all main tenses, modals, "that / which / who" clauses and sentences joined with "and / but". Very long or unusual sentences may still come out wrong, so check the result.
    </footer>
  </main>
</template>
