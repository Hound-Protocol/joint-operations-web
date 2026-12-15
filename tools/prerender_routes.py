#!/usr/bin/env python3
"""Generate crawlable app-shell URLs for major public website destinations."""
import html
import json
import pathlib
import re
import sys

out = pathlib.Path(sys.argv[1]).resolve()
site_url = (sys.argv[2] if len(sys.argv) > 2 else "https://hound-protocol.github.io/joint-operations-web/").rstrip("/") + "/"
base_shell = (out / "index.html").read_text(encoding="utf-8")
routes = json.loads((out / "data" / "share-routes.json").read_text(encoding="utf-8"))["routes"]
# Chat apps (Discord, Slack) cache a preview image by its URL. Adding the site version makes them fetch the
# new card after a template change. Bump the version in site/data/config.json whenever the card template changes.
site_version = json.loads((out / "data" / "config.json").read_text(encoding="utf-8"))["version"]
docs = json.loads((out / "data" / "docs.json").read_text(encoding="utf-8"))["docs"]


def with_base(document):
    tag = '<base href="./">'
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


seen_ids, seen_files = set(), set()
for route in routes:
    route_id, filename = route["id"], route["file"]
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", route_id):
        raise ValueError(f"Unsafe route id: {route_id!r}")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*\.html", filename):
        raise ValueError(f"Unsafe route filename: {filename!r}")
    if route_id in seen_ids or filename in seen_files:
        raise ValueError(f"Duplicate share route: {route_id!r} / {filename!r}")
    seen_ids.add(route_id)
    seen_files.add(filename)
    title = route["title"] + " · Joint Operations"
    description = route["description"]
    url = site_url + filename
    image = site_url + "assets/og/routes/" + route_id + ".png?v=" + site_version
    page = with_base(base_shell)
    page = re.sub(r"<title>.*?</title>", "<title>" + html.escape(title) + "</title>", page, count=1, flags=re.I)
    page = set_canonical(page, url)
    metadata = [
        ("name", "description", description),
        ("property", "og:type", "website"),
        ("property", "og:site_name", "Joint Operations · Hound Protocol"),
        ("property", "og:title", title),
        ("property", "og:description", description),
        ("property", "og:url", url),
        ("property", "og:image", image),
        ("property", "og:image:secure_url", image),
        ("property", "og:image:type", "image/png"),
        ("property", "og:image:width", "1200"),
        ("property", "og:image:height", "630"),
        ("property", "og:image:alt", route["title"] + " · Joint Operations preview"),
        ("name", "twitter:card", "summary_large_image"),
        ("name", "twitter:title", title),
        ("name", "twitter:description", description),
        ("name", "twitter:image", image),
        ("name", "twitter:image:alt", route["title"] + " · Joint Operations preview"),
    ]
    for attr, key, value in metadata:
        page = set_meta(page, attr, key, value)
    (out / filename).write_text(page, encoding="utf-8")

home = base_shell
home_image = site_url + "assets/img/og.png?v=" + site_version
for attr, key in (("property", "og:image"), ("property", "og:image:secure_url"), ("name", "twitter:image")):
    home = set_meta(home, attr, key, home_image)
(out / "index.html").write_text(home, encoding="utf-8")

urls = [site_url]
urls += [site_url + "docs/" + d["id"] + ".html" for d in docs]
urls += [site_url + r["file"] for r in routes]
(out / "sitemap.xml").write_text(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    "".join("  <url><loc>" + html.escape(u) + "</loc></url>\n" for u in urls) + "</urlset>\n",
    encoding="utf-8"
)
(out / "robots.txt").write_text("User-agent: *\nAllow: /\nSitemap: " + site_url + "sitemap.xml\n", encoding="utf-8")
print(f"Generated {len(routes)} major destination pages.")
