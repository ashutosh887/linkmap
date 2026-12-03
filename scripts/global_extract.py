import csv
import io
import sys
import time
import zipfile
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gleif_join as gj

csv.field_size_limit(10_000_000)
OUT_DIR = gj.GLEIF_DIR / "global"
ENTITIES = OUT_DIR / "entities.tsv"
RELATIONSHIPS = OUT_DIR / "relationships.tsv"
EXCEPTIONS = OUT_DIR / "exceptions.tsv"
ENTITY_FIELDS = ["lei", "name", "other_names", "country", "jurisdiction", "category", "legal_form", "entity_status",
                 "registration_status", "ra", "ra_entity_id", "city"]
SOURCE_COLUMNS = {"lei": "LEI", "name": "Entity.LegalName", "country": "Entity.LegalAddress.Country",
                  "jurisdiction": "Entity.LegalJurisdiction", "category": "Entity.EntityCategory",
                  "legal_form": "Entity.LegalForm.EntityLegalFormCode", "entity_status": "Entity.EntityStatus",
                  "registration_status": "Registration.RegistrationStatus",
                  "ra": "Entity.RegistrationAuthority.RegistrationAuthorityID",
                  "ra_entity_id": "Entity.RegistrationAuthority.RegistrationAuthorityEntityID",
                  "city": "Entity.LegalAddress.City"}
OTHER_NAME_PREFIXES = ("Entity.OtherEntityNames.OtherEntityName.", "Entity.TransliteratedOtherEntityNames.TransliteratedOtherEntityName.")


def clean(value):
    return " ".join(value.replace("|", " ").split())


def extract_entities():
    with zipfile.ZipFile(gj.LEVEL1_ZIP) as archive, archive.open(archive.namelist()[0]) as raw:
        reader = csv.reader(io.TextIOWrapper(raw, encoding="utf-8", newline=""))
        header = next(reader)
        index = {key: header.index(column) for key, column in SOURCE_COLUMNS.items()}
        other = [i for i, column in enumerate(header)
                 if column.startswith(OTHER_NAME_PREFIXES) and column.rsplit(".", 1)[-1].isdigit()]
        written = 0
        with ENTITIES.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle, delimiter="\t", quoting=csv.QUOTE_MINIMAL)
            writer.writerow(ENTITY_FIELDS)
            for row in reader:
                values = {key: clean(row[i]) for key, i in index.items()}
                names = []
                for i in other:
                    name = clean(row[i])
                    if name and name != values["name"] and name not in names:
                        names.append(name)
                values["other_names"] = "|".join(names)
                writer.writerow([values[key] for key in ENTITY_FIELDS])
                written += 1
    return written


def extract_relationships():
    kinds = Counter()
    written = 0
    with RELATIONSHIPS.open("w", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t")
        writer.writerow(["child", "parent", "kind", "relationship_status", "registration_status", "accounting_standard", "start_date"])
        for row in gj.level2_rows():
            kind = gj.PARENT_TYPES.get(row["Relationship.RelationshipType"])
            if kind is None or row["Relationship.StartNode.NodeIDType"] != "LEI" or row["Relationship.EndNode.NodeIDType"] != "LEI":
                continue
            qualifiers = [row.get(f"Relationship.Qualifiers.{i}.QualifierCategory", "") for i in range(1, 6)]
            standard = next((q for q in qualifiers if q), "")
            writer.writerow([row["Relationship.StartNode.NodeID"], row["Relationship.EndNode.NodeID"], kind,
                             row["Relationship.RelationshipStatus"], row["Registration.RegistrationStatus"], standard,
                             row["Relationship.Period.1.startDate"][:10]])
            kinds[(kind, row["Relationship.RelationshipStatus"])] += 1
            written += 1
    return written, kinds


def main():
    started = time.time()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    links, kinds = extract_relationships()
    print(f"level 2 parent links {links}: " + ", ".join(f"{k} {s} {n}" for (k, s), n in sorted(kinds.items())), flush=True)
    print(f"level 1 entities {extract_entities()}", flush=True)
    print(f"seconds {time.time() - started:.0f}")


if __name__ == "__main__":
    main()
