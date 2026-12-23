"""Refresh the optional DRSV hydrography snapshot. Requires Shapely 2.1 and network access."""

import json
from itertools import combinations
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

import shapely

DATA = Path(__file__).resolve().parents[1]
RIVERS = ("Soča", "Sava Dolinka", "Sava Bohinjka", "Sava", "Drava")
LAYER = "https://geohub.gov.si/ags/rest/services/DRSV/Hidrografija/MapServer/4202/query"
# Include the connecting reaches from plant streams to the main rivers.
WATERWAYS = (
    "Vipava", "Hubelj", "Idrijca", "Cerknica", "Zapoška", "Bača", "Kneža",
    "Lajtna grapa", "Špičnikova grapa", "Tolminka", "Zadlaščica", "Glijun",
    "Koritnica", "Predelica", "Mangartski potok",
    "Kanal hidroelektrarne Zlatoličje", "Kanal Hidroelektrarne Formin",
)
# Limit names shared by several rivers to the intended catchment.
EXTENTS = {
    "Cerknica": (13.90, 46.08, 14.10, 46.19),
    "Koritnica": (13.54, 46.32, 13.68, 46.45),
}


def fetch(name):
    """Request the named surface water lines, including sections under crossings."""
    query = urlencode({
        "where": f"IME='{name}'",
        "outFields": "IME,VRSTA_IME",
        "outSR": 4326,
        "f": "geojson",
    })
    with urlopen(f"{LAYER}?{query}", timeout=60) as response:
        document = json.load(response)
    if document.get("exceededTransferLimit") or not document.get("features"):
        raise ValueError(f"Incomplete hydrography for {name}")
    return document["features"]


def network(name, features):
    """Select the intended catchment and retain channels through reservoirs."""
    lines = [shapely.geometry.shape(feature["geometry"]) for feature in features]
    if name in EXTENTS:
        area = shapely.box(*EXTENTS[name])
        lines = [line for line in lines if area.covers(line)]
    if not lines:
        raise ValueError(f"No matching geometry for {name}")

    result = shapely.union_all(lines)
    if name == "Kneža":
        # The named reach stops about 7 m short of its crossing near the Jordan.
        ends = shapely.get_parts(result.boundary)
        gaps = [shapely.LineString([a, b]) for a, b in combinations(ends, 2)
                if a.distance(b) < 0.00008]
        if gaps:
            result = shapely.union_all([result, *gaps])
    return result


def simplify(networks):
    """Simplify between junctions, keeping the exact same endpoints on both waterways."""
    shapes = list(networks.values())
    reaches = shapely.line_merge(shapely.union_all(shapes))
    parts = shapely.get_parts(shapely.normalize(reaches))
    indices, owners = shapely.STRtree(shapes).query(parts, predicate="covered_by")
    if len(indices) != len(parts) or len(set(indices)) != len(parts):
        raise ValueError("Each reach must belong to one waterway")

    names = list(networks)
    result = {name: [] for name in names}
    for index, owner in zip(indices, owners):
        points = []
        for lon, lat in parts[index].simplify(0.00016).coords:
            point = [round(lon, 5), round(lat, 5)]
            if not points or point != points[-1]:
                points.append(point)
        if len(points) > 1:
            result[names[owner]].append(points)
    return result


def prepare(load=fetch):
    names = RIVERS + WATERWAYS
    lines = simplify({name: network(name, load(name)) for name in names})
    for filename, group in (("rivers.json", RIVERS), ("waterways.json", WATERWAYS)):
        data = {name: lines[name] for name in group}
        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        (DATA / filename).write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    prepare()
