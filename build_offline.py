"""
Builds a single-file, zero-dependency offline HTML edition at dist/woodpro-offline.html.
"""

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"


def strip_module_syntax(src: str) -> str:
    # Remove multi-line or single-line ES module imports
    src = re.sub(r"^import\s+[\s\S]*?from\s+['\"][^'\"]+['\"];?\s*$", "", src, flags=re.MULTILINE)
    # Remove export keywords
    src = re.sub(r"^export\s+", "", src, flags=re.MULTILINE)
    return src.strip()


def build():
    DIST.mkdir(exist_ok=True)
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "styles.css").read_text(encoding="utf-8")

    js_parts = []
    for name in ("units.js", "packer.js", "license.js", "app.js"):
        src = (ROOT / "js" / name).read_text(encoding="utf-8")
        js_parts.append(f"// --- {name} ---\n{strip_module_syntax(src)}")

    combined_js = "\n\n".join(js_parts)

    out_html = html.replace(
        '<link rel="stylesheet" href="styles.css" />',
        f"<style>\n{css}\n</style>",
    ).replace(
        '<script type="module" src="js/app.js"></script>',
        f"<script>\n(() => {{\n{combined_js}\n}})();\n</script>",
    )

    out_path = DIST / "woodpro-offline.html"
    out_path.write_text(out_html, encoding="utf-8")
    print(f"Built {out_path} ({out_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    build()
