#!/usr/bin/env python3
"""Render one consistent Open Graph card for the homepage, major routes and documents.

Run inside the Playwright Python image after assemble_site.py:
    python3 tools/render_og_previews.py _site

All cards share one layout: Hound Protocol top-left, Joint Operations right-middle,
with reference and footer text aligned to their respective edges. Outputs:
assets/img/og.png, assets/og/routes/<id>.png and assets/og/docs/<id>.png.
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
from string import Template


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
    """Build the shared dual-brand preview card.

    Use string.Template rather than an f-string: CSS contains many literal
    braces, which an f-string would interpret as Python expressions.
    """
    values = {
        "title": html.escape(title),
        "group": html.escape(group.upper()),
        "code": html.escape(code),
        "description": html.escape(description),
        "accent": html.escape(accent),
        "kind_label": html.escape(kind_label.upper()),
    }
    template = Template("""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1200, initial-scale=1">
<style>
@font-face{font-family:"Barlow Semi Condensed";src:url("../assets/fonts/barlow-semi-condensed-light.woff") format("woff");font-weight:300}
@font-face{font-family:"Barlow Semi Condensed";src:url("../assets/fonts/barlow-semi-condensed-regular.woff") format("woff");font-weight:400}
@font-face{font-family:"Barlow Semi Condensed";src:url("../assets/fonts/barlow-semi-condensed-medium.woff") format("woff");font-weight:500}
@font-face{font-family:"Share Tech Mono";src:url("../assets/fonts/share-tech-mono-regular.woff") format("woff");font-weight:400}
:root{--bg:#0c0f10;--fg:#e9edee;--fg-2:#c9d0d2;--dim:#8b9599;--line:#2c3538;--hot:#fff;--ui:"Barlow Semi Condensed","Arial Narrow",Arial,sans-serif;--mono:"Share Tech Mono",ui-monospace,Consolas,monospace}
*{box-sizing:border-box}html,body{margin:0;width:1200px;height:630px;overflow:hidden}body{color:var(--fg);font-family:var(--ui);background:var(--bg)}
.canvas{position:relative;width:1200px;height:630px;overflow:hidden;background:radial-gradient(ellipse at 50% 42%,#222b2f 0%,#101517 55%,#06080a 100%)}
.canvas:before{content:"";position:absolute;inset:-80px;opacity:.38;background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:80px 80px;-webkit-mask-image:radial-gradient(circle at 50% 50%,#000 0,transparent 72%);mask-image:radial-gradient(circle at 50% 50%,#000 0,transparent 72%)}
.canvas:after{content:"";position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 170px 50px rgba(0,0,0,.8)}
.frame{position:absolute;inset:20px;z-index:1;border:1px solid rgba(139,149,153,.48)}
.frame:before,.frame:after{content:"";position:absolute;width:30px;height:30px;border-color:var(--hot);opacity:.7}
.frame:before{left:-1px;top:-1px;border-left:1px solid;border-top:1px solid}.frame:after{right:-1px;bottom:-1px;border-right:1px solid;border-bottom:1px solid}
.corner{position:absolute;z-index:2;width:30px;height:30px;opacity:.7;border-color:var(--hot)}
.tl{left:20px;top:20px;border-left:1px solid;border-top:1px solid}.tr{right:20px;top:20px;border-right:1px solid;border-top:1px solid}.bl{left:20px;bottom:20px;border-left:1px solid;border-bottom:1px solid}.br{right:20px;bottom:20px;border-right:1px solid;border-bottom:1px solid}
.header{position:absolute;z-index:3;left:0;right:0;top:0;height:108px;display:flex;align-items:center;justify-content:space-between;padding:18px 58px 14px;border-bottom:1px solid var(--line);background:rgba(8,10,11,.55)}
.brand{display:flex;align-items:center;gap:12px}.brand-mark{width:36px;height:36px;object-fit:contain}.brand-copy{display:flex;align-items:center}
.brand-copy b{font:400 17px/1 var(--mono);letter-spacing:.18em;color:var(--fg);white-space:nowrap}
.header-meta{width:230px;font:400 14px/1.5 var(--mono);color:var(--dim);letter-spacing:.16em;text-align:right;text-transform:uppercase}.header-meta strong{display:block;color:var(--fg);font-weight:400;margin-top:3px;letter-spacing:.13em}
.hero-lockup{position:absolute;z-index:2;right:82px;top:190px;width:210px;display:flex;flex-direction:column;align-items:center;gap:8px;opacity:.92}
.hero-lockup img{display:block;width:148px;height:148px;object-fit:contain;filter:drop-shadow(0 8px 18px rgba(0,0,0,.45))}
.hero-lockup span{display:block;width:100%;color:var(--fg-2);font:400 13px/1.2 var(--mono);letter-spacing:.2em;text-align:center}
.content{position:absolute;z-index:2;left:64px;top:158px;width:820px;height:360px}
.kicker{display:inline-flex;align-items:center;gap:9px;padding:5px 10px;border:1px solid color-mix(in srgb,$accent 48%,var(--line));background:color-mix(in srgb,$accent 7%,transparent);color:$accent;font:400 12.5px/1.2 var(--mono);letter-spacing:.18em;text-transform:uppercase}
.kicker:before{content:"";width:6px;height:6px;background:$accent;box-shadow:0 0 8px $accent}
h1{margin:22px 0 12px;max-width:800px;max-height:116px;overflow:hidden;font:300 42px/1.08 var(--ui);letter-spacing:.11em;text-transform:uppercase;color:var(--hot);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.summary{width:790px;max-width:790px;max-height:106px;overflow:hidden;font:400 20px/1.5 var(--ui);color:var(--fg-2);letter-spacing:.01em;text-align:left}
.footer{position:absolute;z-index:3;left:0;right:0;bottom:0;min-height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 58px;border-top:1px solid var(--line);background:rgba(8,10,11,.55);font:400 13px/1.2 var(--mono);color:var(--dim);letter-spacing:.13em;text-transform:uppercase}
.footer span{width:50%}.footer span:first-child{text-align:left}.footer span:last-child{text-align:right}.footer b{color:var(--fg-2);font-weight:400}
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
    <div class="header-meta">REFERENCE<strong>$code</strong></div>
  </header>
  <div class="hero-lockup"><img src="../assets/brand/joint-operations-mark.svg" alt="Joint Operations mark"><span>JOINT OPERATIONS</span></div>
  <section class="content">
    <div class="kicker">$group / $kind_label</div>
    <h1>$title</h1>
    <div class="summary">$description</div>
  </section>
  <footer class="footer">
    <span><b>REFERENCE:</b> $code</span>
    <span><b>CATEGORY:</b> $group</span>
  </footer>
</main>
</body>
</html>""")
    return template.substitute(values)


def main():
    site = pathlib.Path(sys.argv[1]).resolve()
    docs = json.loads((site / "data/docs.json").read_text(encoding="utf-8"))["docs"]
    render_dir = site / "_og-render"
    output_dir = site / "assets/og/docs"
    render_dir.mkdir(parents=True, exist_ok=True)
    output_dir.mkdir(parents=True, exist_ok=True)

    counts = defaultdict(int)
    renderable = []

    # The canonical homepage used to keep a separate, older brand composition.
    # Render it through the same card template as every route and document so
    # all link previews preserve the Hound Protocol / Joint Operations hierarchy.
    home_source = render_dir / "home.html"
    home_description = read_description(site / "index.html")
    home_source.write_text(
        card_html(
            "MGSV: Joint Operations",
            "Project",
            "JO-HOME",
            home_description,
            GROUPS["Project"][1],
            "PROJECT WEBSITE",
        ),
        encoding="utf-8",
    )
    renderable.append(("home", home_source, site / "assets" / "img" / "og.png"))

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
        from playwright.sync_api import sync_playwright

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

    print(f"Rendered {len(renderable)} homepage, document and route previews at 1200x630.")


if __name__ == "__main__":
    main()
