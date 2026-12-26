// Convert a Word (.docx) file in place: only the text inside paragraphs changes.
// Tables, headings, styles, images and page layout are kept exactly as they were.

import JSZip from 'jszip'
import { convertText } from './voice.ts'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const XML_NS = 'http://www.w3.org/XML/1998/namespace'

export type DocxResult = {
  data: Uint8Array
  converted: number
  unchanged: number
  changes: { before: string; after: string }[]
}

type Dom = { DOMParser: any; XMLSerializer: any }

// Paragraphs we never touch: headings, captions, contents, and anything with
// links, fields, pictures, footnotes, tabs or line breaks inside.
function skipParagraph(p: Element): boolean {
  const style = p.getElementsByTagNameNS(W, 'pStyle')[0]
  const val = style?.getAttributeNS(W, 'val') ?? style?.getAttribute('w:val') ?? ''
  if (/heading|title|caption|toc|subtitle/i.test(val)) return true
  for (const tag of ['hyperlink', 'fldChar', 'fldSimple', 'instrText', 'drawing', 'pict', 'object', 'footnoteReference', 'endnoteReference', 'tab', 'br', 'sym']) {
    if (p.getElementsByTagNameNS(W, tag).length) return true
  }
  return false
}

// Change only the runs that hold changed words, so a bold lead-in like "API layer." stays bold
// and the rest keeps its own formatting.
function replaceRuns(ts: Element[], oldText: string, newText: string) {
  let p = 0
  while (p < oldText.length && p < newText.length && oldText[p] === newText[p]) p++
  let q = 0
  while (q < oldText.length - p && q < newText.length - p && oldText[oldText.length - 1 - q] === newText[newText.length - 1 - q]) q++
  const from = p
  const to = oldText.length - q
  const middle = newText.slice(p, newText.length - q)
  let start = 0
  let placed = false
  for (const t of ts) {
    const txt = t.textContent ?? ''
    const end = start + txt.length
    const overlaps = end > from && start < to || (txt.length === 0 ? false : start === from && from === to)
    if (overlaps || (!placed && start >= from && from === to)) {
      const head = txt.slice(0, Math.max(0, from - start))
      const tail = end > to ? txt.slice(to - start) : ''
      t.textContent = head + (placed ? '' : middle) + tail
      t.setAttributeNS(XML_NS, 'xml:space', 'preserve')
      placed = true
    }
    start = end
  }
  if (!placed) {
    // The change sits exactly at the end of the last run.
    const t = ts[ts.length - 1]
    t.textContent = (t.textContent ?? '') + middle
    t.setAttributeNS(XML_NS, 'xml:space', 'preserve')
  }
}

export async function convertDocx(
  input: ArrayBuffer | Uint8Array,
  mode: 'passive' | 'active',
  onProgress?: (fraction: number) => void,
  dom: Dom = { DOMParser: (globalThis as any).DOMParser, XMLSerializer: (globalThis as any).XMLSerializer },
): Promise<DocxResult> {
  const zip = await JSZip.loadAsync(input)
  const file = zip.file('word/document.xml')
  if (!file) throw new Error('This does not look like a Word .docx file.')
  const xml = await file.async('string')
  const doc = new dom.DOMParser().parseFromString(xml, 'application/xml')
  const paragraphs = Array.from(doc.getElementsByTagNameNS(W, 'p')) as Element[]

  let converted = 0
  let unchanged = 0
  const changes: { before: string; after: string }[] = []

  for (let k = 0; k < paragraphs.length; k++) {
    const p = paragraphs[k]
    if (!skipParagraph(p)) {
      const ts = Array.from(p.getElementsByTagNameNS(W, 't')) as Element[]
      const text = ts.map((t) => t.textContent ?? '').join('')
      if (text.trim()) {
        const rows = convertText(text, mode)
        for (const r of rows) (r.ok ? converted++ : unchanged++)
        if (rows.some((r) => r.ok)) {
          let out = rows.map((r) => r.text).join(' ')
          // Keep the paragraph's own ending: no full stop added where it had none (table cells, list items).
          if (!/[.!?:;]$/.test(text.trim()) && out.endsWith('.')) out = out.slice(0, -1)
          if (out !== text.trim()) {
            replaceRuns(ts, text, text.match(/^\s*/)![0] + out + text.match(/\s*$/)![0])
            changes.push({ before: text.trim(), after: out })
          }
        }
      }
    }
    if (onProgress && k % 10 === 0) {
      onProgress((k + 1) / paragraphs.length)
      await new Promise((r) => setTimeout(r, 0))
    }
  }

  zip.file('word/document.xml', new dom.XMLSerializer().serializeToString(doc))
  const data = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  onProgress?.(1)
  return { data, converted, unchanged, changes }
}
