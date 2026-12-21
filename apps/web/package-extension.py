"""Build the local download from the bundled extension, with manifest.json at its root."""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

base = Path(__file__).resolve().parent
source = base.parent / "extension/.output/chrome-mv3"
manifest = json.loads((source / "manifest.json").read_text(encoding="utf8"))
assert manifest["name"] == "ContextBridge" and manifest["manifest_version"] == 3
files = [p for p in source.rglob("*") if p.is_file() and not p.is_symlink()
         and (p.name == "hankengrotesk-OFL.txt" or p.suffix in {".js", ".css", ".html", ".png", ".svg", ".json", ".woff2"})
         and not any(part.startswith((".", "_")) for part in p.relative_to(source).parts)]
path = base / "public/contextbridge.zip"
with ZipFile(path.with_suffix(".tmp"), "w", ZIP_DEFLATED, compresslevel=9) as archive:
    for file in sorted(files):
        archive.write(file, file.relative_to(source).as_posix())
with ZipFile(path.with_suffix(".tmp")) as archive:
    assert archive.testzip() is None
    for name in ["manifest.json", manifest["background"]["service_worker"],
                 manifest["action"]["default_popup"], manifest["side_panel"]["default_path"],
                 manifest["options_ui"]["page"], *manifest["icons"].values(),
                 *(js for script in manifest["content_scripts"] for js in script["js"])]:
        archive.getinfo(name)
path.with_suffix(".tmp").replace(path)
print(path, manifest["version"], len(files), path.stat().st_size)
