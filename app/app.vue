<script setup lang="ts">
import { ref } from 'vue'
import { convertText } from '~/utils/voice'

type Row = { input: string; ok: boolean; text: string; reason?: string }

const input = ref('')
const rows = ref<Row[]>([])
const mode = ref<'passive' | 'active'>('passive')
const copied = ref(false)

const examples: { text: string; mode: 'passive' | 'active' }[] = [
  { text: 'The cat chased the mouse.', mode: 'passive' },
  { text: 'Cerdita is a B2B model that uses LLMs to pay credits to publishers.', mode: 'passive' },
  { text: 'She cooked dinner and he washed the dishes.', mode: 'passive' },
  { text: 'The boys are painting the wall.', mode: 'passive' },
  { text: 'We have finished the work.', mode: 'passive' },
  { text: 'You must submit the form.', mode: 'passive' },
  { text: 'The boy who stole the bike broke the window.', mode: 'passive' },
  { text: 'The mouse was chased by the cat.', mode: 'active' },
  { text: 'A song will be sung by her.', mode: 'active' },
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

function run(m: 'passive' | 'active') {
  mode.value = m
  copied.value = false
  rows.value = input.value.trim() ? (convertText(input.value, m) as Row[]) : []
}

function useExample(e: { text: string; mode: 'passive' | 'active' }) {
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
  const text = rows.value.map((r) => r.text).join(' ')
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
      <p class="sub">Paste a sentence and get the passive version. You can also turn a passive sentence back into active.</p>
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
      </div>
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

    <DocxConverter />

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
