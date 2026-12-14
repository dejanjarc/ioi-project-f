"""Assign municipalities by area overlap, preserving the GURS perimeter and shared edges."""

import argparse
import json
from pathlib import Path

import shapely
from shapely.geometry import mapping, shape

DATA = Path(__file__).resolve().parents[1]


def features(path):
    return json.loads(path.read_text(encoding="utf-8"))["features"]


def regions(nuts):
    targets = {
        f["properties"]["NUTS_ID"]: (f["properties"]["NUTS_NAME"], shape(f["geometry"]))
        for f in features(nuts)
        if f["properties"]["CNTR_CODE"] == "SI" and f["properties"]["LEVL_CODE"] == 3
    }
    groups = {key: {} for key in targets}
    for feature in features(DATA / "municipalities.geojson"):
        area = shape(feature["geometry"])
        matches = [key for key, (_, region) in targets.items()
                   if area.intersection(region).area > 0.8 * area.area]
        if len(matches) != 1:
            raise ValueError(f"Check region assignment for {feature['properties']}")
        groups[matches[0]][feature["properties"]["municipality_id"]] = area

    for key, members in sorted(groups.items()):
        boundary = shapely.union_all(list(members.values()))
        if boundary.is_empty or not boundary.is_valid:
            raise ValueError(key)
        yield {
            "type": "Feature",
            "properties": {
                "region_id": key,
                "name": targets[key][0],
                "municipalities": sorted(members),
            },
            "geometry": mapping(shapely.orient_polygons(boundary, exterior_cw=True)),
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("nuts", type=Path, help="GISCO NUTS level 3 GeoJSON in EPSG:4326")
    result = {"type": "FeatureCollection", "features": list(regions(parser.parse_args().nuts))}
    (DATA / "regions.geojson").write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
