#!/usr/bin/env python3
"""Render branded, document-specific Open Graph images for every public library page.

Run inside the Playwright Python image after assemble_site.py:
    python3 tools/render_og_previews.py _site

The cards use only the website's official mark, fonts, palette, and metadata
already generated from the source documents. Output: assets/og/docs/<id>.png
"""
import functools
import http.server
import html
import json
import pathlib
import re
import sys
import threading
from collections import defaultdict
from html.parser import HTMLParser

from playwright.sync_api import sync_playwright


GROUPS = {
    "Project": ("PRJ", "#c9d0d2"),
    "Decisions": ("ADR", "#e0453f"),
    "Research": ("RES", "#5aa7d6"),
    "Technical": ("TEC", "#f28c28"),
    "Community": ("COM", "#7fbf8a"),
    "Legal": ("LEG", "#b07cd6"),
    "Handbook": ("HB", "#c9a24a"),
}


class MetaDescription(HTMLParser):
    def __init__(self):
        super().__init__()
        self.value = ""

    def handle_starttag(self, tag, attrs):
        if tag.lower() != "meta":
            return
        attrs = dict(attrs)
        if attrs.get("name", "").lower() == "description":
            self.value = attrs.get("content", "")


def read_description(path):
    parser = MetaDescription()
    parser.feed(path.read_text(encoding="utf-8"))
    return parser.value.strip()


def doc_code(doc, group_index, group):
    title = doc["title"]
    match = re.match(r"^(HP-[A-Z]{3}-\d{3})\s+", title)
    if match:
        return match.group(1)
    match = re.match(r"^(JO-POC-\d{2})\s+", title)
    if match:
        return match.group(1)
    match = re.match(r"^(\d{4})\s+", title)
    if match:
        return "ADR-" + match.group(1)
    prefix = GROUPS.get(group, ("DOC", "#c9d0d2"))[0]
    return f"{prefix}-{group_index:02d}"


def card_html(title, group, code, description, accent, kind_label="DOCUMENT"):
    title = html.escape(title)
    group = html.escape(group.upper())
    code = html.escape(code)
    description = html.escape(description)
    accent = html.escape(accent)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1200, initial-scale=1">
<style>
@font-face {{
  font-family: Barlow;
  src: url("../assets/fonts/barlow-semi-condensed-light.woff2") format("woff2");
  font-weight: 300;
}}
@font-face {{
  font-family: Barlow;
  src: url("../assets/fonts/barlow-semi-condensed-medium.woff2") format("woff2");
  font-weight: 500;
}}
@font-face {{
  font-family: ShareTech;
  src: url("../assets/fonts/share-tech-mono-regular.woff2") format("woff2");
  font-weight: 400;
}}
* {{ box-sizing: border-box; }}
html, body {{ margin: 0; width: 1200px; height: 630px; overflow: hidden; }}
body {{
  background: #0c0f10;
  color: #e9edee;
  font-family: Barlow, "Arial Narrow", sans-serif;
}}
.canvas {{
  position: relative; width: 1200px; height: 630px; overflow: hidden;
  padding: 38px 48px;
  background:
    radial-gradient(ellipse at 82% 45%, rgba(201,210,212,.085), transparent 34%),
    radial-gradient(ellipse at 7% 95%, rgba(201,162,74,.07), transparent 38%),
    linear-gradient(rgba(233,237,238,.025) 1px, transparent 1px),
    linear-gradient(90deg, rgba(233,237,238,.025) 1px, transparent 1px),
    #0c0f10;
  background-size: auto, auto, 42px 42px, 42px 42px, auto;
}}
.frame {{
  position: absolute; inset: 20px;
  border: 1px solid #2c3538;
  box-shadow: inset 0 0 0 1px rgba(255,255,255,.015);
}}
.frame:before {{
  content: ""; position: absolute; left: 0; top: 0; bottom: 0;
  width: 4px; background: {accent};
}}
.frame:after {{
  content: ""; position: absolute; left: 28px; right: 28px; top: 86px;
  height: 1px; background: linear-gradient(90deg, #2c3538, rgba(44,53,56,.2));
}}
.corner {{
  position: absolute; width: 24px; height: 24px;
  border-color: #687478; opacity: .8;
}}
.tl {{ left: 12px; top: 12px; border-left: 1px solid; border-top: 1px solid; }}
.tr {{ right: 12px; top: 12px; border-right: 1px solid; border-top: 1px solid; }}
.bl {{ left: 12px; bottom: 12px; border-left: 1px solid; border-bottom: 1px solid; }}
.br {{ right: 12px; bottom: 12px; border-right: 1px solid; border-bottom: 1px solid; }}
.header {{
  position: absolute; left: 58px; right: 58px; top: 42px; height: 58px;
  display: flex; align-items: center; justify-content: space-between;
}}
.brand {{ display: flex; align-items: center; gap: 16px; }}
.brand-mark {{ width: 48px; height: 48px; object-fit: contain; }}
.brand-copy {{ display: flex; flex-direction: column; gap: 3px; }}
.brand-copy b {{
  font: 500 25px/1 Barlow, sans-serif; letter-spacing: .22em;
}}
.brand-copy span {{
  font: 400 12px/1 ShareTech, monospace; letter-spacing: .2em;
  color: #8b9599;
}}
.header-meta {{
  width: 200px;
  font: 400 19.5px/1.2 ShareTech, monospace; color: #aeb8bb;
  letter-spacing: .16em; text-align: right; text-transform: uppercase;
}}
.header-meta strong {{
  display: block; color: #e9edee; font-weight: 400; margin-top: 8px;
}}
.hero-lockup {{
  position: absolute; right: 76px; top: 176px; width: 204px;
  display: flex; flex-direction: column; align-items: center; gap: 7px;
  opacity: .9;
}}
.hero-lockup img {{
  display: block; width: 164px; height: 164px; object-fit: contain;
  filter: drop-shadow(0 10px 24px rgba(0,0,0,.5));
}}
.hero-lockup span {{
  display: block; width: 100%; color: #e9edee;
  font: 400 16px/1.2 ShareTech, monospace; letter-spacing: .18em;
  text-align: center;
}}
.content {{
  position: absolute; left: 64px; top: 157px; width: 840px; height: 330px;
}}
.kicker {{
  display: inline-flex; align-items: center; gap: 11px;
  padding: 8px 12px; border: 1px solid color-mix(in srgb, {accent} 60%, #2c3538);
  background: color-mix(in srgb, {accent} 9%, transparent);
  color: {accent}; font: 400 16.9px/1.2 ShareTech, monospace;
  letter-spacing: .16em; text-transform: uppercase;
  justify-content: center; text-align: center;
}}
.kicker:before {{
  content: ""; width: 7px; height: 7px; background: {accent};
  box-shadow: 0 0 10px {accent};
}}
h1 {{
  margin: 25px 0 16px; max-width: 840px; max-height: 140px;
  overflow: hidden; font: 500 64px/.98 Barlow, "Arial Narrow", sans-serif;
  letter-spacing: .035em; text-transform: uppercase;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
}}
.summary {{
  width: 820px; max-width: 820px; max-height: 124px; overflow: hidden;
  font: 500 33.8px/1.22 Barlow, "Arial Narrow", sans-serif;
  color: #bfc8cb; letter-spacing: .005em; text-align: left;
}}
.right-tag {{
  position: absolute; right: 78px; bottom: 142px; width: 200px;
  border-top: 1px solid #2c3538; padding-top: 12px;
  font: 400 11px/1.6 ShareTech, monospace;
  color: #8b9599; letter-spacing: .13em; text-align: center;
}}
.right-tag b {{
  display: block; color: #e9edee; font-weight: 400; font-size: 15px;
  letter-spacing: .18em; margin-bottom: 4px;
}}
.footer {{
  position: absolute; left: 58px; right: 58px; bottom: 44px;
  display: flex; align-items: center; justify-content: space-between;
  padding-top: 15px; border-top: 1px solid #2c3538;
  font: 400 20.8px/1.2 ShareTech, monospace; color: #aeb8bb;
  letter-spacing: .1em; text-transform: uppercase;
}}
.footer span {{ width: 50%; }}
.footer span:first-child {{ text-align: left; }}
.footer span:last-child {{ text-align: right; }}
.footer b {{ color: #c9d0d2; font-weight: 400; }}
</style>
</head>
<body>
<main class="canvas">
  <div class="frame"></div>
  <i class="corner tl"></i><i class="corner tr"></i>
  <i class="corner bl"></i><i class="corner br"></i>
  <header class="header">
    <div class="brand">
      <img class="brand-mark" src="../assets/brand/hound-protocol-mark.svg" alt="Hound Protocol mark">
      <div class="brand-copy">
        <b>HOUND PROTOCOL</b>
      </div>
    </div>
    <div class="header-meta">REFERENCE<strong>{code}</strong></div>
  </header>
  <div class="hero-lockup"><img src="../assets/brand/joint-operations-mark.svg" alt="Joint Operations mark"><span>JOINT OPERATIONS</span></div>
  <section class="content">
    <div class="kicker">{group} / {html.escape(kind_label.upper())}</div>
    <h1>{title}</h1>
    <div class="summary">{description}</div>
  </section>
  <footer class="footer">
    <span><b>REFERENCE:</b> {code}</span>
    <span><b>CATEGORY:</b> {group}</span>
  </footer>
</main>
</body>
</html>"""


def main():
    site = pathlib.Path(sys.argv[1]).resolve()
    docs = json.loads((site / "data/docs.json").read_text(encoding="utf-8"))["docs"]
    render_dir = site / "_og-render"
    output_dir = site / "assets/og/docs"
    render_dir.mkdir(parents=True, exist_ok=True)
    output_dir.mkdir(parents=True, exist_ok=True)

    counts = defaultdict(int)
    renderable = []
    for doc in docs:
        doc_id = doc.get("id", "")
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", doc_id):
            raise ValueError(f"Unsafe document id for preview path: {doc_id!r}")
        group = doc.get("group", "Project")
        counts[group] += 1
        static_page = site / "docs" / f"{doc_id}.html"
        if not static_page.is_file():
            raise FileNotFoundError(f"Static document page missing for {doc_id}: {static_page}")
        description = read_description(static_page)
        code = doc_code(doc, counts[group], group)
        accent = GROUPS.get(group, ("DOC", "#c9d0d2"))[1]
        source = render_dir / f"{doc_id}.html"
        display_title = re.sub(r"^(?:HP-[A-Z]{3}-\d{3}|JO-POC-\d{2}|\d{4})\s+", "", doc["title"])
        source.write_text(
            card_html(display_title, group, code, description, accent),
            encoding="utf-8"
        )
        renderable.append((doc_id, source, output_dir / f"{doc_id}.png"))

    # Major website destinations use the same official card system.
    routes_file = site / "data" / "share-routes.json"
    if routes_file.is_file():
        routes = json.loads(routes_file.read_text(encoding="utf-8"))["routes"]
        route_output_dir = site / "assets" / "og" / "routes"
        route_output_dir.mkdir(parents=True, exist_ok=True)
        for route in routes:
            route_id = route["id"]
            group = route.get("group", "Project")
            code = route.get("code", route_id.upper())
            accent = GROUPS.get(group, ("SITE", "#c9d0d2"))[1]
            source = render_dir / f"route-{route_id}.html"
            source.write_text(
                card_html(route["title"], group, code, route["description"], accent, "SITE DESTINATION"),
                encoding="utf-8"
            )
            renderable.append((f"route:{route_id}", source, route_output_dir / f"{route_id}.png"))

    if not renderable:
        raise RuntimeError("No pre-rendered document or route pages found; run assemble_site.py first.")

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *_args):
            pass

    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0),
        functools.partial(QuietHandler, directory=str(site))
    )
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{server.server_address[1]}/"

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            page = browser.new_page(
                viewport={"width": 1200, "height": 630},
                device_scale_factor=1
            )
            for label, source, output in renderable:
                page.goto(base + f"_og-render/{source.name}", wait_until="networkidle")
                page.evaluate("() => document.fonts.ready.then(() => true)")
                page.screenshot(path=str(output), type="png", full_page=False)
                print(f"OG preview: {label}")
            browser.close()
    finally:
        server.shutdown()
        server.server_close()

    print(f"Rendered {len(renderable)} document and route previews at 1200x630.")


if __name__ == "__main__":
    main()
