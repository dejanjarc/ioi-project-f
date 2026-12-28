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


SL_TERMS = {
    "national.scope": "Vir proizvodnje",
    "ui.year": "Leto",
    "resolution.month": "Mesečna",
    "ui.sources": "Viri podatkov",
}
EN_MONTH = re.compile(
    # September, november and december are also Slovenian month names.
    r"\b(?:January|February|March|April|May|June|July|August|October|Aug|Oct|Sept)\b"
    r"|\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Sep|Nov|Dec)\b(?!\.)",
    re.I,
)


def check_copy(messages, lang, paths):
    for path in paths:
        text = messages
        for key in path.split("."):
            text = text[key]
        if re.search(r"·|—|(?<!\d)–|–(?!\d)", text.replace("Arto–Blanca", "")):
            raise ValueError(f"{lang}: unexpected punctuation in {path}")
        if lang == "sl":
            if EN_MONTH.search(text):
                raise ValueError(f"English month in {path}")
            if path in SL_TERMS and text != SL_TERMS[path]:
                raise ValueError(f"Expected {SL_TERMS[path]} in {path}")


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
        check_copy(messages, lang, keys)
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
