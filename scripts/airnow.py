# Runs hourly in GitHub Actions. Pulls the latest AirNow monitor readings for the
# whole US in one request and writes data/airnow.json for the app to read.
# The API key stays in the repository's secrets, never in the app's code.
import json, os, sys, urllib.request, urllib.parse, datetime

key = os.environ.get("AIRNOW_KEY", "").strip()
if not key:
    sys.exit("AIRNOW_KEY secret is missing")
now = datetime.datetime.now(datetime.timezone.utc)
q = {
    "startDate": (now - datetime.timedelta(hours=3)).strftime("%Y-%m-%dT%H"),
    "endDate": now.strftime("%Y-%m-%dT%H"),
    "parameters": "PM25,PM10,OZONE",
    "BBOX": "-170,15,-60,72",
    "dataType": "B", "format": "application/json", "verbose": "1", "monitorType": "0",
    "includerawconcentrations": "0", "API_KEY": key,
}
url = "https://www.airnowapi.org/aq/data/?" + urllib.parse.urlencode(q)
with urllib.request.urlopen(url, timeout=120) as r:
    rows = json.load(r)

sites = {}
for x in rows:
    if x.get("AQI", -999) < 0:
        continue
    k = (round(x["Latitude"], 4), round(x["Longitude"], 4))
    s = sites.setdefault(k, {"name": x.get("SiteName") or "", "agency": x.get("AgencyName") or "", "lat": k[0], "lon": k[1], "p": {}})
    p = {"PM2.5": "pm25", "PM10": "pm10", "OZONE": "o3"}.get(x["Parameter"])
    if not p:
        continue
    old = s["p"].get(p)
    if old is None or x["UTC"] > old["t"]:
        s["p"][p] = {"t": x["UTC"], "aqi": x["AQI"], "v": x.get("Value"), "u": x.get("Unit")}

out = {"at": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "sites": [s for s in sites.values() if s["p"]]}
os.makedirs("data", exist_ok=True)
with open("data/airnow.json", "w") as f:
    json.dump(out, f, separators=(",", ":"))
print(len(out["sites"]), "sites")
