import { useApp } from './ctx'
import { Job, perth, SOURCE_LABEL } from '../model'
import { Resolved } from '../csv'
import { Docs } from './Job'
import { CRS } from '../geo/crs'

const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
/** App-generated summary (clearly labelled), linking to original records. */
export function jobSummaryHtml(job: Job, rows: Resolved[], target: string) {
  const b = job.boundary.statuses
  return `<!doctype html><meta charset="utf-8"><title>${esc(job.name)} – SURVEY MATE summary</title><style>body{font:14px system-ui;margin:20px}td,th{border:1px solid #ccc;padding:4px 6px}table{border-collapse:collapse}.w{background:#fff3cd;padding:6px}</style>
<h1>${esc(job.name)}</h1><p class="w"><b>APP-GENERATED SUMMARY</b> – not an official provider report. Original records are linked below.</p>
<p>Site: ${esc(job.site)}<br>Generated: ${perth()}<br>Export system: ${esc(target)}</p>
<h2>Points</h2><table><tr><th>Export ID</th><th>Source ID</th><th>E</th><th>N</th><th>Height</th><th>Height type</th><th>How</th><th>Review</th></tr>
${rows.map(r => `<tr><td>${esc(r.id)}</td><td>${esc(r.p.pid)}</td><td>${r.e?.toFixed(3) ?? ''}</td><td>${r.n?.toFixed(3) ?? ''}</td><td>${r.p.h?.toFixed(3) ?? 'none'}</td><td>${esc(r.p.hType)} ${esc(r.p.hDatum ?? '')}</td><td>${esc(r.how)}</td><td>${esc(r.p.review)}</td></tr>`).join('')}</table>
<h2>Control marks</h2><table><tr><th>Mark</th><th>Provider</th><th>Status</th><th>Report</th><th>Diagram</th><th>Retrieved</th></tr>
${job.marks.map((m: any) => `<tr><td>${esc(m.name)} (${esc(m.id)})</td><td>${esc(m.provider)}</td><td>${esc(m.status)} ${esc(m.statusDate ?? '')}</td><td>${m.reportUrl ? `<a href="${esc(m.reportUrl)}">${esc(m.reportKind)}</a>` : '—'}</td><td>${m.diagramUrl ? `<a href="${esc(m.diagramUrl)}">${esc(m.diagramKind)}</a>` : '—'}</td><td>${perth(m.retrieved)}</td></tr><tr><td colspan=6>${esc(m.cautions.join(' '))}</td></tr>`).join('')}</table>
<h2>Boundary preparation status</h2><p>Source category: ${esc(b.source)}<br>Transcription review: ${esc(b.transcription)}<br>Coordinate system confirmation: ${esc(b.crsConfirmed)}<br>Transformation checks: ${esc(b.transformCheck)}<br>Boundary verification / field checks: ${esc(b.fieldCheck)}</p>
<p>Field control: ${esc(job.boundary.fieldControl)}<br>Independent check: ${esc(job.boundary.independentCheck)}<br>Notes: ${esc(job.boundary.notes)}</p>
<h2>Documents</h2><ul>${job.docs.map(d => `<li>${esc(d.name)} – ${esc(d.docRef ?? '')} rev ${esc(d.revision ?? '-')} (${esc(d.role)})</li>`).join('')}</ul>
<h2>Job notes</h2><p>${esc(job.notes)}</p>
<p><i>This summary supports, and does not replace, the cadastral survey process and professional judgement.</i></p>`
}

export default function Reports() {
  const { job, go } = useApp()
  if (!job) return <div className="pad"><p>No job open.</p><button onClick={() => go('job')}>Jobs</button></div>
  return <div className="pad"><h2>Reports &amp; sources</h2>
    {job.marks.length === 0 && <p className="mut">No marks in this job yet.</p>}
    {job.marks.map((m: any) => <div key={m.key} className="card"><b>{m.name}</b> <span className="mut">{m.type} · {m.provider} · ID {m.id}</span>
      <div className="row" style={{ marginTop: 6 }}>{m.reportUrl && <a href={m.reportUrl} target="_blank" rel="noopener"><button className="sm">{m.reportKind} ↗</button></a>}{m.diagramUrl && <a href={m.diagramUrl} target="_blank" rel="noopener"><button className="sm">{m.diagramKind} ↗</button></a>}<a href={m.sourceUrl} target="_blank" rel="noopener"><button className="sm">Source record ↗</button></a></div>
      <div className="mut">Retrieved {perth(m.retrieved)} · {m.licence}</div>{m.cautions.map((c: string) => <div key={c} className="small">⚠ {c}</div>)}</div>)}
    <div className="card small">Coordinate source categories used in this app: {Object.values(SOURCE_LABEL).join(' · ')}. Export systems: {Object.values(CRS).filter(c => c.projected).map(c => c.short).join(', ')}.</div>
    <Docs />
  </div>
}
