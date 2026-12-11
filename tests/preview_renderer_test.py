#!/usr/bin/env python3
"""Regression tests for the shared Open Graph preview card template."""
import importlib.util
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "tools" / "render_og_previews.py"
SPEC = importlib.util.spec_from_file_location("render_og_previews", MODULE_PATH)
renderer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(renderer)


class PreviewCardTests(unittest.TestCase):
    def test_shared_dual_brand_layout_and_alignment(self):
        card = renderer.card_html(
            "A <Test> title",
            "Project",
            "JO-TEST",
            "Description with <markup> & ampersand",
            "#123456",
            "Site Destination",
        )

        self.assertIn('src="../assets/brand/hound-protocol-mark.svg"', card)
        self.assertIn("<b>HOUND PROTOCOL</b>", card)
        self.assertIn('src="../assets/brand/joint-operations-mark.svg"', card)
        self.assertIn("<span>JOINT OPERATIONS</span>", card)
        self.assertIn(".header-meta{width:230px", card)
        self.assertIn("text-align:right;text-transform:uppercase", card)
        self.assertIn(".footer span:first-child{text-align:left}", card)
        self.assertIn(".footer span:last-child{text-align:right}", card)
        self.assertIn("right:82px;top:190px", card)
        self.assertIn("REFERENCE<strong>JO-TEST</strong>", card)
        self.assertIn("CATEGORY:</b> PROJECT", card)
        self.assertIn("PROJECT / SITE DESTINATION", card)
        self.assertIn("A &lt;Test&gt; title", card)
        self.assertIn("Description with &lt;markup&gt; &amp; ampersand", card)
        self.assertIn("#123456", card)
        self.assertNotIn("$accent", card)
        self.assertNotIn("$title", card)

    def test_homepage_and_route_use_same_card_function(self):
        home = renderer.card_html(
            "MGSV: Joint Operations",
            "Project",
            "JO-HOME",
            "Homepage summary",
            renderer.GROUPS["Project"][1],
            "Project Website",
        )
        route = renderer.card_html(
            "About Joint Operations",
            "Project",
            "JO-ABOUT",
            "Route summary",
            renderer.GROUPS["Project"][1],
            "Site Destination",
        )
        for marker in (
            'hound-protocol-mark.svg',
            'joint-operations-mark.svg',
            "HOUND PROTOCOL",
            "JOINT OPERATIONS",
            "text-align:right",
            "text-align:left",
        ):
            self.assertIn(marker, home)
            self.assertIn(marker, route)


if __name__ == "__main__":
    unittest.main()
