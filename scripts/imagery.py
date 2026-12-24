#!/usr/bin/env python3
"""Pictures for the 3D views, built on GitHub (the phone just loads small files from the site).

  static : NASA Blue Marble Next Generation (one picture per month, 2004, topography and bathymetry; public domain)
           -> data/earth/day-01.jpg .. day-12.jpg (2048x1024)
           NASA Black Marble 2016 night lights (public domain) -> data/earth/lights.jpg (2048x1024, grey)
           Messier pictures from the Digitized Sky Survey 2 (colour) via CDS hips2fits -> data/dss/M1.jpg ...
           (sky background removed to black, edges faded) + data/dss/index.json {m: field of view in degrees}
  clouds : yesterday's clouds from NASA GIBS (VIIRS true colour, public domain) -> data/earth/clouds.jpg (grey,
           white = cloud) and data/earth/clouds.json {date}
Every step writes a line to data/earth/report.txt; a failed download keeps the old file.
"""
import io, json, os, re, sys, time, urllib.request, datetime
from PIL import Image, ImageFilter
import numpy as np

UA = {"User-Agent": "sky-tonight (github.com/JoeBob-Cool/sky-tonight)"}
os.makedirs("data/earth", exist_ok=True)
os.makedirs("data/dss", exist_ok=True)
REPORT = []


def log(*a):
    s = " ".join(str(x) for x in a)
    print(s)
    REPORT.append(s)


def get(url, timeout=90):
    # Whole-download deadline (a slow trickle can otherwise hang for hours).
    t0 = time.time()
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        out = bytearray()
        while True:
            b = r.read(1 << 16)
            if not b:
                return bytes(out)
            out += b
            if time.time() - t0 > timeout:
                raise TimeoutError("download too slow: %s" % url)


def img(url):
    b = get(url)
    im = Image.open(io.BytesIO(b))
    im.load()
    return im


# Blue Marble Next Generation with topography and bathymetry, monthly (Visible Earth image records).
BMNG = {1: 73580, 2: 73605, 3: 73630, 4: 73655, 5: 73701, 6: 73726, 7: 73751, 8: 73776, 9: 73801, 10: 73826, 11: 73884, 12: 73909}


def bmng(m):
    rec = BMNG[m]
    name = f"world.topo.bathy.2004{m:02d}.3x5400x2700.jpg"
    urls = [f"https://eoimages.gsfc.nasa.gov/images/imagerecords/{rec // 1000 * 1000}/{rec}/{name}"]
    try:
        page = get(f"https://visibleearth.nasa.gov/images/{rec}", 60).decode("utf-8", "replace")
        urls += re.findall(r"https://[^\"']+5400x2700\.jpg", page)
    except Exception as e:
        log("  page", rec, "failed:", e)
    for u in urls:
        try:
            im = img(u).convert("RGB")
            if im.width >= 2048:
                return im
        except Exception as e:
            log("  try", u, "failed:", e)
    raise RuntimeError("no Blue Marble image for month %d" % m)


def static():
    t0 = time.time()
    for m in range(1, 13):
        if time.time() - t0 > 900:
            log("Blue Marble: out of time, stopping at month", m)
            break
        out = f"data/earth/day-{m:02d}.jpg"
        try:
            bmng(m).resize((2048, 1024), Image.LANCZOS).save(out, quality=82, optimize=True)
            log("Blue Marble month", m, "ok", os.path.getsize(out))
        except Exception as e:
            log("Blue Marble month", m, "FAILED:", e)
    lights = None
    for u in [
        "https://eoimages.gsfc.nasa.gov/images/imagerecords/144000/144898/BlackMarble_2016_01deg_gray.jpg",
        "https://eoimages.gsfc.nasa.gov/images/imagerecords/144000/144898/BlackMarble_2016_01deg.jpg",
        "https://eoimages.gsfc.nasa.gov/images/imagerecords/144000/144898/BlackMarble_2016_3km_gray.jpg",
        "https://eoimages.gsfc.nasa.gov/images/imagerecords/144000/144898/BlackMarble_2016_3km.jpg",
    ]:
        try:
            Image.MAX_IMAGE_PIXELS = None
            lights = img(u).convert("L")
            log("Black Marble from", u, lights.size)
            break
        except Exception as e:
            log("  Black Marble", u, "failed:", e)
    if lights:
        lights.resize((2048, 1024), Image.LANCZOS).save("data/earth/lights.jpg", quality=85, optimize=True)
        log("Black Marble ok", os.path.getsize("data/earth/lights.jpg"))


def dss():
    cat = json.load(open("data/messier.json"))["objects"]
    index = {}
    for o in cat:
        m = o["m"]
        size = max(o.get("maj") or 5, 2)  # arcmin
        fov = min(6.0, max(0.12, size * 1.7 / 60))
        w = 256
        u = (
            "https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS%2FP%2FDSS2%2Fcolor"
            f"&width={w}&height={w}&fov={fov:.4f}&projection=TAN&coordsys=icrs&ra={o['ra']}&dec={o['dec']}&format=jpg"
        )
        try:
            im = img(u).convert("RGB")
            a = np.asarray(im).astype(np.float32)
            # Remove the sky background (per channel, a low percentile) so the picture blends onto any sky colour.
            bg = np.percentile(a.reshape(-1, 3), 35, axis=0)
            a = np.clip((a - bg) * 1.25, 0, 255)
            # Fade the square edges to black.
            yy, xx = np.mgrid[0:w, 0:w]
            r = np.hypot(xx - w / 2 + 0.5, yy - w / 2 + 0.5) / (w / 2)
            fade = np.clip((1.0 - r) / 0.25, 0, 1) ** 1.5
            a *= fade[..., None]
            Image.fromarray(a.astype(np.uint8)).save(f"data/dss/M{m}.jpg", quality=80, optimize=True)
            index[m] = round(fov, 4)
        except Exception as e:
            log("DSS M%d failed: %s" % (m, e))
        time.sleep(0.6)
    if len(index) > 50:
        json.dump(index, open("data/dss/index.json", "w"), separators=(",", ":"))
    log("DSS pictures:", len(index), "of", len(cat))


def clouds():
    """Yesterday's clouds, with gaps (strips between satellite passes, the not-yet-imaged part of the day) filled from
    the two days before, so there are no hard seams. Polar night has no daylight picture and stays clear."""
    got = None
    used = []
    for back in (1, 2, 3, 4):
        day = (datetime.datetime.utcnow() - datetime.timedelta(days=back)).strftime("%Y-%m-%d")
        for layer in ("VIIRS_NOAA20_CorrectedReflectance_TrueColor", "VIIRS_SNPP_CorrectedReflectance_TrueColor", "MODIS_Terra_CorrectedReflectance_TrueColor"):
            u = (
                "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0"
                f"&LAYERS={layer}&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=2048&HEIGHT=1024&FORMAT=image/png&TIME={day}"
            )
            try:
                a = np.asarray(img(u).convert("RGB")).astype(np.float32)
            except Exception as e:
                log("  clouds", day, layer, "failed:", e)
                continue
            missing = a.max(axis=2) < 4  # no data is pure black; dark ocean is still a little blue
            lo, hi = a.min(axis=2), a.max(axis=2)
            c = np.clip((lo - 120) / 95, 0, 1) * np.clip(1 - (hi - lo) / 70, 0, 1)
            if got is None:
                got, hole = c, missing
            else:
                fill = hole & ~missing
                got[fill] = c[fill]
                hole = hole & missing
            used.append(day + " " + layer.split("_")[0])
            log("clouds", day, layer, "gaps left: %.1f%%" % (100 * hole.mean()))
            break
        if got is not None and hole.mean() < 0.12:
            break
    if got is None:
        log("clouds FAILED")
        return
    im = Image.fromarray((got * 255).astype(np.uint8)).resize((1024, 512), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.6))
    im.save("data/earth/clouds.jpg", quality=70, optimize=True)
    json.dump({"date": used[0].split()[0], "filled_from": used}, open("data/earth/clouds.json", "w"))
    log("clouds ok", used)


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "static"
    {"static": static, "dss": dss, "clouds": clouds}[mode]()
    open(f"data/earth/report-{mode}.txt", "w").write("\n".join(REPORT) + "\n")
