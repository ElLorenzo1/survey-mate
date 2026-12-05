import { query, esc } from './arcgis'
import { Mark, statusUsable } from './types'
import { HeightType } from '../model'
import { suggestZone } from '../geo/crs'

const BASE = 'https://public-services.slip.wa.gov.au/public/rest/services/SLIP_Public_Services/Property_and_Planning/MapServer'
export const LANDGATE = {
  marks: BASE + '/1', rms: BASE + '/62', cadastre: BASE + '/2', plans: BASE + '/135',
  licence: 'Landgate SLIP Personal Use Licence – personal, non-commercial use unless otherwise agreed in writing with Landgate (licensing@landgate.wa.gov.au). © Western Australian Land Information Authority (Landgate).',
  licenceUrl: 'https://www.landgate.wa.gov.au/siteassets/documents/location-data-and-services/licensing/slip-transaction-personal-use-licence-300523.pdf',
  gola: (n: string) => `https://gola.es.landgate.wa.gov.au/Gola/gola.exe/getpointinfo?PointNo=${n}`,
}
const d = (ms?: number | null) => ms ? new Date(ms).toISOString().slice(0, 10) : undefined
const hType = (v?: string): HeightType => /AHD/i.test(v || '') ? 'AHD' : v ? 'UNKNOWN' : 'UNKNOWN'

function markFrom(a: any, retrieved: string): Mark {
  const zone = a.zone ?? suggestZone(a.longitude_dd)
  const coords: Mark['coords'] = []
  if (a.projection === 'MGA2020' && a.easting != null && a.northing != null) coords.push({ crs: `MGA2020_${zone}`, e: a.easting, n: a.northing, status: 'published', note: 'Landgate: projection coordinates calculated from the published GDA2020 geographic coordinates.' })
  else if (a.easting != null) coords.push({ crs: `${a.projection} zone ${a.zone}`, e: a.easting, n: a.northing, status: 'published', note: 'Projection not supported by this app – shown for reference only.' })
  const id = String(a.point_number)
  return {
    key: 'LG:' + id, provider: 'Landgate', id, name: a.geodetic_point_name || a.stamped_name_on_point || id,
    type: a.point_type_desc || a.point_type, status: a.latest_status_description || '', statusDate: d(a.latest_status_date), statusUsable: statusUsable(a.latest_status_description),
    lon: a.longitude_dd, lat: a.latitude_dd, llDatum: a.horiz_datum === 'GDA94' ? 'GDA94' : 'GDA2020', coords,
    height: a.reduced_level != null ? { value: a.reduced_level, type: hType(a.vert_datum), datum: a.vert_datum || 'not stated', accuracy: a.vert_accuracy, method: a.vertical_method } : null,
    uncertainty: a.horizontal_circular_error != null ? `${a.horizontal_circular_error} m (positional uncertainty, 95%)` : undefined,
    accuracy: a.horiz_accuracy, method: a.horiz_method,
    reportUrl: a.url || LANDGATE.gola(id), reportKind: 'GOLA mark details (HTML page)',
    diagramUrl: a.station_summary_link, diagramKind: 'GOLA graphic summary list (opens scanned TIF images)',
    notes: [`Stamp: ${a.stamped_name_on_point ?? '–'}`, `Cadastral connection: ${a.cadastral_connection_desc ?? '–'}`],
    cautions: ['MGA94 / PCG94 values on GOLA come from the separate GDA94 adjustment. Use “Paste GOLA report” to bring them in as published values.'],
    sourceUrl: `${LANDGATE.marks}/query?where=point_number=${id}&outFields=*&f=html`, retrieved, licence: LANDGATE.licence,
  }
}

export async function searchLandgate(o: { bbox?: [number, number, number, number]; text?: string; withRMs: boolean }) {
  const retrieved = new Date().toISOString()
  let where = '1=1'
  if (o.text) {
    const t = esc(o.text.trim().toUpperCase())
    where = /^\d+$/.test(t) ? `point_number=${t}` : `UPPER(geodetic_point_name) LIKE '%${t}%' OR UPPER(stamped_name_on_point) LIKE '%${t}%'`
  }
  const r = await query('Landgate', LANDGATE.marks, ['point_number', 'latitude_dd', 'longitude_dd', 'latest_status_description'], { where, bbox: o.bbox, inSR: 7844, outSR: 7844, max: 1500 })
  const marks = r.features.map(f => markFrom(f.attributes, retrieved))
  let truncated = r.truncated
  if (o.withRMs && marks.length) {
    const ids = marks.filter(m => m.type === 'SSM' || m.type === 'Benchmark').map(m => m.id).slice(0, 300)
    if (ids.length) {
      const rr = await query('Landgate', LANDGATE.rms, ['ssm_point_number', 'rm_point_number', 'latitude', 'longitude'], { where: `ssm_point_number IN (${ids.join(',')})`, outSR: 7844, max: 3000 })
      truncated ||= rr.truncated
      for (const f of rr.features) {
        const a = f.attributes, parent = marks.find(m => m.id === String(a.ssm_point_number))
        marks.push({
          key: 'LGRM:' + a.rm_point_number, provider: 'Landgate', id: String(a.rm_point_number), name: `${a.parent_geodetic_point_name} ${a.reference_mark_name}`,
          type: 'RM (Landgate reference mark)', status: a.latest_status || '', statusDate: d(a.latest_status_date), statusUsable: statusUsable(a.latest_status),
          lon: a.longitude, lat: a.latitude, llDatum: a.datum === 'GDA94' ? 'GDA94' : 'GDA2020', coords: [],
          height: a.reduced_level != null ? { value: a.reduced_level, type: hType(a.vert_datum), datum: a.vert_datum || 'not stated', accuracy: a.parent_mark_vert_accuracy } : null,
          parent: { id: String(a.ssm_point_number), name: parent?.name ?? a.parent_geodetic_point_name },
          rm: { az: a.parent_rm_azimuth, azType: a.parent_rm_azimuth_type, dist: a.parent_rm_distance, distType: a.parent_rm_distance_type, dh: a.parent_rm_height_difference },
          reportUrl: LANDGATE.gola(String(a.ssm_point_number)), reportKind: 'Parent mark GOLA page (HTML)',
          notes: [`Parent: ${a.parent_geodetic_point_name} (${a.ssm_point_number})`],
          cautions: ['Landgate: RM azimuths and coordinates are unverified – verify before use. RM coordinates are calculated from reference observations.'],
          sourceUrl: `${LANDGATE.rms}/query?where=rm_point_number=${a.rm_point_number}&outFields=*&f=html`, retrieved, licence: LANDGATE.licence,
        })
      }
    }
  }
  return { marks, truncated }
}
