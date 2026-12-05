import { useEffect, useRef, useState } from 'react'
import { useApp } from './ctx'
import { CrsSelect, ZoneHint } from './common'
import MapView from './MapView'
import { Table, Role, buildTable, review, guessRoles, splitText, Token, crossCheck } from '../extract/table'
import { ocrCanvas, openPdf, pdfTextRows, renderPdfPage, imageToCanvas, process } from '../extract/ocr'
import { CRS, CrsId } from '../geo/crs'
import { displayLL } from '../geo/transform'
import { DocMeta, HEIGHT_LABEL, HeightType, Point, SourceCat, uid, nowIso } from '../model'
import { saveDoc } from '../store'

const STEPS = ['Source', 'Rotate / crop', 'Extract', 'Columns', 'Review', 'Coordinate system', 'Add to job']
const ROLE_NAMES: Record<Role, string> = { pid: 'Point ID', e: 'Easting', n: 'Northing', h: 'Height / RL', code: 'Code', ignore: 'Ignore' }

export default function Scan({ category = 'transcribed' as SourceCat, onDone }: { category?: SourceCat; onDone?: () => void }) {
  const { job, update, addPoints, go } = useApp()
  const [step, setStep] = useState(0), [err, setErr] = useState(''), [busy, setBusy] = useState('')
  const [doc, setDoc] = useState<DocMeta | null>(null), [pdf, setPdf] = useState<any>(null), [page, setPage] = useState(1)
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null), [r90, setR90] = useState(0), [fine, setFine] = useState(0), [enh, setEnh] = useState(true)
  const [crop, setCrop] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [work, setWork] = useState<HTMLCanvasElement | null>(null), [rawText, setRawText] = useState('')
  const [table, setTable] = useState<Table | null>(null), [roles, setRoles] = useState<Role[]>([]), [skip, setSkip] = useState(0)
  const [excluded, setExcluded] = useState<Set<number>>(new Set()), [edits, setEdits] = useState<Point['edits']>([])
  const [crs, setCrs] = useState<CrsId | null>(null), [evidence, setEvidence] = useState(''), [confirmed, setConfirmed] = useState(false), [units, setUnits] = useState('m'), [ht, setHt] = useState<HeightType>('UNKNOWN')
  const [peek, setPeek] = useState<string | null>(null), [paste, setPaste] = useState('')
  const rot = r90 + fine
  const preview = useRef<HTMLCanvasElement>(null), drag = useRef<{ x: number; y: number } | null>(null)

  const keepFile = async (f: File) => {
    if (!job) return null
    const d: DocMeta = { id: uid(), name: f.name || 'photo.jpg', type: f.type, size: f.size, added: nowIso(), role: 'drawing' }
    await saveDoc(d.id, f); update(j => ({ ...j, docs: [...j.docs, d] })); setDoc(d); return d
  }
  async function onFile(f?: File) {
    if (!f) return; setErr(''); setBusy('Opening file…'); reset()
    try {
      if (f.size > 40e6) throw new Error('File is larger than 40 MB. Crop or split it first.')
      await keepFile(f)
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) { const d = await openPdf(await f.arrayBuffer()); setPdf(d); setPage(1) }
      else { setSrc(await imageToCanvas(f)); setStep(1) }
    } catch (e: any) { setErr(e.message) } finally { setBusy('') }
  }
  const reset = () => { setPdf(null); setSrc(null); setCrop(null); setTable(null); setR90(0); setFine(0); setExcluded(new Set()); setEdits([]); setRawText('') }

  async function usePdfPage() {
    setBusy('Reading PDF text…'); setErr('')
    try {
      const rows = await pdfTextRows(pdf, page)
      if (rows.length >= 2 && rows.some(r => r.some(t => /\d{4,}\.\d/.test(t.text)))) { load(rows, `PDF text layer, page ${page}`); setStep(3) }
      else { setBusy('No usable text layer – rendering page for OCR…'); setSrc(await renderPdfPage(pdf, page)); setStep(1) }
    } catch (e: any) { setErr('Could not read this PDF page: ' + e.message) } finally { setBusy('') }
  }
  const load = (rows: Token[][], how: string) => {
    const t = buildTable(rows); setRawText(rows.map(r => r.map(x => x.text).join(' | ')).join('\n'))
    const firstNumeric = t.rows.findIndex(r => r.some(c => /\d{4,}\.\d/.test(c.value)))
    const s = Math.max(0, firstNumeric); setSkip(s); setRoles(guessRoles(t, s)); setTable(t); setErr(''); setBusy(''); void how
  }

  // Preview of rotated image for cropping
  useEffect(() => {
    if (step !== 1 || !src || !preview.current) return
    const r = process(src, rot, null, false), c = preview.current
    c.width = r.width; c.height = r.height; const ctx = c.getContext('2d')!; ctx.drawImage(r, 0, 0)
    if (crop) { ctx.fillStyle = '#0006'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(r, crop.x, crop.y, crop.w, crop.h, crop.x, crop.y, crop.w, crop.h); ctx.strokeStyle = '#ffc72c'; ctx.lineWidth = Math.max(3, c.width / 300); ctx.strokeRect(crop.x, crop.y, crop.w, crop.h) }
  }, [step, src, rot, crop])
  const pt = (e: React.PointerEvent<HTMLCanvasElement>) => { const c = e.currentTarget, b = c.getBoundingClientRect(); return { x: (e.clientX - b.left) * c.width / b.width, y: (e.clientY - b.top) * c.height / b.height } }

  async function extract() {
    if (!src) return; setErr('')
    const w = process(src, rot, crop, enh); setWork(w)
    try { setBusy('Starting OCR (first time downloads ~12 MB)…'); const rows = await ocrCanvas(w, s => setBusy('OCR: ' + s)); if (rows.length < 1) throw new Error('No text found. Crop tighter around the table, rotate it upright, or try enhance contrast.')
      // fail-safe: independent second read (other contrast setting + other page layout mode), same pixel size so cells line up
      const second = await ocrCanvas(process(src, rot, crop, !enh), s => setBusy('Second read (check): ' + s), '4')
      load(crossCheck(rows, second.flat()), 'OCR'); setStep(3) }
    catch (e: any) { setErr(e.message); setBusy('') }
  }

  const reviewed = table ? review(table, { roles, skipHeaderRows: skip }) : null
  const body = reviewed ? reviewed.rows.slice(skip) : []
  const setCell = (r: number, c: number, v: string) => {
    if (!table) return
    const cell = table.rows[r + skip][c]; setEdits(e => [...(e ?? []), { at: nowIso(), field: `row ${r + 1} ${ROLE_NAMES[roles[c]]}`, from: cell.value, to: v }])
    const rows = table.rows.map((row, i) => i !== r + skip ? row : row.map((x, j) => j !== c ? x : { ...x, value: v, flags: x.flags.filter(f => f !== 'missing cell').concat(x.flags.includes('edited') ? [] : []) }))
    setTable({ ...table, rows })
  }
  const flagged = body.reduce((n, row, i) => n + (excluded.has(i) ? 0 : row.filter((c, j) => roles[j] !== 'ignore' && c.flags.length).length), 0)
  const ix = (r: Role) => roles.indexOf(r)
  const canAdd = !!crs && confirmed && units === 'm' && ix('pid') >= 0 && ix('e') >= 0 && ix('n') >= 0
  const pts: Point[] = !reviewed || !crs ? [] : body.flatMap((row, i): Point[] => {
    if (excluded.has(i)) return []
    const g = (r: Role) => ix(r) >= 0 ? row[ix(r)].value.trim() : ''
    const num = (v: string) => v === '' ? NaN : Number(v) // Number(), not parseFloat: '50660.2O4' must not become 50660.2
    const e = num(g('e')), n = num(g('n')), hs = g('h'), h = hs === '' ? null : num(hs)
    const flags = row.flatMap((c, j) => roles[j] === 'ignore' ? [] : c.flags.map(f => `${ROLE_NAMES[roles[j]]} “${c.value}”: ${f}`))
    if (!Number.isFinite(e) || !Number.isFinite(n)) flags.push('Easting/Northing not numeric')
    if (h != null && !Number.isFinite(h)) flags.push('Height not numeric')
    return [{
      uid: uid(), pid: g('pid'), coords: [{ crs, e, n, cat: category, ref: `${doc ? doc.name : 'pasted text'}${pdf ? ' p' + page : ''}` }],
      h: h != null && Number.isFinite(h) ? h : null, hType: hs === '' ? 'UNKNOWN' : ht, code: g('code') || undefined,
      include: true, setout: category !== 'indicative-map', review: flags.length ? 'unreviewed' : 'reviewed', flags,
      origin: { docId: doc?.id, page: pdf ? page : undefined, raw: row.map(c => c.raw).join(' | '), note: `Source system evidence: ${evidence}` },
      edits: edits?.filter(x => x.field.startsWith(`row ${i + 1} `)),
    }]
  })
  const lon = pts[0] && crs ? (() => { try { return displayLL(pts[0].coords[0].e, pts[0].coords[0].n, crs)[0] } catch { return undefined } })() : undefined

  return <div className="pad">
    <h2>Scan drawing / coordinate table</h2>
    <div className="steps" aria-label="Steps">{STEPS.map((s, i) => <span key={s} className={i === step ? 'on' : ''}>{i + 1}. {s}</span>)}</div>
    {!job && <div className="note warn">Open a job first so the original file and points are kept together. <button className="sm" onClick={() => go('job')}>Jobs</button></div>}
    {err && <div className="note bad" role="alert">{err}</div>}{busy && <div className="note" aria-live="polite">{busy}</div>}

    {step === 0 && <div className="card">
      <div className="row">
        <label className="grow" style={{ margin: 0 }}><span className="sr">Take photo</span><input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={e => onFile(e.target.files?.[0])} /><span role="button" className="pri" style={{ display: 'flex', minHeight: 54, alignItems: 'center', justifyContent: 'center', background: 'var(--navy)', color: '#fff', borderRadius: 10, fontWeight: 700 }}>📷 Take photo</span></label>
        <label className="grow" style={{ margin: 0 }}><span className="sr">Choose file</span><input type="file" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={e => onFile(e.target.files?.[0])} /><span role="button" style={{ display: 'flex', minHeight: 54, alignItems: 'center', justifyContent: 'center', border: '1px solid var(--line)', borderRadius: 10, background: '#fff', fontWeight: 600 }}>🖼 Photo / screenshot / PDF</span></label>
      </div>
      {pdf && <><label htmlFor="pg">PDF page (1–{pdf.numPages})</label><div className="row"><input id="pg" type="number" inputMode="numeric" min={1} max={pdf.numPages} value={page} onChange={e => setPage(Math.max(1, Math.min(pdf.numPages, +e.target.value)))} style={{ width: 100 }} /><button className="pri" onClick={usePdfPage}>Use this page</button></div><p className="mut">Embedded text is read first; scanned pages fall back to OCR.</p></>}
      <label htmlFor="pt">…or paste a coordinate table as text</label>
      <textarea id="pt" rows={5} className="mono" value={paste} onChange={e => setPaste(e.target.value)} placeholder={'PT  EASTING  NORTHING  RL\n101 50649.193 281751.706 77.480'} />
      <button disabled={!paste.trim()} onClick={() => { reset(); setDoc(null); load(splitText(paste), 'pasted'); setStep(3) }}>Use pasted text</button>
    </div>}

    {step === 1 && src && <div className="card">
      <p className="small">Drag a box around the coordinate table. Rotate until the text is upright.</p>
      <div className="row"><button className="sm" onClick={() => { setR90((r90 + 270) % 360); setCrop(null) }}>⟲ 90°</button><button className="sm" onClick={() => { setR90((r90 + 90) % 360); setCrop(null) }}>⟳ 90°</button>
        <label className="inl" style={{ flex: '1 1 160px' }}>Straighten {fine}° <input type="range" min={-10} max={10} step={0.5} value={fine} onChange={e => { setFine(+e.target.value); setCrop(null) }} aria-label="Fine rotation (deskew)" /></label>
        <label className="inl"><input type="checkbox" checked={enh} onChange={e => setEnh(e.target.checked)} />Enhance contrast</label></div>
      <canvas ref={preview} className="crop" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = pt(e); setCrop(null) }}
        onPointerMove={e => { if (!drag.current) return; const p = pt(e), s = drag.current; setCrop({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) }) }}
        onPointerUp={() => { drag.current = null; if (crop && (crop.w < 20 || crop.h < 20)) setCrop(null) }} aria-label="Image – drag to select the table" />
      <div className="row"><button onClick={() => setStep(0)}>Back</button><button className="pri grow" onClick={extract} disabled={!!busy}>{crop ? 'Extract selected area' : 'Extract whole image'}</button></div>
      <p className="mut">A table crop usually leaves out the drawing's coordinate-system note – you will attach that evidence later.</p>
    </div>}

    {step >= 3 && table && reviewed && <>
      {step === 3 && <div className="card"><h3>Map columns</h3>
        <p className="small">Suggested from the values – check each one. Point IDs are kept as text (leading zeros and letters preserved).</p>
        <label htmlFor="sk">Header rows to skip</label><input id="sk" type="number" inputMode="numeric" min={0} value={skip} onChange={e => setSkip(Math.max(0, +e.target.value))} style={{ width: 100 }} />
        <div className="tablewrap"><table><thead><tr>{roles.map((r, j) => <th key={j}><select aria-label={`Column ${j + 1} role`} value={r} onChange={e => setRoles(roles.map((x, k) => k === j ? e.target.value as Role : x))}>{Object.entries(ROLE_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></th>)}</tr></thead>
          <tbody>{table.rows.slice(0, 8).map((row, i) => <tr key={i} style={{ opacity: i < skip ? .45 : 1 }}>{row.map((c, j) => <td key={j} className="mono">{c.value}</td>)}</tr>)}</tbody></table></div>
        {reviewed.notes.map(n => <div key={n} className="note warn">{n}</div>)}
        <details><summary className="small">Original extracted text</summary><pre className="preview">{rawText}</pre></details>
        <div className="row"><button onClick={() => setStep(src ? 1 : 0)}>Back</button><button className="pri grow" disabled={ix('pid') < 0 || ix('e') < 0 || ix('n') < 0} onClick={() => setStep(4)}>Review values</button></div>
      </div>}

      {step === 4 && <div className="card"><h3>Review ({flagged} flagged cell{flagged === 1 ? '' : 's'})</h3>
        <p className="small">Flagged cells are highlighted. Photos are read twice independently and every disagreement is flagged. Tap “src” to see the original image area. Nothing is corrected automatically – a suggestion appears only as a button.</p>
        {reviewed.notes.map(n => <div key={n} className="note warn">{n}</div>)}
        {peek && <div className="card"><img src={peek} alt="Original image area for this cell" style={{ maxWidth: '100%', imageRendering: 'pixelated' }} /><button className="sm" onClick={() => setPeek(null)}>Close</button></div>}
        <div className="tablewrap"><table><thead><tr><th>Use</th>{roles.map((r, j) => r !== 'ignore' && <th key={j} className={r === 'pid' ? 'sticky1' : ''}>{ROLE_NAMES[r]}</th>)}</tr></thead><tbody>
          {body.map((row, i) => <tr key={i} style={{ opacity: excluded.has(i) ? .4 : 1 }}>
            <td><input type="checkbox" aria-label={`Use row ${i + 1}`} checked={!excluded.has(i)} onChange={e => { const s = new Set(excluded); e.target.checked ? s.delete(i) : s.add(i); setExcluded(s) }} /></td>
            {row.map((c, j) => roles[j] !== 'ignore' && <td key={j} className={(c.flags.length ? 'flag ' : '') + (roles[j] === 'pid' ? 'sticky1' : '')}>
              <input className="mono" inputMode={roles[j] === 'pid' || roles[j] === 'code' ? 'text' : 'decimal'} value={c.value} onChange={e => setCell(i, j, e.target.value)} aria-label={`${ROLE_NAMES[roles[j]]} row ${i + 1}`} />
              {c.flags.map(f => <div key={f} className="small" style={{ color: 'var(--warn)', whiteSpace: 'normal', maxWidth: 220 }}>⚠ {f}</div>)}
              {c.suggestion && <button className="sm" onClick={() => setCell(i, j, c.suggestion!)}>Use “{c.suggestion}”?</button>}
              {c.bbox && work && <button className="sm" onClick={() => { const k = document.createElement('canvas'), b = c.bbox!, pad = 12; k.width = b.x1 - b.x0 + pad * 2; k.height = b.y1 - b.y0 + pad * 2; k.getContext('2d')!.drawImage(work, b.x0 - pad, b.y0 - pad, k.width, k.height, 0, 0, k.width, k.height); setPeek(k.toDataURL()) }}>src</button>}
            </td>)}
          </tr>)}
        </tbody></table></div>
        <p className="mut">Rows with remaining flags are added as “needs review” and are blocked from set-out export until checked or excluded.</p>
        <div className="row"><button onClick={() => setStep(3)}>Back</button><button className="pri grow" onClick={() => setStep(5)}>Next: coordinate system</button></div>
      </div>}

      {step === 5 && <div className="card"><h3>Source coordinate system</h3>
        <div className="note warn">The source system cannot be inferred from a cropped table. Confirm it from the drawing's title block, notes or another record.</div>
        <CrsSelect id="scrs" label="Source system of these coordinates" value={crs} onChange={c => { setCrs(c); setConfirmed(false) }} />
        <ZoneHint lon={lon} />
        <label htmlFor="un">Horizontal units</label><select id="un" value={units} onChange={e => setUnits(e.target.value)}><option value="m">Metres</option><option value="ft">Feet / other – not supported</option></select>
        <label htmlFor="ht2">Height type in this table</label><select id="ht2" value={ht} onChange={e => setHt(e.target.value as HeightType)}>{Object.entries(HEIGHT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label htmlFor="ev">Where is the coordinate system stated? (evidence)</label><input id="ev" placeholder="e.g. Title block, sheet 1: “Coordinates PCG94, levels AHD”" value={evidence} onChange={e => setEvidence(e.target.value)} />
        {job && <><label htmlFor="evf">Attach title block / note page (optional)</label><input id="evf" type="file" accept="image/*,application/pdf" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; const d: DocMeta = { id: uid(), name: f.name, type: f.type, size: f.size, added: nowIso(), role: 'coord-evidence' }; await saveDoc(d.id, f); update(j => ({ ...j, docs: [...j.docs, d] })); setEvidence(v => v || `Attached: ${f.name}`) }} /></>}
        <label className="inl"><input type="checkbox" checked={confirmed} disabled={!crs || !evidence.trim()} onChange={e => setConfirmed(e.target.checked)} />I confirmed the source system from the evidence above</label>
        {crs && pts.length > 0 && <><p className="small">Plausibility preview (display only – a sensible shape does not prove the values are right):</p>
          <div style={{ height: 240, position: 'relative' }}><MapView pins={pts.filter(p => Number.isFinite(p.coords[0].e)).map(p => { const [lo, la] = displayLL(p.coords[0].e, p.coords[0].n, crs); return { key: p.uid, lat: la, lon: lo, cls: 'J', text: '', label: p.pid, title: p.pid } })} labels fitKey={crs} /></div></>}
        <div className="row" style={{ marginTop: 8 }}><button onClick={() => setStep(4)}>Back</button><button className="pri grow" disabled={!canAdd || !job} onClick={() => { addPoints(pts, `${pts.length} points added (${pts.filter(p => p.flags.length).length} need review).`); setStep(6) }}>Add {pts.length} points to job</button></div>
      </div>}

      {step === 6 && <div className="card"><div className="note ok">Points added. Choose the export system and CSV format next.</div>
        <div className="row"><button onClick={() => go('points')}>Review points</button><button className="pri" onClick={() => onDone ? onDone() : go('export')}>Export →</button><button onClick={() => { reset(); setStep(0) }}>Scan another</button></div></div>}
    </>}
  </div>
}
