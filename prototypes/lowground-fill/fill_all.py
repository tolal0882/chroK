"""PROTOTYPE v2 for every hotspot: street-level flood depth on one shared grid.

Same model as fill_v2.py (roads sit lower, buildings stay dry, water prefers
local dips near the hotspot), run for all six of the app's flood hotspots at once:

  * One grid covers every hotspot, so neighbouring floods line up.
  * Each hotspot grows its own water; where two overlap the deeper one wins,
    so they merge into one sheet instead of stacking two layers of colour.
  * Every pixel belongs to its nearest hotspot. Each hotspot's images only hold
    its own pixels, so the app can still show or hide hotspots one by one.
  * How far water spreads scales with each hotspot's +60 min forecast depth.

One area per run (each area has its own grid; they are kilometres apart):
  python fill_all.py --bounds AREA        prints W S E N for fetch_dem.py and S W N E for fetch_osm.py
  fetch_dem.py data/AREA_cop30.tif W S E N
  fetch_osm.py AREA_osm.json S W N E
  uv run --no-project --with rasterio --with numpy --with scipy --with pillow python fill_all.py AREA
Writes data/AREA/{slug}-step{0..4}.png and data/AREA/sets.json. Rivers, lakes and canals never get flood water.
"""

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))  # reuse fill_v2's model
import fill_v2 as v2  # noqa: E402

HERE = Path(__file__).resolve().parent

# The app's six flood hotspots, two in each area. Names must match frontend/src/data/floodSpots.ts.
# Seeds (where water starts) are the places as mapped in OpenStreetMap; depth = +60 min forecast in cm.
AREAS = {
    "steung-meanchey": [
        ("Phsar Steung Meanchey", "phsar-steung-meanchey", (11.54453, 104.89437), 46),
        ("Steung Meanchey Sky Bridge", "steung-meanchey-sky-bridge", (11.54917, 104.89929), 41),
    ],
    "chaktomuk": [
        ("Chaktomuk Hall", "chaktomuk-hall", (11.56268, 104.93489), 36),
        ("Sisowath Quay, Chaktomuk", "sisowath-quay-chaktomuk", (11.55834, 104.93421), 37),
    ],
    "sen-sok": [
        ("AEON Mall Sen Sok", "aeon-mall-sen-sok", (11.60022, 104.88537), 43),
        ("Borey Piphup Thmey", "borey-piphup-thmey", (11.59723, 104.88881), 42),
    ],
}
MARGIN_DEG = 0.0095  # ~1 km around the area's seeds, more than MAX_REACH_M


def area_grid(hotspots):
    lats = [lat for _, _, (lat, _), _ in hotspots]
    lngs = [lng for _, _, (_, lng), _ in hotspots]
    return (max(lats) + MARGIN_DEG, min(lngs) - MARGIN_DEG, min(lats) - MARGIN_DEG, max(lngs) + MARGIN_DEG)


AREA = sys.argv[-1] if len(sys.argv) > 1 and sys.argv[-1] in AREAS else "steung-meanchey"
HOTSPOTS = AREAS[AREA]
GRID = area_grid(HOTSPOTS)  # north, west, south, east
OUT = HERE / "data" / AREA
v2.DEM = HERE / "data" / f"{AREA}_cop30.tif"
v2.OSM = HERE / "data" / "osm" / f"{AREA}_osm.json"
STAGES_HA = [3, 8, 16, 28, 42]  # Phsar Depo's areas; others scale by their depth
REFERENCE_DEPTH_CM = 46
MAX_REACH_M = 900


def grid():
    n, w, s, e = GRID
    x0, y0 = v2.world_px(n, w)
    x1, y1 = v2.world_px(s, e)
    x0, y0 = int(x0), int(y0)
    return x0, y0, int(math.ceil(x1)) - x0, int(math.ceil(y1)) - y0


def water_mask(x0, y0, w, h):
    """Rivers, lakes and canals from the map tiles, so water is never drawn on top of them."""
    els = json.loads(v2.OSM.read_text())["elements"]
    img = Image.new("L", (w, h), 0)
    draw = ImageDraw.Draw(img)
    for e in els:
        if "natural" in e.get("tags", {}) and len(e.get("geometry") or []) >= 3:
            x, y = v2.world_px([g["lat"] for g in e["geometry"]], [g["lon"] for g in e["geometry"]])
            draw.polygon(list(zip((x - x0).tolist(), (y - y0).tolist())), fill=255)
    return np.asarray(img) > 0


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    x0, y0, w, h = grid()
    mpp = v2.metres_per_px((GRID[0] + GRID[2]) / 2)
    z = v2.bare_earth_on_grid(x0, y0, w, h)
    road_drop, buildings, nb = v2.rasterise_osm(x0, y0, w, h, mpp)
    water = water_mask(x0, y0, w, h)
    neighbourhood = ndimage.gaussian_filter(z, v2.NEIGHBOURHOOD_M / mpp / 2)
    base = (z - road_drop) - neighbourhood
    base[buildings] += v2.BUILDING_RAISE_M
    land = ~buildings & ~water
    print(f"{AREA}: grid {w}x{h} px at {mpp:.2f} m/px, {nb} buildings, {water.mean() * 100:.1f}% river/lake")

    yy, xx = np.indices((h, w))
    dists = []
    for _, _, (lat, lng), _ in HOTSPOTS:
        sx, sy = v2.world_px(lat, lng)
        dists.append(np.hypot(xx + x0 + 0.5 - sx, yy + y0 + 0.5 - sy) * mpp)
    dists = np.stack(dists).astype("float32")
    owner = np.argmin(dists, axis=0)
    del xx, yy

    px_ha = mpp * mpp / 1e4
    depth = np.zeros((len(HOTSPOTS), 5, h, w), "float32")
    for k, (name, slug, _, peak) in enumerate(HOTSPOTS):
        eff = base + dists[k] / v2.DIST_SCALE_M
        reach = land & (dists[k] <= MAX_REACH_M)
        vals = np.sort(eff[reach])
        for step, ha in enumerate(STAGES_HA):
            n = min(len(vals) - 1, int(ha * peak / REFERENCE_DEPTH_CM / px_ha))
            d = np.clip(vals[n] - eff, 0, None)
            d[~reach] = 0
            depth[k, step] = d
        print(f"  {name}: water areas {[round(a * peak / REFERENCE_DEPTH_CM, 1) for a in STAGES_HA]} ha")

    sets = []
    for step in range(5):
        merged = depth[:, step].max(axis=0)
        # Drop specks under ~40 m² so it reads as water, not noise.
        wet = merged > 0
        lab, cnt = ndimage.label(wet)
        sizes = ndimage.sum(wet, lab, range(1, cnt + 1))
        merged[np.isin(lab, np.nonzero(sizes * mpp * mpp < 40)[0] + 1)] = 0
        depth[0, step] = merged  # reuse memory: slot 0 now holds the merged depth for this step
    merged_all = depth[0]
    dmax = float(merged_all.max())

    for k, (name, slug, (lat, lng), _) in enumerate(HOTSPOTS):
        mine = owner == k
        ever = mine & (merged_all[4] > 0)
        if not ever.any():
            print(f"  {name}: no water, skipped")
            continue
        rows, cols = np.nonzero(ever)
        r0, r1 = max(0, rows.min() - 4), min(h, rows.max() + 5)
        c0, c1 = max(0, cols.min() - 4), min(w, cols.max() + 5)
        for step in range(5):
            d = np.where(mine, merged_all[step], 0)[r0:r1, c0:c1]
            v2.overlay(d, dmax).save(OUT / f"{slug}-step{step}.png", optimize=True)
        nlat, wlng = v2.px_to_latlng(x0 + c0, y0 + r0)
        slat, elng = v2.px_to_latlng(x0 + c1, y0 + r1)
        sets.append({
            "spotName": name, "slug": slug,
            "coordinates": [[float(wlng), float(nlat)], [float(elng), float(nlat)],
                            [float(elng), float(slat)], [float(wlng), float(slat)]],
            "px": [int(c1 - c0), int(r1 - r0)],
        })
        print(f"  {name}: image {c1 - c0}x{r1 - r0} px")
    (OUT / "sets.json").write_text(json.dumps(sets, ensure_ascii=False, indent=1))

    # One overview at +60 min for checking, at quarter size.
    full = v2.overlay(merged_all[4], dmax)
    full.resize((w // 4, h // 4), Image.LANCZOS).save(OUT / "overview_step4.png")


if __name__ == "__main__":
    if "--bounds" in sys.argv:
        n, w, s_, e = area_grid(AREAS[sys.argv[-1]])
        print(f"{w:.5f} {s_:.5f} {e:.5f} {n:.5f}  {s_:.5f} {w:.5f} {n:.5f} {e:.5f}")
    else:
        main()
