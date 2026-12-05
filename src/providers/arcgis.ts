// Minimal ArcGIS REST query client: timeout, pagination, schema/error checks. Each provider adapter is separate.
export class SourceError extends Error { constructor(public provider: string, msg: string) { super(`${provider}: ${msg}`) } }

export async function getJson(provider: string, url: string, timeoutMs = 20000): Promise<any> {
  if (!navigator.onLine) throw new SourceError(provider, 'You appear to be offline. Nothing was retrieved.')
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const r = await fetch(url, { signal: ctl.signal })
    if (!r.ok) throw new SourceError(provider, `service returned HTTP ${r.status}.`)
    const j = await r.json()
    if (j.error) throw new SourceError(provider, `service error ${j.error.code ?? ''} ${j.error.message ?? ''}`.trim())
    return j
  } catch (e: any) {
    if (e instanceof SourceError) throw e
    throw new SourceError(provider, e?.name === 'AbortError' ? 'request timed out.' : 'could not reach the service (network or service outage).')
  } finally { clearTimeout(t) }
}

export interface QueryOpts { where?: string; bbox?: [number, number, number, number]; inSR?: number; outSR?: number; fields?: string; max?: number; geometry?: boolean }
/** Queries all pages up to opts.max. Returns features and whether the cap cut the result short. */
export async function query(provider: string, layerUrl: string, required: string[], o: QueryOpts) {
  const out: any[] = []; let offset = 0; const max = o.max ?? 1000
  for (;;) {
    const p = new URLSearchParams({ where: o.where ?? '1=1', outFields: o.fields ?? '*', returnGeometry: String(o.geometry ?? true), f: 'json', resultOffset: String(offset), resultRecordCount: '500' })
    if (o.outSR) p.set('outSR', String(o.outSR))
    if (o.bbox) { p.set('geometry', o.bbox.join(',')); p.set('geometryType', 'esriGeometryEnvelope'); p.set('inSR', String(o.inSR ?? 4326)); p.set('spatialRel', 'esriSpatialRelIntersects') }
    const j = await getJson(provider, `${layerUrl}/query?${p}`)
    if (!Array.isArray(j.features)) throw new SourceError(provider, 'unexpected response (no features list) – the service may have changed.')
    if (j.features.length && required.some(f => !(f in j.features[0].attributes))) throw new SourceError(provider, `service fields changed (expected ${required.join(', ')}). Results not shown to avoid misreading them.`)
    out.push(...j.features)
    if (!j.exceededTransferLimit || j.features.length === 0) return { features: out, truncated: false }
    offset += j.features.length
    if (out.length >= max) return { features: out, truncated: true }
  }
}
export const esc = (s: string) => s.replace(/'/g, "''")
