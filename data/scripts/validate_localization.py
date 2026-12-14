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
            for field in ("context", "milestone", "fuel_or_resource"):
                # Newly registered sites can fall back to their English CSV metadata.
                if not plant[field] and field not in messages["plants"].get(plant["plant_id"], {}):
                    raise ValueError(f"Missing {field} for {plant['plant_id']}")
            for field in ("name", "description"):
                if field not in messages["sources"].get(plant["source_type"], {}):
                    raise ValueError(f"Unknown source type: {plant['source_type']}")
        print(f"{lang}: {len(keys)} messages, {len(plants)} plants")


if __name__ == "__main__":
    main()
