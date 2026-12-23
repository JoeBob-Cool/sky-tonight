#!/usr/bin/env python3
"""Daily orbit data for the Deep Sky tab.

ISS: two-line elements from CelesTrak (U.S. Space Force tracking data), written to data/iss.json.
Comets: the Minor Planet Center's CometEls.txt (one-line orbits, "Ephemerides and Orbital Elements" format),
written to data/comets.txt. A download that fails or looks wrong leaves the old file in place.
"""
import json, os, sys, time, urllib.request

UA = {"User-Agent": "sky-tonight (github.com/JoeBob-Cool/sky-tonight)"}
os.makedirs("data", exist_ok=True)


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read().decode("utf-8", "replace")


ok = True
try:
    t = [l.rstrip() for l in get("https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE").splitlines() if l.strip()]
    l1 = next(l for l in t if l.startswith("1 25544"))
    l2 = next(l for l in t if l.startswith("2 25544"))
    assert len(l1) >= 68 and len(l2) >= 68
    json.dump({"name": "ISS (ZARYA)", "l1": l1, "l2": l2, "fetched": time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime()),
               "source": "CelesTrak"}, open("data/iss.json", "w"))
    print("ISS ok", l1[18:32])
except Exception as e:
    ok = False
    print("ISS failed:", e, file=sys.stderr)
try:
    c = get("https://www.minorplanetcenter.net/iau/MPCORB/CometEls.txt")
    lines = [l for l in c.splitlines() if len(l) > 100 and l[30:39].strip()]
    assert len(lines) > 300
    open("data/comets.txt", "w").write("\n".join(lines) + "\n")
    print("comets ok", len(lines))
except Exception as e:
    ok = False
    print("comets failed:", e, file=sys.stderr)
sys.exit(0 if ok else 1)
