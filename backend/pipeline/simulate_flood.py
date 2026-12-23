# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "numba", "rasterio", "shapely", "mapbox-vector-tile", "pillow"]
# ///
"""Rain-on-ground flood simulation of Phnom Penh, fitted to the Chrok street survey.

    uv run backend/pipeline/simulate_flood.py [cache folder]

Writes frontend/public/map-data/flood-sim/: one PNG per storm and time, and index.json.

Open data (downloaded once into the cache folder):
  ground   Copernicus DEM GLO-30 (ESA / DLR / Airbus)
  cover    ESA WorldCover 2021, CC BY 4.0
  water and roads  OpenStreetMap, ODbL, from the OpenFreeMap tiles
Survey: frontend/public/map-data/flooded-streets.geojson

The model is 2D shallow water on a 30 m grid (local inertial form, Bates et al. 2010).

ASSUMED, not measured: DRAIN, BLOCKED, FIT_MM, the storm shape, and the centimetres in DEPTH_M.
The survey is used to FIT the ground, so a match at a surveyed street is not proof that the model
can predict other streets. Without the survey it does no better than chance: see "free_run" in index.json.
"""

import gzip
import json
import math
import multiprocessing as mp
import sys
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import numba as nb
import numpy as np
import rasterio
from PIL import Image
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[2]
MAP_DATA = ROOT / "frontend" / "public" / "map-data"
OUT = MAP_DATA / "flood-sim"

WEST, SOUTH, EAST, NORTH = 104.78, 11.45, 104.97, 11.65
COLS, ROWS, CELL_M = 684, 720, 30.7  # 1 arc-second, the ground map's own spacing
GRID = from_bounds(WEST, SOUTH, EAST, NORTH, COLS, ROWS)

STORM_MM = (30, 60, 105)  # in 2 hours. City Hall reported 105 mm in 2 hours on 6 August 2020.
MINUTES = (60, 90, 120, 150, 180, 210, 240)  # at 30 minutes there is almost no water yet, which would look like "dry"
FIT_MM = 60  # the storm that should leave the surveyed depths
DRAIN = 20.0  # mm per hour the drains take in built-up places
BLOCKED = 0.2  # share of that left within 150 m of a surveyed street: it flooded, so its drains did not cope
DEPTH_M = {"ankle": 0.10, "hub": 0.25, "exhaust": 0.35, "knee": 0.50}
SHAPE = np.array([0.35, 0.6, 1.0, 1.7, 2.4, 2.0, 1.4, 0.9, 0.65, 0.45, 0.3, 0.25])  # 10 minute steps
SHAPE /= SHAPE.mean()

DEM_URL = "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N11_00_E104_00_DEM/Copernicus_DSM_COG_10_N11_00_E104_00_DEM.tif"
COVER_URL = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N09E102_Map.tif"
TILES_URL = "https://tiles.openfreemap.org/planet"


# ---------- open data ----------


def read_raster(url, classes=None):
    """The raster on our grid. With classes: the share of each cell covered by each group."""
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"), rasterio.open("/vsicurl/" + url) as src:
        window = src.window(WEST - 0.002, SOUTH - 0.002, EAST + 0.002, NORTH + 0.002)
        data, transform, crs = src.read(1, window=window), src.window_transform(window), src.crs

    def warp(values, how):
        out = np.zeros((ROWS, COLS), "f4")
        reproject(values.astype("f4"), out, src_transform=transform, src_crs=crs, dst_transform=GRID, dst_crs="EPSG:4326", resampling=how)
        return out

    if classes is None:
        return warp(data, Resampling.bilinear)
    return np.stack([warp(np.isin(data, group), Resampling.average) for group in classes])


def read_osm():
    import mapbox_vector_tile
    from shapely.affinity import affine_transform
    from shapely.geometry import shape

    def get(url):
        body = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "flood-sim/1.0"}), timeout=30).read()
        return gzip.decompress(body) if body[:2] == b"\x1f\x8b" else body

    n = 2**14
    lat_of = lambda y: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))
    col = lambda lng: int((lng + 180) / 360 * n)
    row = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    template = json.loads(get(TILES_URL))["tiles"][0]

    def tile(at):
        x, y = at
        layers = mapbox_vector_tile.decode(get(template.format(z=14, x=x, y=y)), default_options={"y_coord_down": True})
        found = []
        for name in ("water", "waterway", "transportation"):
            layer = layers.get(name)
            for f in layer["features"] if layer else []:
                size = layer["extent"]
                to_deg = [360 / n / size, 0, 0, (lat_of(y + 1) - lat_of(y)) / size, x / n * 360 - 180, lat_of(y)]
                found.append((name, f["properties"], affine_transform(shape(f["geometry"]), to_deg)))
        return found

    spots = [(x, y) for x in range(col(WEST), col(EAST) + 1) for y in range(row(NORTH), row(SOUTH) + 1)]
    with ThreadPoolExecutor(12) as pool:
        features = [f for part in pool.map(tile, spots) for f in part]

    def burn(keep, touch):
        shapes = [(g, 1) for name, p, g in features if keep(name, p, g)]
        return rasterize(shapes, out_shape=(ROWS, COLS), transform=GRID, all_touched=touch)

    streets = {"motorway", "trunk", "primary", "secondary", "tertiary", "minor"}
    return {
        "water": burn(lambda n_, p, g: n_ == "water" and p.get("class") != "swimming_pool", False),
        "river": burn(lambda n_, p, g: n_ == "water" and p.get("class") == "river", False),
        "canal": burn(lambda n_, p, g: n_ == "waterway" and p.get("brunnel") != "tunnel", True),
        "road": burn(lambda n_, p, g: n_ == "transportation" and p.get("class") in streets and g.geom_type.endswith("LineString"), True),
    }


def load(cache):
    file = cache / "open-data.npz"
    if not file.exists():
        cache.mkdir(parents=True, exist_ok=True)
        cover = read_raster(COVER_URL, [(50,), (80, 90), (10, 20, 30, 40, 95), (60,)])
        np.savez_compressed(file, dem=read_raster(DEM_URL), cover=cover, **read_osm())
    return dict(np.load(file))


class City:
    """The grids the model runs on."""

    def __init__(self, data):
        dem = data["dem"].astype("f8")
        built, wet, green, bare = data["cover"]
        self.built = built
        self.river = (data["river"] > 0) | ((dem < 3) & (wet > 0.5))
        lake = ((data["water"] > 0) | (wet > 0.6)) & ~self.river
        canal = (data["canal"] > 0) & ~self.river
        self.road = data["road"] > 0
        self.water = lake | canal | self.river

        # The satellite sees roofs and trees. In built-up places use the low points around each cell.
        low = nd.gaussian_filter(nd.percentile_filter(dem, 15, size=7), 2.5)
        share = nd.gaussian_filter(built, 2)
        z = share * low + (1 - share) * nd.gaussian_filter(dem, 1.2)
        z = np.maximum(z, nd.grey_closing(z, size=9) - 1.0)  # deeper pits are errors in the satellite map
        z -= 0.20 * (self.road & (built > 0.3))  # streets lie below the plots
        z[lake] = nd.minimum_filter(z, 3)[lake] - 0.5
        z[canal] -= 1.0
        self.ground = z

        streets = json.loads((MAP_DATA / "flooded-streets.geojson").read_text())["features"]
        self.streets = [
            (rasterize([(f["geometry"], 1)], out_shape=(ROWS, COLS), transform=GRID, all_touched=True).astype(bool) & ~self.water, f["properties"])
            for f in streets
        ]
        self.known = [(m, DEPTH_M[p["depth"]], p["street"]) for m, p in self.streets if p["depth"] in DEPTH_M]
        self.away = nd.distance_transform_edt(~np.any([m for m, _ in self.streets], axis=0)) * CELL_M

        self.soak = np.where(lake | canal, 0, 15 * green + 8 * bare).astype("f8")  # mm per hour into the soil
        self.rough = 0.03 + 0.05 * built + 0.04 * green
        self.open_drain = DRAIN * np.clip(built + self.road * 0.5, 0, 1) * ~lake
        self.drain = self.open_drain * np.where(self.away < 150, BLOCKED, 1.0)

    def simulate(self, ground, mm, hours, at=np.s_[:, :], drain=None):
        grids = (ground, self.soak[at], (self.drain if drain is None else drain)[at], self.river[at], self.rough[at])
        return shallow_water(*(np.ascontiguousarray(g) for g in grids), SHAPE * mm / 2, hours)


# ---------- the model ----------


@nb.njit(parallel=True, fastmath=True)
def shallow_water(z, soak, drain, river, rough, rain, hours):
    """Depth every 30 minutes, and the deepest at any time. The river and the map edge take all water away."""
    rows, cols = z.shape
    g, every = 9.81, 1800.0
    d, peak, scale = np.zeros((rows, cols)), np.zeros((rows, cols)), np.ones((rows, cols))
    qx, qy = np.zeros((rows, cols + 1)), np.zeros((rows + 1, cols))
    count = int(hours * 3600 / every)
    frames = np.zeros((count, rows, cols), np.float32)
    t, k = 0.0, 0
    while k < count:
        deepest = 0.05
        for j in nb.prange(rows):
            deepest = max(deepest, d[j].max())
        dt = min(8.0, 0.6 * CELL_M / np.sqrt(g * deepest), (k + 1) * every - t)
        for j in nb.prange(rows):
            for i in range(1, cols):
                a, b = z[j, i - 1] + d[j, i - 1], z[j, i] + d[j, i]
                flow = max(a, b) - max(z[j, i - 1], z[j, i])
                if flow > 0.001:
                    q, n = qx[j, i], max(rough[j, i], rough[j, i - 1])
                    qx[j, i] = (q + g * flow * dt * (a - b) / CELL_M) / (1 + g * dt * n * n * abs(q) / (flow * flow * np.cbrt(flow)))
                else:
                    qx[j, i] = 0.0
        for j in nb.prange(1, rows):
            for i in range(cols):
                a, b = z[j - 1, i] + d[j - 1, i], z[j, i] + d[j, i]
                flow = max(a, b) - max(z[j - 1, i], z[j, i])
                if flow > 0.001:
                    q, n = qy[j, i], max(rough[j, i], rough[j - 1, i])
                    qy[j, i] = (q + g * flow * dt * (a - b) / CELL_M) / (1 + g * dt * n * n * abs(q) / (flow * flow * np.cbrt(flow)))
                else:
                    qy[j, i] = 0.0
        # A cell never gives more water than it holds.
        for j in nb.prange(rows):
            for i in range(cols):
                out = (max(-qx[j, i], 0) + max(qx[j, i + 1], 0) + max(-qy[j, i], 0) + max(qy[j + 1, i], 0)) * dt / CELL_M
                scale[j, i] = d[j, i] / out if out > d[j, i] else 1.0
        for j in nb.prange(rows):
            for i in range(1, cols):
                qx[j, i] *= scale[j, i - 1] if qx[j, i] > 0 else scale[j, i]
        for j in nb.prange(1, rows):
            for i in range(cols):
                qy[j, i] *= scale[j - 1, i] if qy[j, i] > 0 else scale[j, i]
        mm = rain[int(t / 600)] if t < 600 * len(rain) else 0.0
        for j in nb.prange(rows):
            for i in range(cols):
                v = d[j, i] + dt / CELL_M * (qx[j, i] - qx[j, i + 1] + qy[j, i] - qy[j + 1, i]) + dt * (mm - soak[j, i] - drain[j, i]) / 3.6e6
                if river[j, i] or j == 0 or i == 0 or j == rows - 1 or i == cols - 1:
                    v = 0.0
                d[j, i] = max(v, 0.0)
                peak[j, i] = max(peak[j, i], d[j, i])
        t += dt
        if t >= (k + 1) * every - 1e-6:
            frames[k] = d
            k += 1
    return frames, peak


# ---------- the survey ----------

_city = None


def _start(cache):
    global _city
    nb.set_num_threads(1)
    _city = City(load(cache))


def fit_street(job):
    """How far to lower the ground around one street so FIT_MM leaves the reported depth."""
    index, ground, first = job
    mask, target, _ = _city.known[index]
    js, is_ = np.where(mask)
    at = np.s_[max(js.min() - 30, 0) : js.max() + 31, max(is_.min() - 30, 0) : is_.max() + 31]
    street = mask[at]
    near = np.exp(-((nd.distance_transform_edt(~street) * CELL_M / 70) ** 2))
    base = ground[at].copy()
    if first:
        base[street] = np.minimum(base[street], np.percentile(base[street], 40))
    low, high = -0.8, 2.0
    for _ in range(7):
        drop = (low + high) / 2
        _, peak = _city.simulate(base - drop * near, FIT_MM, 2.5, at)
        if np.median(peak[street]) < target:
            low = drop
        else:
            high = drop
    return at, base - drop * near - ground[at]


def fit(city, cache):
    ground = city.ground.copy()
    with ProcessPoolExecutor(max(1, mp.cpu_count() - 2), mp_context=mp.get_context("spawn"), initializer=_start, initargs=(cache,)) as pool:
        for sweep in range(2):  # the second one lets neighbours settle
            change = np.zeros_like(ground)
            for at, step in pool.map(fit_street, [(k, ground, sweep == 0) for k in range(len(city.known))]):
                part = change[at]
                part[:] = np.where(np.abs(step) > np.abs(part), step, part)
            ground += change
    return ground


def free_run(city):
    """Without the survey: chance that a surveyed street is wetter than a random built-up one. 0.5 is a coin flip."""
    _, peak = city.simulate(city.ground, FIT_MM, 3, drain=city.open_drain)
    spots = np.argwhere(city.road & (city.built > 0.5) & ~city.water & (city.away > 300))
    picks = spots[np.random.default_rng(1).choice(len(spots), 300, replace=False)]
    wet = lambda mask: np.percentile(peak[mask], 75)
    others = []
    for j, i in picks:
        at = np.s_[max(j - 8, 0) : j + 9, max(i - 8, 0) : i + 9]
        others.append(np.percentile(peak[at][(city.road & ~city.water)[at]], 75))
    ours = np.array([wet(m) for m, _ in city.streets])
    return float(np.mean(ours[:, None] > np.array(others)))


# ---------- the pictures ----------

# The app's own depth colours (DEPTH_COLORS in reportedStreets.ts). A class starts halfway between two depths.
CLASSES = [(0.05, "6DBDFF"), (0.175, "1F7AF0"), (0.30, "1541B5"), (0.425, "081D58")]


def picture(depth, water, file):
    """Double size with smooth edges, one flat colour per depth class. Lakes, canals and rivers stay clear."""
    depth = np.where(water, 0, depth)
    patches, _ = nd.label(depth >= CLASSES[0][0], np.ones((3, 3)))
    depth = np.where(np.bincount(patches.ravel())[patches] >= 4, depth, 0)  # drop specks under 4 cells
    fine = nd.zoom(depth, 2, order=1, grid_mode=True, mode="nearest")
    fine[np.kron(water, np.ones((2, 2), bool))] = 0
    index = np.digitize(fine, [c for c, _ in CLASSES]).astype("u1")
    image = Image.fromarray(index, "P")
    image.putpalette([0, 0, 0] + [int(c[k : k + 2], 16) for _, c in CLASSES for k in (0, 2, 4)])
    image.save(file, optimize=True, transparency=0)


def main():
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "datasets" / "flood-sim"
    city = City(load(cache))
    score = free_run(city)
    print(f"free run, no survey: {score:.2f} (0.50 is a coin flip)", flush=True)
    ground = fit(city, cache)
    OUT.mkdir(parents=True, exist_ok=True)
    checks = []
    for mm in STORM_MM:
        frames, peak = city.simulate(ground, mm, MINUTES[-1] / 60)
        for minute, frame in ((m, frames[m // 30 - 1]) for m in MINUTES):
            picture(frame, city.water, OUT / f"{mm}-{minute}.png")
        dry_land = (city.built > 0.5) & ~city.water
        print(mm, "mm, built-up land over 5 cm:", [round(float(np.mean(f[dry_land] > 0.05)), 3) for f in frames[1:]], flush=True)
        if mm == FIT_MM:
            for mask, target, name in city.known:
                got = float(np.median(peak[mask]))
                checks.append({"street": name, "reported_m": target, "simulated_m": round(got, 2), "ground_change_m": round(float(np.median((ground - city.ground)[mask])), 2)})
                print(f"  {name[:34]:34} reported {target:.2f} simulated {got:.2f} ground {checks[-1]['ground_change_m']:+.2f}")
    index = {
        "bounds": [WEST, SOUTH, EAST, NORTH], "storms_mm": STORM_MM, "storm_hours": 2, "minutes": MINUTES,
        "free_run": round(score, 2), "fitted_streets": checks,
    }
    (OUT / "index.json").write_text(json.dumps(index, indent=1) + "\n")


if __name__ == "__main__":
    main()
