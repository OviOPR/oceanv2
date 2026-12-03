"""Fetch monthly SST and surface chlorophyll from Copernicus Marine for a bbox,
average onto a coarse grid, and print one JSON object per cell to stdout.

Credentials come from COPERNICUSMARINE_SERVICE_USERNAME / _PASSWORD (set by the
Node ingest script from .env.local). Called by src/ingest/sources/copernicus.ts.

Usage: copernicus_fetch.py --bbox minLon,minLat,maxLon,maxLat [--month YYYY-MM] [--cell 0.25]
"""

import argparse
import calendar
import json
import math
import sys

import copernicusmarine
import numpy as np

SST = {
    "dataset_id": "METOFFICE-GLO-SST-L4-REP-OBS-SST",
    "doi": "https://doi.org/10.48670/moi-00168",
    "var": "analysed_sst",
    "variable": "sst",
    "unit": "degC",
    "native_deg": 0.05,
}
CHL = {
    "dataset_id": "cmems_obs-oc_glo_bgc-plankton_my_l4-multi-4km_P1M",
    "doi": "https://doi.org/10.48670/moi-00281",
    "var": "CHL",
    "variable": "chlorophyll",
    "unit": "mg/m3",
    "native_deg": 1 / 24,
}


def month_bounds(month: str):
    year, mon = (int(x) for x in month.split("-"))
    last = calendar.monthrange(year, mon)[1]
    return f"{year:04d}-{mon:02d}-01", f"{year:04d}-{mon:02d}-{last:02d}"


def open_ds(spec, bbox, start=None, end=None):
    kwargs = dict(
        dataset_id=spec["dataset_id"],
        variables=[spec["var"]],
        minimum_longitude=bbox[0],
        minimum_latitude=bbox[1],
        maximum_longitude=bbox[2],
        maximum_latitude=bbox[3],
    )
    if start:
        kwargs.update(start_datetime=f"{start}T00:00:00", end_datetime=f"{end}T23:59:59")
    return copernicusmarine.open_dataset(**kwargs)


def latest_full_month(spec, bbox):
    times = open_ds(spec, bbox)["time"].values
    last = np.datetime64(times.max(), "D").astype(object)  # datetime.date
    if spec is SST and last.day < calendar.monthrange(last.year, last.month)[1]:
        # Daily product: step back to the last complete month.
        year, mon = (last.year, last.month - 1) if last.month > 1 else (last.year - 1, 12)
        return f"{year:04d}-{mon:02d}"
    return f"{last.year:04d}-{last.month:02d}"


def emit(spec, bbox, month, cell):
    start, end = month_bounds(month)
    da = open_ds(spec, bbox, start, end)[spec["var"]]
    if "depth" in da.dims:
        da = da.isel(depth=0)
    da = da.mean("time", skipna=True)
    factor = max(1, round(cell / spec["native_deg"]))
    # Float data: the mean skips NaN by default (xarray 2026.9 dropped skipna here).
    da = da.coarsen(latitude=factor, longitude=factor, boundary="trim").mean()
    if spec is SST:
        da = da - 273.15  # kelvin -> Celsius
    da = da.load()
    count = 0
    for i, lat in enumerate(da["latitude"].values):
        for j, lon in enumerate(da["longitude"].values):
            value = float(da.values[i, j])
            if math.isnan(value):
                continue  # land / no data
            print(json.dumps({
                "variable": spec["variable"],
                "unit": spec["unit"],
                "value": round(value, 4),
                "lat": round(float(lat), 4),
                "lon": round(float(lon), 4),
                "period_start": start,
                "period_end": end,
                "cell_size_deg": cell,
                "dataset_id": spec["dataset_id"],
                "doi": spec["doi"],
            }))
            count += 1
    print(f"{spec['variable']} {month}: {count} cells", file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bbox", required=True)
    ap.add_argument("--month")
    ap.add_argument("--cell", type=float, default=0.25)
    args = ap.parse_args()
    bbox = [float(x) for x in args.bbox.split(",")]
    month = args.month or min(latest_full_month(SST, bbox), latest_full_month(CHL, bbox))
    for spec in (SST, CHL):
        emit(spec, bbox, month, args.cell)


if __name__ == "__main__":
    main()
