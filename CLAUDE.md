# CLAUDE.md: working on the Joint Operations website

Read by Claude Code and other AI agents at the start of every session in this repository. The project-wide rules are in the mod repository's [CLAUDE.md](https://github.com/Hound-Protocol/Joint-Operations/blob/main/CLAUDE.md): read it too. This file adds what is specific to the website.

## What this repository is
The website of **MGSV: Joint Operations** (Hound Protocol), live at https://hound-protocol.github.io/joint-operations-web/. A single-page site with hash routes (`#/download`, `#/docs/...`, `#/profile`, `#/signin`), plain JavaScript, no framework. The documents, contracts and records come from the mod repository `Hound-Protocol/Joint-Operations`, copied in at build time by `tools/sync_mod.py` (never committed here). The lead is **TrueMan** (GitHub `Forge77`).

## Rules specific to the site
1. **Do not restyle the site.** Its look (colours, fonts, layout, the HUD style) is fixed. New features reuse the existing classes and add as little CSS as possible. Change the design only when the lead asks.
2. **No Konami assets or fonts** (MGSV's own fonts are Konami's; New Cinema A and Gotham are commercial). Fonts in `site/assets/fonts/` are OFL.
3. **Security policy:** the page's `connect-src` lists every host the site may fetch from. Adding one is a decision for the lead. Browser storage holds nothing that must stay secret.
4. **Sign-in** ([ADR 0022](https://github.com/Hound-Protocol/Joint-Operations/blob/main/docs/decisions/0022-sign-in-returns.md)): identity only. The Worker `tools/hp-auth` keeps no storage. Its secrets live only in Cloudflare and are set by the owner (`tools/hp-auth/README.md`). Never handle them. Sign-in stays hidden while `signin.auth` in `site/data/config.json` is empty.
5. All the hard rules of the mod repository apply here too: no game files, clean room, no secrets through agents, nothing public without the lead's approval, no generative-AI art, no force pushes.

## How changes are made
- Talk, verify, green light, then build (for features). One pull request per change; squash-merge when every check passes.
- Commits: author `TrueMan <trueman.truetown@gmail.com>`, agent trailers kept. PR descriptions end with the agent's generated-with line and session link.
- **A website release** needs all three: a `## Site X.Y.Z · Title · date` entry at the top of `CHANGELOG.md`, the same version in `site/data/config.json`, and a contract in the mod repository (`python3 tools/work.py add … --module web`, then `start` and `done` with `--login Forge77 --agent Claude`). The release publishes itself when the version changes.

## Map
| Path | What it is |
|---|---|
| `site/index.html` | The page shell and its security policy |
| `site/src/js/NN-name.js` | Source modules, joined in order into `site/assets/js/app.js` by `tools/build_js.py`. Commit both |
| `site/assets/css/main.css` | All styles (run `tools/css_compat.py` after changes) |
| `site/data/config.json` | Version, links, sign-in settings, feature settings |
| `tools/` | Build (`sync_mod.py`, `assemble_site.py`, `build_js.py`, `bundle_site.py`), release notes, fonts, `hp-auth/` (the sign-in Worker) |
| `tests/` | `browser_smoke.py` (Chromium, Firefox, WebKit; desktop and phone), `auth_test.mjs` (the Worker), `screens.py` |

## Build and test
```bash
git clone https://github.com/Hound-Protocol/Joint-Operations ../Joint-Operations   # once
python3 tools/build_js.py && python3 tools/build_js.py --check && python3 tools/css_compat.py --check
node tests/auth_test.mjs
rm -rf _site && python3 tools/sync_mod.py ../Joint-Operations && python3 tools/assemble_site.py _site
python3 tests/browser_smoke.py _site chromium firefox webkit                         # needs Playwright
```
GitHub runs only the short health check on pull requests. The browser tests run on GitHub only when started by hand (Actions > Checks > Run workflow), so run them locally before a PR that touches the site's code.
Every push to `main` deploys to GitHub Pages; the docs from the mod repository refresh every three hours or with a manual **Deploy site** run.
