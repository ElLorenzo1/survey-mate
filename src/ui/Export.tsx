import { Fragment, useEffect, useMemo, useState } from 'react'
import { useApp } from './ctx'
import { CrsSelect, OpSelect } from './common'
import { CRS } from '../geo/crs'
import { Grid } from '../geo/grid'
import { loadGrid } from '../geo/gridload'
import { ExportPreset, PRESETS, DEFAULT_PRESET, perth, perthStamp, nowIso } from '../model'
import { resolveAll, checkRows, buildCsv, fileBase, metadata, Resolved } from '../csv'
import { share, download } from '../store'
import { jobSummaryHtml } from './Reports'

const NAMES = { pid: 'Point ID', e: 'Easting', n: 'Northing', h: 'Height', code: 'Code' } as const
type Col = keyof typeof NAMES

export default function Export() {
  const { job, update, go } = useApp()
  const [preset, setPreset] = useState<ExportPreset>(job?.presets[0] ?? DEFAULT_PRESET)
  const [grid, setGrid] = useState<Grid | null>(null), [gridMsg, setGridMsg] = useState(''), [ask, setAsk] = useState(false)
  const target = job?.target ?? null
  const all = job?.points ?? []
  const inc = all.filter(p => p.include), setout = inc.filter(p => !p.coords.some(c => c.cat === 'indicative-map')), indicative = inc.filter(p => p.coords.some(c => c.cat === 'indicative-map'))
  const needGrid = !!target && job?.op === '8447' && setout.concat(indicative).some(p => !p.coords.some(c => c.crs === target) && p.coords.every(c => !(c.crs in CRS) || CRS[c.crs].datum !== CRS[target].datum))
  useEffect(() => { if (needGrid && !grid) { setGridMsg('Loading EPSG:8447 transformation grid (about 6 MB, once)…'); loadGrid().then(g => { setGrid(g); setGridMsg('') }, e => setGridMsg(e.message + ' Datum conversions are blocked until it loads (no fallback).')) } }, [needGrid])
  const rows: Resolved[] = useMemo(() => target && job ? resolveAll(setout, preset, target, job.op, grid) : [], [job, preset, grid, target])
  const refRows: Resolved[] = useMemo(() => target && job ? resolveAll(indicative, { ...preset, idMode: 'original' }, target, job.op, grid) : [], [job, preset, grid, target])
  const chk = checkRows(rows, preset), csv = buildCsv(rows, preset)
  if (!job) return <div className="pad"><p>No job open.</p><button onClick={() => go('job')}>Jobs</button></div>

  const t = target ? CRS[target] : null
  const limits = [
    ...(rows.some(r => r.cat === 'computed') ? ['Some coordinates are computed by this app (see “how” per point); published values were used where available.'] : []),
    ...(rows.some(r => r.p.h == null) ? ['Some points have no height.'] : []),
    ...(rows.some(r => r.p.h != null && r.p.hType !== 'AHD') ? ['Some heights are not AHD (see height type).'] : []),
    ...chk.warnings,
  ]
  const stamp = perthStamp(), base = t ? fileBase(job, target!, stamp) : 'export'
  const file = `${base}.${preset.ext}`
  const save = async () => {
    await share(file, csv, preset.ext === 'csv' ? 'text/csv' : 'text/plain')
    update(j => ({ ...j, history: [{ at: nowIso(), file, count: rows.length, target: t!.short }, ...j.history] }))
  }
  const setCols = (cols: Col[]) => setPreset({ ...preset, cols, name: 'Custom' })
  const move = (i: number, d: number) => { const c = [...preset.cols]; const k = i + d; if (k < 0 || k >= c.length) return; [c[i], c[k]] = [c[k], c[i]]; setCols(c) }

  return <div className="pad">
    <h2>Export for Leica Captivate</h2>
    <div className="card">
      <p>{setout.length} point{setout.length === 1 ? '' : 's'} ready · format <b>{preset.name}</b>{t && <> · last system <b>{t.short}</b></>}</p>
      <button className="pri" style={{ width: '100%', minHeight: 54 }} disabled={!setout.length} onClick={() => setAsk(true)}>⬇ Export CSV</button>
      {!setout.length && <p className="mut">No points selected. Add marks from the Map or Scan first.</p>}
    </div>
    {ask && <div className="modal" role="dialog" aria-modal="true" aria-labelledby="askh"><div className="card">
      <h3 id="askh">Which coordinate system?</h3>
      <CrsSelect id="xt" label="Export in (must match the Captivate job)" projectedOnly value={target} onChange={v => update(j => ({ ...j, target: v }))} />
      <OpSelect value={job.op} onChange={o => update(j => ({ ...j, op: o }))} />
      {gridMsg && <div className="note warn">{gridMsg}</div>}
      {t && <>
        <div className="kv"><span>System</span><span><b>{t.label}</b>{t.zone ? ` · zone ${t.zone}` : ''}</span><span>Points</span><span>{rows.length} · file {file}</span></div>
        {chk.blocking.map(b => <div key={b} className="note bad">✗ {b}</div>)}
        {chk.warnings.map(b => <div key={b} className="note warn">⚠ {b}</div>)}
        {preset.cols.includes('h') && rows.some(r => r.p.h == null) && <button onClick={() => setPreset(PRESETS[3])}>Switch to 2D (ID, E, N)</button>}
        <pre className="preview">{csv.split('\r\n').slice(0, 4).join('\n').replace(/\t/g, '→')}{rows.length > 3 ? '\n…' : ''}</pre>
      </>}
      <div className="row"><button onClick={() => setAsk(false)}>Cancel</button><button className="pri grow" disabled={!t || !!chk.blocking.length || !rows.length} onClick={async () => { await save(); setAsk(false) }}>⬇ Save / share</button></div>
    </div></div>}
    <details className="card"><summary><b>Format options</b></summary>
      <label htmlFor="pr">Preset</label>
      <select id="pr" value={preset.name} onChange={e => setPreset([...job.presets, ...PRESETS].find(p => p.name === e.target.value) ?? DEFAULT_PRESET)}>
        {[...job.presets, ...PRESETS].map(p => <option key={p.name}>{p.name}</option>)}{preset.name === 'Custom' && <option>Custom</option>}
      </select>
      <div className="mut">The default is a proposed preset, not a Captivate requirement. Match it to your controller's import settings.</div>
      <label>Columns (in order)</label>
      {preset.cols.map((c, i) => <div key={c} className="row"><span className="grow">{i + 1}. {NAMES[c]}</span><button className="sm" onClick={() => move(i, -1)} aria-label="Move up">↑</button><button className="sm" onClick={() => move(i, 1)} aria-label="Move down">↓</button>{c !== 'pid' && <button className="sm" onClick={() => setCols(preset.cols.filter(x => x !== c))} aria-label={`Remove ${NAMES[c]}`}>✕</button>}</div>)}
      <div className="row">{(Object.keys(NAMES) as Col[]).filter(c => !preset.cols.includes(c)).map(c => <button key={c} className="sm" onClick={() => setCols([...preset.cols, c])}>+ {NAMES[c]}</button>)}</div>
      <div className="row">
        <div className="grow"><label htmlFor="dl">Delimiter</label><select id="dl" value={preset.delim} onChange={e => setPreset({ ...preset, delim: e.target.value as any, name: 'Custom' })}><option value=",">Comma</option><option value={'\t'}>Tab</option><option value=";">Semicolon</option></select></div>
        <div className="grow"><label htmlFor="dp">Decimals</label><input id="dp" type="number" inputMode="numeric" min={0} max={6} value={preset.dp} onChange={e => setPreset({ ...preset, dp: Math.max(0, Math.min(6, +e.target.value)), name: 'Custom' })} /></div>
        <div className="grow"><label htmlFor="ex">File type</label><select id="ex" value={preset.ext} onChange={e => setPreset({ ...preset, ext: e.target.value as any, name: 'Custom' })}><option value="csv">.csv</option><option value="txt">.txt</option></select></div>
      </div>
      <label className="inl"><input type="checkbox" checked={preset.header} onChange={e => setPreset({ ...preset, header: e.target.checked, name: 'Custom' })} />Header line</label>
      <label className="inl"><input type="checkbox" checked={preset.idMode === 'renumber'} onChange={e => setPreset({ ...preset, idMode: e.target.checked ? 'renumber' : 'original', name: 'Custom' })} />Renumber points</label>
      {preset.idMode === 'renumber' && <div className="row"><input style={{ width: 120 }} placeholder="Prefix" value={preset.prefix ?? ''} onChange={e => setPreset({ ...preset, prefix: e.target.value })} /><input style={{ width: 120 }} inputMode="numeric" placeholder="Start" value={preset.start ?? 1} onChange={e => setPreset({ ...preset, start: +e.target.value || 1 })} /><span className="mut">Source IDs stay linked in the metadata file.</span></div>}
      <div className="row" style={{ marginTop: 6 }}><button className="sm" onClick={() => { const n = prompt('Preset name'); if (n) { const p = { ...preset, name: n }; update(j => ({ ...j, presets: [p, ...j.presets.filter(x => x.name !== n)] })); setPreset(p) } }}>Save preset…</button></div>
      <div className="mut">More decimals do not mean more accuracy. Values are rounded only in the file.</div>
    </details>

    {t && <details className="card"><summary><b>Check all points, metadata, job summary</b></summary>
      <div className="kv"><span>Source → target</span><span>{[...new Set(setout.map(p => CRS[p.coords[0]?.crs]?.short ?? 'unconfirmed'))].join(', ') || '—'} → <b>{t.label}</b></span>
        <span>Zone / units</span><span>{t.zone ? `MGA zone ${t.zone}` : 'Project grid (no zone)'} · metres</span>
        <span>Heights</span><span>{[...new Set(rows.map(r => r.p.h == null ? 'none' : r.p.hType + (r.p.hDatum ? ' ' + r.p.hDatum : '')))].join(', ') || '—'}</span>
        <span>Rows</span><span>{rows.length} included · {all.length - inc.length} excluded · {indicative.length} indicative (separate file)</span>
        <span>Field positions</span><span>{preset.cols.map((c, i) => `${i + 1}: ${NAMES[c]}`).join(' · ')}</span></div>
      {chk.blocking.map(b => <div key={b} className="note bad">✗ {b}</div>)}
      {chk.warnings.map(b => <div key={b} className="note warn">⚠ {b}</div>)}
      {!chk.blocking.length && rows.length > 0 && <div className="note ok">✓ No blocking problems.</div>}
      {preset.cols.includes('h') && rows.some(r => r.p.h == null) && <button onClick={() => setPreset(PRESETS[3])}>Switch to 2D preset (ID, E, N)</button>}
      <div className="tablewrap" style={{ marginTop: 8 }}><table><thead><tr><th className="sticky1">Export ID</th><th>Easting</th><th>Northing</th><th>Height</th><th>How</th></tr></thead><tbody>
        {rows.map(r => <tr key={r.p.uid}><td className="sticky1 mono">{r.id}</td><td className="num mono">{r.e?.toFixed(preset.dp) ?? '—'}</td><td className="num mono">{r.n?.toFixed(preset.dp) ?? '—'}</td><td className="num mono">{r.p.h == null ? '—' : r.p.h.toFixed(preset.dp)}</td><td className="small">{r.error ? <span className="tag bad">{r.error}</span> : <span className={'tag ' + (r.cat === 'computed' ? 'warn' : 'ok')}>{r.cat === 'computed' ? 'app-computed' : 'as supplied/published'}</span>}<span className="mut"> {r.how}</span></td></tr>)}
      </tbody></table></div>
      <label>Plain-text preview ({file})</label><pre className="preview">{csv.replace(/\t/g, '→') || '(empty)'}</pre>
      <div className="row">
        <button className="pri grow" disabled={!!chk.blocking.length || !rows.length} onClick={() => setAsk(true)}>⬇ Save / share CSV</button>
        <button disabled={!rows.length} onClick={() => download(`${base}_metadata.txt`, metadata(job, rows, preset, target!, file, perth(), all.length - inc.length, limits))}>Metadata file</button>
        <button onClick={() => download(`${base}_summary.html`, jobSummaryHtml(job, rows, t.label), 'text/html')}>Job summary</button>
      </div>
      {refRows.length > 0 && <div className="note bad" style={{ marginTop: 10 }}><b>Indicative map geometry ({refRows.length} points)</b> is not in the set-out file. A separate reference file is available for planning only.
        <br /><button className="sm" onClick={() => download(`${fileBase(job, target!, stamp, 'REFERENCE-INDICATIVE-NOT-FOR-SETOUT')}.txt`, `# INDICATIVE cadastral map geometry (Landgate LGATE-001) – NOT survey-accurate, NOT for boundary set-out.\r\n# ${t.label}. Exported ${perth()}.\r\n` + buildCsv(refRows, { ...preset, header: true }))}>Download reference file</button></div>}
    </details>}

    <details className="card"><summary><b>Captivate import settings</b></summary>
      <div className="kv"><span>Import type</span><span>ASCII data (Jobs &amp; Data → Import data)</span><span>Delimiter</span><span>{preset.delim === ',' ? 'Comma' : preset.delim === ';' ? 'Semicolon' : 'Tab'}</span>
        <span>Header lines to skip</span><span>{preset.header ? 1 : 0}</span>
        {preset.cols.map((c, i) => <Fragment key={c}><span>{NAMES[c]} column</span><span>{i + 1}</span></Fragment>)}
        <span>Units</span><span>Metres</span><span>Coordinate system</span><span>Captivate job must already use {t?.label ?? 'the export system'}{t?.zone ? ` (zone ${t.zone})` : ''}</span></div>
      <div className="note warn small">The file holds plain grid numbers. Its name does not set the job's coordinate system, datum or localisation – check the Captivate job's coordinate system before importing. {preset.cols.includes('h') ? 'Heights import as supplied (see metadata for height type).' : 'This is a 2D file: points import without heights (no zero heights are written).'} Check imported values against the preview.</div>
      <div className="mut small">Menu names vary between Captivate versions; follow your controller's “Import ASCII data” screens.</div>
    </details>
  </div>
}
