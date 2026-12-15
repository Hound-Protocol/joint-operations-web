#!/usr/bin/env python3
"""Generate full app-shell URLs with document-specific social metadata."""
import html
import json
import pathlib
import re
import sys

out = pathlib.Path(sys.argv[1]).resolve()
site_url = (sys.argv[2] if len(sys.argv) > 2 else "https://hound-protocol.github.io/joint-operations-web/").rstrip("/") + "/"
base_shell = (out / "index.html").read_text(encoding="utf-8")
# Chat apps cache preview images by URL; the site version in the URL makes them refetch after a template change.
site_version = json.loads((out / "data" / "config.json").read_text(encoding="utf-8"))["version"]
docs = json.loads((out / "data" / "docs.json").read_text(encoding="utf-8"))["docs"]
mod_root = pathlib.Path(__file__).resolve().parent.parent / "mod-content"
repo_root = pathlib.Path(__file__).resolve().parent.parent


def get_description(markdown):
    for line in markdown.splitlines():
        value = line.strip()
        if not value or value.startswith(("#", "|", "-", "*", ">", "<")):
            continue
        if value.lower().startswith(("status:", "author:", "code:", "version:", "effective:")):
            continue
        value = re.sub(r"[*\[\]]|\(http[^)]*\)", "", value)
        return re.sub(r"\s+", " ", value)[:180]
    return "Joint Operations project documentation."


def with_base(document):
    tag = '<base href="../">'
    if "<base " in document:
        return re.sub(r'<base\b[^>]*>', lambda _m: tag, document, count=1)
    return document.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + tag, 1)


def set_meta(document, attr, key, value):
    tag = '<meta ' + attr + '="' + html.escape(key, quote=True) + '" content="' + html.escape(value, quote=True) + '">'
    pattern = re.compile(r'<meta\b(?=[^>]*\b' + re.escape(attr) + r'="' + re.escape(key) + r'")[^>]*>', re.I)
    updated, count = pattern.subn(lambda _m: tag, document, count=1)
    return updated if count else updated.replace("</head>", "  " + tag + "\n</head>", 1)


def set_canonical(document, url):
    tag = '<link rel="canonical" href="' + html.escape(url, quote=True) + '">'
    pattern = re.compile(r'<link\b(?=[^>]*\brel="canonical")[^>]*>', re.I)
    updated, count = pattern.subn(lambda _m: tag, document, count=1)
    return updated if count else updated.replace("</head>", "  " + tag + "\n</head>", 1)


(out / "docs").mkdir(parents=True, exist_ok=True)
for doc in docs:
    doc_id = doc.get("id", "")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", doc_id):
        raise ValueError(f"Unsafe document id for preview path: {doc_id!r}")
    source = mod_root / doc["path"]
    if not source.is_file():
        source = repo_root / doc["path"]
    if not source.is_file():
        raise FileNotFoundError(f"Document source missing for {doc_id}: {doc['path']}")
    summary = get_description(source.read_text(encoding="utf-8"))
    title = doc["title"] + " · Joint Operations"
    url = site_url + "docs/" + doc_id + ".html"
    image = site_url + "assets/og/docs/" + doc_id + ".png?v=" + site_version
    page = with_base(base_shell)
    page = re.sub(r"<title>.*?</title>", "<title>" + html.escape(title) + "</title>", page, count=1, flags=re.I)
    page = set_canonical(page, url)
    metadata = [
        ("name", "description", summary),
        ("property", "og:type", "article"),
        ("property", "og:site_name", "Joint Operations · Hound Protocol"),
        ("property", "og:title", title),
        ("property", "og:description", summary),
        ("property", "og:url", url),
        ("property", "og:image", image),
        ("property", "og:image:secure_url", image),
        ("property", "og:image:type", "image/png"),
        ("property", "og:image:width", "1200"),
        ("property", "og:image:height", "630"),
        ("property", "og:image:alt", doc["title"] + " · Joint Operations document preview"),
        ("property", "article:section", doc.get("group", "Project")),
        ("name", "twitter:card", "summary_large_image"),
        ("name", "twitter:title", title),
        ("name", "twitter:description", summary),
        ("name", "twitter:image", image),
        ("name", "twitter:image:alt", doc["title"] + " · Joint Operations document preview"),
    ]
    for attr, key, value in metadata:
        page = set_meta(page, attr, key, value)
    (out / "docs" / (doc_id + ".html")).write_text(page, encoding="utf-8")

print(f"Generated {len(docs)} interactive, share-ready document pages.")
