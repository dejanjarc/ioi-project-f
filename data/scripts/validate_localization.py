"""Check dictionary structure, placeholders and plant coverage. Python 3.10+."""

import csv
import json
import re
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1]


def flatten(obj, prefix=""):
    """Compare placeholders as well as message keys across languages."""
    for key, value in obj.items():
        path = prefix + key
        if isinstance(value, dict):
            yield from flatten(value, path + ".")
        elif isinstance(value, str) and value.strip():
            yield path, sorted(re.findall(r"[{]\w+[}]", value))
        else:
            raise ValueError(f"Empty or invalid value at {path}")


def main():
    translations = json.loads((DATA_DIR / "localization.json").read_text(encoding="utf-8"))
    with (DATA_DIR / "plants.csv").open(encoding="utf-8", newline="") as file:
        plants = list(csv.DictReader(file))

    mappings = json.loads((DATA_DIR / "generation-sources.json").read_text(encoding="utf-8"))
    site_ids = {row["plant_id"] for row in plants}
    unknown = mappings["plants"].keys() - site_ids
    if unknown:
        raise ValueError(f"Unknown plant mappings: {sorted(unknown)}")
    sources = translations["en"]["national"]["sources"]
    for group in ("plants", "types"):
        for key, ids in mappings[group].items():
            if group == "types" and key not in translations["en"]["sources"]:
                raise ValueError(f"Unknown plant type: {key}")
            if not isinstance(ids, list) or len(set(ids)) != len(ids) or set(ids) - sources.keys():
                raise ValueError(f"Invalid source mapping: {key}")

    reference = dict(flatten(translations["en"]))
    for lang in ("sl", "en"):
        messages = translations[lang]
        keys = dict(flatten(messages))
        differences = [
            key for key in keys.keys() | reference.keys()
            if keys.get(key) != reference.get(key)
        ]
        if differences:
            raise ValueError(f"{lang} keys or placeholders differ at {sorted(differences)}")

        for plant in plants:
            for field in ("fact", "context", "milestone", "fuel_or_resource"):
                if field not in messages["plants"].get(plant["plant_id"], {}):
                    raise ValueError(f"{lang}: missing {field} for {plant['plant_id']}")
            for field in ("name", "description"):
                if field not in messages["sources"].get(plant["source_type"], {}):
                    raise ValueError(f"Unknown source type: {plant['source_type']}")
        print(f"{lang}: {len(keys)} messages, {len(plants)} plants")


if __name__ == "__main__":
    main()
