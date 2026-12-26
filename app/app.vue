<script setup lang="ts">
import { ref } from 'vue'
import { convertText } from '~/utils/voice'

type Row = { input: string; ok: boolean; text: string; reason?: string }

const input = ref('')
const rows = ref<Row[]>([])
const mode = ref<'passive' | 'active'>('passive')
const copied = ref(false)

const examples = [
  'The cat chased the mouse.',
  'She writes a letter every day.',
  'The boys are painting the wall.',
  'The mouse was chased by the cat.',
]

function run(m: 'passive' | 'active') {
  mode.value = m
  copied.value = false
  rows.value = input.value.trim() ? (convertText(input.value, m) as Row[]) : []
}

function useExample(s: string) {
  input.value = s
  run(s.includes(' by ') && /\b(was|were|is|are|been|be)\b/.test(s) ? 'active' : 'passive')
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
        <button v-for="e in examples" :key="e" class="chip" @click="useExample(e)">{{ e }}</button>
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

    <footer>
      Works best with short, simple sentences (subject, verb, object). Long or tricky sentences may come out wrong, so check the result.
    </footer>
  </main>
</template>
