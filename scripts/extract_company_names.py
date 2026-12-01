import csv
import io
import sys
import zipfile


def pad_number(raw):
    value = raw.strip().upper()
    return value.zfill(8) if value.isdigit() else value


def main(archive, target):
    count = 0
    with zipfile.ZipFile(archive) as bundle, open(target, "w", newline="") as sink:
        writer = csv.writer(sink)
        writer.writerow(["number", "name", "status"])
        for member in bundle.namelist():
            if not member.lower().endswith(".csv"):
                continue
            with bundle.open(member) as raw:
                reader = csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8", errors="replace", newline=""))
                reader.fieldnames = [field.strip() for field in reader.fieldnames]
                for row in reader:
                    number = pad_number(row["CompanyNumber"])
                    if number:
                        writer.writerow([number, row["CompanyName"].strip(), row["CompanyStatus"].strip()])
                        count += 1
    print(f"company rows: {count}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
