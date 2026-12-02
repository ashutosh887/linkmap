import csv
from pathlib import Path

from what_if import DATABASE, ROOT, what_if

COUNT = 8


def main():
    with open(ROOT / "results" / "designation_impact.tsv") as handle:
        rows = list(csv.DictReader(handle, delimiter="\t"))[:COUNT]
    lines = [f"what-if transaction against the impact ranking, top {COUNT} parties (designation_impact.tsv)"]
    agreed = 0
    for row in rows:
        person = row["kind"] == "Person"
        result = what_if(DATABASE, int(row["node_id"]) if person else row["number"], person)
        newly = [r for r in result["newly"] if r["confirmed"]]
        same = len(newly) == int(row["companies_at_50_lo"])
        agreed += same and result["restored"] and result["left"] == 0
        lines.append(f"{row['rank']}. {row['party']}: ranking {row['companies_at_50_lo']}, transaction {len(newly)}, "
                     f"rollback clean {result['restored'] and result['left'] == 0}")
    lines.append(f"agree with a clean rollback: {agreed} of {len(rows)}")
    (ROOT / "results" / "what_if_check.txt").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
