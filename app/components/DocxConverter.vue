<script setup lang="ts">
import { ref, computed } from 'vue'
import { convertText } from '~/utils/voice'

// Word document converter: everything runs in the browser, the file is never uploaded to a server.

const fileName = ref('')
const paragraphs = ref<string[]>([])
const output = ref<string[]>([])
const progress = ref(0)
const stage = ref('')
const busy = ref(false)
const error = ref('')
const changed = ref(0)
const unchanged = ref(0)
const mode = ref<'passive' | 'active'>('passive')
const fileInput = ref<HTMLInputElement | null>(null)

const done = computed(() => !busy.value && output.value.length > 0)

const sleep = () => new Promise((r) => setTimeout(r, 0))

function reset() {
  output.value = []
  changed.value = 0
  unchanged.value = 0
  error.value = ''
}

async function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  reset()
  paragraphs.value = []
  if (!/\.docx$/i.test(file.name)) {
    error.value = 'Please pick a Word file that ends in .docx (older .doc files are not supported).'
    return
  }
  fileName.value = file.name
  busy.value = true
  stage.value = 'Reading the file'
  progress.value = 5
  try {
    const buf = await file.arrayBuffer()
    progress.value = 10
    const mammoth: any = await import('mammoth/mammoth.browser')
    const lib = mammoth.default ?? mammoth
    const res = await lib.extractRawText({ arrayBuffer: buf })
    paragraphs.value = String(res.value)
      .split(/\n+/)
      .map((p: string) => p.trim())
      .filter(Boolean)
    progress.value = 20
    if (!paragraphs.value.length) error.value = 'No text was found in this file.'
    stage.value = paragraphs.value.length ? 'Ready to convert' : ''
  } catch {
    error.value = 'This file could not be read. Please check that it is a Word .docx file.'
    stage.value = ''
  } finally {
    busy.value = false
  }
}

async function convert(m: 'passive' | 'active') {
  if (!paragraphs.value.length || busy.value) return
  reset()
  mode.value = m
  busy.value = true
  stage.value = 'Converting sentences'
  const out: string[] = []
  const total = paragraphs.value.length
  for (let k = 0; k < total; k++) {
    const rows = convertText(paragraphs.value[k], m)
    for (const r of rows) (r.ok ? changed.value++ : unchanged.value++)
    out.push(rows.map((r) => r.text).join(' '))
    progress.value = 20 + Math.round(((k + 1) / total) * 75)
    if (k % 5 === 0) await sleep()
  }
  output.value = out
  progress.value = 100
  stage.value = 'Done'
  busy.value = false
}

async function download() {
  const { Document, Packer, Paragraph, TextRun } = await import('docx')
  const doc = new Document({
    sections: [{ children: output.value.map((p) => new Paragraph({ children: [new TextRun(p)] })) }],
  })
  const blob = await Packer.toBlob(doc)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName.value.replace(/\.docx$/i, '') + `-${mode.value}.docx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

const copied = ref(false)
async function copyAll() {
  try {
    await navigator.clipboard.writeText(output.value.join('\n\n'))
    copied.value = true
  } catch {
    copied.value = false
  }
}
</script>

<template>
  <section class="card doc">
    <span class="label">Word document</span>
    <p class="hint">Upload a .docx file and every sentence in it is converted. The file stays on your device.</p>

    <div class="pick">
      <input ref="fileInput" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" @change="onFile" />
      <span v-if="fileName" class="fname">{{ fileName }} · {{ paragraphs.length }} paragraphs</span>
    </div>

    <div class="actions">
      <button class="primary" :disabled="!paragraphs.length || busy" @click="convert('passive')">Convert file to passive</button>
      <button class="secondary" :disabled="!paragraphs.length || busy" @click="convert('active')">Convert file to active</button>
    </div>

    <div v-if="stage" class="progress" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100">
      <div class="bar"><div class="fill" :style="{ width: progress + '%' }" /></div>
      <span class="pct">{{ stage }} · {{ progress }}%</span>
    </div>

    <p v-if="error" class="err">{{ error }}</p>

    <div v-if="done" class="doc-out">
      <div class="out-head">
        <span class="label">{{ mode === 'passive' ? 'Passive voice' : 'Active voice' }} · {{ changed }} converted, {{ unchanged }} left as they were</span>
      </div>
      <div class="actions">
        <button class="primary" @click="download">Download .docx</button>
        <button class="secondary" @click="copyAll">{{ copied ? 'Copied' : 'Copy text' }}</button>
      </div>
      <div class="preview">
        <p v-for="(p, k) in output" :key="k">{{ p }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pick { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 8px 0 4px; }
.pick input { font: inherit; font-size: .95rem; }
.fname { color: var(--muted); font-size: .9rem; }
.progress { margin-top: 14px; }
.bar { height: 10px; background: var(--accent-2); border-radius: 999px; overflow: hidden; }
.fill { height: 100%; background: var(--accent); transition: width .2s ease; }
.pct { display: block; margin-top: 6px; font-size: .85rem; color: var(--muted); }
.err { color: var(--warn); font-size: .9rem; }
.doc-out { margin-top: 16px; }
.preview { margin-top: 12px; max-height: 360px; overflow: auto; border: 1px solid var(--line); border-radius: 10px; padding: 4px 14px; background: var(--bg); }
.preview p { margin: 10px 0; }
</style>
