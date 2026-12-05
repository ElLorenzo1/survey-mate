import { query, esc, getJson } from './arcgis'
import { Mark } from './types'
import { HeightType } from '../model'

export const MAINROADS = {
  layer: 'https://services2.arcgis.com/cHGEnmsJ165IBJRM/arcgis/rest/services/Geodetic_Control_View/FeatureServer/0',
  licence: 'Main Roads Western Australia – Creative Commons Attribution 4.0 (data.wa.gov.au “Geodetic Control View”).',
  portal: 'https://www.mainroads.wa.gov.au/technical-commercial/technical-library/surveying-and-geospatial-services/survey-portal/',
}
const d = (ms?: number | null) => ms ? new Date(ms).toISOString().slice(0, 10) : undefined
const zoneOf = (s?: string) => { const m = /(\d{2})/.exec(s || ''); return m ? +m[1] : undefined }

function markFrom(a: any, retrieved: string): Mark {
  const z = zoneOf(a.MGAZone), coords: Mark['coords'] = []
  const add = (crs: string, e?: number | null, n?: number | null, note?: string) => { if (e != null && n != null && e !== 0 && n !== 0) coords.push({ crs, e, n, status: 'published', note }) }
  if (z) { add(`MGA2020_${z}`, a.Easting_MGA2020, a.Northing_MGA2020); add(`MGA94_${z}`, a.Easting_MGA94, a.Northing_MGA94) }
  const pz = (a.ProjectZone || '').trim()
  const pzId = (dat: '94' | '2020') => /^PCG/i.test(pz) ? `PCG${dat}` : `${pz || 'Project zone'} (${dat === '94' ? 'GDA94' : 'GDA2020'}) – not supported for export`
  add(pzId('2020'), a.Easting_PrZone2020, a.Northing_PrZone2020, `Main Roads project zone: ${pz || 'not stated'}`)
  add(pzId('94'), a.Easting_PrZone94, a.Northing_PrZone94, `Main Roads project zone: ${pz || 'not stated'}`)
  const has2020 = a.LatDD_2020 != null && a.LongDD_2020 != null
  const ht: HeightType = /AHD/i.test(a.ElevationDatum || '') ? 'AHD' : 'UNKNOWN'
  const notes = [a.Comments, a.Surveyor && `Surveyor: ${a.Surveyor}`, a.HorizDeriv && `Horizontal: ${a.HorizDeriv}`, a.VertiDeriv && `Vertical: ${a.VertiDeriv}`].filter(Boolean)
  return {
    key: 'MR:' + a.OBJECTID, provider: 'Main Roads WA', id: a.MarkName, name: a.MarkName, type: a.ControlType || 'Control',
    status: 'Not supplied by Main Roads service', statusDate: d(a.MarkStatusDate), statusUsable: null,
    lon: has2020 ? a.LongDD_2020 : a.LongDD_94, lat: has2020 ? a.LatDD_2020 : a.LatDD_94, llDatum: has2020 ? 'GDA2020' : 'GDA94', coords,
    height: a.Elevation != null ? { value: a.Elevation, type: ht, datum: a.ElevationDatum || 'not stated', accuracy: a.VertUnc, date: d(a.MarkElevationDate) } : null,
    ellHeight: a.EllHeight == null ? null : a.EllHeight === 0 ? { value: 0, note: 'Value 0 looks like a placeholder – not used.' } : { value: a.EllHeight },
    coordDate: d(a.MarkCoordDate), method: a.HorizDeriv,
    notes, cautions: ['Main Roads RRM – separate from Landgate reference marks.', 'Physical status is not published in this service; check on site.'],
    sourceUrl: `${MAINROADS.layer}/query?where=OBJECTID=${a.OBJECTID}&outFields=*&f=html`, retrieved, licence: MAINROADS.licence,
    reportUrl: undefined, reportKind: 'PDF attachment (if any) – tap “Load reports”',
  }
}

export async function searchMainRoads(o: { bbox?: [number, number, number, number]; text?: string }) {
  const retrieved = new Date().toISOString()
  const where = o.text ? `UPPER(MarkName) LIKE '%${esc(o.text.trim().toUpperCase())}%'` : '1=1'
  const r = await query('Main Roads WA', MAINROADS.layer, ['MarkName', 'ControlType', 'LatDD_94', 'LatDD_2020'], { where, bbox: o.bbox, inSR: 4326, outSR: 4326, max: 1500 })
  return { marks: r.features.map(f => markFrom(f.attributes, retrieved)), truncated: r.truncated }
}

export async function mainRoadsAttachments(m: Mark) {
  const oid = m.key.slice(3)
  const j = await getJson('Main Roads WA', `${MAINROADS.layer}/${oid}/attachments?f=json`)
  return (j.attachmentInfos || []).map((a: any) => ({ name: a.name, type: a.contentType, url: `${MAINROADS.layer}/${oid}/attachments/${a.id}` }))
}
