<script setup lang="ts">
import { ref, computed, nextTick } from 'vue'
import { convertDocx, replaceSynonymsInDocx, type DocxResult } from '~/utils/docxEdit'

// Word document converter: everything runs in the browser, the file is never uploaded to a server.
// The file is edited in place, so tables, headings and layout stay exactly as they were.

type Mode = 'passive' | 'active' | 'synonyms'
const { load, loadForDocuments } = useSynonymReplacer()

const fileName = ref('')
const keep = ref('')
const moreWords = ref(true)
const original = ref<ArrayBuffer | null>(null)
const result = ref<DocxResult | null>(null)
const progress = ref(0)
const stage = ref('')
const busy = ref(false)
const error = ref('')
const mode = ref<Mode>('passive')
const preview = ref<HTMLElement | null>(null)
const showChanges = ref(false)
const pdfBusy = ref(false)

const done = computed(() => !busy.value && !!result.value)
const outName = (ext: string) => fileName.value.replace(/\.docx$/i, '') + `-${mode.value}.${ext}`

async function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  result.value = null
  error.value = ''
  original.value = null
  if (!file) return
  if (!/\.docx$/i.test(file.name)) {
    error.value = 'Please pick a Word file that ends in .docx (older .doc files and PDFs are not supported).'
    return
  }
  fileName.value = file.name
  stage.value = 'Reading the file'
  progress.value = 5
  original.value = await file.arrayBuffer()
  progress.value = 10
  stage.value = 'Ready to convert'
}

async function convert(m: Mode) {
  if (!original.value || busy.value) return
  mode.value = m
  result.value = null
  error.value = ''
  busy.value = true
  stage.value = m === 'synonyms' ? 'Replacing words' : 'Converting sentences'
  progress.value = 10
  try {
    const file = original.value.slice(0)
    const onProgress = (f: number) => {
      progress.value = 10 + Math.round(f * 80)
    }
    const r = m === 'synonyms'
      ? await replaceSynonymsInDocx(file, await (moreWords.value ? load() : loadForDocuments()), { ignore: keep.value.split(/[\s,]+/).filter(Boolean), linkingWords: moreWords.value }, onProgress)
      : await convertDocx(file, m, onProgress)
    stage.value = 'Preparing the preview'
    progress.value = 92
    result.value = r
    await nextTick()
    if (preview.value) {
      const { renderAsync } = await import('docx-preview')
      preview.value.innerHTML = ''
      await renderAsync(new Blob([r.data]), preview.value, undefined, { inWrapper: false, breakPages: true, ignoreLastRenderedPageBreak: false })
    }
    progress.value = 100
    stage.value = 'Done'
  } catch (err: any) {
    error.value = err?.message || 'This file could not be converted. Please check that it is a Word .docx file.'
    stage.value = ''
  } finally {
    busy.value = false
  }
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function downloadDocx() {
  if (!result.value) return
  save(new Blob([result.value.data], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), outName('docx'))
}

// Make the PDF page by page from the preview, so tables, headings and spacing look like Word.
async function downloadPdf() {
  if (!preview.value || pdfBusy.value) return
  pdfBusy.value = true
  const wrap = preview.value.parentElement as HTMLElement | null
  const oldMax = wrap?.style.maxHeight ?? ''
  try {
    const [{ jsPDF }, h2c] = await Promise.all([import('jspdf'), import('html2canvas')])
    const html2canvas: any = (h2c as any).default ?? h2c
    if (wrap) wrap.style.maxHeight = 'none'
    const pages = Array.from(preview.value.querySelectorAll('section.docx')) as HTMLElement[]
    const targets = pages.length ? pages : [preview.value]
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    let first = true
    for (const el of targets) {
      const canvas: HTMLCanvasElement = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true, windowWidth: el.scrollWidth })
      // One Word page can be taller than A4 here; slice it into A4-sized pieces.
      const sliceH = Math.floor(canvas.width * (pageH / pageW))
      for (let y = 0; y < canvas.height; y += sliceH) {
        const h = Math.min(sliceH, canvas.height - y)
        if (h < 20 && y > 0) break
        const piece = document.createElement('canvas')
        piece.width = canvas.width
        piece.height = h
        const ctx = piece.getContext('2d')!
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, piece.width, piece.height)
        ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h)
        if (!first) pdf.addPage()
        first = false
        pdf.addImage(piece.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pageW, (h * pageW) / canvas.width)
      }
    }
    pdf.save(outName('pdf'))
  } catch {
    error.value = 'The PDF could not be made in this browser. You can download the Word file instead and save it as PDF from Word.'
  } finally {
    if (wrap) wrap.style.maxHeight = oldMax
    pdfBusy.value = false
  }
}
</script>

<template>
  <section class="card doc">
    <span class="label">Word document</span>
    <p class="hint">
      Upload a .docx file, then change its voice or replace words with synonyms. Everything else stays exactly as it was:
      tables, headings, styles and layout. The file stays on your device.
    </p>

    <div class="pick">
      <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" @change="onFile" />
    </div>

    <div class="actions">
      <button class="primary" :disabled="!original || busy" @click="convert('passive')">Convert file to passive</button>
      <button class="secondary" :disabled="!original || busy" @click="convert('active')">Convert file to active</button>
      <button class="secondary" :disabled="!original || busy" @click="convert('synonyms')">Replace synonyms in file</button>
    </div>
    <div class="keep">
      <label for="doc-keep">Words to keep when replacing synonyms (optional)</label>
      <input id="doc-keep" v-model="keep" type="text" placeholder="e.g. pipeline, ledger" />
      <label class="check"><input v-model="moreWords" type="checkbox" /> Change as many words as possible. Untick for safer, fewer changes.</label>
      <p class="hint">Headings, quotes, citations, the reference list and words used often in the file are always kept.</p>
    </div>

    <div v-if="stage" class="progress" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100">
      <div class="bar"><div class="fill" :style="{ width: progress + '%' }" /></div>
      <span class="pct">{{ stage }} · {{ progress }}%</span>
    </div>

    <p v-if="error" class="err">{{ error }}</p>

    <div v-show="done" class="doc-out">
      <p v-if="result && mode === 'synonyms'" class="summary">
        {{ result.converted }} words replaced in {{ result.changes.length }} paragraphs. Please read the changes before you use the file.
      </p>
      <p v-else-if="result" class="summary">
        {{ result.converted }} sentences converted. {{ result.unchanged }} were left as they were, because they were
        headings, table labels, already {{ mode }}, or not clear enough to change safely.
      </p>
      <div class="actions">
        <button class="primary" @click="downloadDocx">Download Word (.docx)</button>
        <button class="secondary" :disabled="pdfBusy" @click="downloadPdf">{{ pdfBusy ? 'Making PDF…' : 'Download PDF' }}</button>
        <button v-if="result?.changes.length" class="secondary" @click="showChanges = !showChanges">
          {{ showChanges ? 'Hide' : 'Show' }} {{ mode === 'synonyms' ? 'changed paragraphs' : 'changed sentences' }} ({{ result.changes.length }})
        </button>
      </div>
      <ol v-if="showChanges && result" class="changes">
        <li v-for="(c, k) in result.changes" :key="k">
          <span class="before">{{ c.before }}</span>
          <span class="after">{{ c.after }}</span>
        </li>
      </ol>
      <span class="label prev-label">Preview</span>
      <div class="preview-wrap"><div ref="preview" class="preview" /></div>
    </div>
  </section>
</template>

<style scoped>
.pick { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 8px 0 4px; }
.pick input { font: inherit; font-size: .95rem; }
.keep { margin-top: 14px; font-size: .95rem; }
.keep label { display: block; margin-bottom: 4px; }
.keep .check { margin-top: 10px; }
.keep input[type="text"] { width: 100%; font: inherit; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); color: var(--text); }
.keep .hint { margin: 6px 0 0; }
.progress { margin-top: 14px; }
.bar { height: 10px; background: var(--accent-2); border-radius: 999px; overflow: hidden; }
.fill { height: 100%; background: var(--accent); transition: width .2s ease; }
.pct { display: block; margin-top: 6px; font-size: .85rem; color: var(--muted); }
.err { color: var(--warn); font-size: .9rem; }
.doc-out { margin-top: 16px; }
.summary { margin: 0 0 6px; }
.changes { margin: 12px 0; padding-left: 20px; font-size: .9rem; }
.changes li { margin-bottom: 10px; }
.changes .before { display: block; color: var(--muted); text-decoration: line-through; }
.changes .after { display: block; }
.prev-label { margin-top: 16px; }
.preview-wrap { max-height: 520px; overflow: auto; border: 1px solid var(--line); border-radius: 10px; background: #e9ebf0; padding: 12px; }
.preview { color: #000; }
.preview :deep(section.docx) { background: #fff; margin: 0 auto 12px; box-shadow: 0 1px 4px rgba(0, 0, 0, .15); }
</style>
