"""Import Slovenia's historical net generation from the Energy-Charts archive."""

import argparse
import csv
import json
import math
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from urllib.request import urlopen

from aggregate import DATA, LOCAL, write

ARCHIVE = "https://www.energy-charts.info/charts"
SOURCES = {
    "Nuclear": "jedrska",
    "Hydro Run-of-River": "pretocne_he",
    "Biomass": "biomasa",
    "Fossil brown coal / lignite": "rjavi_premog_lignit",
    "Fossil oil": "nafta",
    "Fossil gas": "plin",
    "Hydro pumped storage": "crpalne_he",
    "Waste": "odpadki",
    "Wind onshore": "veter",
    "Solar": "sonce",
}


def fetch(path):
    with urlopen(f"{ARCHIVE}/{path}", timeout=15) as response:
        return {
            entry["name"]["en"]: entry["data"]
            for entry in json.load(response)
            if isinstance(entry["name"], dict)
        }


def month_rows(year, month):
    """The chart archive indexes each month from midnight in Slovenia."""
    start = datetime(year, month, 1, tzinfo=LOCAL).astimezone(timezone.utc)
    end = datetime(year + (month == 12), month % 12 + 1, 1, tzinfo=LOCAL)
    hours = int((end - start).total_seconds() // 3600)
    archive = fetch(f"power/data/si/month_{year}_{month:02}.json")
    columns = []
    for source in SOURCES:
        values = archive.get(source)
        if values is None and source == "Fossil oil":
            values = [None] * hours
        if values is None or len(values) != hours or any(
            value is not None and not math.isfinite(value) for value in values
        ):
            raise ValueError(f"{year}-{month:02}: invalid hourly archive for {source}")
        columns.append(values)

    for offset, values in enumerate(zip(*columns)):
        instant = start + timedelta(hours=offset)
        yield (instant.isoformat(), instant.astimezone(LOCAL).isoformat(), *values)


def load_year(year, pool):
    return [
        row
        for month in pool.map(lambda m: list(month_rows(year, m)), range(1, 13))
        for row in month
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("years", metavar="YEAR", nargs="+", type=int, choices=range(2022, 2026))
    years = sorted(set(parser.parse_args().years))
    columns = ["cas_utc", "cas_slovenija", *(f"{id}_mw" for id in SOURCES.values())]
    attribution = {"nek": columns.index("jedrska_mw"), "avce": columns.index("crpalne_he_mw")}
    monthly_oil = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        for year in years:
            oil = fetch(f"energy/data/si/month_{year}.json")["Fossil oil"]
            if len(oil) != 12 or any(value is not None and not math.isfinite(value) for value in oil):
                raise ValueError(f"{year}: invalid monthly oil archive")
            monthly_oil.update((f"{year}-{month:02}", value) for month, value in enumerate(oil, 1))
            if year == 2025:
                # The supplied baseline records the provenance of its existing hourly estimates.
                continue
            hourly = load_year(year, pool)
            write(f"{year}_production_by_source.csv", " ".join(columns), hourly)
            write(
                f"{year}_plant_hourly.csv",
                "plant_id start_local avg_mw source",
                (
                    [site, row[1], row[column], "Energy-Charts"]
                    for site, column in attribution.items()
                    for row in hourly
                ),
            )

    path = DATA / "national_monthly_oil.csv"
    if path.exists():
        with path.open(encoding="utf-8", newline="") as file:
            for row in csv.DictReader(file):
                monthly_oil.setdefault(row["month"], row["energy_gwh"])
    write(path.name, "month energy_gwh", sorted(monthly_oil.items()))


if __name__ == "__main__":
    main()
