import argparse
import json
import re
import shutil
import tarfile
import tempfile
import zipapp
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PACKAGE = ROOT / "extension" / "linkmap"
SOURCE = ROOT / "extension" / "src" / "__main__.py"
BUNDLED = [ROOT / "scripts" / "build_graph.py", ROOT / "scripts" / "build_sanctions.py",
           ROOT / "scripts" / "person_matching.py", ROOT / "scripts" / "transfers.py",
           ROOT / "scripts" / "placeholder_numbers.py",
           ROOT / "scripts" / "create_indexes.cypher"]
PLATFORMS = ("darwin-arm64", "darwin-amd64", "linux-amd64", "linux-arm64")


def build_executable(manifest):
    declared = re.search(r'^VERSION = "([^"]+)"', SOURCE.read_text(), re.MULTILINE)[1]
    if declared != manifest["version"]:
        raise SystemExit(f"VERSION {declared} in {SOURCE.name} differs from extension.json {manifest['version']}")
    target = PACKAGE / manifest["executable"]
    with tempfile.TemporaryDirectory() as staging:
        for path in (SOURCE, *BUNDLED):
            shutil.copy(path, Path(staging) / path.name)
        zipapp.create_archive(staging, target, interpreter="/usr/bin/env python3")
    target.chmod(0o755)
    return target


def write_tarballs(manifest, directory):
    directory.mkdir(parents=True, exist_ok=True)
    written = []
    for platform in PLATFORMS:
        path = directory / f"{manifest['name']}-{manifest['version']}-{platform}.tar.gz"
        with tarfile.open(path, "w:gz", format=tarfile.USTAR_FORMAT) as archive:
            for name in ("extension.json", manifest["executable"]):
                info = archive.gettarinfo(PACKAGE / name, arcname=name)
                info.uid = info.gid = 0
                info.uname = info.gname = ""
                info.mtime = 0
                with open(PACKAGE / name, "rb") as handle:
                    archive.addfile(info, handle)
        written.append(path)
    return written


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--tarballs", type=Path)
    args = parser.parse_args()
    manifest = json.loads((PACKAGE / "extension.json").read_text())
    print(build_executable(manifest))
    if args.tarballs:
        for path in write_tarballs(manifest, args.tarballs):
            print(path)


if __name__ == "__main__":
    main()
