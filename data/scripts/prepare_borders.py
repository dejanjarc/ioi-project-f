"""Rebuild the optional map backdrop from Natural Earth Admin 0 and GURS."""

import argparse
import json
from pathlib import Path

import shapely
from shapely.geometry import mapping, shape

DATA = Path(__file__).resolve().parents[1]
EXTENT = shapely.box(9, 41, 21, 51)
NEIGHBORS = ("italy", "austria", "hungary", "croatia")


def read_countries(path):
    """Keep neighbouring countries separate and merge the remaining land."""
    countries = {}
    for feature in json.loads(path.read_text(encoding="utf-8"))["features"]:
        geometry = shape(feature["geometry"])
        if geometry.intersects(EXTENT):
            countries[feature["properties"]["ADMIN"].lower()] = geometry

    original = countries.pop("slovenia")
    neighbors = {key: countries.pop(key) for key in NEIGHBORS}
    neighbors["land"] = shapely.union_all(
        [shapely.make_valid(g).intersection(EXTENT) for g in countries.values()]
    )
    return original, neighbors


def aligned_edges(original, neighbors, slovenia):
    """Discard the coarse Slovenian edges and join the remaining lines to GURS."""
    ring = list(slovenia.exterior.coords)

    def closest_vertex(point):
        x, y = point
        return min(ring, key=lambda p: (p[0] - x) ** 2 + (p[1] - y) ** 2)

    junctions = {}
    edges = [EXTENT.boundary]
    for key, geometry in neighbors.items():
        if key in NEIGHBORS:
            shared = shapely.line_merge(original.intersection(geometry))
            for point in shared.boundary.geoms:
                vertex = point.coords[0]
                junctions[vertex] = closest_vertex(vertex)

        edges.append(geometry.boundary.difference(original.boundary).intersection(EXTENT))

    merged = shapely.line_merge(shapely.union_all(edges))
    for line in shapely.get_parts(merged):
        coords = [junctions.get(p, p) for p in line.simplify(0.002).coords]
        # At a triple border the coarse line may cross GURS before the junction.
        if coords[0] in junctions.values():
            coords.reverse()
        if coords[-1] in junctions.values():
            while shapely.LineString(coords).intersection(slovenia).length:
                coords.pop()
            if coords[-1] not in junctions.values():
                coords.append(closest_vertex(coords[-1]))

        yield shapely.LineString(coords)


def backdrop(path):
    """Polygonize a shared network so both sides use identical border vertices."""
    municipalities = json.loads((DATA / "municipalities.geojson").read_text(encoding="utf-8"))
    slovenia = shapely.union_all([shape(f["geometry"]) for f in municipalities["features"]])
    original, neighbors = read_countries(path)
    lines = [slovenia.exterior, *aligned_edges(original, neighbors, slovenia)]
    faces = shapely.polygonize(shapely.get_parts(shapely.union_all(lines)))

    parts = {key: [] for key in neighbors}
    for face in shapely.get_parts(faces):
        point = face.representative_point()
        if slovenia.contains(point):
            continue
        for key, geometry in neighbors.items():
            if geometry.contains(point):
                parts[key].append(face)
                break

    regions = {key: shapely.union_all(polygons) for key, polygons in parts.items()}
    coast = slovenia.exterior.difference(shapely.union_all(list(regions.values())).boundary)
    if shapely.line_merge(coast).geom_type != "LineString" or coast.is_empty:
        raise ValueError("Check border junctions. Only the coastline should be unshared.")
    regions["slovenia"] = slovenia
    return regions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("countries", type=Path, help="Natural Earth 10m Admin 0 GeoJSON")
    regions = backdrop(parser.parse_args().countries)
    features = [
        {
            "type": "Feature",
            "properties": {"key": key},
            "geometry": mapping(shapely.orient_polygons(region, exterior_cw=True)),
        }
        for key, region in regions.items()
    ]
    geojson = {"type": "FeatureCollection", "features": features}
    (DATA / "neighbors.geojson").write_text(
        json.dumps(geojson, separators=(",", ":")), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
