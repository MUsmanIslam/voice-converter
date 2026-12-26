<script setup lang="ts">
import { ref, computed } from 'vue'
import { compareTexts, type Report, type Flag } from '~/utils/similarity'

// Similarity checker: compares a suspect text with an original and flags copied,
// voice-changed and synonym-reworded sentences. It only reads the texts; it never rewrites them.

const original = ref('')
const suspect = ref('')
const report = ref<Report | null>(null)
const busy = ref(false)
const progress = ref(0)
const error = ref('')
const showExact = ref(false)

const LABELS: Record<Flag, string> = {
  exact: 'Exact copy',
  near: 'Near copy',
  voice: 'Voice changed',
  synonyms: 'Reworded with synonyms',
  partial: 'Partly similar',
  none: 'No match',
}
const ORDER: Flag[] = ['exact', 'near', 'voice', 'synonyms', 'partial', 'none']

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

async function readDocx(e: Event, target: 'original' | 'suspect') {
  const file = (e.target as HTMLInputElement).files?.[0]
  error.value = ''
  if (!file) return
  if (!/\.docx$/i.test(file.name)) {
    error.value = 'Please pick a Word file that ends in .docx.'
    return
  }
  try {
    const JSZip = (await import('jszip')).default
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    const xml = await zip.file('word/document.xml')?.async('string')
    if (!xml) throw new Error()
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    const text = Array.from(doc.getElementsByTagNameNS(W, 'p'))
      .map((p) => Array.from(p.getElementsByTagNameNS(W, 't')).map((t) => t.textContent ?? '').join(''))
      .filter((t) => t.trim())
      .join('\n')
    if (target === 'original') original.value = text
    else suspect.value = text
  } catch {
    error.value = 'This file could not be read. Please check that it is a Word .docx file.'
  }
}

async function check() {
  if (!original.value.trim() || !suspect.value.trim() || busy.value) return
  busy.value = true
  report.value = null
  error.value = ''
  progress.value = 0
  try {
    report.value = await compareTexts(original.value, suspect.value, (f) => (progress.value = Math.round(f * 100)))
  } catch {
    error.value = 'Something went wrong while comparing. Please try a shorter text.'
  } finally {
    busy.value = false
  }
}

const pct = (n: number) => (report.value && report.value.total ? Math.round((100 * n) / report.value.total) : 0)
const shown = computed(() => (report.value?.pairs ?? []).filter((p) => showExact.value || !p.flags.includes('exact')))
</script>

<template>
  <section class="card sim">
    <span class="label">Similarity checker</span>
    <p class="hint">
      Paste or upload an original text and a text to check. Each sentence of the text to check is matched with its
      closest original sentence and marked as an exact copy, a near copy, a voice change (active ⇄ passive) or
      rewording with synonyms. Everything runs on your device.
    </p>

    <div class="two">
      <div>
        <span class="sub-label">Original</span>
        <textarea v-model="original" rows="7" placeholder="Paste the original text" />
        <input type="file" accept=".docx" @change="readDocx($event, 'original')" />
      </div>
      <div>
        <span class="sub-label">Text to check</span>
        <textarea v-model="suspect" rows="7" placeholder="Paste the text to check" />
        <input type="file" accept=".docx" @change="readDocx($event, 'suspect')" />
      </div>
    </div>

    <div class="actions">
      <button class="primary" :disabled="!original.trim() || !suspect.trim() || busy" @click="check">Check similarity</button>
    </div>

    <div v-if="busy" class="progress">
      <div class="bar"><div class="fill" :style="{ width: progress + '%' }" /></div>
      <span class="pct">Comparing · {{ progress }}%</span>
    </div>
    <p v-if="error" class="err">{{ error }}</p>

    <div v-if="report" class="sim-out">
      <p class="summary">
        {{ report.matched }} of {{ report.total }} sentences ({{ pct(report.matched) }}%) match a sentence in the original.
      </p>
      <div class="counts">
        <span v-for="f in ORDER" :key="f" :class="['badge', f]">{{ LABELS[f] }}: {{ report.counts[f] }} ({{ pct(report.counts[f]) }}%)</span>
      </div>
      <label class="toggle"><input v-model="showExact" type="checkbox" /> Show exact copies too</label>
      <p class="legend"><mark class="syn">synonym</mark> <mark class="new">new word</mark></p>

      <ol class="pairs">
        <li v-for="(p, k) in shown" :key="k">
          <div class="head">
            <span v-for="f in p.flags" :key="f" :class="['badge', f]">{{ LABELS[f] }}</span>
            <span class="score">{{ p.score }}% similar</span>
          </div>
          <p class="s-text">
            <template v-for="(w, n) in p.words" :key="n">
              <mark v-if="w.kind !== 'same' && p.original" :class="w.kind === 'synonym' ? 'syn' : 'new'">{{ w.text }}</mark>
              <template v-else>{{ w.text }}</template>
            </template>
          </p>
          <p v-if="p.original" class="o-text">Closest original: {{ p.original }}</p>
          <p v-if="p.synonyms.length" class="syn-list">
            Synonyms: <span v-for="([a, b], n) in p.synonyms" :key="n">{{ a }} ⇄ {{ b }}<template v-if="n < p.synonyms.length - 1">, </template></span>
          </p>
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 8px; }
@media (max-width: 640px) { .two { grid-template-columns: 1fr; } }
.two textarea { font-size: .95rem; }
.two input { margin-top: 6px; font: inherit; font-size: .85rem; }
.sub-label { display: block; font-weight: 600; font-size: .9rem; margin-bottom: 6px; }
.progress { margin-top: 14px; }
.bar { height: 10px; background: var(--accent-2); border-radius: 999px; overflow: hidden; }
.fill { height: 100%; background: var(--accent); transition: width .2s ease; }
.pct { display: block; margin-top: 6px; font-size: .85rem; color: var(--muted); }
.err { color: var(--warn); font-size: .9rem; }
.sim-out { margin-top: 16px; }
.summary { margin: 0 0 8px; font-weight: 600; }
.counts { display: flex; flex-wrap: wrap; gap: 6px; }
.badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: .8rem; background: var(--accent-2); color: var(--text); }
.badge.exact, .badge.near { background: #fde2e2; color: #8a1c1c; }
.badge.voice { background: #e3ecff; color: #1d3f8a; }
.badge.synonyms { background: #fff1cc; color: #7a5200; }
.badge.partial { background: #eceff4; color: #444b5a; }
.badge.none { background: #e2f6e7; color: #1d6b34; }
.toggle { display: block; margin: 12px 0 4px; font-size: .9rem; }
.legend { font-size: .85rem; color: var(--muted); margin: 4px 0 8px; }
mark.syn { background: #ffe7a3; color: #000; border-radius: 3px; padding: 0 2px; }
mark.new { background: #ffc9c9; color: #000; border-radius: 3px; padding: 0 2px; }
.pairs { padding-left: 20px; font-size: .92rem; }
.pairs li { margin-bottom: 14px; }
.head { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.score { font-size: .8rem; color: var(--muted); }
.s-text { margin: 4px 0 2px; }
.o-text, .syn-list { margin: 2px 0; color: var(--muted); font-size: .85rem; }
</style>
