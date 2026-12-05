// Browser-side extraction: PDF text first (pdf.js), OCR (tesseract.js, self-hosted, runs in a Web Worker) for images/scans.
// tesseract.js and pdf.js load on first use only: pdf.js needs a recent browser and must not stop the app opening on older phones.
import type { Worker } from 'tesseract.js'
import type * as pdfjs from 'pdfjs-dist'
import { Token, mergeWords } from './table'

const abs = (p: string) => new URL(import.meta.env.BASE_URL + p, location.href).href
const loadPdfjs = () => import('pdfjs-dist').then(m => { m.GlobalWorkerOptions.workerSrc = abs('pdf.worker.min.mjs'); return m })

let worker: Promise<Worker> | null = null
export async function ocrCanvas(c: HTMLCanvasElement, progress: (s: string) => void, psm = '6'): Promise<Token[][]> {
  worker ??= import('tesseract.js').then(t => t.createWorker('eng', 1, { workerPath: abs('tess/worker.min.js'), corePath: abs('tess/core'), langPath: abs('tess/lang'), logger: m => progress(`${m.status} ${m.progress ? Math.round(m.progress * 100) + '%' : ''}`) }))
  const w = await worker
  await w.setParameters({ tessedit_pageseg_mode: psm as any, preserve_interword_spaces: '1' })
  const { data } = await w.recognize(c, {}, { blocks: true })
  const lines = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines))
  const hs = lines.flatMap(l => l.words.map(w => w.bbox.y1 - w.bbox.y0)).sort((a, b) => a - b)
  const gap = (hs[hs.length >> 1] ?? 20) * 0.9
  return lines.map(l => mergeWords(l.words.map(w => ({ text: w.text, conf: w.confidence, bbox: w.bbox })), gap)).filter(r => r.length)
}

export async function openPdf(data: ArrayBuffer) { return (await loadPdfjs()).getDocument({ data: new Uint8Array(data) }).promise }

/** Text rows from a PDF page's embedded text, or [] if the page is a scan. */
export async function pdfTextRows(doc: pdfjs.PDFDocumentProxy, pageNo: number): Promise<Token[][]> {
  const page = await doc.getPage(pageNo), tc = await page.getTextContent()
  const items = (tc.items as any[]).filter(i => i.str?.trim()).map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 8 }))
  items.sort((a, b) => b.y - a.y || a.x - b.x)
  const rows: typeof items[] = []
  for (const it of items) { const r = rows[rows.length - 1]; if (r && Math.abs(r[0].y - it.y) < it.h * 0.5) r.push(it); else rows.push([it]) }
  return rows.map(r => mergeWords(r.map(i => ({ text: i.s, bbox: { x0: i.x, y0: -i.y, x1: i.x + i.w, y1: -i.y + i.h } })), (r[0]?.h ?? 8) * 0.6))
}

export async function renderPdfPage(doc: pdfjs.PDFDocumentProxy, pageNo: number, maxPx = 2600): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNo), v1 = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(4, maxPx / Math.max(v1.width, v1.height)) })
  const c = document.createElement('canvas'); c.width = viewport.width; c.height = viewport.height
  await page.render({ canvasContext: c.getContext('2d')!, viewport, canvas: c } as any).promise
  return c
}

export async function imageToCanvas(file: Blob): Promise<HTMLCanvasElement> {
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file) } catch {
    throw new Error(/heic|heif/i.test(file.type) || !file.type ? 'This image format (probably HEIC) cannot be read by this browser. On iPhone choose “Most Compatible” in Settings → Camera → Formats, take a screenshot of the photo, or export it as JPEG.' : `Cannot read this image (${file.type}). Use JPEG, PNG or PDF.`)
  }
  const scale = Math.min(1, 4000 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height); return c
}

/** Rotate (degrees), crop (in source pixels after rotation), optional grayscale contrast stretch, upscale small crops. */
export function process(src: HTMLCanvasElement, rot: number, crop: { x: number; y: number; w: number; h: number } | null, enhance: boolean): HTMLCanvasElement {
  const rad = rot * Math.PI / 180, cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad))
  const r = document.createElement('canvas'); r.width = Math.round(src.width * cos + src.height * sin); r.height = Math.round(src.width * sin + src.height * cos)
  const rc = r.getContext('2d')!; rc.fillStyle = '#fff'; rc.fillRect(0, 0, r.width, r.height)
  rc.translate(r.width / 2, r.height / 2); rc.rotate(rad); rc.drawImage(src, -src.width / 2, -src.height / 2)
  const k = crop ?? { x: 0, y: 0, w: r.width, h: r.height }
  const up = k.w < 1400 ? 2 : 1
  const o = document.createElement('canvas'); o.width = Math.max(1, Math.round(k.w * up)); o.height = Math.max(1, Math.round(k.h * up))
  const oc = o.getContext('2d')!; oc.imageSmoothingQuality = 'high'; oc.drawImage(r, k.x, k.y, k.w, k.h, 0, 0, o.width, o.height)
  if (enhance) {
    const d = oc.getImageData(0, 0, o.width, o.height), p = d.data; let lo = 255, hi = 0
    for (let i = 0; i < p.length; i += 4) { const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; p[i] = g; if (g < lo) lo = g; if (g > hi) hi = g }
    const s = 255 / Math.max(1, hi - lo)
    for (let i = 0; i < p.length; i += 4) { const g = (p[i] - lo) * s; p[i] = p[i + 1] = p[i + 2] = g }
    oc.putImageData(d, 0, 0)
  }
  return o
}
