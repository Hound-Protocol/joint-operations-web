# Changelog

All notable changes to MGSV: Joint Operations. Versions follow [HP-SOP-003](docs/guides/HP-SOP-003-release.md): the **website** has its own line from **Site 1.0.0** (before that it was 0.0.1 to 0.0.41); the **mod** uses tier names; **Bronze 1 (ALPHA)** is the first playable milestone.

## Site 2.6.10 · Redrawn logos · 2026-12-25
- **Logos:** both marks are redrawn with clean edges. The Joint Operations star no longer has gaps or ragged parts, and the Hound Protocol hound has a level jaw. Colours and layout stay the same.
- **Where:** page emblem, header, favicon, Team page, documents, certificates, key cards, avatar pictures and link previews.
- **Source:** the shapes live in `tools/brand/hp_logo.py` and `tools/brand/jo_logo.py`; `tools/brand/build_brand.py` writes every file from them.

## Site 2.6.9 · Silver 1-G and Launcher 0.9.0 on the download page · 2026-12-19
- **Roadmap fix:** the site read only "Status: active" in the roadmap, but the roadmap now says "Status: **Active.**", so the footer and the download page showed Phase 0 (Foundation). The marks are now accepted, and the page shows Phase 2 (Silver 1).
- **Download page, requirements:** "Players" now says two players per session today (16 is the long-term goal), not "Up to 16".
- **Download page:** the release title now shows the launcher version from `site/data/config.json` (`launcher`, now 0.9.0) instead of a fixed "Launcher 0.1.0". The release name and files still come live from GitHub, so they follow the latest release by themselves.
- **Stage and download note:** the stage reads "Silver 1-G · BETA" and the download note no longer says "Silver 1-A is a first test build".

## Site 2.6.8 · Launcher name on the download page · 2026-12-16
- **Download page:** the release title now reads "Launcher 0.1.0" instead of "DDT Launcher 0.1.0". The launcher is no longer called DDT.

## Site 2.6.7 · Community Manager on the Team page · 2026-12-15
- **Team page:** Aaron Zhivkov's card now reads "Community Manager · Security Unit Chief".

## Site 2.6.6 · Linux download label · 2026-12-15
- **Download page:** the Linux zip of a release was labelled "Windows", so a release showed two Windows buttons. It now says "Linux". The Linux tab now tells you to use the Linux zip and run `./jo-launcher` instead of the old Proton drop-in steps.

## Site 2.6.5 · Docs search highlight fix · 2026-12-15
- **Docs search:** opening a search result now keeps its highlighted words when the page is drawn again. The page could be drawn twice within a few milliseconds (for example while the sign-in proof settles); the second draw wiped the marks and the words were already used up. The words now stay with their document until another one opens. Found by the browser tests in Firefox.
- **Tests:** the docs-search highlight check no longer needs its retry to pass on Firefox, Chromium and WebKit, desktop and phone.

## Site 2.6.4 · Preview cache fix · 2026-12-15
- **Link previews:** the preview image URLs of the homepage, every major page and every document now end in `?v=<site version>`. Discord and similar apps keep a preview image by its URL, so links shared before Site 2.5.2 could still show the old card layout. With the version in the URL they fetch the current card. The cards themselves are unchanged.
- **Rule for later:** bump the site version whenever the card template changes, so chat apps refetch.
- **Test:** `tests/prerender_meta_test.py` checks that the image URLs carry the version; it runs in the health check.
- Written as Site 2.5.3 on 2026-12-11; rebased onto Site 2.6.3 and renumbered by Claude.

## Site 2.6.3 · Roadmap synchronization status · 2026-12-15
- **Roadmap:** the Silver 1 panel separates the earlier Packline groundwork, the adopted DDT code and the CI evidence from the runtime tests that are still open. It says plainly that imported code and passing host tests are not proof of live in-game synchronization. Phase percentages still come from the ROADMAP.md checklist.
- **Tests:** the Chromium smoke test checks the new block and its caveat.
- Prepared by ChatGPT as a draft; facts brought up to date and rebased by Claude.

## Site 2.6.2 · Download button names · 2026-12-15
- **Download:** the release files are shown as "Windows" and "Source code", not by file name.

## Site 2.6.1 · Download page tidy · 2026-12-15
- **Download:** the release files use the same buttons as Release notes and All releases. The checksum file is no longer listed as a download (it stays in the release). The "First test build" panel is gone, and the Join Discord button now sits in the first window, under the download.

## Site 2.6.0 · Download opens · 2026-12-15
- **Download:** the page now lists tier releases (`silver-1a`, `bronze-1`), not only number tags, so the first test build appears when it is published. The install steps and the panel say it is an untested first test build and to use a copy of the game folder.
- **Stage:** the site calls the current stage Silver 1-A (BETA), first test build.

## Site 2.5.15 · No donations · 2026-12-14
- **Text:** the project takes no donations (ADR 0039). The guide search no longer maps "money", "donate" and "pay" to funding, and the Team page no longer lists funding among the Administration duties. The site had no donate button.

## Site 2.5.14 · Clearer description · 2026-12-14
- **Text:** the Hound Protocol description on the Team page and the home panel now says what we make: an open-source, non-commercial community making Joint Operations, a multiplayer mod for Metal Gear Solid V: The Phantom Pain.

## Site 2.5.13 · Staff cards verify on profiles · 2026-12-14
- **Fix:** a correctly signed staff card showed "Signature invalid" on its Hound ID profile. The page checked a copy of the card that had extra fields added (picture, name), which were never signed. It now checks the card exactly as issued.
- **Tests:** a signed test card is checked on every pull request. The docs search highlight check waits for the highlight and retries once.

## Site 2.5.12 · New Joint Operations logo · 2026-12-14
- **Logo:** the new Joint Operations logo replaces the old badge: page emblem, favicon, About page, documents, avatar picture and social cards. The vector paths are traced from the supplied picture (`tools/brand/jo_logo.py`) until the original vector file is added.
- **Social cards:** the card background is flat, like the site. The card is also the banner at the top of the GitHub front page, so that changes too.

## Site 2.5.11 · Active phase in the footer · 2026-12-14
- **Footer:** the status line shows the phase the roadmap marks as active (Phase 2, Bronze 1). It showed Phase 0 because that was the first phase with an open item.
- **Tidy-up:** the disclaimer under the menu is easier to read, a decorative halo is gone, the unused chain-of-command code is removed, and the generated `_s` folder is no longer tracked.

## Site 2.5.10 · Routing fix and browser test on pull requests · 2026-12-14
- **Fix:** opening an address that changes only the part after the `#` ran the page router twice. The second run replaced what the first had shown, so a sign-in refusal message and the highlighted match in a document search result disappeared. It now runs once.
- **Tests:** every pull request now runs the browser test in Chromium (before, the browser tests only ran by hand, which is how this went unnoticed).

## Site 2.5.9 · New Hound Protocol logo · 2026-12-14
- **Logo:** the new Hound Protocol logo replaces the old mark everywhere on the site: header and Team page, documents, certificates, key cards, favicon-sized uses, handbook PDFs, social previews and the avatar picture. The look of the site is unchanged.
- **Source:** the vector paths are traced from the supplied picture and live in `tools/brand/hp_logo.py`. They are replaced when the original vector file is added.

## Site 2.5.8 · Flat background · 2026-12-14
- **Background:** the soft blue-green glow behind every page is gone. The stage is now the plain dark background colour. Nothing else about the look changed.
- **Team page:** the Security Unit Chief description is shorter and plainer.

## Site 2.5.7 · Security Unit Chief on the Team page · 2026-12-14
- **Team page:** Aaron Zhivkov, Security Unit Chief, is listed with a portrait and a short description. He is also listed under the Administration department.
- No change to the look: the existing member card is used.

## Site 2.5.6 · Handbook PDF footer · 2026-12-14
- **Handbook PDFs:** the "Current version" link in each PDF footer now shows the public site address. It used to show the local address the PDFs are rendered on (`127.0.0.1`).
- No change to the look.

## Site 2.5.5 · One name for the first milestone · 2026-12-14
- **Wording:** the Download, Sessions, Contribute and Team pages say Bronze 1 (ALPHA) or "the first playable Bronze build" instead of the old name 0.1. The Download page progress line now reads "Roadmap: x of y tasks done".
- No change to the look and no change to behaviour.

## Site 2.5.4 · Test kits closed · 2026-12-13
- **Download page:** the test-kit (probe) panel is closed. It no longer lists kit files, steps or pre-releases. It now says that Bronze 1 (Alpha) is currently being built and points to Discord for progress. The "Still open" probe list and its `probesOpen` setting are removed.
- **Sessions page:** the first-time banner no longer links to Releases. It says there is nothing to install yet and points to Discord.
- No change to the look: existing panel, note and Discord button styles only.

## Site 2.5.3 · First-time install banner · 2026-12-12
- **Sessions page:** a note at the top asks first-time players to download the one-time installation package (links to Releases until the installer is published). "Hide" is remembered in that browser only.
- No change to the look: existing note and button styles only.

## Site 2.5.2 · Shared social previews · 2026-12-10
- **Social previews:** the homepage, every document preview and every major website-route preview now use the same official card layout. Hound Protocol (mark and wordmark) anchors the top-left; Joint Operations (mark and wordmark) sits at right-middle. The top-right reference is right-aligned, and the footer reference/category align to their respective outer edges.
- **Renderer correction:** the shared preview card template now preserves literal CSS braces safely; added a regression check for the dual-brand placement and left/right alignment. This addresses the failure in the Pages preview-generation step.
- **Stage messaging:** the website configuration now identifies the current milestone as Bronze 1 (ALPHA), and describes the download and sessions states without the retired 0.1 version label.

## Site 2.5.1 · Download page shows Bronze builds · 2026-12-08
- **Download page:** it now recognises tier releases (`bronze-1`, a hotfix `bronze-1a`, a fixed build `bronze-1-v<version>`, ADR 0028) and ranks them above every old probe, so the newest Bronze build is the one shown, with "Bronze · ALPHA", "Current build" and "release notes". Until a Bronze build is published the page looks exactly as before. Old probe releases stay on GitHub.
- No change to the look.

## Site 2.5.0 · Security fixes (CodeQL) · 2026-12-08
- **Router:** an unknown or inherited name in the address (`#/constructor`, `#/__proto__`) is no longer looked up as a view; only the site's own views run. Such addresses show the menu, as any unknown address did.
- **Markdown renderer:** lines that begin like an HTML tag or comment are skipped by a simpler test that cannot be fooled by a missing `>` or `-->`. The renderer still escapes all text and never emits raw HTML.
- **Escaping:** `esc()` is written as the standard chain of replacements (same output as before), so code scanning recognises it.
- No change to the look or to any page's content.

## Site 2.4.4 · Probe 5-1A retired · 2026-12-05
- **Download page:** Probe 5-1A (Workbench 0.9.1) is no longer kept open; the page offers only the newest probe, 6-2A. Its release stays on GitHub.

## Site 2.4.3 · Probes kept open · 2026-12-05
- **Download page:** a probe whose results are still coming in stays offered below the newest one (*Still open*), with its two files and a one-line note. `probesOpen` in `site/data/config.json` lists them; Probe 5-1A is kept open next to Probe 6-0A.
- **GitHub checks:** pull requests run only the short health check. The browser tests in three engines run when started by hand.

## Site 2.4.2 · One-file kits · 2026-12-05
- **Download page:** from Probe 5-1A the test kit is one file per system. The page offers **Windows · .exe** and **Linux · jo-workbench**, with plain steps (no unzipping), and still shows the zips of older probes.

## Site 2.4.1 · Probe versions · 2026-12-04
- **Download page:** reads the new kit versioning. A fixed build of a probe (tag `probe-<probe>-v<Workbench version>`) is shown as *Probe 5-0C · Workbench 0.8.1* and wins over the probe's first build. Kit owners from Probe 5-0C on are told to press **Update now** in the Workbench instead of downloading again. The page offers only the kit zips, not the program files that updates use.

## Site 2.4.0 · Sign in · 2026-12-04
- **Sign in with GitHub, Steam or Discord** ([ADR 0022](https://github.com/Hound-Protocol/Joint-Operations/blob/main/docs/decisions/0022-sign-in-returns.md)): a new **Sign in** page (from Profile, or `#/signin`). **GitHub** is your Hound ID: your card shows in the top bar as *Signed in*, without the SSH steps. **Steam** and **Discord** are player and community identities and open nothing on the contributor side. Contracts are still claimed on GitHub with `/claim`, and *Prove it's you* stays as the way to prove a Hound ID without signing in.
- **How it works:** a small Cloudflare Worker, `hp-auth` (`tools/hp-auth`), confirms the account and sends back a pass signed with its own key, valid for 12 hours, which this tab checks in the browser and keeps in session storage only. It asks GitHub and Discord for nothing beyond who you are and withdraws that access straight away; Steam shares only your Steam ID. The Worker keeps no storage and no logs, and the site's security policy for data is unchanged.
- Sign-in stays switched off until the Worker's address and public key are set in `signin.auth`; the page says so meanwhile.
- Tests: `tests/auth_test.mjs` (the Worker, with GitHub, Discord and Steam faked) in Checks, and sign-in passes, refusals and the start of a sign-in in all three browser engines.

## Site 2.2.1 · Report channel · 2026-12-03
- The probe steps on Download now send report zips to **#probe-reports** on Discord, the new channel for them.

## Site 2.2.0 · Probing phase · 2026-12-03
- **Probe section on Download:** a panel between the release status and the install steps offers the newest test kit (a *Probe*, such as Probe 3-0B) for Windows and Linux, with its four steps, the Join Discord button for sending reports, and links to its notes and checksums. It reads the newest `probe-*` pre-release from GitHub, so it updates itself when a probe is published. Probes are test kits, not game releases: the 0.1 status above stays as it was.

## Site 2.1.1 · Clean sweep · 2026-12-03
- **The old sign-in is gone from the code too:** the relay was deleted on Cloudflare and the GitHub App *Hound ID Sign-in* removed, so the site's dormant sign-in, guest pass and clearance-gate code (about 1,100 lines, including `19h-guest.js`) is removed. What stays is the Hound ID core (cards, access rules, certificates) and the top-bar messages.
- Old guest pass links (`#/GC-…`) now open the main menu.
- The security policy note in the page now names only GitHub and Discord.

## Site 2.1.0 · Proof, not trust · 2026-12-03
- **"This is me" is gone:** anyone could type anyone's GitHub username, so a remembered name proved nothing. Every looked-up card now says **Not proven**, and the top bar shows a card only once it is proven.
- **Prove it's you:** on your card, **Prove it's you** gives a one-time challenge and the command to sign it with an SSH signing key on your GitHub account. Paste the signature and the browser checks it against GitHub's public key list; only the account's owner can pass. The proof lasts for that tab (at most 8 hours). Your private key never leaves your computer, and there is still no server.
- Anything stored by Site 2.0.0's "This is me" is deleted on the first visit.

## Site 2.0.0 · GitHub is the login · 2026-12-03
- **No more sign-in:** a Hound ID is now simply your **GitHub account** ([ADR 0021](https://github.com/Hound-Protocol/Joint-Operations/blob/main/docs/decisions/0021-github-is-the-login.md)). The sign-in window, guest passes, the LV1 clearance window and the Cloudflare relay are gone. The site runs no server and holds no secret; its security policy now allows only GitHub and Discord.
- **Hound ID lookup:** Profile asks for a GitHub username and shows that account's card (a signed staff card, the owner card or a member card), certificates, contracts and what its clearance opens. **This is me** remembers your username in this browser to show your card in the top bar; **Forget me on this browser** removes it. It proves nothing and opens nothing, and the page says so.
- **Claiming on GitHub:** contract cards that are published as GitHub issues show **Claim on GitHub**: it copies `/claim` and opens the issue. The claims workflow assigns you. The board asks GitHub again every two minutes while it is open and redraws when a claim, review or completion changes.
- **Restricted documents on GitHub:** the Library's Staff, Leads and Administration drawers show **Open on GitHub**. GitHub opens the private repositories to the members of the right team.
- **Removed:** the relay row in Options, the relay tests and the relay's code. The handbooks, privacy page and sign-in setup are updated in the mod repository.
- **Roadmap:** this release's base detail is a gull gliding across the base every few minutes, drawn by CSS alone.

## Site 1.8.0 · Own quarters · 2026-10-25
- **The website has its own repository:** the site code, build tools, tests and this changelog moved to [joint-operations-web](https://github.com/Hound-Protocol/joint-operations-web). The [Joint-Operations](https://github.com/Hound-Protocol/Joint-Operations) repository is for the mod itself: its documents, research, handbook and project records.
- **New address:** https://hound-protocol.github.io/joint-operations-web/. The old address forwards every page to the same page here, keeping links in Discord and elsewhere working.
- **Organization documents moved to Hound Protocol:** Team, Governance, Departments and Grades, the Code of Conduct, Brand and decisions 0009, 0013, 0015 and 0016 apply to every Hound Protocol project, so they now live on the [Hound Protocol website](https://hound-protocol.github.io/hound-protocol-web/docs.html). The Team page links there.
- **Records moved:** contracts, contributor records, certificates, infractions, staff and the library and handbook indexes now live in the mod repository's `data/` folder. The site reads them at build time, and redeploys every three hours so document changes reach it without a site release.

## Site 1.7.1 · Back to the mod · 2026-10-25
- **Projects moved to the Hound Protocol website:** the *Our projects* section and the new description from 1.7.0 belonged on [Hound Protocol's own website](https://hound-protocol.github.io/hound-protocol-web/), not here. They are removed from this site's Team page, main menu, README, team document and organization profile guide, which describe Hound Protocol as before. The Hound Protocol website now shows our first video game (coming soon) and the two multiplayer mods.
- **Roadmap:** this release's base detail is a lifebuoy hung beside the bollards on the south dock, drawn by CSS alone.

## Site 1.7.0 · Three projects · 2026-10-24
- **Hound Protocol's projects:** the Team page has a new **Our projects** section. **Our first video game** leads it, as Hound Protocol's main project: an original, atmospheric offroad trucking game set in a world of our own, *Coming soon*, its name still classified. Then the two multiplayer mods: **MGSV: Joint Operations** (in development, 0.1 first) and **Lost Planet 2 multiplayer** (planned, after Joint Operations).
- **New description everywhere:** *A community-focused organization that builds ambitious projects: two multiplayer mods, and our first video game, coming soon.* It is on the Team page, the main menu, the README, the team document and the suggested GitHub organization profile ([team](docs/team.md)). The mods stay free and non-commercial; Hound Protocol is not a company or a studio yet.
- **Roadmap:** this release's base detail is a tanker crawling across the south sea with its stern light on, drawn by CSS alone.

## Site 1.6.0 · Open channel · 2026-10-24
- **Join Discord button:** documents about the Discord server now carry a **Join Discord** button under their opening lines: about a third of the page wide, centred, in Discord's blurple with a pressed-button edge and a light sweep. It opens our invite in a new tab. In the Handbook: the Discord Member Guide (HP-GDE-008), Discord Administration (HP-SOP-008) and the Community and Moderation Policy (HP-POL-005); in the Library: the Discord Blueprint.
- **Animated icon:** a chat bubble whose three dots type and whose signal pulses, drawn in code. It is our own design, not Discord's logo, so it needs no permission and no image file. Animation stops with Calm mode or reduced motion. Printed sheets and PDFs show the invite address instead of the button.
- **For writers:** put the line `<!-- hp:join-discord -->` in any document to place the button there. GitHub hides the line ([HP-GDE-005](docs/guides/HP-GDE-005-documentation-style.md)).
- **Roadmap:** this release's base detail is the V of a patrol boat's wake off the east platform, drawn by CSS alone.

## Site 1.5.0 · Bearing · 2026-10-24
- **Position marker:** the browser's scrollbar was nearly invisible against the frame, so an orange marker now rides beside the right-hand ruler, like a depth gauge on a Metal Gear radar. A chevron points at the ruler with how far down the page you are (000 to 100), and an orange line fills the track above it. It turns green at the end of the page.
- **It stays out of the way:** the marker sits just left of the ruler, never over its lines, between the corner brackets and below the section bar's line. It hides when the page fits on screen, shows only the chevron when the margin is narrow, and stays hidden on phones and when the margin is too narrow for it (below about 1100 pixels wide). It takes no clicks, and screen readers skip it.
- **Roadmap:** this release's base detail is a low fog bank drifting along the horizon, drawn by CSS alone.

## Site 1.4.0 · Two doors · 2026-10-24
- **Choose a zone first:** the Docs tab now opens on two large buttons, **Library** and **Handbook**, each with its own colour (steel blue and gold), texture (brushed steel drawers and woven binding cloth), icon (a filing cabinet and a ring binder), document count, a line on what it holds and a clear **Open** bar. Picking one switches to that interface. Direct links to a document still open it straight away; the Library's own address is now `#/docs/library`.
- **Zone buttons inside:** at the top of the Library and the Handbook, the two zones are now raised buttons with the same icons, textures and colours, a **Switch →** label on the other zone and *You are here* on the current one. A tester found the old flat panels easy to overlook.
- **Roadmap:** this release's base detail is a pair of mooring bollards on the command platform's south dock, drawn by CSS alone.

## Site 1.3.1 · Clear path · 2026-10-24
- **Wording:** the clearance windows now say *Actions such as claiming a contract, downloading a build or joining a session need a higher clearance*, instead of "acting, such as …". Guest pass requests are described as a 24-hour pass, usually LV3, since LV7 picks the level when approving.
- **Buttons:** in the clearance windows, **Sign in with GitHub** spans the top, with the two other choices side by side below it, instead of one button wrapping onto its own line. On phones they stack.
- **Firewalls and privacy tools:** when Portmaster, uBlock Origin, Pi-hole or a similar tool blocks the sign-in relay, sign-in, guest passes and the LV7 desk now say so and name the address to allow, instead of a bare network error or "the sign-in window was closed". **Options → Sign-in relay** says the same. The Website Handbook lists every address the site needs, with Portmaster steps ([HP-GDE-015](docs/guides/HP-GDE-015-using-the-website.md), section 7).
- **Sign-in for everyone:** the setup guide said to make the GitHub App installable *Only on this account*. That lets only Hound-Protocol members sign in: everyone else gets GitHub's 404 page. The guide now says **Any account** (Make public), and why that is safe ([sign-in setup, section 2](docs/signin.md)).
- **Roadmap:** this release's base detail is a green channel buoy, bobbing south-west of the command platform and flashing every four seconds, drawn by CSS alone.

## Site 1.3.0 · Guest Pass 2.0 · 2026-10-24
- **Short pass links:** guest passes are numbered GC-00001, GC-00002 and so on. A link is the site plus the number and a 6-character secret, for example `…/#/GC-00001-7KQ4XW`, about 15 characters instead of 120. The secret stops anyone from claiming a pass by guessing the next number.
- **Four clearances:** **LV2** Guest Pass (every section, no restricted documents), **LV3** Guest Pass (Staff), **LV5** Guest Pass · Low Clearance (Staff and Leads), **LV6** Guest Pass · High Clearance (Staff, Leads and Administration).
- **Claim by name, on one device:** opening a link shows *You have been granted temporary clearance via Guest Pass* with the clearance. The recipient writes their name (required, for the pass index) and presses **Claim**. Their credential then rises in the middle of the window, with the sign-in reveal. The pass is bound to that browser by a key that can never be read out, and every request is signed with it. Anyone else opening the link is told *This pass is already in use by …*.
- **24 hours, with extensions:** a pass runs 24 hours from the claim. An hour before the end, the guest is warned and can **Request 24 h extension**. Only one request waits at a time, and only LV7 can approve it.
- **The LV7 desk:** live passes on the left (**New code**, **Revoke**, **Clear**), visitor requests and extension requests on the right (approve a visitor at LV2, LV3, LV5 or LV6). Below them, the **History** of every pass ever issued: to whom, which level, when it was claimed, extensions, and whether it is active, never claimed, ran out of time, was revoked (by whom) or was ended by its holder. **Forget** removes a finished pass from the history on request.
- **Visitor requests** are bound at once to the requesting browser, so an approved pass opens there by itself.
- **Security:** the relay checks every signature and its time (2-minute window), opens only the repositories the pass's level allows, keeps codes only as an HMAC, and names are cleaned. 53 relay checks run on every pull request, and the whole flow was tested end to end in browsers. Passes from before this release stop working.
- **Needs the relay update:** deploy the new `worker.js` (relay version 4). For LV5 and LV6 passes, add `GUEST_REPOS` and install the GitHub App on `hp-leads` and `hp-admin` ([sign-in setup, section 6](docs/signin.md)).
- **Roadmap:** this release's base detail is a cloud's shadow drifting slowly across the sea, drawn by CSS alone.

## Site 1.2.0 · Stay signed in · 2026-10-24
- **Keep me signed in on this device (24 h):** a new box in the sign-in window, off by default. Ticked, your sign-in is shared by every tab on that browser until the 24 hours run out. Signing out in one tab signs you out in all of them. Leave it off on shared or work computers. Your Profile shows which kind of session you have.
- **Privacy and sign-in docs** explain where the sign-in is kept in each case ([privacy](docs/privacy.md), [sign-in](docs/signin.md)).
- **Roadmap:** this release's base detail is a fishing boat's lantern bobbing on the horizon, drawn by CSS alone.

## Site 1.1.0 · Open to read · 2026-10-24
- **Every section is readable at LV1:** Download, Sessions, Contribute and Mods no longer sit behind *No access*. Visitors can read everything public; restricted documents keep their own clearance.
- **Acting needs LV2:** claiming a contract and downloading a build (and, later, joining a session) open a small **LV2 needed** window with **Sign in with GitHub** and **Request a guest pass**. Claiming still needs a GitHub sign-in, because a claim carries your account.
- **Welcome window:** it now says you can read every section, and that acting needs a higher clearance.
- **Fix:** pressing Esc in a window (welcome, sign-in, guest pass) closed it and also sent you back to the main menu. Now Esc closes only the window.
- **Download page:** it now says Joint Operations includes no game files and has no connection to Konami.
- **Roadmap:** this release's base detail is a red warning light on the windsock mast, blinking by CSS alone.

## Site 1.0.0 · Two version lines · 2026-10-24
- **The website has its own version line.** This release is **Site 1.0.0**, tagged `site-v1.0.0`. It follows 0.0.41, and those older tags stay as they are. From now on, **0.1** means only the mod's first playable build. Website releases are never marked *Latest* on GitHub, so Latest always points at a mod build. The top bar reads *Site 1.0.0 · build · commit · Mod 0.1 in development* ([HP-SOP-003](docs/guides/HP-SOP-003-release.md)).
- **View Profile:** the profile button now carries its words.
- **Phones:** the top bar fits a phone. It keeps the messages, the profile button and a compact credential (picture and level); the version moves to Options.
- **Relay health:** the relay reports its version at `/health`. **Options → Sign-in relay** shows whether it is up to date, and LV7 gets a message when it is behind the site.
- **One GitHub call fewer per visit:** the site no longer fetches recent commits (nothing has shown them since the Dev Log became a document). Visitors on shared networks reach GitHub's limit of 60 calls an hour later.
- **Content Security Policy:** only the site's own script files run, and data comes only from GitHub, the sign-in relay and Discord. The old-browser check moved into its own file, and broken pictures are handled without inline code.
- **Accessibility:**
  - Screen readers hear the new section's name instead of the whole page.
  - Focus moves to the new heading when you switch sections.
  - Windows keep keyboard focus inside them, and the page behind is out of reach.
  - Small text in the LV7 red and LV0 grey is lighter, so it reaches 4.5:1 contrast.
- **Tests:**
  - The relay's 23 checks (passes, requests, clearing, health) run on every pull request.
  - Each run saves screenshots of key screens, desktop and phone, as a **screens** artifact.
  - A version change now also fails the checks when its changelog section is missing.
- **Roadmap:** this release's base detail is a radar sweeping on the comms mast. It is drawn with a CSS animation, so it costs no script per frame.

## v0.0.41 · Messages that clear · 2026-10-23
- **Message timer:** when you open Messages, a thin bar under each message starts running out. When it empties (20 seconds), the message clears itself.
- **One clearance message:** right after sign-in, the site briefly shows LV2 while GitHub confirms an owner card or a staff card's signature is checked. Clearance messages now wait until that is settled, so you are told only the clearance Hound ID actually granted.
- **Guest pass panel:** when the sign-in relay still runs older code, the panel now says so plainly: the pass list, Revoke, Clear, Clear all and requests need its update. It no longer shows the misleading "This guest pass is not valid".
- **Roadmap:** this release's base detail is steam rising from two vents on the command platform.

## v0.0.40 · Start here · 2026-10-23
- **About is shorter:** the session steps and the FAQ are gone from the page. Under the introduction there is one set of **Start here** buttons: a big **Overview** on top, joined like a triangle to **Can I Contribute?**, **Linux and Proton** and **Using the Website** beneath it. Each has its own colour, icon and hover light.
- **FAQ is a document:** [Frequently Asked Questions](docs/faq.md) in the Library's Project drawer, with every answer from the About page plus how a session works. "Does it touch Konami's servers?" became "Is it connected to Konami?" (no, it is an independent fan project).
- **Roadmap:** this release's base detail is a red warning light blinking on the tip of every crane.

## v0.0.39 · Clearance at the door · 2026-10-23
- **Everyone starts at LV1:** visitors hold a temporary LV1 pass. About, Roadmap, Team, Documentation and Options are open. Download, Sessions, Contribute and Mods show **No access** over a blurred page, with **Sign in with GitHub** (LV2 at once) and **Request a guest pass**. Profile (to sign in) and Verify (to check a certificate) stay open.
- **Welcome window:** on each visit, a visitor is told, over a blurred page, that they are on restricted clearance and what that means. It stops once the browser has signed in with GitHub.
- **Guest pass requests:** a visitor asks with their name, which cannot be blank, at most once a minute. LV7 sees the requests on the right half of the guest pass panel, with **Approve** and **Decline**. An approved pass opens in the visitor's browser by itself, with no link to send.
- **Guest pass window:** **Grant Guest Pass** opens a window straight away, titled "You have been issued a temporary guest pass", showing the whole link with a Copy button that always works. **Copy link** on a pass opens the same window.
- **Shorter links:** a pass is now about 32 characters (`#/g/…`) instead of about 120. Older links still work.
- **Clear any pass:** LV7 can clear a live pass (it is revoked at once) or every pass with **Clear all**.
- **Top bar:** **messages** (clearance changes, guest passes, requests; LV7 is told about new requests), the **gear** for Profile details, and the access credential, which is no longer a button. Visitors see *Visitor · LV1*.
- **Sign-in lasts at most 24 hours** at every level; then you sign in again.
- **Profile:** **Sign out** is a square on the left, reading "Sign out of clearance".
- **About:** the figures strip is gone.
- **Relay update needed:** requests, short passes and clearing live passes need the new `worker.js` and the KV storage ([sign-in setup, section 6b](docs/signin.md)).
- **Roadmap:** this release's base detail is a slow sonar ring pulsing out from the command platform.

## v0.0.38 · Classified · 2026-10-23
- **Classification on Library documents:** a stamp in the middle of every Library document's header (not the Handbook) shows how it is classified. Public documents are **Not classified** (green). Documents for LV3 to LV5 are **Classified · Low clearance** (amber). Documents for LV6 and LV7 are **Classified · High clearance** (red, double frame). Under the header line, a classified document warns you not to share it, or anything in it, with anyone below the lowest level it is classified for.
- **The Dev Log is a document:** it lives in the Library's Project drawer as [docs/devlog.md](docs/devlog.md), next to the Changelog, and is updated regularly. The Dev Log zone and its data file are gone; Documentation is back to two zones, Library and Handbook. Old `#/devlog` links open the document. The release procedure, the website guides and the knowledge map are updated.
- **Roadmap:** this release's base detail is a lit window on the command platform.

## v0.0.37 · Steady drawers · 2026-10-23
- **Top bar:** the sign-in badge is now a small access credential. It shows your GitHub picture, your name over "Access Credential" and your card, and a large level number, with an edge and texture in your level's colour. Signed out, it reads **Sign in · Hound ID · GitHub**.
- **Library drawers keep their size:** an open drawer no longer slides sideways. It keeps exactly the same frame as the closed ones, with its colour edge drawn inside (layout stability rule).
- **Docs always opens on the Overview,** whether it is your first visit or you have been there before.
- **The Handbook always opens on its folders,** with "Select a folder to display content" beneath them. Click a folder to lay out its sheets. **Return to Handbook Library** still brings you back to the folder you came from, and the filter opens the folder that matches.
- **Opening a sheet** takes 1 second in all, in one continuous motion: the sheet glides to the middle and zooms straight into the reading view, without the pause.
- **About:** the "Konami servers touched" figure is gone; three figures remain.
- **Roadmap:** this release's base detail is a shooting star crossing the night sky now and then.

## v0.0.36 · Dev Log moves into Documentation · 2026-10-23
- **Dev Log is part of Documentation:** it no longer has its own tab. Documentation now has three zones, **Library**, **Handbook** and **Dev Log**, and the Docs tab stays lit in all three. Old `#/devlog` links still open it. [HP-GDE-015](docs/guides/HP-GDE-015-using-the-website.md) is updated.
- **Cards:** they read **Access Credential** instead of Security card. The chip is gone, so a card without a picture is plain, and the Hound Protocol logo in the background is more pronounced.
- **README:** the About section now just says it is a multiplayer mod, and that Hound Protocol and Joint Operations have no connection to Konami. The details are in the documentation.
- **Roadmap:** this release's base detail is an orange pennant waving on the command platform.

## v0.0.35 · Field manual · 2026-10-23
- **Tester's Field Manual ([HP-GDE-020](docs/guides/HP-GDE-020-testers-field-manual.md)):** the hands-on guide for anyone asked to test. It covers the testing loop and test charters; what to click in every website section and what to try to break there; a pinch list (input, timing, navigation, screens, keyboard, slow network, browsers); and benchmarking the website with Lighthouse and Core Web Vitals. For the game from 0.1, it adds what to click, how to pinch it, frame rate and 1 % lows with MangoHud, PresentMon or CapFrameX (always against a no-mod baseline), three standard network profiles, soak tests, a results template and how to test responsibly. The [Quality Guide](docs/guides/HP-GDE-004-quality-testing.md), Reporting a Problem, the knowledge map and the README point to it. In the Handbook filter, `test`, `benchmark` and `performance` find it.
- **Handbook:** opening a sheet is twice as fast, pause included.
- **Handbook sheet bar:** a **Return to Handbook Library** button on the right, in gold on a gently textured plate, brings you back to the Handbook with the sheet's folder open. The other buttons keep their place and get colour codes: Download PDF orange, Print blue, View on GitHub silver.
- **Handbook view:** opening a sheet moves the view so the **Documentation · Handbook** heading sits on the top line of the page. Only the scroll position changes, not the layout.
- **Update notice:** the blinking square is now two arrows turning in a circle, one turn every 2 seconds (still when motion is off).
- **Roadmap:** this release's base detail is a supply drop: every half minute a crate floats down on a parachute onto a built platform.

## v0.0.34 · Deploy hotfix · 2026-10-23
- **Website deploys again:** v0.0.32 and v0.0.33 did not reach the website. The deploy installed its PDF browser from Ubuntu's package mirror, which stalled, and each new release cancelled the stuck one. The Handbook PDFs are now made in Playwright's ready-made image, as the checks already are, with a time limit. This release brings v0.0.32 and v0.0.33 live.
- **Broken-main incidents close themselves:** when the checks pass on `main` again, the open *incident: broken main* issues are closed with a link to the green run. #44 and #46 (mirror timeouts this morning) are closed.
- **Roadmap:** this release's base detail is a searchlight slowly sweeping the sea from the command platform.

## v0.0.33 · Opening a sheet · 2026-10-23
- **Handbook:** opening a sheet is one smooth move. The other sheets fade, the chosen one glides to the middle of the screen, the Handbook controls fade, a short pause, then it zooms up into the reading view, which grows in from the same spot. Calm mode and reduced motion open it at once.
- **Roster:** every card holder is on the Team page's roster, the owner included: the owner's LV7 card comes from owning the GitHub organization until a signed card exists.
- **Roadmap:** this release's base detail is a line of lamps along every bridge, with a light running out from the command platform.

## v0.0.32 · Board hotfix · 2026-10-23
- **Contract board:** the five fields fit side by side in the shared frame again, instead of running off the right edge (a side effect of the layout stability rule in v0.0.29). Narrow screens scroll the board sideways.
- **Column headers line up:** title, description and progress bar sit at the same height in every field.
- **Cards:** "Acceptance criteria" is now **Done when**, so it fits on narrow cards.
- **Profile:** Access granted and Access restricted are information only now: they name each restricted area but no longer list its documents, which open from the Library.
- **Handbook:** the Guides folder now reads **All guides relevant to the Joint Operations Platform**.
- **Sign-in:** the GitHub window is now as small as its sign-in allows (400 × 540), centered, without toolbars. Browsers do not let a page hide or minimize a window; once you have authorized the app, GitHub answers at once and the window closes by itself.

## v0.0.31 · Certificates · 2026-10-23
- **Certificates of service:** a signed summary of someone's work for the project, for an employer, a school or a portfolio. It lists every completed contract, grades per field, the overall grade, clearance and the AI tools credited, with an optional statement. Anyone can check it at `#/verify/HPC-NNNN`: the page checks the certificate's signature and every record on it, in the browser, and a single changed line breaks the check. It prints or saves as PDF on A4. Certificates are listed on Verify and on the holder's Profile ([ADR 0020](docs/decisions/0020-certificates-of-service.md)).
- **Records tool:** `records.py certify` and `certificate-revoke`; `verify` now checks certificates too. Signed bytes are sorted at every depth, the same in Python and on the website.
- **Handbook:** the Procedures folder now reads **How Joint Operations handles the process**.
- **Roadmap:** this release's base detail is a red warning beacon blinking on top of the comms mast.

## v0.0.30 · Rules & Standards · 2026-10-23
- **Completes v0.0.29:** the last part of v0.0.29 was left out of its release by a timing problem in our merge script. It is in this release: claiming from contract cards, all work on the board, the How to Contribute guide and Handbook previews, the new clearance colours, the clearance cards for visitors, and the slim update strip. The merge script now waits until GitHub has registered the latest commit before merging.
- **Handbook:** the Policies folder now reads **Rules & Standards**.
- **Guest passes for every LV7:** any organization owner can grant and manage passes, not only the first owner. The Profile lists passes as **Active**, **Expired** and **Revoked**, with who granted each; expired and revoked ones can be deleted one by one or with **Delete expired**. Records are kept 30 days after a pass ends. Needs the new relay code.
- **Roadmap:** this release's base detail is navigation lights on the helicopter: red and green steady, a white tail light blinking.

## v0.0.29 · Roster and bans · 2026-10-23
- **Handbook folders:** guides, policies and procedures sit in three colour-coded kraft folders. Click one and its sheets fly out and lay themselves down; click another and they fly back into their folder before the next one opens. Filters and search still work across all three.
- **Sign-in window:** signing in opens a centered window in the site's own design that explains the three steps, waits for GitHub, and says **Access granted** before your keycard rises. GitHub itself opens in a small window centered over the site (GitHub cannot be shown inside another page).
- **Sign out:** a larger button at the foot of your Profile, and it asks first: "Are you sure you want to log out?"
- **Guest passes:** the owner's Profile lists live passes with **Revoke pass**; a revoked guest sees a small window telling them, within a minute. Needs a KV store on the relay ([setup](docs/signin.md)).
- **Bans (LV0):** banned GitHub accounts are refused at sign-in and see *Access revoked · LV0*. One ban covers linked GitHub, Discord and Steam accounts; no IP bans. New: [HP-SOP-012 Banning an Account](docs/guides/HP-SOP-012-bans.md) and [ADR 0019](docs/decisions/0019-bans-across-accounts.md).
- **Roster:** the Team page lists everyone with a signed card, grouped by clearance, as keycards. Member cards (LV2) can now be issued too.
- **About:** the session diagram is gone; the introduction is centered.
- **Contribute:** the "How it works" panel is gone. The button opens the new [How to Contribute](docs/guides/HP-GDE-019-how-to-contribute.md) guide, the contribution guidelines, which link to Can I Contribute first.
- **Handbook previews:** hovering or focusing any button that opens a Handbook document shows a small preview of it, as wide as the button.
- **Claim on the website:** every contract card has a **Claim** button. Signed in with GitHub, you claim it from the card; the relay asks GitHub who you are, records the claim, and you appear in the card's expandable **Contributors** list straight away. **Unclaim** asks first. Banned accounts cannot claim. Needs the relay's KV storage ([setup](docs/signin.md)).
- **All work on the board:** every piece of work, the owner's and AI-assisted work included, goes on the contract board when it starts and is checked off when done (`tools/work.py`). Each card lists who is working on it or who completed it, with any agent named. Releases fail their check if no work was checked off. The current foundation work (F01 to F08) is on the board.
- **Clearance colours:** LV0 grey and inactive, LV1 slate, LV2 silver, LV3 green, LV4 cyan, LV5 orange, LV6 violet with a banded edge, LV7 blood red on black. Guest passes keep the gold ribbon.
- **Signed out:** under the sign-in card, every clearance card is lined up with a line on what it opens, and three short points on how clearance works.
- **Update notice:** now a slim strip that slides into the top bar, centered, with Reload and a close button.
- **Layout stability:** every section uses the same width, so nothing grows or shrinks when you switch; the smoke test checks it ([HP-GDE-012](docs/guides/HP-GDE-012-website-maintainers.md)).

## v0.0.28 · Keycards · 2026-10-23
- **One card per clearance:** every level has its own card. LV1 a grey day ticket with punched edges, LV2 brushed silver, LV3 a green contract network, LV4 a blue inspection grid with a QA seal, LV5 orange circuit traces, LV6 red with a hazard edge and embossed frame, LV7 black and gold with a moving foil sheen. Guest passes use the LV3 card with the gold 24-hour ribbon.
- **Sign-in reveal:** right after you sign in or open a guest pass, your card rises and fades in from below, every credential is scrambled and clears left to right into your details, and the level counts up to yours. Calm mode and reduced motion skip it.
- **Guest passes:** a clear message instead of "Failed to fetch" when the relay is not reachable or still runs older code.
- **Profile:** spacing fix in Access restricted for the highest card.

## v0.0.27 · Guest pass · 2026-10-23
- **Owner card (LV7) from GitHub:** if GitHub confirms you own the Hound-Protocol organization, your Profile shows an Owner card, LV7, "Confirmed by GitHub". It needs the sign-in app's read-only Members permission ([setup](docs/signin.md#5-owner-card-lv7-from-github)). No file can fake it.
- **Guest passes:** the owner (only the owner, checked by GitHub through the relay) can **Grant Guest Pass** on the Profile: a link that gives LV3 (Staff) access for 24 hours, no account needed. The guest gets a gold guest card with the time left; the relay signs and checks the pass and reads the Staff documents for them. A pass cannot be extended ([setup](docs/signin.md)).
- **Update notice:** when a new release goes live while the site is open, a small notice slides in at the top and offers to reload.
- **Search by name or content:** a switch under the search in the Library and the Handbook. Name (the default) searches numbers and titles; Content searches what the documents say.
- **Fix:** opening a guide from the Handbook no longer highlights words, and one- or two-letter words are never highlighted.
- **CI:** browser tests now run inside Playwright's own image, so a slow Ubuntu package mirror can no longer stall a release.
- **Roadmap:** this release's base detail is a windsock beside the command helipad.

## v0.0.26 · Clearance · 2026-10-23
- **Sign-in is live** with the new GitHub App **Hound ID Sign-in**, owned by the Hound-Protocol organization ([setup](docs/signin.md)).
- **Clearance in the Library:** a line above every document says **Access granted** and its level: LV1 (public) for the public repository, LV3 to LV6 for restricted documents. New **Staff**, **Leads** and **Administration** drawers hold the restricted documents, read from the private repositories with your own sign-in. Above your clearance, the drawer is locked and the document shows as a greyed-out draft behind an **Access denied** screen with the level required and a way to contact Administration. Handbook sheets carry the clearance line too.
- **Profile:** the row of document areas is replaced by **Access granted** and **Access restricted**: every level's rights from ADR 0011, split at your clearance, with your restricted documents listed under the level that opens them and planned rights marked as such.
- **Keycard:** a larger photo with frame corners, a light sweep across the card, and a glow in the level's colour.
- **Tamper-proof clearance:** a staff card raises your level only after its signature checks out in your browser, so an edited `staff.json` cannot grant anything. Staff cards, records, the records key, the sign-in code and site settings now need the owner's review (CODEOWNERS).
- **About, modernized:** a live session diagram (one host, fifteen clients, state flowing out), a stat strip, step cards, links into the Handbook, and the FAQ in two columns. Same content.
- **Roadmap:** this release's base detail is a ring of lights on every helipad, chasing faster where the helicopter is about to land.
- Docs: Using the Website 1.2, sign-in setup, privacy, account security, admin handbook, ADR 0011 and ADR 0017 updated.

## v0.0.25 · Clean library · 2026-10-23
- **Library search filters the folders:** the search box now searches the Library only and shows the results as the folders themselves. Drawers without a match disappear, matching folders stay in their drawers with the best drawer and the best match first, titles are highlighted, and folders that match only inside the text are marked **In text**. ↑ ↓ select a folder, Enter opens it, Esc clears. No more list of snippets, and no jump into the Handbook.
- **Handbook filter:** type a word, part of a word or a topic, and the sheets narrow as you type. Titles, summaries, codes and the full text count, and everyday words find their handbook terms ("ban" finds suspensions, "linux" finds Proton). Works together with the audience tabs; Enter opens the first sheet.
- **One drawer at a time:** opening a drawer closes the others; opening a document opens only its own drawer.
- **Motion:** drawers slide open and closed and the open one pulls out, folders lift and tilt on hover, search results pop in, the search line scans while the text is read, the document slides out of its folder and its clip snaps on, the zone cards catch a light sweep. Calm mode and reduced motion turn it all off.
- **Long and wide documents:** the paper behind the page no longer drifts on long documents, punch holes repeat down the whole margin, and wide tables scroll inside the page with shadows at the cut edges instead of stretching the paper.
- **Sign-in relay:** when GitHub refuses a sign-in, the relay now says why (for example a client secret that does not match), so setup problems can be fixed quickly ([setup](docs/signin.md)).
- **Roadmap:** this release's base detail is a set of red and green channel buoys blinking along the shipping lane.
- **New guides:** [Can I Contribute?](docs/guides/HP-GDE-017-can-i-contribute.md) helps anyone unsure find where they fit in five questions, with what is open now and a first step today. [Working with AI Assistants](docs/guides/HP-GDE-018-working-with-ai-assistants.md) covers Claude, ChatGPT and Gemini in practice: which tool for what, a working loop, prompts that work, checking the output, and submitting AI-assisted work with credit. Linked from CONTRIBUTING, the Quick Start, the AI Use Policy and the knowledge map.
- [Using the Website](docs/guides/HP-GDE-015-using-the-website.md) is updated (version 1.1).

## v0.0.24 · Desk research · 2026-10-23
- **How the game starts, and where a second player comes in:** [a new research note](research/launch-and-second-player.md) follows the start chain from Steam to the field, lists where our code can run (our own proxy, an IHHook plugin, Lua through the hook), and the two routes for extra players: the engine's own session (two players shown publicly, more than two never shown) or our own stand-ins. Joining is designed around Sortie Prep and the helicopter. Each claim has a confidence level and the rig tests it needs (R2, R3; contracts C04, C05, C06, C19).
- **What must stay in sync:** [a draft state inventory](research/state-inventory.md) lists players, combat, enemies and detection, markers, world objects, vehicles and buddies, support, mission and the host's campaign, each with owner, reliable or unreliable, rate, late-join snapshot and priority P0 to P3, plus a build order and open design questions (R4; contract C08).
- **Steam networking:** [a comparison](research/steam-networking-api.md) of `ISteamNetworkingMessages` and `ISteamNetworkingSockets` from Valve's documentation, and a proposed [ADR 0018](docs/decisions/0018-steam-networking-sockets.md): Sockets for the Steam path (listen socket on the host, poll group, lanes, the status callback set through the connection's configuration), Messages as a fallback. It becomes final only after the spike and the rig test (C09, C20).
- **Linked everywhere:** research index, decision index, knowledge map, Phase 1 plan, architecture, ADR 0003 and the matching contracts. ADR 0016 and 0017 are now in the Library too.
- **Roadmap:** this release's base detail is a flock of gulls circling over Joint Operations Motherbase.

## v0.0.23 · Field manual · 2026-10-23
- **Everything aligned:** every document and the site data were checked against the current state of the project and corrected: seats after the playable prototype, the detection status, sign-in, the Documentation zones, grades (not ranks), the license and Pages being done, and the old Mother Base comparisons for the organization. Status lines and dates are current; drafts that are settled now say so.
- **New guides:** [GitHub Basics](docs/guides/HP-GDE-014-github-basics.md) (from no account to your first pull request), [Using the Website and Documentation](docs/guides/HP-GDE-015-using-the-website.md) (every section, search tips, signing in) and [Reporting a Problem](docs/guides/HP-GDE-016-reporting-a-problem.md). The [Discord Member Guide](docs/guides/HP-GDE-008-discord-members.md) now walks through joining step by step.
- **Knowledge map:** [one page](docs/knowledge-map.md) that points every topic to the document that holds it, with a list of what is not written yet. It is the first file in the Library.
- **Updated:** README, CONTRIBUTING, team, governance, departments, Discord blueprint, recruiting kit, GitHub setup, development process, risk register (three new risks), legal (personal data), contributor records, brand, glossary, Phase 1 plan, research index, ADR 0009 and 0011 notes, and 15 handbook documents (new versions).
- **Link checker:** `tools/check_links.py` checks every internal link and anchor in the documents and every `#/docs` and `#/guides` link in the site; CI runs it on every pull request.
- **About:** a new FAQ on GitHub and Discord. **Issue forms:** questions now point to the Discord and the Documentation.

## v0.0.22 · Sign-in · 2026-10-23
- **Sign-in with GitHub** ([ADR 0017](docs/decisions/0017-hound-id-sign-in.md), [setup](docs/signin.md)): a **Sign in** badge in the top bar and a new **Profile** page. Signed in, you see your keycard (your signed staff card, or a member card) with your GitHub picture, your session, and **your documents**: one restricted area per clearance (Staff LV3, Leads LV5, Administration LV6), read straight from private repositories with your own sign-in, so GitHub enforces access. Areas above your clearance stay locked. The token stays in the tab and expires within eight hours; sign out any time. The relay code is in `tools/signin-relay/`.
- **Keycards:** the holder's GitHub picture replaces the chip; the notch on the edge is gone; profile pages no longer repeat what the card already shows.
- **Smoother loading:** each page waits until its content, fonts and images are ready, shows a thin loading line meanwhile, then fades in at once. The interface fades in once on a cold start instead of flashing, and data files are retried once if a request fails.
- **Roadmap:** the heading reads **Joint Operations Motherbase**; the base fits the screen; a comms mast on the command platform now sends signal rings (this release's base detail).
- **Privacy:** the notice covers sign-in: what is kept in your tab, what the relay does, and how to revoke access.

## v0.0.21 · Polish pass · 2026-10-23
- **Documentation:** Guides and Docs are merged into one Documentation section with two zones: the **Library** (plans, decisions, research, technical, community, legal) and the **Handbook** (guides, policies and procedures as printable A4 sheets). Search covers both and opens handbook results in the Handbook with the words highlighted. The Guides tab is gone; old links still work.
- **Critical seats** (technical lead, second GitHub owner, Discord admins, moderators, release signers) are filled once there is a playable prototype. The roadmap moves them to Phase 2, the Team page shows them as "After prototype" and they no longer count as open positions.
- **Wording:** clearer section descriptions; "Contractor grades" everywhere (not ranks); the shared alert is now called the shared detection status in the sessions guide, contracts and architecture; the pre-development plan is up to date.
- **Roadmap:** the base fits the screen height and its labels scale with it; phones get the stacked layout back (a broken style had put the panel over the map).
- **Fixes:** dev log no longer lists release merges twice; Verify hides the empty Records heading; the profile keycard is compact on phones; menu descriptions wrap on phones; Options buttons stay on one line; wide tables scroll inside documents on phones.
- **Hound Protocol website:** the Joint Operations contract board link is removed from the Join section.

## v0.0.20 · Paper classes · 2026-10-23
- **Docs:** each document shows its class (Policy, Procedure, Guide, Decision record, Research, Technical, Community, Project, Legal) instead of "case file", and each class has its own paper: linen for policies, dot grid for procedures, graph paper for guides, ruled paper for decisions, triangle grid for research, millimetre paper for technical, green bars for community, pinstripe for project and a yellow legal pad for legal. Stamps removed.
- **Search:** every word must match; file numbers ("pol 9", "adr 12") and titles rank first, then headings, then text. Results show the section they come from. Arrow keys and Enter open a result, Esc clears, and the opened page highlights the words and scrolls to the first one. Light stemming ("appeals" finds "appeal").
- **Folders:** smoother hover and opening; drawers open in place without redrawing the others.
- **Classic list removed.** The cabinet is the only Docs view.
- **Main menu:** "Join the Hound" is now "Explore the Hound", linking to the Hound Protocol website.
- **Fixed:** the contract board was broken by the keycard styles (both used the same class name). Keycards now have their own names, contract cards are back, and "Acceptance criteria" stays on one line.

## v0.0.19 · Dossier cabinet · 2026-10-23
- **Roadmap:** the ticker line and the radar sweep are gone, and the hint reads "Click a platform for details".
- **Docs:** the neural web is replaced by a dossier cabinet. Each library group is a drawer of kraft case files with a file number (HP-POL-009, ADR-0012, RES-03…). The open file lies on the desk as a typed, ruled page clipped into its folder, with punch holes, a stamp and the group's colour. Guides keep their printed A4 sheet look; documents now have their own case-file identity.
- **Search:** Ctrl+K or / jumps to the search; titles filter the drawers at once, and from three letters the full text of every file is searched with highlighted snippets.
- The classic list stays available (button, or Options → Docs view).

## v0.0.18 · Base operations · 2026-10-23
- **Roadmap:** the base fills 80% of the 16:9 screen with the progress panel floating on the right. Platforms are named after the phases. Opening the page builds the base: platforms rise, bridges are laid, then each gauge fills with a moving waterline; unfinished parts show as scaffolding. Cargo ships dock beside platforms under construction and crews carry crates to the stockpile; plus cloud shadows, ripples and beacons. Crews stay on the decks.
- **Guides:** the type stripe runs along the right edge; mini sheets keep their A4 shape (no wrapped codes or overflowing text).
- **Release procedure:** each release also adds a matching detail to the base ([HP-SOP-003](docs/guides/HP-SOP-003-release.md) 1.1).
- **CI:** the browser download retries when it stalls.

## v0.0.17 · Keycards · 2026-10-23
- **Keycards:** staff cards on Verify are drawn as security cards (original design): level, clearance color, department, Hound ID, grade and a live signature check. Each has its own profile page (`#/verify/HND-0001`). Until the first card is issued, a specimen shows the design.
- **Prove a Hound ID** ([ADR 0017](docs/decisions/0017-hound-id-sign-in.md)): a card can be copied, so the holder proves it by signing a one-time challenge with the SSH signing key on their GitHub account. Checked in the browser (ed25519, RSA, ECDSA), no passwords or tokens. Cards can pin one key (`records.py staff-pin`). How to: [HP-GDE-009](docs/guides/HP-GDE-009-grades-records-hound-ids.md).
- **Decided:** sign-in with GitHub, with restricted documents in a private repository so GitHub enforces clearance (ADR 0017). Build next.

## v0.0.16 · Base construction · 2026-10-23
- **Roadmap:** rebuilt as a base under construction, seen from above. Phase 0 is the command platform in the centre, each later phase a platform on its own bridge. Each platform fills up like a gauge with the share of its tasks done, color coded (complete green, under construction amber, planned blueprint blue), with the percentage above it. Point at a platform to light it orange, click it to see its tasks on the right. Boats, crews, cranes and a helicopter keep the base busy (off with Options → Animations).
- **Guides:** stronger color per document type (Guide ochre, Policy red, Procedure blue) on paper, headings and borders, with a type stripe 20% in from the right edge that names the type. Background patterns are fainter so the text stands out.
- **PDF and print:** pages print full width on a white page with room inside the frame (the dark page margins are gone).

## v0.0.15 · Field notes · 2026-10-23
- **About:** clearer host and client text (host-authoritative; the host is a player's game for now, a dedicated server is later research; clients follow the host's state and control their own character), the new Steam connection text, and an FAQ at the bottom. The shared-alert section moved into the FAQ.
- **Research:** how the enemy AI notices, reports and hunts ([research/ai-system.md](research/ai-system.md)). ADR 0012 revised to one session detection status that spotted players join, with two proposed additions.
- **Roadmap:** brought up to date (license, organization, brand, handbook) with open questions; the release check now fails if the version changes without a roadmap update.
- **Contribute:** completed contracts are crossed out with a line texture; each field column has its own space and divider.
- **Team:** contractors active in the last 7 days show as live badges, from signed records.
- **Guides:** every document has a printed frame in its type's color (Policy red, Procedure blue, Guide gold).

## v0.0.14 · Badge backdrop · 2026-10-22
- The main menu background is now the Joint Operations badge, large and faint behind the menu (Options → Background logo turns it off).

## v0.0.13 · Insignia and accountability · 2026-10-22
- **New logos:** Hound Protocol is a geometric hound over a red slash, with a heavy HOUND / PROTOCOL wordmark. Joint Operations is a unit badge with a sixteen-point star around the host diamond, plus a wordmark with the star inside the O. Full color, one color and light versions, avatars, favicon and link banner. Drawn in code (`tools/brand/logos.py`); the old emblem is retired.
- **Accountability** ([HP-POL-009](docs/guides/HP-POL-009-accountability.md), [ADR 0016](docs/decisions/0016-accountability.md)): infractions for careless work (contributor track) and duty breaches (role holders, leads included). Three active infractions suspend; five clean deliveries clear one; appeals any time. Never for speed or inactivity: no time limits.
- **Enforcement:** `tools/infractions.py` keeps the record, a **Contributor standing** check blocks merges by suspended contributors, `/claim` refuses them with the appeal link, and a **Broken main** issue opens when checks fail on main (not an infraction by itself). Procedure: [HP-SOP-011](docs/guides/HP-SOP-011-infractions-and-appeals.md). New Appeal issue template.
- **Team page:** Seats and Wanted are one **Positions** board, grouped by department, with filled slots shown. The "no authority" tags are gone.
- **Hound Protocol description:** a community-focused organization that builds ambitious projects, one of them being Joint Operations.

## v0.0.12 · Handbook expansion · 2026-10-22
Nine new handbook documents, so everything in the docs has a practical guide (31 in total):

- **HP-GDE-007 Sessions Guide:** hosting, joining from the Session Browser, and the one shared alert.
- **HP-GDE-008 Discord Member Guide:** channels, roles and ranks, who decides what, the rules in short.
- **HP-GDE-009 Contractor Grades, Records and Hound IDs.**
- **HP-GDE-010 Account Security Setup:** two-factor, passkeys, signed commits, Discord.
- **HP-GDE-011 Brand and Media Guide:** the two brands, their colors and files, third-party graphics, posting.
- **HP-GDE-012 Website Maintainer Guide:** how the site is built and changed safely.
- **HP-GDE-013 Writing Research Notes:** clean-room notes with evidence and sources.
- **HP-POL-008 Licensing and Attribution Policy:** our licenses, credit for people and AI agents, third-party material.
- **HP-SOP-010 Publishing Contracts as GitHub Issues** (from 0.1).
- `THIRD_PARTY_NOTICES.md` started (fonts).

## v0.0.11 · Click to copy · 2026-10-22
- **Click to copy:** commands, file names and code in documents, guides and steps copy to the clipboard with one click. Pointing at them types "click to copy this text"; after a click it says "copied to clipboard". Works by keyboard (Tab, then Enter) and in older browsers.
- **Handbook PDFs:** every guide has a **Download PDF** button. The PDFs are built from the print layout when the site deploys (`tools/guides_pdf.py`), so they work even where the browser's print dialog does not open (for example Flatpak browsers without a print portal).
- **Session Browser:** the counters are Sessions, Online and Total players (the 16-player limit is known).
- **Print:** if no print dialog appears, the status line says to press Ctrl+P (Cmd+P on Mac) or to use Download PDF.

## v0.0.10 · Salute · 2026-10-22
- **New background artwork:** a line of saluting operatives with their commander standing behind them. Original vector art drawn in code (`tools/brand/salute.py`), one color, faint behind every page. The commander is our own figure, not an existing character. Options → Background artwork turns it off.
- **Download stands out:** orange in the main menu and the section bar, in Joint Operations colors.
- **Download is about the game only:** the mod's status, its current roadmap phase and progress toward 0.1, install steps and requirements. Website and foundation updates moved out (they are in the Dev Log). "Help test" is now "Contribute to Joint Operations".

## v0.0.9 · Agent attribution · 2026-10-22
Who did it, and with what.

- **Claude is a contractor:** listed in the Contractor Department as an AI agent used by the project lead, with no seat or authority. The **technical lead** is now a seat for a person ([ADR 0015](docs/decisions/0015-ai-agents-and-attribution.md)).
- **Automatic credit for AI agents:** `tools/agents.py` detects agents from commit trailers (Claude, GitHub Copilot, OpenAI Codex, Cursor, Gemini, Devin, Aider). Merged pull requests get an `agent: <name>` label and a credit comment ("Credited to @Forge77, with Claude").
- **Records list the agent:** `tools/records.py add` detects agents from the pull request and signs them into the record. The Verify page shows "with Claude" on records and the contributor wall.
- AI Use Policy, chain of command, governance, Team page, Discord roles and the pull request template updated to match. Research notes are now signed "TrueMan, with Claude".

## v0.0.8 · Brand colors and license · 2026-10-22
New brand colors, a chosen license, a smoother site and a sharper contract board.

- **Logos:** Joint Operations is now orange and white; Hound Protocol is white, black and red, with a red collar and eye on the hound. New emblem, marks, lockups, avatars, favicon and link banner ([brand guide](docs/brand.md)).
- **License** ([ADR 0005](docs/decisions/0005-license.md), [LICENSING.md](LICENSING.md)): code GPL-3.0-only with a permission to link with the Steamworks SDK and run inside MGSV; documentation CC BY-SA 4.0; names and logos reserved. Forks are welcome, must stay open and keep the credits.
- **Quiet until 0.1** ([ADR 0014](docs/decisions/0014-quiet-until-0-1.md)): no promotion before 0.1, recruiting by invitation, public launch with 0.1.
- **Contribute:** labeled separators between rows; columns renamed **Code** and **Architecture Research**; bigger counts; "Select your difficulty to apply filters" with a clear "Filter on" state; **How it works** as a large centered button with its own caption; last update time; Acceptance criteria and Open as issue as real buttons. Nine new contracts (C22 to C30).
- **Docs:** the neural web builds twice as fast; a "Don't like the neural interface? Switch back to classic" bar above it; a guide beside it that explains what you can do.
- **Readability:** small text across the site is a size larger.
- **Smooth interface:** pages and tabs rise in gently, cards stagger in, hovers and state changes ease instead of snapping.

## v0.0.7 · Chain of command · 2026-10-22
A solid hierarchy, grades that match the game, a calmer interface and support for older browsers.

- **Chain of command:** three kinds of authority (social, technical, organizational) that only flow down the keycard levels. Moderators and Administration decide social matters; Development and Administration decide technical ones; Quality, contractors and members have no authority over others. Open communication and transparency rules, and appeals one level up. New policy [HP-POL-007](docs/guides/HP-POL-007-chain-of-command.md) and [ADR 0013](docs/decisions/0013-chain-of-command.md). Discord permissions follow it: only LV6 and LV7 roles can moderate.
- **Team page:** the hierarchy as a tree, from LV7 down to LV2, with each role's authority and holders.
- **Contractor grades like MGSV:** E, D, C, B, A, A+, A++, S, S+, S++, held per field the way staff hold a grade per unit. Contracts earn points in their field (Easy 2, Medium 5, Hard 10), thresholds climb steeply, commendations work like medals. Grades carry no authority.
- **Section tabs:** bigger, centered, with icons, and a description under the bar for the tab you point at.
- **About:** the session diagram is replaced by short, numbered text.
- **Session Browser:** a calm "no connection" icon instead of the flashing scan.
- **Download:** redesigned, with release status, install steps per system (your system is preselected), requirements and the foundation builds.
- **Mods:** mod cards and how a mod gets listed.
- **Dev Log:** search, a project status strip and release-note excerpts.
- **Options:** presets (Full effects, Calm, Performance), grouped settings, a Docs view choice and a background emblem switch. The moving light band behind the page is gone. Animations start off if your system asks for reduced motion.
- **Older browsers:** CSS fallbacks for layout (checked in CI by `tools/css_compat.py`), a fetch fallback, small polyfills, the classic Docs list where the neural web cannot run, and a plain page with the essentials for browsers too old for the app.

## v0.0.6 · Official emblem · 2026-10-22
Official emblem, a 16:9 layout and a smoother interface.

- **Joint Operations emblem:** three operatives inside a ring of sixteen marks (sixteen players), with the host marker over the centre operative. Original vector art built in code (`tools/brand/emblem.py`), in full colour, one colour and white. Used on the team page, the lockup, the avatar and the site background.
- **16:9 layout:** the page now lays out inside a 16:9 frame on any screen. Contribute, Sessions and Mods use the full width, so all five contract columns fit side by side.
- **Neural docs:** the web fills 80% of the frame. Labels no longer pile up: each sits beside its neuron, only shows where it has room, and fades in and out.
- **Smoother interface:** highlights, hover effects and the tooltip ease in and glide instead of snapping. Hover and state changes across the site are slower and calmer.

## v0.0.5 · Neural docs · 2026-10-22
The documentation becomes a living map, and the Contribute board gets columns.

### Added
- **Neural web for Docs:** every document is a neuron, grouped around colored hubs (Project, Technical, Decisions, Research, Community, Legal, Handbook), with synapses for the links between documents. Real physics: neurons collide, keep their distance and can be dragged.
  - Builds itself from the first neuron to the last in 3 seconds each time you open it, with signals travelling along the synapses.
  - Point at a neuron to highlight it and its connections. It lifts toward you by 10%.
  - Click to slide the web aside and open the document as an A4 window with minimize and close.
  - Several open documents stack: their headers stay visible and the focused one sits at the bottom.
  - Minimize sends a document to a dock at the bottom center (up to 5). Hover a tab for a preview, click to restore with an animation.
  - Close everything and the web resets and rebuilds.
  - Search, group filters, a keyboard-accessible list, and a **Classic view** switch (remembered per browser).
- **Contribute board in columns by field:** Programming, Reverse engineering, Testing, Design and web, Docs and legal, each with a progress bar. Cards now show their status clearly: open (green), planned (dashed), claimed or in review (amber), blocked (red stripes), done (green stamp, struck-through title, sorted last).
- **Live claims:** comment `/claim` on a contract's GitHub issue and you are assigned at once (`/unclaim` to leave). Several people can claim one contract, up to 10. Every claimant shows on the board as a token with their name. The board refreshes itself every 2 minutes.
- **Guides with personality:** each document type has its own paper. Guides use field-manual graph paper, policies use formal linen with a seal, and procedures use an engineering pad with a dotted grid and a margin rule.
- **About: one shared alert** ([ADR 0012](docs/decisions/0012-shared-alert.md)). Enemies target players individually by distance and detection, but the session has one status, hidden, searched for or detected, that players join.
- **Session Browser empty state:** a faster, flashier area scan with a green grid radar, sweep, pings, enemy blips, static bursts, frequency tuning and a glitching "No sessions detected" alert.

- **Brand marks:** the Hound Protocol insignia (a hound in a hexagon) and the Joint Operations mark (sixteen marks around a gold host diamond), with lockups, light and one-colour versions, a new favicon, a new link-preview banner and avatars for Discord and GitHub. All original vector work drawn in code, with clear rules on taking inspiration without imitating ([docs/brand.md](docs/brand.md)). They appear on the home page, the side panels and the Team page.

### Changed
- **Contract difficulty is information, not a gate.** Anyone can take any contract. Ranks now give claim capacity and review rights instead.
- Time estimates are removed from contracts.

### Fixed
- Home page on large screens: the menu now stays centered and both side panels show, even when the site settings load slowly.
- Home page on phones: the layout no longer grows wider than the screen.
- Wording: the host runs the missions, clients share the session. "Friends" is gone.

## v0.0.4 · Security and keycards · 2026-10-22
Backups, verified staff identities, keycard access levels and clearer wording.

### Added
- **Weekly backups** for the owner's Bazzite computer: a full git mirror, dated snapshots, and exports of issues, pull requests and releases, with an encrypted copy on Google Drive. Includes an installer, a systemd timer and a restore guide ([HP-SOP-009](docs/guides/HP-SOP-009-backup-and-restore.md)).
- **Keycard access levels LV1 to LV7** ([ADR 0011](docs/decisions/0011-keycard-access.md)). Discord roles now carry the card level (LV7 · Owner down to LV2 · Member), and the setup script renames existing roles automatically.
- **Hound IDs:** signed staff cards (`HND-0001`) tied to each person's permanent GitHub account number, checkable by anyone on the Verify page by Hound ID, GitHub name or Discord ID.
- **Discord integration:** live online count on the home page (once the server widget is on), and new releases posted to Discord automatically (once the webhook secret is set).

### Changed
- **Host and client** replace "Venom Snake" and "soldiers" across the website and docs. In-game characters are Mother Base staff.
- **AI Use Policy 1.1:** AI may operate tools (Canva, vector drawing in code, layout, editing). Generative AI images, artwork, music and voices are not accepted.
- Security Policy 1.1: organization-wide 2FA, passkeys or security keys for LV6 and LV7, signed commits for LV4 and up, backups.
- Admin handbook and Discord SOP: widget, webhook and backup duties.

### Fixed
- A Python cache file that had been committed by mistake is removed and now ignored.

## v0.0.3 · Polish · 2026-10-22
A cleaner, clearer website for everyone, not only contributors.

### Added
- **Menu icons** for every section, drawn for this site.
- **Home side panels:** what Joint Operations is on the left, who Hound Protocol is on the right. Shown beside the menu on wide screens, below it on smaller ones.
- Automatic GitHub releases: changing the version on main publishes the release, with notes from this changelog.

### Changed
- New tagline: *Metal Gear Solid V, now with up to 16 players.*
- Menu: **About Joint Operations**, **Session Browser** ("Browse, Create & Join active Joint Operations"), **Contribute** ("Take part in development & Become a Hound Member"), **Mods** ("Upload, Download & Browse Re-Engineered mods curated to function with Joint Operations"), **Docs**.
- Rewritten in plain words: About page, Download (Linux steps now include the launch option), Session Browser, Mods, Contribute, status messages and search previews.
- Session Browser shows a **Host a session** button, active from 0.1.
- **Contract difficulty is now Easy, Medium and Hard**, color-coded green, yellow and red everywhere. Each one explains what makes a contract that hard and who can claim it. **Core** marks 0.1 critical-path work for the Development Department.
- Contribute page: difficulty cards that double as filters, colored contract cards, and color-coded rank rewards.

### Fixed
- Removed unused styles from an older Briefing layout.

## v0.0.2 · Foundation update · 2026-10-22
The foundation is now organized like Mother Base, documented end to end, and ready for contributors.

### Added
- **Departments:** Administration, Development, Quality and Contractor, on the website, in the docs and in the Discord blueprint ([ADR 0009](docs/decisions/0009-departments-and-ranks.md)).
- **Contractor ranks A, A+, A++, S, S+, S++** by completed contracts, shown on the Contribute and Verify pages.
- **Contract difficulty** Basic, Standard, Advanced, Expert and Core, gated by rank, plus an effort estimate per contract.
- **Handbook:** 20 versioned documents on the new **Guides** page, readable as A4 sheets and printable to PDF.
  - Guides: Player, Linux and Proton, Contributor Quick Start, Quality and Testing, Documentation Style, Administration Handbook.
  - Policies: Contributor, AI Use (code and mod content), Clean-Room and IP, Security, Community and Moderation, Quality.
  - Procedures: Contract Lifecycle, Pull Request and Review, Release and Versioning, Records and Ranks, Bug Triage, Security Incident, Onboarding and Offboarding, Discord Administration.
- **Signed contributor records** and the **Verify** page with the contributor wall.
- **Decision records:** 0008 server browser and one-click join (Proposed), 0009 departments and ranks, 0010 donations open at 0.1.
- **Research:** Steam interfaces from inside the game (R13), file formats and tools, Bazzite notes, Battlelog and browser launch (R14).
- **Tools:** handbook index, contract spec generator, contract publisher, records signer. The Discord setup now updates an existing server (renames, moves, permissions, starter messages).
- `CHANGELOG.md`, and GitHub releases for every foundation version.

### Changed
- README rewritten for the GitHub front page.
- Contract specs with goals, deliverables and acceptance criteria for all 21 contracts.
- Pull request template: AI-assistance disclosure and acceptance-criteria check.
- The Download page lists playable releases only (0.1 and later). Foundation releases appear in the Dev Log.
- Recruiting kit: two waves (Quality and Administration now, contractors after 0.1).

## v0.0.1 · Foundation · 2026-10-21
- Repository, website on GitHub Pages, CI on Chromium, Firefox and WebKit, protected main branch.
- Pre-development plan, architecture, governance, risk register, decision records 0001 to 0007.
- Desk research: engine, modding ecosystem, Steam networking, Proton, legal landscape, funding.
- Discord server built from a blueprint.
