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
          const out = rows.map((r) => r.text).join(' ')
          if (out !== text.trim()) {
            // Put the new text in the first run and empty the others, so the
            // paragraph keeps its style and place in the document.
            ts[0].textContent = out
            ts[0].setAttributeNS(XML_NS, 'xml:space', 'preserve')
            for (const t of ts.slice(1)) t.textContent = ''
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
