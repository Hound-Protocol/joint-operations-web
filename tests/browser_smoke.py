#!/usr/bin/env python3
"""Smoke-test the assembled site in real browser engines.

Usage: python3 tests/browser_smoke.py SITE_DIR [chromium firefox webkit]
Checks every section at desktop and phone sizes: no script errors, no
horizontal overflow, headings render, and key features work.
"""
import asyncio, functools, http.server, json, sys, threading
from playwright.async_api import async_playwright

site = sys.argv[1]
engines = sys.argv[2:] or ["chromium", "firefox", "webkit"]
VIEWS = ["briefing", "roadmap", "download", "sessions", "contribute", "team", "mods", "guides", "guides/hp-pol-002", "verify", "docs/architecture", "options"]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


handler = functools.partial(Quiet, directory=site)
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{server.server_address[1]}/"

# Hound ID staff-card test: a card signed by a throwaway key made only for this test
HID_PUB = "wlqltwWyZQJDIcKO0rfZapBmce3+o87zOHxzV4u/bxI="
HID_CARD = {"id": "HND-0099", "kind": "staff", "login": "cardtest", "github_id": 4299, "card": "LV3", "department": "Development", "since": "2026-12-14", "status": "active", "key": "fixture-key", "sig": "3rhILGQaM70SURXqkfT1ZDPwPFdcFzjMMlPqUDbexBPfwfVIGARsCO8Ghk1IZZpElSO7SX0y4hE/VxnwhfukBQ=="}

# Sign-in test passes: signed by a throwaway key made only for this test (never used by the real Worker)
SI_PUB = "4upLcfnuRlLVmQ48JuUVG67sNd6NBy1y3mVpsDcLQDM="
SI_N = "testnonce_0123456789abcd"
SI_GH = "eyJ2IjoxLCJuIjoidGVzdG5vbmNlXzAxMjM0NTY3ODlhYmNkIiwiaWF0IjoxNzY0ODAwMDAwLCJleHAiOjQxMDI0NDQ4MDAsInAiOiJnaXRodWIiLCJpZCI6IjQyNDIiLCJsb2dpbiI6InRlc3RlciIsIm5hbWUiOiJUZXN0IEVyIiwiYXZhdGFyIjoiaHR0cHM6Ly9hdmF0YXJzLmdpdGh1YnVzZXJjb250ZW50LmNvbS91LzQyNDIifQ.kF_tV-94ymGFtWV6gkJX6jx8piE5mQTV2PScysFU3aEGnflGV9s51dysDZzhO1qi8tZiWn2HkTa3qfDbsLl7DA"
SI_STEAM = "eyJ2IjoxLCJuIjoidGVzdG5vbmNlXzAxMjM0NTY3ODlhYmNkIiwiaWF0IjoxNzY0ODAwMDAwLCJleHAiOjQxMDI0NDQ4MDAsInAiOiJzdGVhbSIsImlkIjoiNzY1NjExOTc5NjAyODc5MzAiLCJsb2dpbiI6IiIsIm5hbWUiOiIifQ.bLHnhao6se6anXygzw3zPmoUqK-C0UA11rnjk_iYfzuH-6SVIbp8vwD06vfCouzbWpECytnXIJsRnPOzaiiSCQ"
SI_OLD = "eyJ2IjoxLCJuIjoidGVzdG5vbmNlXzAxMjM0NTY3ODlhYmNkIiwiaWF0IjoxNzY0ODAwMDAwLCJleHAiOjE3NjQ4MDAxMDAsInAiOiJnaXRodWIiLCJpZCI6IjQyNDIiLCJsb2dpbiI6InRlc3RlciIsIm5hbWUiOiIifQ.fH8exui62DlBTSooM0_gvego-jgKrztQusWQq617USFmELLtAaJPxi9UAVoShcxdwpUFxMEI6pAJ684jvmdRAQ"




async def check(browser, name, size):
    failures = []
    # A visitor (ADR 0021, GitHub is the login): no clearance window, every section open, the Hound ID lookup on Profile
    gate = await browser.new_page(viewport=size)
    await gate.goto(BASE + "#/contribute"); await gate.wait_for_timeout(2200)
    if await gate.locator("#gate").count() or await gate.locator("#hpModal.hm-gate").count():
        failures.append("visitor: no clearance window or gate should show")
    await gate.goto(BASE + "#/profile"); await gate.wait_for_timeout(900)
    if not await gate.locator("#vb .hk").count() or not await gate.locator("#hidForm #hidName").count():
        failures.append("profile: Hound ID lookup missing")
    await gate.close()
    # Everything else as someone who said "This is me", with GitHub's public profile answered locally
    page = await browser.new_page(viewport=size)
    await page.add_init_script("try{sessionStorage.setItem('hp.hid.proof',JSON.stringify({id:1,login:'tester',name:'Tester',avatar:'',fp:'SHA256:test',exp:Date.now()+3600e3}))}catch(e){}")
    await page.route("https://api.github.com/users/tester", lambda r: r.fulfill(status=200, body='{"id":1,"login":"tester","name":"Tester","avatar_url":"","type":"User"}', content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}))
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    await page.goto(BASE)
    await page.wait_for_timeout(1200)
    if await page.locator("#menu a").count() != 7:
        failures.append("menu does not have 7 items")
    info = (await page.locator("#ledInfo").text_content() or "").replace("\xa0", " ")
    if "Phase 2" not in info:
        failures.append(f"footer: the current phase should be the active one (Phase 2), got {info!r}")
    widths = {}
    for v in VIEWS:
        await page.goto(BASE + "#/" + v)
        await page.wait_for_timeout(900)
        widths[v] = await page.evaluate("Math.round(document.getElementById('view').getBoundingClientRect().width)")
        if not await page.locator(".vh h2").count():
            failures.append(f"{v}: no heading")
        if await page.evaluate("document.documentElement.scrollWidth > innerWidth + 1"):
            failures.append(f"{v}: horizontal overflow")
    if len(set(widths.values())) > 1:
        failures.append("layout stability: sections have different widths " + str(widths))
    await page.goto(BASE + "#/briefing"); await page.wait_for_timeout(900)
    if await page.locator(".ab-tri .tri-top").count() != 1 or await page.locator(".ab-tri .tri-row .tri-b").count() != 3:
        failures.append("briefing: Start here buttons missing (one on top, three beneath)")
    await page.goto(BASE + "#/team"); await page.wait_for_timeout(900)
    # The chain of command was taken off the Team page on 2026-12-10 (simplified team page): check the page lists the owner instead
    if "OWNER" not in (await page.locator("#vb").inner_text()).upper():
        failures.append("team: the owner role is not listed")
    await page.goto(BASE + "#/contribute"); await page.wait_for_timeout(900)
    await page.click('[data-tab="ranks"]'); await page.wait_for_timeout(300)
    if await page.locator(".ranks .rank").count() != 10:
        failures.append("contribute: expected 10 grades, E to S++")
    await page.goto(BASE + "#/devlog"); await page.wait_for_timeout(1200)
    if "#/docs/devlog" not in page.url or await page.locator("#docBody[data-id=devlog]").count() != 1:
        failures.append("devlog: old link does not open the Dev Log document")
    await page.goto(BASE + "#/profile"); await page.wait_for_timeout(900)
    if not await page.locator("#vb .hk").count() or not await page.locator("#hidForget").count() or "Tester" not in (await page.get_attribute("#siBadge", "aria-label") or ""):
        failures.append("profile: the remembered Hound ID is missing")
    await page.goto(BASE + "#/verify"); await page.wait_for_timeout(900)
    if not await page.locator(".hks .hk").count() or not await page.locator("#kcCh").inner_text():
        failures.append("verify: keycards or Hound ID challenge missing")
    await page.goto(BASE + "#/roadmap"); await page.wait_for_timeout(900)
    panel = (await page.inner_text("#mbPanel")).lower()
    if "synchronization status" not in panel or "274 of 287" not in panel or "mgsv in-game loading and live multiplayer synchronization remain unverified" not in panel:
        failures.append("roadmap: synchronization evidence or runtime-validation boundary is missing")
    if await page.locator(".mb-mod").count() < 3:
        failures.append("roadmap: base platforms missing")
    else:
        await page.dispatch_event('.mb-mod[data-i="1"]', "click"); await page.wait_for_timeout(300)
        if "Phase 1" not in await page.inner_text("#mbPanel"):
            failures.append("roadmap: clicking a platform did not open its progress")
    await page.goto(BASE + "#/docs/plan"); await page.wait_for_timeout(1500)
    view = await page.evaluate("JO.docsView()")
    if view["mode"] != "cabinet" or view["open"] != "plan" or view["drawers"] < 3:
        failures.append("docs: cabinet did not open the plan file")
    if len(await page.inner_text("#docBody")) < 200:
        failures.append("docs: case file is empty")
    await page.fill("#cq", "adr 12"); await page.wait_for_timeout(1800)
    first = await page.locator("#cabDrawers .fold").first.get_attribute("data-id") if await page.locator("#cabDrawers .fold").count() else ""
    if first != "adr-0012":
        failures.append("docs: search by file number did not put ADR-0012 first")
    await page.click('#cabSm [data-sm="text"]')
    await page.fill("#cq", "keycard signing"); await page.wait_for_timeout(1500)
    if not await page.locator("#cabDrawers .fold.hit").count():
        failures.append("docs: full-text search found no folder")
    await page.press("#cq", "Enter"); await page.wait_for_timeout(1500)
    if not page.url.split("#")[1].startswith("/docs/"):
        failures.append("docs: a search result left the Library")
    # The highlight appears after the document loads. It sometimes does not on the phone layout (about one run in six, cause not found yet),
    # so one retry is allowed; a second miss fails the run.
    for attempt in (1, 2):
        try:
            await page.wait_for_selector("#vb mark.hl", timeout=6000)
            break
        except Exception:
            if attempt == 2:
                failures.append("docs: opening a result did not highlight the match")
                break
            try:
                await page.goto(BASE + "#/docs"); await page.wait_for_timeout(1200)
                await page.click('#cabSm [data-sm="text"]', timeout=4000)
                await page.fill("#cq", "keycard signing", timeout=4000); await page.wait_for_timeout(1500)
                await page.press("#cq", "Enter"); await page.wait_for_timeout(1500)
            except Exception:
                pass
    await page.fill("#cq", ""); await page.wait_for_timeout(300)
    await page.click('.dr-head[data-g="Research"]'); await page.wait_for_timeout(200)
    await page.click('.dr-head[data-g="Legal"]'); await page.wait_for_timeout(200)
    if await page.locator("#cabDrawers .drawer.open").count() != 1:
        failures.append("docs: opening a drawer did not close the others")
    if "ACCESS GRANTED" not in (await page.inner_text("#docBody")).upper():
        failures.append("docs: clearance line missing above a public document")
    await page.goto(BASE + "#/docs/r1-restricted"); await page.wait_for_timeout(1500)
    body = await page.inner_text("#docBody")
    if "OPEN ON GITHUB" not in body.upper() or "LV5" not in body:
        failures.append("docs: a restricted area should point to GitHub, with its level")
    await page.goto(BASE + "#/guides"); await page.wait_for_timeout(1200)
    await page.fill("#hq", "linux"); await page.wait_for_timeout(1500)
    codes = await page.locator("#hbList .mini .m-top b").all_inner_texts()
    if "HP-GDE-002" not in codes or len(codes) > 20:
        failures.append("handbook: filter did not narrow to the Proton guide")
    await page.fill("#hq", "")
    # A nested/stale document URL must never become the base for new share links.
    share = await browser.new_page(viewport=size)
    async def cfg_share(route):
        r = await route.fetch(); c = await r.json(); c["siteUrl"] = BASE
        await route.fulfill(response=r, json=c)
    await share.route("**/data/config.json*", cfg_share)
    await share.goto(BASE + "docs/hp-gde-002.html#/guides/hp-gde-002"); await share.wait_for_timeout(1200)
    await share.evaluate("""() => history.replaceState(history.state, "", location.origin + "/docs/docs/docs/hp-gde-002.html" + location.hash)""")
    await share.evaluate("""() => { const a = document.createElement("a"); a.id = "share-route-probe"; a.href = "#/guides/hp-gde-017"; a.textContent = "Open linked guide"; document.querySelector("#vb").appendChild(a); }""")
    await share.wait_for_function("""() => { const a = document.querySelector("#share-route-probe"); return a && a.getAttribute("href") !== "#/guides/hp-gde-017"; }""")
    link = await share.locator("#share-route-probe").get_attribute("href")
    expected = "/docs/hp-gde-017.html#/guides/hp-gde-017"
    if link != expected:
        failures.append(f"share links: nested document path produced {link!r}, expected {expected!r}")
    else:
        await share.locator("#share-route-probe").click(); await share.wait_for_timeout(1200)
        if "/docs/hp-gde-017.html" not in share.url or "/docs/docs/" in share.url:
            failures.append(f"share links: navigation did not normalize to the canonical document URL ({share.url})")
    await share.close()
    await page.goto(BASE + "#/options"); await page.wait_for_timeout(500)
    await page.click('[data-opt="grid"]')
    if "no-grid" not in (await page.evaluate("document.body.className")):
        failures.append("options: toggle did not apply")
    await page.click('[data-preset="light"]')
    if "no-motion" not in (await page.evaluate("document.body.className")):
        failures.append("options: performance preset did not apply")
    await page.click('[data-preset="full"]')
    if errors:
        failures.append("script errors: " + "; ".join(errors))
    await page.close()
    # Old browsers: without CSS variables support the plain fallback page shows instead of the app
    old_page = await browser.new_page(viewport=size)
    await old_page.add_init_script("window.CSS = undefined;")
    await old_page.goto(BASE); await old_page.wait_for_timeout(600)
    if not await old_page.locator("#legacy").is_visible():
        failures.append("legacy: fallback page not shown")
    await old_page.close()
    # Download: the newest probe-* pre-release is offered, newest by probe order, Windows and Linux kits, Discord join
    rel = '[{"tag_name":"probe-3-0a","draft":false,"prerelease":true,"published_at":"2026-12-03T20:00:00Z","html_url":"https://github.com/x/3a","assets":[]},' \
          '{"tag_name":"probe-3-0b","draft":false,"prerelease":true,"published_at":"2026-12-03T23:00:00Z","html_url":"https://github.com/x/3b","assets":[' \
          '{"name":"JO_Workbench-Probe-3-0B-windows.zip","size":2000000,"browser_download_url":"https://github.com/x/w.zip"},' \
          '{"name":"JO_Workbench-Probe-3-0B-linux.tar.gz","size":2800000,"browser_download_url":"https://github.com/x/l.tgz"},' \
          '{"name":"SHA256SUMS.txt","size":300,"browser_download_url":"https://github.com/x/s.txt"}]},' \
          '{"tag_name":"v0.0.1","draft":false,"prerelease":false,"published_at":"2026-10-01T00:00:00Z","html_url":"x","assets":[]}]'
    # a fixed build of the same probe (tag probe-<probe>-v<Workbench version>) wins over its first build
    rel_fix = rel.replace('[{"tag_name":"probe-3-0a"', '[{"tag_name":"probe-3-0b-v0.8.1","draft":false,"prerelease":true,"published_at":"2026-12-04T20:00:00Z","html_url":"https://github.com/x/3bf","assets":[' \
          '{"name":"JO_Workbench-Probe-3-0B-windows.zip","size":2000000,"browser_download_url":"https://github.com/x/w2.zip"},' \
          '{"name":"JO_Workbench-Probe-3-0B-linux.tar.gz","size":2800000,"browser_download_url":"https://github.com/x/l2.tgz"},' \
          '{"name":"JO_Workbench.exe","size":9000000,"browser_download_url":"https://github.com/x/wb.exe"}]},{"tag_name":"probe-3-0a"', 1)
    # a single-file kit (from 5-1A): the program files are offered, one per system
    rel_single = '[{"tag_name":"probe-5-1a","draft":false,"prerelease":true,"published_at":"2026-12-05T00:00:00Z","html_url":"https://github.com/x/51a","assets":[' \
          '{"name":"JO_Workbench.exe","size":9000000,"browser_download_url":"https://github.com/x/JO_Workbench.exe"},' \
          '{"name":"jo-workbench","size":12000000,"browser_download_url":"https://github.com/x/jo-workbench"},' \
          '{"name":"SHA256SUMS.txt","size":300,"browser_download_url":"https://github.com/x/s.txt"}]}]'
    # The test kits are closed: whatever GitHub lists (old probes, a fixed build, a single-file kit, nothing), the panel only says
    # Bronze 1 is being built and points to Discord. No kit file is offered, and a leftover probesOpen entry shows nothing.
    rel_open = rel_single.replace('[{"tag_name":"probe-5-1a"', '[{"tag_name":"probe-6-0a","draft":false,"prerelease":true,"published_at":"2026-12-05T12:00:00Z","html_url":"https://github.com/x/60a","assets":[' \
          '{"name":"JO_Workbench.exe","size":9000000,"browser_download_url":"https://github.com/x/6/JO_Workbench.exe"}]},{"tag_name":"probe-5-1a"', 1)
    for body in [rel, rel_fix, rel_single, rel_open, "[]"]:
        dl = await browser.new_page(viewport=size)
        def answer(b):
            return lambda r: r.fulfill(status=200, body=b, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"})
        await dl.route("https://api.github.com/repos/**/releases*", answer(body))
        async def cfg_open(route):
            r = await route.fetch(); c = await r.json(); c["probesOpen"] = [{"probe": "5-1A", "note": "Two-player link test."}]
            await route.fulfill(response=r, json=c)
        await dl.route("**/data/config.json*", cfg_open)
        await dl.goto(BASE + "#/download"); await dl.wait_for_timeout(1200)
        if await dl.locator(".dl-probe").count():
            failures.append("download: the first-test-build panel should be gone")
        if not await dl.locator(".dl-hero .dc-join").count():
            failures.append("download: the Join Discord button is not in the first window")
        if await dl.locator(".dl-files, .dl-open, [data-dl]").count():
            failures.append("download: a test kit or its steps is still offered")
        if await dl.locator(".dl-hero.ready").count():
            failures.append("download: a probe must not show as a game release")
        await dl.close()
    # A tier release (silver-1f) with a Windows zip, a Linux zip and a source zip: each button names its own system
    rel_tier = '[{"tag_name":"silver-1f","draft":false,"prerelease":true,"published_at":"2026-12-15T20:00:00Z","html_url":"https://github.com/x/s1f","assets":[' \
          '{"name":"JointOperations-silver-1f-linux.zip","size":4175337,"browser_download_url":"https://github.com/x/l.zip"},' \
          '{"name":"JointOperations-silver-1f-windows.zip","size":3479042,"browser_download_url":"https://github.com/x/w.zip"},' \
          '{"name":"JointOperations-source-silver-1f.zip","size":13507749,"browser_download_url":"https://github.com/x/src.zip"},' \
          '{"name":"SHA256SUMS.txt","size":477,"browser_download_url":"https://github.com/x/s.txt"}]}]'
    dl = await browser.new_page(viewport=size)
    await dl.route("https://api.github.com/repos/**/releases*", lambda r: r.fulfill(status=200, body=rel_tier, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}))
    await dl.goto(BASE + "#/download"); await dl.wait_for_timeout(1200)
    # Private testing (config.privateTesting): no build and no release link anywhere on the page, only the way to Discord
    if not await dl.locator("#privateTesting .dc-join").count():
        failures.append("download: the private testing panel or its Discord button is missing")
    if await dl.locator("[data-dl], #vb a[href*='/releases'], #vb a[href$='.zip'], #dlSteps").count():
        failures.append("download: a build is still offered during private testing")
    await dl.close()
    # Without that text the release comes back, and each button names its own system
    dl = await browser.new_page(viewport=size)
    await dl.route("https://api.github.com/repos/**/releases*", lambda r: r.fulfill(status=200, body=rel_tier, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}))
    async def cfg_public(route):
        r = await route.fetch(); c = await r.json(); c.pop("privateTesting", None)
        await route.fulfill(response=r, json=c)
    await dl.route("**/data/config.json*", cfg_public)
    await dl.goto(BASE + "#/download"); await dl.wait_for_timeout(1200)
    labels = sorted([((await b.text_content()) or "").split()[0] for b in await dl.locator(".dl-hero [data-dl]").all()])
    if labels != ["Linux", "Source", "Windows"]:
        failures.append(f"download: a release with Windows, Linux and source zips shows the buttons {labels}")
    await dl.close()
    # Hound ID: a signed staff card must show as verified on its profile (the card is checked as issued, without the extras the page adds)
    hp = await browser.new_page(viewport=size)
    async def hid_json(route, body):
        await route.fulfill(status=200, body=json.dumps(body), content_type="application/json", headers={"Access-Control-Allow-Origin": "*"})
    await hp.route("**/data/staff.json*", lambda r: hid_json(r, {"version": 1, "staff": [HID_CARD]}))
    await hp.route("**/data/records-key.json*", lambda r: hid_json(r, {"keys": [{"id": "fixture-key", "public": HID_PUB, "owner": "test", "since": "2026-12-14"}]}))
    await hp.route("https://api.github.com/users/cardtest", lambda r: hid_json(r, {"id": 4299, "login": "cardtest", "name": "Card Test", "avatar_url": "", "type": "User"}))
    await hp.goto(BASE + "#/profile/cardtest"); await hp.wait_for_timeout(2500)
    vs = (await hp.locator(".kc-profile .vs").first.text_content() or "") if await hp.locator(".kc-profile .vs").count() else ""
    if "Verified" not in vs and "check in this browser" not in vs:
        failures.append(f"hound id: a correctly signed staff card shows {vs.strip()!r} on its profile")
    await hp.close()
    # Sign-in (ADR 0022): hidden until configured; passes signed by a throwaway test key, checked in the browser
    si = await browser.new_page(viewport=size)
    await si.goto(BASE + "#/signin"); await si.wait_for_timeout(900)
    if not await si.locator("#vb .si-prov").count() == 3 or await si.locator("#vb [data-in]:not([disabled])").count():
        failures.append("signin: without a configured Worker the three buttons should show, switched off")
    await si.close()
    si = await browser.new_page(viewport=size)
    async def cfg_auth(route):
        r = await route.fetch(); c = await r.json()
        c["signin"]["auth"] = {"url": "https://hp-auth.test.workers.dev", "passKey": SI_PUB}
        await route.fulfill(response=r, json=c)
    await si.route("**/data/config.json*", cfg_auth)
    await si.route("https://hp-auth.test.workers.dev/**", lambda r: r.fulfill(status=200, body="worker", content_type="text/plain"))
    await si.goto(BASE + "#/signin"); await si.wait_for_timeout(900)
    ed = await si.evaluate("() => crypto.subtle.importKey('raw', new Uint8Array(32), {name: 'Ed25519'}, false, ['verify']).then(() => true, e => e.name !== 'NotSupportedError' && e.name !== 'TypeError')")
    if not ed:
        # Engines without Ed25519 (Chromium before 137) must say so instead of signing anyone in
        await si.evaluate("n => sessionStorage.setItem('hp.signin.n', n)", SI_N)
        await si.goto(BASE + "#/signin/" + SI_GH); await si.wait_for_timeout(900)
        msg = await si.locator("#vb .ga-msg[role=alert]").text_content() if await si.locator("#vb .ga-msg[role=alert]").count() else ""
        if "browser" not in (msg or ""):
            failures.append(f"signin: without Ed25519 the page should say the browser cannot check passes, got {msg!r}")
        await si.close()
        return failures
    await si.evaluate("n => sessionStorage.setItem('hp.signin.n', n)", SI_N)
    for bad, why in [(SI_GH[:-6] + "AAAAAA", "tampered"), (SI_OLD, "expired")]:
        await si.goto(BASE + "#/signin/" + bad); await si.wait_for_timeout(700)
        if not await si.locator("#vb .ga-msg[role=alert]").count() or "signed in" in (await si.locator("#siBadge").text_content() or "").lower():
            failures.append(f"signin: a {why} pass must be refused")
    await si.evaluate("n => sessionStorage.setItem('hp.signin.n', n)", SI_N)
    await si.goto(BASE + "#/signin/" + SI_STEAM); await si.wait_for_timeout(900)
    if "steam" not in (await si.locator("#siBadge").text_content() or "").lower():
        failures.append("signin: Steam pass not shown in the top bar")
    await si.goto(BASE + "#/signin/" + SI_GH); await si.wait_for_timeout(900)
    if await si.locator("#vb .ga-msg[role=alert]").count() == 0 and "signed in" in (await si.locator("#siBadge").text_content() or "").lower():
        failures.append("signin: a pass whose one-time number was used must not be accepted again")
    await si.evaluate("n => sessionStorage.setItem('hp.signin.n', n)", SI_N)
    await si.goto(BASE + "#/signin/" + SI_GH); await si.wait_for_timeout(1200)
    t = (await si.locator("#siBadge").text_content() or "").lower()
    if "signed in" not in t or "test er" not in t:
        failures.append(f"signin: GitHub pass should show the Hound ID in the top bar, got {t!r}")
    if "#/signin/" in si.url:
        failures.append("signin: the pass must not stay in the address bar")
    await si.goto(BASE + "#/signin"); await si.wait_for_timeout(700)
    if await si.locator("#vb .si-prov.in").count() != 2:
        failures.append("signin: GitHub and Steam should show as signed in")
    await si.locator('#vb [data-in="discord"]').click(); await si.wait_for_timeout(700)
    if not si.url.startswith("https://hp-auth.test.workers.dev/start/discord?n="):
        failures.append(f"signin: Sign in with Discord should go to the Worker, went to {si.url}")
    await si.close()
    return failures


async def main():
    total = 0
    async with async_playwright() as p:
        for engine in engines:
            browser = await getattr(p, engine).launch()
            for label, size in [("desktop", {"width": 1440, "height": 900}), ("phone", {"width": 390, "height": 844})]:
                fails = await check(browser, engine, size)
                total += len(fails)
                print(f"{engine:9} {label:8} {'PASS' if not fails else 'FAIL'}")
                for f in fails:
                    print("    - " + f)
            await browser.close()
    sys.exit(1 if total else 0)

asyncio.run(main())
