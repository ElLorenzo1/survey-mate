"""Extract ICSM WEST_DC5 subgrid of EPSG:8447 (GDA94 -> GDA2020 conformal + distortion, NTv2 version NAT_DC6 2017-11-20)
from OSGeo/PROJ-data au_icsm_GDA94_GDA2020_conformal_and_distortion.tif (CC BY 4.0, ICSM).
Shift values are copied unchanged. Output: gzip of byte-shuffled planar float32 [lat_shift, lon_shift] in arc-seconds,
rows north->south, columns west->east, lon shift positive east. Usage: python3 make_grid.py <tif> <outdir>"""
import sys, json, gzip, hashlib, rasterio, numpy as np
src, outdir = sys.argv[1], sys.argv[2]
with rasterio.open(f'GTIFF_DIR:1:{src}') as d:
    assert d.tags()['grid_name'] == 'WEST_DC5'
    lat, lon = d.read(1), d.read(2)
    w, h, res = d.width, d.height, d.res[0]
    west, north = d.bounds.left + res/2, d.bounds.top - res/2
raw = np.stack([lat, lon]).astype('<f4').tobytes()
shuf = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 4).T.copy().tobytes()
open(f'{outdir}/wa_8447.bin.gz', 'wb').write(gzip.compress(shuf, 9))
meta = dict(epsg=8447, name='GDA94 to GDA2020 (2) conformal + distortion', grid='WEST_DC5', version='NAT_DC6 (2017-11-20)',
            source='ICSM via OSGeo/PROJ-data au_icsm_GDA94_GDA2020_conformal_and_distortion.tif', licence='CC BY 4.0',
            west=round(west, 6), north=round(north, 6), res=res, cols=w, rows=h, sha256=hashlib.sha256(raw).hexdigest())
json.dump(meta, open(f'{outdir}/wa_8447.json', 'w'), indent=1); print(meta)
