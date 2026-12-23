#!/usr/bin/env python3
"""Named summits for the skyline labels, built monthly on GitHub (the phone doesn't depend on busy map servers).

Source: USGS Geographic Names Information System (GNIS) "Domestic Names" files, public domain. Feature class
"Summit" only, for the states around the Southern Appalachians. Written to data/summits.json as
[[name, lat, lon, elevation_m or null], ...]. A failed download keeps the old file.
"""
import csv, io, json, os, sys, urllib.request, zipfile

STATES = ["TN", "NC", "VA", "KY", "GA", "SC", "WV"]
UA = {"User-Agent": "sky-tonight (github.com/JoeBob-Cool/sky-tonight)"}
BASE = "https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/DomesticNames/"


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
        return r.read()


out, seen = [], set()
for st in STATES:
    try:
        z = zipfile.ZipFile(io.BytesIO(get(BASE + f"DomesticNames_{st}_Text.zip")))
        name = next(n for n in z.namelist() if n.lower().endswith(".txt"))
        text = z.read(name).decode("utf-8-sig", "replace")
        rows = csv.DictReader(io.StringIO(text), delimiter="|")
        n = 0
        for r in rows:
            r = {k.strip().lower(): (v or "").strip() for k, v in r.items() if k}
            if r.get("feature_class", "").lower() != "summit":
                continue
            try:
                lat, lon = float(r.get("prim_lat_dec") or 0), float(r.get("prim_long_dec") or 0)
            except ValueError:
                continue
            if not lat or not lon:
                continue
            ele = r.get("elev_in_m") or ""
            try:
                ele = round(float(ele)) if ele else None
            except ValueError:
                ele = None
            key = (r["feature_name"], round(lat, 3), round(lon, 3))
            if key in seen:
                continue
            seen.add(key)
            out.append([r["feature_name"], round(lat, 5), round(lon, 5), ele])
            n += 1
        print(st, "summits:", n, "columns:", list(r.keys())[:20] if n == 0 else "")
    except Exception as e:
        print(st, "failed:", e, file=sys.stderr)

if len(out) > 1000:
    os.makedirs("data", exist_ok=True)
    json.dump(out, open("data/summits.json", "w"), separators=(",", ":"))
    print("wrote", len(out))
else:
    print("too few summits; keeping the old file", file=sys.stderr)
    sys.exit(1)
