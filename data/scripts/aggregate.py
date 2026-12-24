"""Build the map points and local calendar series from the measurement inputs."""

import csv
import json
import math
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from io import StringIO
from pathlib import Path
from statistics import mean
from zoneinfo import ZoneInfo

DATA = Path(__file__).resolve().parents[1]
LOCAL = ZoneInfo("Europe/Ljubljana")


def read(name):
    with (DATA / name).open(encoding="utf-8", newline="") as file:
        yield from csv.DictReader(file)


def update(name, text):
    """Leave unchanged generated files alone during development and builds."""
    path = DATA / name
    content = text.encode("utf-8")
    if not path.exists() or path.read_bytes() != content:
        path.write_bytes(content)


def write(name, columns, rows):
    output = StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(columns.split())
    writer.writerows(rows)
    update(name, output.getvalue())


def number(text):
    if not text.strip():
        return None

    value = float(text)
    if not math.isfinite(value):
        raise ValueError(f"Invalid measurement: {text}")
    return value


def plant_points():
    """Use one plant register for both the joins and the browser point layer."""
    regions = json.loads((DATA / "municipalities.geojson").read_text(encoding="utf-8"))
    ids = {region["properties"]["municipality_id"] for region in regions["features"]}
    points = {}

    for plant in read("plants.csv"):
        site = plant["plant_id"]
        if not site or site in points or plant["municipality_id"] not in ids:
            raise ValueError(f"Invalid or duplicate plant or municipality: {site}")

        lon = float(plant.pop("longitude"))
        lat = float(plant.pop("latitude"))
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError(f"Invalid coordinates for {site}")

        for key in ("construction_start", "milestone_year"):
            plant[key] = int(plant[key]) if plant[key] else None
        capacity = number(plant["capacity_mw"])
        if capacity is not None and (
            capacity <= 0
            or plant["capacity_basis"] not in {"net", "installed", "peak"}
            or not plant["profile_source"]
        ):
            raise ValueError(f"Invalid capacity or missing capacity source for {site}")
        plant["capacity_mw"] = capacity
        points[site] = {
            "type": "Feature",
            "properties": plant,
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
        }
    return points


def measurements(file, period, points):
    """Reject ambiguous joins before writing any generated files."""
    seen = set()
    for row in read(file):
        site, key = row["plant_id"], row[period]
        if site not in points or (site, key) in seen:
            raise ValueError(f"{file}: unknown plant or duplicate row for {site} {key}")
        seen.add((site, key))
        yield site, key, row


def calendar_days(month):
    """Walk UTC instants to keep both autumn hours and skip the spring gap."""
    start = datetime.strptime(month, "%Y-%m").replace(tzinfo=LOCAL)
    end = (start + timedelta(days=32)).replace(day=1)
    instant = start.astimezone(timezone.utc)
    days = defaultdict(list)

    while instant < end:
        local = instant.astimezone(LOCAL).isoformat()
        days[local[:10]].append(local)
        instant += timedelta(hours=1)
    return days


def monthly_reports(points):
    """Keep the original report values and precision for months without finer data."""
    monthly = {}
    for site, month, row in measurements("reported_monthly.csv", "month", points):
        if datetime.strptime(month, "%Y-%m").strftime("%Y-%m") != month:
            raise ValueError(f"Invalid month: {month}")
        number(row["energy_gwh"])
        monthly[site, month] = [site, month, row["energy_gwh"], row["source"], "", ""]

    return monthly


def measured_periods(points):
    """Group day totals and hour readings without mixing providers in a month."""
    records = defaultdict(dict)
    sources = {}

    def add(site, period, value, provider):
        key = site, period[:7]
        if sources.setdefault(key, provider) != provider:
            raise ValueError(f"Different measurement sources for {key}")
        if period in records[key]:
            raise ValueError(f"Duplicate measurement for {site} {period}")
        records[key][period] = number(value)

    if (DATA / "reported_daily.csv").exists():
        for site, date, row in measurements("reported_daily.csv", "date", points):
            if datetime.strptime(date, "%Y-%m-%d").date().isoformat() != date:
                raise ValueError(f"Invalid date: {date}")
            add(site, date, row["energy_mwh"], row["source"])

    references = json.loads((DATA / "references.json").read_text(encoding="utf-8"))
    hourly_files = ["hourly.csv", *(path.name for path in sorted(DATA.glob("*_plant_hourly.csv")))]
    for file in hourly_files:
        for site, stamp, row in measurements(file, "start_local", points):
            instant = datetime.fromisoformat(stamp)
            if (
                instant.tzinfo is None
                or instant.minute
                or instant.second
                or instant.microsecond
                or instant.astimezone(LOCAL).isoformat() != stamp
            ):
                raise ValueError(f"Expected a Ljubljana hour with offset: {stamp}")
            if file != "hourly.csv" and not file.startswith(f"{stamp[:4]}_"):
                raise ValueError(f"Wrong reporting year in {file}: {stamp}")

            report = references["plants"].get(site, {}).get(stamp[:4], {})
            provider = row.get("source") or report.get("hourlySource", "")
            add(site, stamp, row["avg_mw"], provider)

    for (site, month), values in records.items():
        yield site, month, sources[site, month], values


def summarize_day(date, stamps, values):
    """Incomplete hours count toward monthly coverage, but cannot form a daily total."""
    if date in values and not any(t in values for t in stamps):
        energy = values[date]
        if energy is None:
            return None, None, 0, []
        return round(energy / len(stamps), 5), energy, len(stamps), [energy]

    readings = [values[t] for t in stamps if values.get(t) is not None]
    count = len(readings)
    if count < len(stamps):
        return None, None, count, readings
    return round(mean(readings), 5), round(math.fsum(readings), 5), count, readings


def aggregate(points):
    """Replace overlapping report rows by plant and month, never by entire plant."""
    monthly = monthly_reports(points)
    daily = []
    calendars = {}

    for site, month, provider, values in measured_periods(points):
        if month not in calendars:
            calendars[month] = calendar_days(month)

        energies = []
        observed = expected = 0
        for date, stamps in calendars[month].items():
            power, energy, count, contributions = summarize_day(date, stamps, values)
            expected += len(stamps)
            observed += count
            energies.extend(contributions)
            daily.append([site, date, power, energy, count, len(stamps)])

        total = round(math.fsum(energies) / 1000, 7) if energies else None
        monthly[site, month] = [site, month, total, provider, observed, expected]

    order = {site: i for i, site in enumerate(points)}
    daily.sort(key=lambda row: (order[row[0]], row[1]))
    return daily, sorted(monthly.values())


def main():
    points = plant_points()
    references = json.loads((DATA / "references.json").read_text(encoding="utf-8"))
    for site, year, row in measurements("reported_annual.csv", "year", points):
        publication = references["publications"].get(row["source"])
        if not (
            len(year) == 4 and year.isascii() and year.isdecimal()
            and number(row["energy_gwh"]) is not None
            and publication and publication.get("year", int(year)) == int(year)
        ):
            raise ValueError(f"Invalid annual report row for {site} {year}")
    daily, monthly = aggregate(points)
    geojson = {"type": "FeatureCollection", "features": list(points.values())}
    update("plants.geojson", json.dumps(geojson, ensure_ascii=False, indent=2))
    write("daily.csv", "plant_id date avg_mw energy_mwh observed_hours expected_hours", daily)
    write("monthly.csv", "plant_id month energy_gwh source observed_hours expected_hours", monthly)
    print(f"Prepared {len(points)} plants, {len(daily)} days and {len(monthly)} months")


if __name__ == "__main__":
    main()
