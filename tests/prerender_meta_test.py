#!/usr/bin/env python3
"""Regression test: every preview image URL carries the site version (cache busting for chat apps)."""
import json, pathlib, re, subprocess, sys, tempfile, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SHELL = ('<!doctype html><html><head><meta charset="utf-8"><title>x</title>'
         '<meta property="og:image" content="https://example.test/assets/img/og.png">'
         '<meta name="twitter:image" content="https://example.test/assets/img/og.png"></head><body></body></html>')


class PrerenderMetaTests(unittest.TestCase):
    def test_image_urls_carry_site_version(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = pathlib.Path(tmp)
            (out / "data").mkdir()
            (out / "index.html").write_text(SHELL, encoding="utf-8")
            (out / "data" / "config.json").write_text(json.dumps({"version": "9.8.7"}), encoding="utf-8")
            (out / "data" / "share-routes.json").write_text(json.dumps({"routes": [
                {"id": "briefing", "file": "about.html", "title": "About", "description": "d", "group": "Project", "code": "JO-ABOUT"}]}), encoding="utf-8")
            (out / "data" / "docs.json").write_text(json.dumps({"docs": []}), encoding="utf-8")
            subprocess.run([sys.executable, str(ROOT / "tools" / "prerender_routes.py"), str(out)], check=True, capture_output=True)
            for name in ("about.html", "index.html"):
                page = (out / name).read_text(encoding="utf-8")
                images = re.findall(r'(?:og:image|twitter:image)"\s+content="([^"]+)"', page)
                images = [i for i in images if i.endswith(".png?v=9.8.7") or ".png" in i]
                self.assertTrue(images, name)
                for image in images:
                    self.assertTrue(image.endswith("?v=9.8.7"), f"{name}: {image}")

    def test_docs_script_reads_version(self):
        source = (ROOT / "tools" / "prerender_docs.py").read_text(encoding="utf-8")
        self.assertIn('.png?v=" + site_version', source)


if __name__ == "__main__":
    unittest.main()
