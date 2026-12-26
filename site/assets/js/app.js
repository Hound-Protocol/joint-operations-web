/* Hound Protocol · Joint Operations — site application
 *
 * Data sources
 *   data/config.json     project name, version, repo, links, logo
 *   data/servers.json    session list (empty until the session service exists)
 *   data/mods.json       reviewed mods: compatible and with known issues
 *   data/docs.json       documentation library manifest
 *   data/contracts.json  planned contracts, used until GitHub issues carry the "contract" label
 *   data/briefing.json   headline and summary for the About page (route #/briefing)
 *   data/records.json    signed contributor records (tools/records.py), checked on the Verify page
 *   data/records-key.json public keys for those records
 *   data/staff.json      signed staff cards with Hound IDs, checked on the Verify page
 *   data/guides.json     handbook index (tools/guides_index.py), shown on the Guides page
 *   GitHub API           releases and contract issues, read live (2 calls per visit)
 *
 * Hooks (for the future session service or tools)
 *   window.JO.setServers(list)   replace the session list
 *   window.JO.setMods({compatible, issues})
 *   window.JO.setDevlog(entries) replace the manual dev log entries
 *   window.JO.refresh()          clear cached GitHub data and reload the current view
 *   window.JO.docsView()         which Docs view is open and which file (used by tests)
 */
(function () {
  "use strict";

  /* ---------------- Utilities ---------------- */
  // Browsers too old for the app get the plain page from index.html instead
  if (window.JO_LEGACY) return;
  // Hide the interface until the first screen is ready (20b-ready.js); never longer than 3 s, even if something fails
  document.documentElement.classList.add("booting");
  setTimeout(function () { document.documentElement.classList.remove("booting"); }, 3000);
  // Small polyfills for older browsers (Safari 9, old Chromium on older systems)
  if (typeof Object.assign !== "function") {
    Object.assign = function (t) { for (var i = 1; i < arguments.length; i++) { var s = arguments[i]; if (s) for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) t[k] = s[k]; } return t; };
  }
  if (window.Element && !Element.prototype.matches) Element.prototype.matches = Element.prototype.msMatchesSelector || Element.prototype.webkitMatchesSelector;
  if (window.Element && !Element.prototype.closest) Element.prototype.closest = function (s) { var el = this; while (el && el.nodeType === 1) { if (el.matches(s)) return el; el = el.parentNode; } return null; };
  if (window.Element && !Element.prototype.remove) Element.prototype.remove = function () { if (this.parentNode) this.parentNode.removeChild(this); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  function esc(t) { return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function fmtBytes(n) { if (!n && n !== 0) return "—"; var u = ["B", "KB", "MB", "GB"], i = 0; while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; } return n.toFixed(i ? 1 : 0) + " " + u[i]; }
  function fmtDate(s) { if (!s) return "—"; var d = new Date(s); return isNaN(d) ? "—" : d.toISOString().slice(0, 10); }
  function plural(n, a, b) { return n + " " + (n === 1 ? a : (b || a + "s")); }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
  };
  var session = {
    get: function (k) { try { var v = sessionStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
    clear: function (prefix) { try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf(prefix) === 0) sessionStorage.removeItem(k); }); } catch (e) { /* storage unavailable */ } }
  };

  // fetch() fallback for older browsers: same result, through XMLHttpRequest
  function xhrGet(url, headers) {
    return new Promise(function (ok, fail) {
      var x = new XMLHttpRequest(), h = headers || {};
      x.open("GET", url, true); x.timeout = 9000;
      Object.keys(h).forEach(function (k) { x.setRequestHeader(k, h[k]); });
      x.onload = function () { if (x.status < 200 || x.status > 299) fail(new Error("HTTP " + x.status)); else ok(x.responseText); };
      x.onerror = x.ontimeout = function () { fail(new Error("Network error")); };
      x.send();
    });
  }
  function fetchJSON(url, opts) {
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 9000);
    if (typeof fetch !== "function") { clearTimeout(timer); return xhrGet(url, opts && opts.headers).then(JSON.parse); }
    return fetch(url, Object.assign({ signal: ctl ? ctl.signal : undefined, cache: /^https?:/.test(url) ? "default" : "no-cache" }, opts || {})).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }, function (e) { clearTimeout(timer); throw e; });
  }
  function fetchText(url) {
    if (typeof fetch !== "function") return xhrGet(url);
    return fetch(url, { cache: /^https?:/.test(url) ? "default" : "no-cache" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); });
  }

  /* ---------------- LED lines ---------------- */
  function led(el, text) {
    if (!el) return;
    el.textContent = "";
    var s = String(text || "");
    for (var k = 0; k < s.length; k++) {
      var span = document.createElement("span");
      if (s[k] === " ") { span.className = "gap"; span.textContent = "\u00a0"; }
      else { span.className = "ch"; span.textContent = s[k]; span.style.animationDelay = (k * 8) + "ms"; }
      el.appendChild(span);
    }
    el.setAttribute("aria-label", s);
  }
  var statusTimer;
  function status(text, keep) {
    led($("#ledStatus"), text);
    clearTimeout(statusTimer);
    if (text && !keep) statusTimer = setTimeout(function () { led($("#ledStatus"), ""); }, 6000);
  }

  /* ---------------- Config and state ---------------- */
  var DEFAULT_CFG = {
    project: "Joint Operations", team: "Hound Protocol", tagline: "", version: "0.0.1", stage: "Pre-release", milestones: {},
    repo: "Hound-Protocol/Joint-Operations", branch: "main",
    logo: { src: "", alt: "Joint Operations logo", opacity: 0.18 },
    links: { discord: "", discordIcon: "", github: "https://github.com/Hound-Protocol/Joint-Operations" },
    cacheMinutes: 10
  };
  var cfg = DEFAULT_CFG;
  var data = { servers: null, mods: null, docs: null, contracts: null, briefing: null, releases: undefined, issues: undefined, roadmap: undefined };
  var docCache = {};

  var OPT_KEY = "hp-jo-options";
  var PREFERS_LESS_MOTION = (function () { try { return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } })();
  var DEFAULT_OPTS = { glitch: !PREFERS_LESS_MOTION, grid: true, motion: !PREFERS_LESS_MOTION, ledFx: true, emblem: true, contrast: false, sound: false, size: "1" };
  var opts = Object.assign({}, DEFAULT_OPTS, store.get(OPT_KEY, {}));
  function applyOpts() {
    var c = document.body.classList;
    c.toggle("no-glitch", !opts.glitch);
    c.toggle("no-grid", !opts.grid);
    c.toggle("no-motion", !opts.motion);
    c.toggle("no-led", !opts.ledFx);
    c.toggle("hi-contrast", !!opts.contrast);
    c.toggle("no-emblem", opts.emblem === false);
    document.documentElement.style.setProperty("--fs", opts.size);
  }

  /* ---------------- GitHub (live, cached per session) ---------------- */
  function gh(path, maxMinutes) {
    var key = "jo-gh:" + path, hit = session.get(key), max = (maxMinutes || cfg.cacheMinutes || 10) * 60000;
    if (hit && Date.now() - hit.t < max) return Promise.resolve(hit.v);
    return fetchJSON("https://api.github.com" + path, { headers: { Accept: "application/vnd.github+json" } }).then(function (v) {
      session.set(key, { t: Date.now(), v: v });
      return v;
    });
  }
  function repoUrl(p) { return "https://github.com/" + cfg.repo + (p || ""); }
  function newIssueUrl(title, body, labels) {
    return repoUrl("/issues/new?title=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(body) + (labels ? "&labels=" + encodeURIComponent(labels) : ""));
  }

  // Playable releases are the Bronze tiers (ADR 0028, formerly called 0.1); 0.0.x are foundation releases (docs/guides/HP-SOP-003)
  // Tier tags (ADR 0028: bronze-1, silver-1a) are the playable releases; the older 0.1+ number tags still count.
  function isPlayable(r) { var t = (r && r.tag_name) || "", m = /^v?(\d+)\.(\d+)/.exec(t); return /^(bronze|silver|platinum|release)-\d+[a-z]?$/.test(t) || (!!m && (+m[1] > 0 || +m[2] >= 1)); }
  function playableReleases() { return (data.releases || []).filter(isPlayable); }
  // Live Discord numbers from the server widget (Server Settings → Widget must be on). Optional.
  function loadDiscord() {
    var id = cfg.links && cfg.links.discordGuildId;
    if (!id || !/^\d{15,21}$/.test(id)) return Promise.resolve(null);
    if (data.discord !== undefined) return Promise.resolve(data.discord);
    return fetchJSON("https://discord.com/api/guilds/" + id + "/widget.json").then(function (w) {
      data.discord = { online: +w.presence_count || 0, invite: w.instant_invite || "" };
      return data.discord;
    }, function () { data.discord = null; return null; });
  }
  function loadReleases() {
    if (data.releases !== undefined) return Promise.resolve(data.releases);
    return gh("/repos/" + cfg.repo + "/releases?per_page=10").then(function (list) {
      data.releases = (list || []).filter(function (r) { return !r.draft; });
      return data.releases;
    }, function () { data.releases = null; return null; });
  }

  function loadContracts() {
    if (data.issues !== undefined) return Promise.resolve(data.issues);
    // Claims change often, so contract issues are cached for 2 minutes only
    return gh("/repos/" + cfg.repo + "/issues?labels=contract&state=all&per_page=100", 2).then(function (list) {
      var issues = (list || []).filter(function (i) { return !i.pull_request; });
      var byNum = {};
      issues.forEach(function (i) { byNum[i.number] = i; });
      data.issuesAt = Date.now();
      data.issues = issues.map(function (i) {
        var labels = (i.labels || []).map(function (l) { return typeof l === "string" ? l : l.name; });
        var mod = "", diff = "";
        labels.forEach(function (l) {
          if (l.indexOf("module:") === 0) mod = l.slice(7);
          if (l.indexOf("difficulty:") === 0) diff = l.slice(11).toLowerCase();
        });
        var deps = [], m = /depends on\s+((?:#\d+[\s,]*(?:and\s+)?)+)/i.exec(i.body || "");
        if (m) m[1].replace(/#(\d+)/g, function (_, n) { deps.push(+n); });
        var st = i.state === "closed" ? "done" : labels.indexOf("status:review") > -1 ? "review" : (i.assignees && i.assignees.length) ? "claimed" : "open";
        return {
          id: "#" + i.number, num: i.number, title: i.title, module: mod, difficulty: diff, core: labels.indexOf("core") > -1, skills: "",
          depends: deps.map(function (n) { return "#" + n; }),
          blocked: deps.some(function (n) { return byNum[n] && byNum[n].state !== "closed"; }) || labels.indexOf("blocked") > -1,
          status: st, by: (i.assignees || []).map(function (a) { return a.login; }), url: i.html_url, live: true
        };
      });
      return data.issues;
    }, function () { data.issues = null; return null; });
  }

  function parseRoadmap(md) {
    var phases = [], cur = null;
    String(md).split("\n").forEach(function (l) {
      var h = /^##\s+Phase\s+(\d+):\s*([^(]*)/.exec(l);
      if (h) { cur = { n: +h[1], title: h[2].trim(), done: 0, total: 0, items: [] }; phases.push(cur); return; }
      if (cur && /^Status:\s*[*_]*\s*active\b/i.test(l)) { cur.active = true; return; }
      if (/^##\s/.test(l)) { cur = null; return; }
      var t = /^\s*-\s+\[([ xX])\]\s+(.*)$/.exec(l);
      if (t && cur) { cur.total++; if (t[1] !== " ") cur.done++; cur.items.push({ done: t[1] !== " ", text: t[2] }); }
    });
    return phases;
  }
  function loadRoadmap() {
    if (data.roadmap !== undefined) return Promise.resolve(data.roadmap);
    return loadDoc({ path: "ROADMAP.md" }).then(function (md) { data.roadmap = parseRoadmap(md); return data.roadmap; }, function () { data.roadmap = null; return null; });
  }
  function currentPhase() {
    var r = data.roadmap || [];
    for (var j = 0; j < r.length; j++) if (r[j].active) return r[j]; // the roadmap names its active phase
    for (var k = 0; k < r.length; k++) if (r[k].done < r[k].total) return r[k];
    return r[r.length - 1] || null;
  }
  var EMBED = window.JO_EMBED || null; // set by tools/bundle_site.py for the single-file build
  function loadLocal(name) {
    if (data[name]) return Promise.resolve(data[name]);
    if (EMBED && EMBED[name]) { data[name] = EMBED[name]; return Promise.resolve(data[name]); }
    // One retry after a short pause, for flaky connections
    function get() { return fetchJSON("data/" + name + ".json").then(function (v) { data[name] = v; return v; }); }
    return get().catch(function () { return new Promise(function (ok) { setTimeout(ok, 700); }).then(get); }).catch(function () { return null; });
  }

  /* ---------------- Markdown (small, safe renderer for project docs) ---------------- */
  function resolvePath(base, rel) {
    var parts = base.split("/"); parts.pop();
    rel.split("/").forEach(function (p) { if (p === "..") parts.pop(); else if (p !== ".") parts.push(p); });
    return parts.join("/");
  }
  function linkTarget(url, basePath) {
    if (/^(https?:|mailto:)/i.test(url)) return { href: url, ext: true };
    if (url.charAt(0) === "#") return { href: url, ext: false };
    if (/^[a-z]+:/i.test(url)) return null;
    var clean = url.split("#")[0], p = resolvePath(basePath || "", clean);
    var hit = (data.docs && data.docs.docs || []).filter(function (d) { return d.path === p; })[0];
    if (hit) return { href: "#/docs/" + hit.id, ext: false };
    return { href: repoUrl("/blob/" + cfg.branch + "/" + p), ext: true };
  }
  function inline(src, basePath) {
    var out = "", parts = String(src).split(/(`[^`]+`)/);
    parts.forEach(function (part) {
      if (/^`[^`]+`$/.test(part)) { out += "<code>" + esc(part.slice(1, -1)) + "</code>"; return; }
      var h = esc(part);
      h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, t, u) {
        var raw = u.replace(/&amp;/g, "&"), tg = linkTarget(raw, basePath);
        if (!tg) return t;
        return '<a href="' + esc(tg.href) + '"' + (tg.ext ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + t + "</a>";
      });
      h = h.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      h = h.replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
      out += h;
    });
    return out;
  }
  /* "Join Discord": a document asks for it with the line <!-- hp:join-discord -->, invisible on GitHub. The icon is our own,
     a chat bubble whose dots type and whose signal pulses; it is not Discord's logo. */
  var DC_ICO = '<svg viewBox="0 0 40 40" aria-hidden="true"><path class="dci-b" d="M8 9h24a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4H19l-7 6v-6H8a4 4 0 0 1-4-4V13a4 4 0 0 1 4-4z"/>' +
    '<circle class="dci-d d1" cx="13" cy="19" r="2.3"/><circle class="dci-d d2" cx="20" cy="19" r="2.3"/><circle class="dci-d d3" cx="27" cy="19" r="2.3"/>' +
    '<path class="dci-w w1" d="M33 4.5a6 6 0 0 1 3.5 3.5"/><path class="dci-w w2" d="M34 1a10 10 0 0 1 5.5 5.5"/></svg>';
  function joinDiscord() {
    var url = (cfg.links && cfg.links.discord) || "";
    if (!url) return "";
    return '<div class="dc-wrap"><a class="dc-join" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer"><span class="dc-ico">' + DC_ICO + '</span><span class="dc-t">Join Discord</span><i class="dc-go" aria-hidden="true">→</i></a>' +
      '<span class="dc-print">Join Discord: ' + esc(url.replace(/^https?:\/\//, "")) + "</span></div>";
  }
  function markdown(md, basePath) {
    // Raw HTML lines (the README's centered banner and badges) are skipped: this renderer never emits raw HTML.
    // HTML comments are dropped too, except our own markers such as <!-- hp:join-discord -->.
    var lines = String(md).replace(/\r\n?/g, "\n").split("\n").map(function (l) { return /^\s*<!--\s*hp:join-discord\s*-->\s*$/.test(l) ? "\u0000join-discord" : l; })
      .filter(function (l) { return !/^\s*<(\/?[a-z]|!--)/i.test(l); }), html = "", i = 0, para = [];
    function flush() { if (para.length) { html += "<p>" + inline(para.join(" "), basePath) + "</p>"; para = []; } }
    function cells(l) { return l.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map(function (c) { return c.trim(); }); }
    while (i < lines.length) {
      var l = lines[i];
      if (/^```/.test(l)) {
        flush(); var code = []; i++;
        while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
        i++; html += "<pre><code>" + esc(code.join("\n")) + "</code></pre>"; continue;
      }
      if (l === "\u0000join-discord") { flush(); html += joinDiscord(); i++; continue; }
      var h = /^(#{1,4})\s+(.*)$/.exec(l);
      if (h) { flush(); var lv = h[1].length; html += "<h" + lv + ">" + inline(h[2], basePath) + "</h" + lv + ">"; i++; continue; }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { flush(); html += "<hr>"; i++; continue; }
      if (/^\s*\|/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
        flush(); var head = cells(l); i += 2; var rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
        html += '<div class="tw"><table><tr>' + head.map(function (c) { return "<th>" + inline(c, basePath) + "</th>"; }).join("") + "</tr>" +
          rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + inline(c, basePath) + "</td>"; }).join("") + "</tr>"; }).join("") + "</table></div>";
        continue;
      }
      if (/^>\s?/.test(l)) {
        flush(); var q = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ""));
        html += "<blockquote>" + inline(q.join(" "), basePath) + "</blockquote>"; continue;
      }
      if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
        flush(); var stack = [];
        while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
          var m = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(lines[i]), ind = m[1].length, tag = /\d/.test(m[2]) ? "ol" : "ul";
          while (stack.length && ind < stack[stack.length - 1].ind) { html += "</li></" + stack.pop().tag + ">"; }
          if (!stack.length || ind > stack[stack.length - 1].ind) { html += "<" + tag + ">"; stack.push({ ind: ind, tag: tag }); }
          else html += "</li>";
          var text = m[3], cls = "", t = /^\[([ xX])\]\s+(.*)$/.exec(text);
          if (t) { cls = ' class="task' + (t[1] === " " ? "" : " done") + '"'; text = t[2]; }
          html += "<li" + cls + ">" + inline(text, basePath);
          i++;
        }
        while (stack.length) html += "</li></" + stack.pop().tag + ">";
        continue;
      }
      if (/^\s*$/.test(l)) { flush(); i++; continue; }
      para.push(l.trim()); i++;
    }
    flush();
    return html;
  }

  /* Brand marks, generated by tools/brand/build_brand.py. Do not edit by hand. */
  var BRAND = {
    hpColor: '<svg class="bm" viewBox="0 0 200 200" aria-hidden="true"><g transform="translate(-3.30 32.73) scale(0.7546)"><path d="M165.3,167.8C165.2,167.8 164.3,166.8 163.4,165.8C162.5,164.7 160.5,162.5 158.9,160.8C155.8,157.5 150.3,151.5 148.0,148.9C147.3,148.1 145.7,146.2 144.4,144.9C140.4,140.6 138.3,137.8 138.1,136.7C137.9,135.4 137.2,134.8 136.1,134.8C135.2,134.8 134.0,133.6 129.4,128.1C128.4,127.0 126.5,124.9 125.1,123.4C123.8,121.8 121.9,119.7 121.0,118.6C120.0,117.5 118.8,116.1 118.3,115.5C116.6,113.7 116.7,113.5 118.6,111.3C121.3,108.1 124.9,103.8 127.4,100.9C128.9,99.1 130.9,96.7 132.0,95.5C133.0,94.3 135.0,92.1 136.3,90.5C137.6,88.9 140.3,85.8 142.2,83.6C144.2,81.4 145.7,79.5 145.7,79.4C145.6,79.2 141.2,79.1 132.0,79.1C116.9,79.1 117.2,79.2 118.5,77.6C118.8,77.2 119.8,75.7 120.7,74.2C121.7,72.8 122.7,71.1 123.1,70.5C123.5,69.9 124.2,68.8 124.6,68.1C125.7,66.2 128.1,62.2 129.5,59.9C130.2,58.8 131.5,56.5 132.5,54.8C133.5,53.0 134.9,50.8 135.5,49.8C138.4,45.3 138.3,45.3 131.5,49.9C130.5,50.7 129.3,51.5 129.0,51.7C128.7,51.9 127.8,52.5 127.0,53.0C126.2,53.5 125.2,54.1 124.7,54.3C124.2,54.5 123.2,55.2 122.4,55.9C120.8,57.4 119.2,58.6 116.8,60.5C113.9,62.6 110.9,65.0 110.4,65.5C110.1,65.7 108.6,66.8 107.1,68.0C105.6,69.2 101.8,72.2 98.7,74.6C95.6,77.1 91.7,80.2 90.0,81.5C86.7,84.1 85.2,85.2 80.7,88.8C79.1,90.1 76.3,92.2 74.5,93.6C72.7,95.0 70.5,96.7 69.8,97.3C69.0,98.0 66.7,99.8 64.6,101.4C62.6,103.0 60.0,105.1 58.9,106.0C57.8,106.9 56.0,108.2 54.9,108.9C53.9,109.5 52.7,110.4 52.3,110.9C51.0,112.6 49.4,114.3 47.7,115.7C46.7,116.5 45.4,117.5 44.9,118.0C44.3,118.5 42.8,119.7 41.6,120.7C38.6,123.1 37.8,123.1 39.6,120.6C40.1,119.9 40.9,118.7 41.4,117.9C41.9,117.0 43.0,115.4 43.9,114.1C44.8,112.9 45.9,111.2 46.4,110.4C46.9,109.5 47.8,108.2 48.4,107.4C49.6,105.8 52.8,101.0 55.3,97.3C56.1,96.0 57.3,94.5 57.8,93.9C58.3,93.3 58.9,92.4 59.1,91.8C59.6,90.4 62.1,85.5 63.5,83.0C65.3,79.9 67.2,76.4 68.3,74.3C68.8,73.2 69.7,71.9 70.2,71.3C72.7,68.3 93.4,47.5 94.6,47.0C95.4,46.6 98.4,44.7 100.1,43.5C100.7,43.1 101.7,42.5 102.4,42.2C103.1,41.8 104.8,40.8 106.1,39.9C107.5,39.0 109.4,37.9 110.2,37.4C113.9,35.4 113.7,34.7 108.8,32.3C107.2,31.4 107.4,31.0 111.1,28.2C114.7,25.5 119.2,22.0 119.6,21.6C119.8,21.5 121.4,20.2 123.2,18.7C126.6,16.1 127.5,15.3 130.5,12.9C131.5,12.2 133.6,10.6 135.3,9.3C137.0,8.0 138.7,6.6 139.1,6.2C140.4,5.1 143.6,2.8 143.9,2.8C144.4,2.8 144.3,4.2 143.7,7.0C143.0,10.5 142.5,13.1 142.2,15.4C142.1,16.5 141.8,18.8 141.5,20.5C141.2,22.2 141.0,24.2 140.9,24.9C140.8,25.6 140.6,26.6 140.4,27.3C139.9,28.9 140.3,29.4 142.2,29.7C143.0,29.9 144.5,30.2 145.5,30.5C147.6,31.1 148.0,31.0 148.0,29.6C148.0,28.4 148.4,28.3 151.2,29.2C152.5,29.7 153.8,30.0 153.9,30.0C154.1,30.0 155.4,30.4 156.8,30.8C158.2,31.2 160.8,31.9 162.6,32.4C166.7,33.5 168.4,34.1 169.4,35.0C170.7,36.1 172.0,36.7 173.8,37.0C174.7,37.1 176.4,37.5 177.8,37.9C179.1,38.2 181.5,38.8 183.1,39.2C188.6,40.6 190.1,41.0 191.5,41.5C192.3,41.8 194.1,42.2 195.6,42.5C198.7,43.2 199.5,43.6 200.6,45.3C201.0,45.8 202.2,47.3 203.2,48.5C204.3,49.7 205.7,51.4 206.4,52.3C208.0,54.2 207.8,54.1 211.1,54.6C212.5,54.8 214.1,55.2 214.6,55.4C215.6,55.7 218.2,56.4 223.4,57.6C224.9,58.0 226.4,58.4 226.7,58.5C227.1,58.7 229.0,59.1 231.0,59.5C233.0,59.9 234.9,60.3 235.3,60.5C236.1,60.8 243.9,62.4 245.4,62.5C246.4,62.6 244.5,65.2 243.5,65.2C241.3,65.2 241.9,66.1 248.4,73.0C251.2,76.0 251.4,76.2 251.9,75.7C253.1,74.4 253.1,73.3 251.6,72.0C251.2,71.7 250.5,70.8 250.0,70.1C249.5,69.4 248.4,68.2 247.7,67.5C246.0,65.8 246.0,65.4 247.1,64.2C248.1,63.1 248.2,63.1 249.6,63.6C250.2,63.8 251.8,64.2 253.2,64.5C254.7,64.8 256.8,65.2 257.9,65.5C259.0,65.8 260.4,66.1 261.0,66.2C262.8,66.5 262.7,67.0 260.0,70.2C258.7,71.7 256.9,73.8 256.0,74.9C255.1,75.9 253.9,77.4 253.2,78.1C252.6,78.8 251.4,80.3 250.5,81.4C247.3,85.4 245.9,86.8 244.4,87.6C243.6,88.1 242.3,88.9 241.5,89.5C240.7,90.0 239.4,91.0 238.6,91.6L237.1,92.6L233.4,92.6C230.0,92.6 229.5,92.7 228.1,93.2C226.3,94.0 226.0,93.9 226.6,92.5C227.2,91.2 226.9,90.7 225.8,91.4C225.2,91.8 225.0,91.8 223.5,91.5C222.6,91.4 220.7,91.1 219.2,91.0C217.8,90.9 215.7,90.6 214.6,90.4C210.9,89.7 207.6,89.2 205.2,89.0C202.2,88.7 198.3,88.1 195.0,87.5C193.6,87.2 190.6,86.8 188.4,86.5C186.2,86.2 183.2,85.8 181.9,85.5C177.3,84.6 177.6,84.6 175.9,85.7C173.2,87.4 172.7,87.7 170.8,88.7C169.5,89.3 168.8,89.9 168.5,90.3C168.3,90.7 167.9,91.4 167.6,91.7C167.3,92.1 166.8,92.9 166.4,93.6C166.0,94.3 165.2,95.7 164.6,96.7C163.4,98.5 162.3,100.1 160.2,103.3C157.4,107.8 155.6,110.5 154.9,111.4C153.3,113.5 153.5,115.3 155.4,117.5C155.6,117.7 156.2,118.6 156.7,119.6C157.5,121.0 159.9,125.1 160.7,126.5C160.9,126.7 161.6,128.0 162.4,129.4C164.6,133.3 166.5,136.5 167.4,138.0C168.4,139.5 170.0,142.4 171.4,144.9C171.9,145.8 172.6,147.1 173.1,147.7C174.6,150.1 175.3,151.3 176.5,153.3C178.5,157.1 179.3,158.4 180.9,160.9C183.4,164.8 184.7,167.5 184.2,167.8C183.9,168.0 165.9,168.1 165.3,167.8ZM206.3,113.1C205.6,111.8 205.4,111.8 201.8,111.9C199.9,112.0 196.1,111.9 193.2,111.8C190.4,111.6 184.0,111.4 178.9,111.2C167.0,110.9 167.3,111.0 169.5,108.0C170.0,107.2 171.3,105.4 172.4,103.8C173.4,102.3 174.5,100.9 174.8,100.7C175.4,100.4 181.9,101.6 184.4,102.6C184.9,102.8 186.8,103.3 188.6,103.6C190.3,104.0 192.3,104.4 193.0,104.6C194.2,105.0 196.8,105.5 199.9,106.2C201.5,106.5 202.0,106.5 202.8,106.2C203.7,105.9 203.8,106.0 204.3,106.4C205.0,107.0 207.3,107.7 210.8,108.4C213.4,108.9 213.8,109.0 214.8,109.9L215.5,110.6L219.1,110.3C224.0,109.9 224.1,110.0 222.6,112.1C221.4,113.8 221.9,113.7 213.9,113.7L206.8,113.8L206.3,113.1ZM196.7,57.5C200.4,57.3 200.4,57.3 197.6,54.3L195.4,52.0L190.9,51.4C188.4,51.0 185.6,50.6 184.8,50.4C183.3,50.1 180.7,49.8 173.3,49.1C171.0,48.9 170.8,49.2 172.8,50.6C173.7,51.2 174.9,52.1 175.6,52.6C176.3,53.1 177.5,53.8 178.2,54.2C179.0,54.6 180.6,55.7 181.8,56.5L183.9,58.0L188.9,57.9C191.6,57.8 195.2,57.6 196.7,57.5Z" fill="#909495"/><path d="M165.3,166.9C165.0,166.6 164.7,166.2 164.6,166.0C164.4,165.6 159.6,160.4 156.0,156.8C155.4,156.1 154.1,154.7 153.2,153.6C152.2,152.4 151.4,151.5 151.3,151.5C151.2,151.5 150.2,150.4 149.1,149.1C148.0,147.7 146.1,145.6 144.9,144.4C140.7,139.9 138.9,137.5 138.6,135.8C138.4,134.5 137.7,133.8 136.6,133.8C135.9,133.8 135.5,133.5 134.4,132.4C132.2,130.3 130.2,128.0 130.2,127.6C130.2,127.1 130.8,127.2 131.4,127.8C132.2,128.7 133.5,128.0 133.5,126.6C133.5,126.1 133.8,125.6 134.8,124.7C136.0,123.5 136.1,123.4 135.7,122.9C135.5,122.6 135.1,121.9 134.8,121.4C134.4,120.8 133.9,120.4 133.5,120.3C133.1,120.3 132.6,120.0 132.3,119.7C131.8,119.1 131.3,119.1 130.5,119.6C129.9,120.1 129.2,120.0 129.2,119.4C129.2,119.2 129.6,118.9 130.1,118.6C131.4,117.9 131.4,117.5 130.3,116.0C129.7,115.3 129.2,114.3 129.1,113.8C128.8,112.0 126.4,108.2 125.5,108.2C125.0,108.2 125.3,107.7 126.0,106.9C127.6,105.4 127.9,104.2 126.7,104.2C125.7,104.3 126.3,103.1 128.8,100.2C129.1,99.9 129.7,99.2 130.1,98.6C130.5,98.1 132.0,96.4 133.3,94.9C134.7,93.4 136.5,91.3 137.3,90.3C138.6,88.6 143.5,83.0 145.8,80.6C147.8,78.5 147.9,78.5 132.4,78.5C124.6,78.5 119.0,78.4 119.0,78.3C119.0,78.0 120.3,75.9 122.1,73.2C124.8,69.1 125.2,68.6 125.3,68.1C125.4,67.8 125.9,67.0 126.4,66.2C126.9,65.5 127.6,64.3 127.9,63.7C128.2,63.1 128.9,61.9 129.5,61.1C130.0,60.3 130.5,59.6 130.5,59.5C130.5,59.3 130.9,58.6 131.5,57.8C132.0,57.0 132.5,56.3 132.5,56.2C132.5,56.1 133.1,55.0 133.8,53.8C134.6,52.6 135.2,51.4 135.3,51.2C135.4,51.0 136.1,49.9 136.9,48.8C139.6,44.8 138.8,43.7 135.2,46.5C132.8,48.4 128.0,51.8 127.7,51.8C127.5,51.8 127.0,52.1 126.5,52.5C126.0,52.9 125.2,53.4 124.7,53.5C124.2,53.7 123.4,54.2 122.9,54.7C122.3,55.2 120.9,56.4 119.7,57.4C118.4,58.3 117.0,59.5 116.5,59.9C116.0,60.3 115.3,60.9 114.9,61.1C114.5,61.4 113.1,62.4 111.8,63.5C110.5,64.5 108.4,66.2 107.1,67.1C105.9,68.1 104.3,69.3 103.7,69.8C103.1,70.3 101.5,71.6 100.1,72.7C98.8,73.8 97.5,74.8 97.3,75.0C97.1,75.3 96.5,75.7 95.9,76.1C95.3,76.5 94.8,76.9 94.8,77.0C94.8,77.1 94.3,77.5 93.7,77.8C93.1,78.2 91.2,79.6 89.4,81.0C87.6,82.4 86.0,83.5 85.8,83.5C85.4,83.5 85.4,82.8 85.9,82.3C86.3,82.0 86.3,81.9 86.0,81.8C85.2,81.5 84.0,80.2 84.0,79.5C84.0,79.2 83.8,78.5 83.5,78.1C83.2,77.6 83.0,76.8 83.0,76.3C83.0,75.7 82.8,75.2 82.6,75.0C82.4,74.8 82.2,74.5 82.2,74.3C82.2,74.1 82.0,73.6 81.8,73.2C81.5,72.9 81.3,72.5 81.3,72.4C81.2,70.8 77.8,67.5 76.1,67.5C74.8,67.5 75.9,66.1 82.9,59.1C91.7,50.4 94.4,47.8 95.2,47.5C95.6,47.3 96.0,47.1 96.0,47.0C96.0,46.9 96.6,46.4 97.4,46.0C98.2,45.5 99.4,44.8 100.1,44.3C100.8,43.8 101.9,43.1 102.7,42.7C104.3,41.9 106.0,40.8 107.9,39.5C108.6,38.9 109.7,38.3 110.3,38.0C112.7,36.8 113.8,35.9 113.8,35.2C113.8,34.6 113.1,33.7 112.6,33.7C112.5,33.7 111.8,33.4 111.1,32.9C110.4,32.4 109.5,31.9 109.2,31.8C108.3,31.4 108.3,30.9 109.3,30.3C110.9,29.2 114.3,26.7 118.1,23.6C119.4,22.5 121.1,21.2 121.8,20.8C123.9,19.2 124.9,18.4 125.8,17.6C126.2,17.2 127.7,16.0 129.0,15.0C130.3,14.1 131.9,12.8 132.6,12.3C135.3,10.1 135.9,9.6 136.8,9.1C137.2,8.9 138.1,8.2 138.8,7.5C139.4,6.9 140.5,6.0 141.2,5.5C141.9,4.9 142.5,4.4 142.6,4.3C143.0,3.6 143.6,4.0 143.4,4.9C143.2,6.6 142.5,10.1 142.1,11.2C141.9,11.9 141.6,13.6 141.5,15.1C141.4,16.6 141.2,18.1 141.0,18.6C140.9,19.0 140.7,20.3 140.6,21.4C140.6,22.5 140.2,24.6 139.9,26.2C139.3,29.6 139.5,30.1 141.4,30.4C142.1,30.5 143.2,30.7 143.9,30.9C147.4,31.8 148.5,31.6 148.5,30.1C148.5,29.1 149.0,29.0 150.7,29.8C151.9,30.3 154.0,30.9 156.1,31.3C156.8,31.4 157.9,31.7 158.5,32.0C160.4,32.7 162.1,33.2 163.0,33.3C163.5,33.3 164.5,33.5 165.2,33.8C166.0,34.0 166.8,34.2 167.0,34.2C167.3,34.2 168.0,34.7 168.8,35.3C170.5,36.8 171.9,37.5 172.9,37.5C173.3,37.5 174.2,37.7 174.9,37.9C175.5,38.1 176.4,38.2 176.7,38.2C177.4,38.2 181.0,39.3 182.5,39.9C183.0,40.1 184.0,40.4 184.8,40.5C186.9,40.9 190.0,41.7 192.2,42.5C193.4,42.9 195.2,43.3 196.2,43.4C198.4,43.5 199.1,44.0 200.3,45.9C200.8,46.6 201.9,48.0 202.8,49.1C203.7,50.1 205.2,51.7 206.0,52.8C207.7,55.0 208.1,55.1 211.0,55.3C212.7,55.4 214.0,55.8 217.8,57.0C218.5,57.3 219.5,57.5 219.9,57.6C221.9,58.0 225.2,58.8 226.2,59.1C228.1,59.7 230.3,60.2 232.0,60.4C232.9,60.5 233.8,60.6 234.1,60.8C234.3,60.9 235.2,61.2 236.1,61.4C236.9,61.6 238.4,61.9 239.2,62.1C240.1,62.3 241.7,62.6 242.8,62.8C245.6,63.2 245.5,64.5 242.7,64.7C240.8,64.9 240.7,65.8 242.4,67.4C243.0,68.0 243.8,68.7 244.0,69.1C244.2,69.5 245.4,70.8 246.7,72.1C247.9,73.3 249.4,75.0 250.0,75.8C251.3,77.5 251.5,77.5 252.6,76.0C253.9,74.3 253.8,73.4 252.2,71.6C250.0,69.3 249.7,68.3 251.1,68.6C251.7,68.7 252.2,68.5 253.4,67.9L254.9,67.0L254.0,66.7C253.5,66.5 253.3,66.3 253.3,66.0C253.4,65.4 254.8,65.4 256.5,66.0C257.3,66.3 258.3,66.5 258.7,66.5C261.8,66.5 261.9,67.0 259.2,70.0C258.0,71.3 256.3,73.4 255.3,74.6C254.3,75.9 253.0,77.4 252.4,78.0C251.9,78.6 250.8,79.9 250.0,80.9C249.2,81.8 248.4,82.8 248.1,83.1C247.8,83.4 247.2,84.2 246.7,84.8C245.8,85.9 245.1,86.4 241.7,88.6C241.1,88.9 239.8,89.8 238.7,90.6L236.8,91.9L233.3,91.8C230.0,91.7 229.7,91.7 229.1,92.2C228.2,93.0 227.1,92.9 227.4,92.2C227.9,90.4 227.1,89.7 225.7,90.6C225.2,91.0 224.9,91.0 224.1,90.8C223.6,90.6 222.4,90.5 221.5,90.5C219.8,90.5 211.7,89.4 210.3,89.0C209.9,88.9 208.6,88.7 207.4,88.6C206.3,88.5 204.4,88.3 203.1,88.1C201.9,87.9 200.4,87.8 199.9,87.8C199.3,87.8 198.0,87.5 197.0,87.3C196.0,87.0 194.4,86.7 193.6,86.6C192.8,86.5 191.5,86.3 190.8,86.1C190.0,85.9 188.5,85.7 187.4,85.6C186.3,85.5 184.6,85.3 183.6,85.1C179.3,84.3 177.4,84.1 176.5,84.7C176.0,85.0 175.1,85.5 174.4,85.9C173.7,86.2 172.9,86.7 172.7,86.9C172.5,87.1 171.5,87.7 170.4,88.2C169.0,88.9 168.3,89.4 168.0,89.9C167.8,90.3 167.1,91.3 166.6,92.2C166.0,93.1 165.5,93.9 165.5,94.0C165.5,94.2 162.9,98.1 162.2,98.9C162.0,99.2 161.5,100.0 161.1,100.8C160.3,102.3 157.8,106.0 156.6,107.7C156.1,108.3 155.8,108.9 155.8,109.0C155.8,109.2 155.3,109.8 154.7,110.6C153.8,111.8 152.8,113.5 152.8,113.9C152.8,114.0 153.3,115.0 153.9,116.1C154.5,117.2 155.4,118.7 155.8,119.5C156.2,120.3 156.8,121.3 157.1,121.8C158.8,124.4 160.5,127.2 160.7,127.6C160.8,127.9 161.4,129.1 162.2,130.3C162.9,131.5 163.5,132.6 163.5,132.7C163.5,132.8 164.0,133.5 164.5,134.3C165.1,135.1 165.5,135.9 165.5,136.0C165.5,136.1 166.0,137.0 166.6,137.9C167.2,138.8 167.8,139.6 167.8,139.6C167.8,139.7 168.4,140.9 169.2,142.4C170.1,143.8 170.8,145.0 170.8,145.1C170.8,145.2 171.2,145.9 171.7,146.7C172.3,147.5 172.7,148.2 172.7,148.3C172.7,148.5 173.4,149.5 174.1,150.6C174.9,151.8 175.6,153.0 175.8,153.4C175.9,153.8 176.4,154.6 176.9,155.4C177.4,156.1 177.8,156.8 177.8,157.0C177.8,157.2 178.1,157.8 178.5,158.4C178.9,158.9 179.6,160.1 180.0,160.9C180.4,161.7 181.2,162.8 181.7,163.4C182.1,164.0 182.5,164.5 182.5,164.7C182.5,164.8 182.7,165.3 183.0,165.9C183.3,166.5 183.5,167.1 183.5,167.1C183.0,167.6 165.7,167.3 165.3,166.9ZM126.5,123.7C126.0,123.2 125.1,122.1 124.4,121.4C123.8,120.7 123.3,120.0 123.3,119.8C123.3,119.6 123.1,119.5 123.0,119.5C122.9,119.5 122.8,119.3 122.8,119.1C122.8,118.9 122.9,118.8 123.1,118.8C123.3,118.8 123.5,118.9 123.5,119.1C123.5,119.4 123.9,119.5 125.2,119.5C127.4,119.5 129.2,121.1 127.6,121.7C127.1,121.8 127.2,122.1 127.8,123.3C128.6,125.1 128.0,125.4 126.5,123.7ZM207.0,112.7C206.8,112.6 206.6,112.3 206.4,112.0L206.1,111.4L199.4,111.2C195.7,111.1 190.8,110.9 188.6,110.8C186.4,110.6 182.2,110.5 179.2,110.5C171.9,110.5 169.2,110.3 169.3,109.8C169.3,109.3 170.3,107.7 171.1,106.8C171.4,106.5 171.8,105.9 172.0,105.6C172.2,105.2 172.7,104.5 173.1,104.1C173.4,103.6 174.0,102.8 174.3,102.2C174.9,101.1 175.4,101.0 178.3,101.7C179.3,102.0 180.5,102.2 180.9,102.3C181.3,102.3 182.1,102.4 182.6,102.6C184.1,103.2 187.6,104.2 189.9,104.6C191.9,105.0 193.4,105.4 196.5,106.1C200.6,107.1 202.2,107.3 202.8,107.0C203.2,106.8 203.5,106.8 204.7,107.5C206.1,108.2 208.9,108.9 211.8,109.3C213.1,109.4 213.5,109.6 214.3,110.4L215.2,111.3L217.7,111.2C219.0,111.1 220.7,110.9 221.3,110.8C222.7,110.7 222.8,110.9 221.9,112.1L221.4,112.8L214.3,112.8C210.4,112.9 207.1,112.8 207.0,112.7ZM247.9,66.8C246.8,65.6 246.8,65.6 247.6,64.7C248.4,63.9 248.2,63.9 249.8,64.4C251.1,64.8 251.4,65.5 250.4,65.9C250.1,66.0 249.9,66.4 249.8,66.9C249.7,68.0 249.1,68.0 247.9,66.8ZM193.7,58.3C201.3,58.2 201.6,58.1 200.9,56.8C200.7,56.4 200.3,55.9 200.0,55.8C199.4,55.4 197.4,53.3 196.6,52.2C196.0,51.3 195.2,51.1 191.5,50.8C189.8,50.6 187.9,50.4 187.4,50.2C185.0,49.6 180.5,48.9 176.6,48.7C174.3,48.6 171.9,48.5 171.3,48.4C169.6,48.1 169.5,49.5 171.2,50.3C171.7,50.6 172.6,51.1 173.1,51.6C174.2,52.5 175.9,53.6 178.2,54.9C179.1,55.4 180.6,56.4 181.4,57.1C183.5,58.6 183.8,58.8 185.5,58.6C186.3,58.6 189.9,58.4 193.7,58.3Z" fill="#e9edee"/><path d="M11.0,174.7C11.0,174.3 12.2,173.1 13.2,172.4C13.6,172.2 15.6,170.4 17.8,168.4C19.9,166.4 23.7,163.0 26.2,160.8C28.6,158.6 32.8,155.0 35.3,152.8C37.8,150.5 40.6,148.0 41.5,147.3C42.3,146.5 44.3,144.8 45.7,143.5C48.7,140.8 55.2,135.1 59.8,131.2C61.4,129.8 63.9,127.7 65.2,126.5C66.5,125.3 68.3,123.8 69.1,123.1C71.7,121.0 77.3,116.2 79.6,114.1C80.9,113.0 83.0,111.2 84.3,110.1C85.5,109.0 86.8,107.9 87.0,107.7C87.2,107.5 88.3,106.5 89.5,105.5C90.7,104.5 93.3,102.2 95.2,100.4C97.2,98.6 99.7,96.4 100.8,95.5C101.8,94.6 105.0,91.8 107.8,89.2C114.0,83.5 113.6,83.7 117.0,84.0C118.8,84.2 121.8,84.2 126.1,84.0C137.4,83.6 137.7,83.6 135.4,85.3C134.0,86.4 132.2,87.9 128.9,90.9C126.1,93.4 122.1,96.7 120.0,98.2C119.4,98.7 117.9,99.7 116.8,100.6C115.6,101.5 114.1,102.5 113.5,102.9C112.9,103.3 112.2,103.8 111.9,104.0C111.6,104.3 110.1,105.4 108.5,106.5C106.9,107.7 104.4,109.5 103.1,110.5C101.7,111.5 99.5,113.1 98.2,114.0C97.0,114.9 94.6,116.6 93.1,117.8C91.5,119.0 88.8,121.0 87.0,122.2C85.1,123.4 83.0,124.9 82.2,125.5C81.4,126.1 80.2,127.1 79.4,127.7C78.6,128.3 76.7,129.7 75.2,130.7C73.6,131.7 71.7,133.1 70.9,133.7C70.0,134.3 67.5,136.1 65.1,137.8C62.8,139.4 60.5,141.0 60.1,141.3C56.6,143.9 55.5,144.7 52.0,147.0C51.5,147.3 50.3,148.2 49.4,148.9C47.5,150.3 40.1,155.6 37.6,157.2C36.8,157.8 35.4,158.8 34.5,159.4C33.6,160.1 31.9,161.2 30.8,162.0C29.6,162.8 28.0,163.9 27.2,164.5C26.5,165.0 23.7,167.0 21.0,168.7C18.4,170.5 15.3,172.7 14.3,173.5C12.4,175.0 11.0,175.5 11.0,174.7Z" fill="#d0303a"/></g></svg>',
    joColor: '<svg class="bm" viewBox="0 0 260 240" aria-hidden="true"><g transform="translate(-11.00 4) scale(0.8198)"><path d="M134.0,258.8C131.9,257.6 120.6,250.0 116.4,247.1C109.9,242.5 103.3,237.4 97.1,232.1C95.3,230.6 93.1,228.8 92.2,228.1C91.4,227.4 90.3,226.4 89.9,226.0C89.5,225.6 88.3,224.5 87.4,223.7C83.5,220.4 78.7,215.9 74.4,211.8L70.0,207.4L70.0,202.2C70.0,196.0 69.8,196.1 73.4,199.8C74.9,201.3 77.6,204.0 79.5,205.7C81.4,207.4 84.9,210.7 87.3,213.0C89.7,215.3 93.4,218.6 95.4,220.4C97.4,222.2 100.0,224.4 101.1,225.5C102.2,226.5 104.3,228.2 105.8,229.4C109.2,231.9 112.7,234.6 116.1,237.2C118.5,239.1 120.6,240.6 127.2,244.9C132.3,248.2 135.3,250.1 137.6,251.5C138.9,252.2 140.8,253.5 142.0,254.3C143.2,255.0 145.7,256.5 147.5,257.5C152.0,260.1 152.1,260.0 143.3,260.0L135.9,259.9L134.0,258.8ZM190.0,259.7C190.0,259.5 191.2,258.7 192.7,257.9C194.2,257.1 196.4,255.7 197.8,254.9C199.1,254.0 201.1,252.7 202.4,252.0C203.6,251.3 205.4,250.1 206.4,249.5C207.3,248.9 209.5,247.5 211.2,246.4C214.3,244.5 219.4,240.9 222.8,238.4C223.6,237.8 225.9,236.1 227.7,234.7C239.9,225.6 249.1,217.4 265.2,201.6C269.3,197.6 273.8,193.3 275.1,192.0L277.6,189.6L278.3,186.6C278.7,185.0 279.1,183.3 279.2,182.8C279.2,182.4 279.5,182.0 279.7,182.0C279.9,182.0 280.0,183.4 280.0,190.2L280.0,198.4L275.6,202.7C273.1,205.0 268.7,209.3 265.6,212.2C257.0,220.6 243.6,232.6 240.0,235.1C239.2,235.6 237.7,236.9 236.5,237.9C231.3,242.3 213.6,254.7 206.6,258.8L204.5,260.0L197.3,260.0C191.6,260.0 190.0,259.9 190.0,259.7ZM168.7,245.3C168.4,243.8 168.0,241.6 167.9,240.4C166.8,232.9 165.2,221.2 164.8,218.2C164.7,216.8 164.1,212.5 163.6,209.6C163.4,208.4 163.1,206.4 163.0,205.2C162.8,204.1 162.6,202.2 162.4,201.1C161.9,198.5 161.3,194.5 161.1,192.6C161.0,191.8 160.7,189.5 160.5,187.5C160.2,185.5 159.9,182.5 159.7,180.9C159.3,174.4 158.9,172.2 158.4,171.7C158.0,171.3 157.0,165.3 157.0,163.4C157.0,161.8 156.7,161.8 154.6,163.7C153.5,164.6 152.2,165.8 151.6,166.3C151.0,166.7 149.4,168.1 148.1,169.4C144.7,172.4 143.0,173.9 141.3,175.2C140.5,175.8 138.8,177.3 137.4,178.6C136.0,179.9 134.4,181.3 133.8,181.7C133.1,182.2 131.9,183.3 130.9,184.2C130.0,185.0 128.3,186.5 127.1,187.5C125.9,188.4 124.2,189.9 123.5,190.7C122.7,191.5 121.1,193.0 119.9,194.0C118.6,195.0 116.6,196.9 115.2,198.1C111.7,201.5 107.4,205.0 106.8,205.0C106.2,205.0 106.5,204.3 107.7,203.0C111.8,198.0 120.0,188.8 121.1,187.8C121.5,187.4 123.1,185.7 124.7,183.9C129.4,178.5 133.1,174.3 133.7,173.8C134.8,172.9 141.2,165.4 141.2,165.1C141.2,164.5 140.3,164.7 134.4,166.5C132.7,167.0 130.6,167.6 127.8,168.2C126.1,168.6 115.2,171.5 113.8,171.9C112.6,172.2 113.3,171.3 114.6,170.9C115.3,170.6 117.6,169.7 119.6,168.7C121.7,167.8 124.7,166.5 126.4,165.9C128.0,165.3 130.7,164.3 132.4,163.6C134.0,163.0 136.2,162.2 137.1,161.8C139.0,161.1 140.5,160.2 140.5,159.6C140.5,159.5 140.7,159.2 140.9,159.2C141.6,158.9 141.2,158.5 140.2,158.5C139.1,158.5 137.1,157.4 136.9,156.7C136.8,156.4 136.3,156.0 135.9,155.9C135.4,155.7 135.0,155.4 135.0,155.3C134.4,154.2 132.4,153.8 129.8,154.4C129.4,154.5 129.2,154.4 129.1,154.0C128.9,153.3 128.4,153.4 127.9,154.3C127.5,155.0 127.5,155.1 127.9,155.4C128.6,156.0 128.3,156.2 126.8,156.2C125.0,156.2 118.1,155.6 116.3,155.3C115.6,155.1 113.5,154.8 111.7,154.6C109.9,154.4 108.4,154.2 108.2,154.1C108.0,153.9 103.6,153.3 98.2,152.8C95.8,152.5 92.2,152.0 90.1,151.8C88.1,151.5 85.2,151.1 83.8,150.9C78.0,150.3 82.7,149.8 94.8,149.8L100.5,149.8L100.7,150.3C101.6,152.7 108.1,153.2 109.1,150.9L109.6,149.9L118.2,149.8C126.5,149.7 130.9,150.0 131.3,150.5C131.5,150.9 138.6,150.7 138.9,150.3C139.5,149.5 145.2,149.6 145.2,150.4C145.2,150.7 145.5,150.8 147.0,150.6C149.3,150.4 150.2,151.5 149.2,153.3C149.0,153.7 149.0,153.9 149.2,154.0C149.4,154.0 149.9,154.4 150.4,154.8C151.4,155.7 151.5,155.7 151.3,154.8C151.2,154.2 151.3,154.0 151.6,154.0C151.8,154.0 152.0,154.1 152.0,154.3C152.0,154.4 152.3,154.5 152.6,154.5C153.1,154.4 153.3,153.0 152.7,152.8C152.4,152.7 152.4,151.8 152.8,151.8C153.0,151.8 153.3,152.0 153.6,152.2C154.2,152.8 155.6,153.1 155.9,152.8C155.9,152.6 155.9,152.5 155.8,152.4C155.6,152.3 155.5,151.8 155.5,151.3C155.5,149.5 157.7,149.1 162.7,149.8C165.0,150.1 165.2,150.4 164.2,151.6C163.1,153.0 164.3,152.5 167.2,150.4C168.1,149.8 168.7,149.5 169.2,149.5L169.8,149.6L169.7,170.2C169.7,181.6 169.7,203.7 169.7,219.4C169.8,243.5 169.8,248.0 169.5,248.0C169.2,248.0 169.0,247.2 168.7,245.3ZM233.4,205.9C233.0,205.6 231.2,204.5 229.5,203.3C227.8,202.1 224.3,199.7 221.8,198.0C216.9,194.8 216.6,194.6 211.0,190.6C209.0,189.2 206.3,187.4 205.0,186.6C202.4,185.1 196.3,181.0 193.1,178.7C192.0,178.0 190.4,177.0 189.6,176.5C188.8,176.1 187.5,175.2 186.7,174.6C186.0,174.0 184.9,173.3 184.4,173.1C183.4,172.6 183.3,171.9 183.8,168.8C184.2,166.7 183.9,166.0 181.9,163.4C178.7,159.4 175.6,155.1 175.3,154.6C175.1,154.3 174.4,153.3 173.7,152.4C172.4,150.6 172.2,150.1 173.0,149.9C173.2,149.8 191.5,149.8 213.6,149.9C235.8,150.0 255.8,150.1 258.2,150.1C264.3,150.1 264.0,150.5 257.4,151.3C254.7,151.7 251.2,152.2 249.8,152.4C248.3,152.6 246.5,152.8 245.8,152.9C243.8,153.1 239.1,153.7 235.4,154.3C226.7,155.5 221.0,156.3 216.1,156.9C214.2,157.1 211.2,157.5 209.4,157.7C207.6,158.0 205.6,158.2 204.9,158.2C204.2,158.2 202.5,158.4 201.1,158.6C199.8,158.8 198.3,159.0 197.8,159.0C197.3,159.0 196.8,159.2 196.4,159.6C195.9,160.0 195.4,160.3 194.9,160.3C194.5,160.3 193.1,160.5 191.9,160.7C190.6,161.0 188.8,161.3 187.7,161.4C185.6,161.6 185.5,161.7 187.1,162.7C187.7,163.1 188.9,164.2 189.9,165.3C190.8,166.4 192.3,167.8 193.1,168.4C193.9,169.1 195.6,170.6 196.8,171.7C199.3,174.3 204.1,178.6 205.4,179.5C206.0,179.8 208.0,181.7 209.9,183.6C212.0,185.7 214.7,188.1 216.7,189.6C218.5,191.0 221.8,193.8 224.0,195.9C226.3,197.9 228.7,200.1 229.4,200.6C234.4,204.6 236.7,207.6 233.4,205.9ZM150.5,180.6C150.5,178.3 153.1,173.8 154.4,173.8C155.1,173.8 154.3,175.7 153.3,176.3C152.8,176.6 152.4,177.3 151.9,178.7C151.3,180.4 150.5,181.4 150.5,180.6ZM185.2,180.1C185.2,180.0 184.8,179.4 184.2,178.8C183.1,177.5 182.6,176.1 182.9,175.0C183.2,173.4 183.8,174.0 185.2,177.8C186.1,180.2 186.1,180.2 185.7,180.2C185.4,180.2 185.2,180.2 185.2,180.1ZM150.6,159.3C151.4,159.0 150.7,158.7 148.3,158.3C145.1,157.8 143.0,157.7 142.1,158.1C141.4,158.5 141.4,158.5 142.8,158.5C143.6,158.5 144.5,158.6 144.8,158.8C145.7,159.3 149.7,159.6 150.6,159.3ZM168.0,146.9C167.7,146.7 166.9,146.5 166.4,146.4C165.0,146.1 159.4,143.8 156.3,142.2C153.1,140.6 151.6,140.4 148.1,141.2C144.0,142.3 118.5,142.6 118.5,141.6C118.5,141.4 118.6,141.2 118.7,141.2C121.2,141.2 130.2,140.0 133.7,139.2C134.2,139.1 135.4,139.0 136.3,139.0C138.1,139.0 144.2,138.0 144.7,137.7C145.3,137.2 145.0,136.5 143.7,135.5C143.0,134.9 142.3,134.1 142.1,133.7C141.8,132.9 134.6,124.1 133.3,122.9C132.8,122.5 131.7,121.3 131.0,120.3C128.7,117.4 125.4,113.6 121.7,109.9C117.9,105.9 114.5,102.2 112.5,99.6C111.7,98.7 110.5,97.4 109.9,96.8C109.3,96.1 108.8,95.5 108.8,95.3C108.8,94.6 109.6,95.1 111.1,96.5C111.9,97.3 113.7,98.8 115.0,99.9C116.3,101.0 119.2,103.6 121.5,105.8C123.8,107.9 126.5,110.3 127.5,111.1C129.7,112.9 132.2,115.0 135.7,118.4C137.2,119.8 139.4,121.7 140.6,122.6C143.5,124.9 147.0,127.8 147.8,128.6C148.5,129.5 156.4,136.1 158.2,137.4C159.0,137.9 160.6,139.3 161.8,140.4C164.8,143.2 165.3,142.8 162.8,139.8C161.5,138.2 157.8,132.4 157.7,132.0C157.6,129.0 157.7,126.7 157.9,126.7C158.8,126.8 159.7,122.3 159.8,118.7C159.8,118.0 159.9,116.2 160.1,114.8C160.3,113.3 160.6,111.1 160.8,109.8C161.1,106.8 162.4,98.2 162.9,94.9C163.8,88.9 166.0,72.0 166.0,70.4C166.0,70.1 166.3,70.0 168.0,70.0L170.1,70.0L169.9,74.2C169.8,76.5 169.7,93.8 169.6,112.8C169.6,151.2 169.8,147.9 168.0,146.9ZM172.8,146.5C172.8,146.1 174.4,142.9 175.6,140.9C177.0,138.5 178.1,136.4 179.0,134.1C179.4,133.0 180.3,131.2 181.0,130.1C181.6,129.0 182.3,127.9 182.4,127.6C182.5,127.3 182.7,127.0 182.9,127.0C183.3,127.0 183.3,127.1 184.0,130.7C184.3,132.3 184.4,133.7 184.3,134.3C184.1,135.5 184.6,135.6 185.6,134.5C186.0,134.1 187.3,133.1 188.4,132.4C189.5,131.6 191.3,130.3 192.4,129.4C193.5,128.4 195.2,127.1 196.2,126.3C197.2,125.5 198.8,124.3 199.7,123.5C200.6,122.8 201.9,121.7 202.6,121.1C203.3,120.6 204.8,119.2 206.0,118.1C207.2,117.0 209.3,115.2 210.8,114.1C212.3,113.1 214.5,111.4 215.7,110.3C216.9,109.3 219.1,107.4 220.7,106.1C222.2,104.8 224.1,103.1 224.9,102.2C226.6,100.4 233.3,94.8 233.7,94.8C234.8,94.8 232.2,98.1 226.7,103.6C225.0,105.4 221.1,109.5 218.1,112.8C215.1,116.0 210.0,121.3 206.9,124.6C195.9,136.1 196.1,135.7 199.9,135.4C201.6,135.2 202.1,135.3 202.3,135.5C202.7,136.3 202.5,136.5 201.3,136.5C198.7,136.6 198.8,137.3 201.4,137.6C203.8,138.0 204.6,139.1 202.2,138.9C201.5,138.9 198.9,138.7 196.6,138.5L192.3,138.2L188.7,139.8C186.7,140.7 184.8,141.5 184.5,141.6C184.2,141.7 182.4,142.6 180.6,143.5C178.8,144.4 176.8,145.4 176.0,145.6C175.2,145.9 174.4,146.2 174.1,146.4C173.6,146.8 172.8,146.9 172.8,146.5ZM155.6,126.2C155.2,125.8 154.2,125.2 153.4,124.8C151.7,123.8 151.3,123.2 151.2,121.9C151.2,121.3 151.0,120.3 150.7,119.5C150.5,118.7 149.9,117.2 149.6,116.0C149.2,114.8 148.5,112.3 147.9,110.4C146.5,105.8 146.3,105.0 146.8,105.0C147.1,105.0 147.4,105.2 147.5,105.5C147.7,105.8 148.3,106.8 148.9,107.6C150.1,109.2 151.7,112.2 152.9,115.0C153.8,117.3 156.0,123.2 156.4,124.5C156.6,125.1 156.8,125.9 156.9,126.2C157.1,126.9 156.5,126.9 155.6,126.2ZM190.7,112.6C189.8,111.8 192.3,105.2 193.4,105.2C193.9,105.2 193.9,105.2 192.6,109.2C191.5,112.4 191.2,113.1 190.7,112.6Z" fill="#909495"/><path d="M168.5,277.5C168.0,277.2 165.7,276.1 163.2,274.9C160.8,273.7 158.3,272.4 157.5,272.0C156.7,271.6 154.6,270.5 152.6,269.6C147.5,267.1 137.0,260.8 137.0,260.3C137.0,260.0 135.6,259.0 132.7,257.3C130.3,255.8 127.5,254.0 126.5,253.3C125.5,252.5 123.7,251.3 122.6,250.6C118.8,248.3 106.1,238.9 102.5,235.9C101.5,235.0 99.6,233.4 98.3,232.3C97.0,231.3 95.0,229.6 93.7,228.6C92.5,227.6 90.6,225.9 89.4,224.8C88.3,223.7 87.0,222.5 86.5,222.1C84.4,220.5 78.8,215.3 74.6,211.2C72.1,208.7 69.9,206.7 69.7,206.8C69.4,206.8 67.5,205.1 65.4,203.1C63.3,201.0 60.2,198.0 58.4,196.4C55.6,193.7 55.2,193.2 55.0,192.2C54.9,191.6 54.2,188.9 53.5,186.2C52.8,183.4 52.1,180.7 52.0,180.0C51.9,179.4 51.5,177.1 51.0,175.0C50.6,172.9 50.1,169.8 49.9,168.2C48.1,154.3 48.1,153.5 48.2,92.0L48.3,38.5L49.2,37.9C49.9,37.5 54.7,35.6 67.5,30.8C68.4,30.5 71.7,29.4 74.8,28.4C77.8,27.4 81.7,26.1 83.2,25.5C86.7,24.3 92.0,22.8 99.2,20.9C102.2,20.1 105.9,19.1 107.4,18.7C111.2,17.8 126.1,14.9 131.2,14.1C131.7,14.1 133.9,13.7 136.1,13.4C141.3,12.6 145.6,12.1 149.6,11.8C151.4,11.6 153.7,11.4 154.6,11.4C166.6,10.4 185.0,10.8 196.0,12.3C197.0,12.4 198.9,12.6 200.1,12.8C201.4,12.9 202.8,13.1 203.2,13.1C206.2,13.6 213.8,14.9 216.1,15.4C217.1,15.6 218.4,15.8 219.0,15.9C220.5,16.1 226.2,17.2 228.2,17.6C229.1,17.8 230.9,18.2 232.2,18.5C233.6,18.8 236.0,19.4 237.8,20.0C239.5,20.5 241.8,21.2 242.9,21.5C249.9,23.3 254.1,24.5 259.2,26.3C267.2,28.9 273.8,31.2 277.0,32.5C278.4,33.1 281.9,34.4 284.6,35.4C290.3,37.5 292.0,38.2 292.0,38.4C292.2,47.7 292.0,147.7 291.8,150.2C291.4,155.5 290.8,162.8 290.5,165.2C290.4,166.4 290.1,168.4 290.0,169.6C289.3,175.7 288.4,180.8 287.2,184.6C285.8,189.3 285.5,190.4 285.1,192.0C284.6,193.8 281.2,197.8 280.2,197.8C279.7,197.8 278.6,198.8 270.2,207.1C266.0,211.3 257.3,219.5 255.9,220.8C255.2,221.3 253.8,222.6 252.7,223.7C251.6,224.7 249.8,226.3 248.5,227.3C247.3,228.3 245.2,230.1 243.8,231.3C242.5,232.4 240.4,234.1 239.2,235.0C238.1,235.9 236.3,237.3 235.2,238.1C232.8,240.1 228.8,243.1 226.8,244.5C225.9,245.1 224.2,246.3 223.1,247.1C222.0,247.9 220.7,248.9 220.1,249.3C219.6,249.6 216.8,251.4 214.0,253.3C208.5,256.9 205.0,259.2 204.1,259.6C203.8,259.8 203.5,260.0 203.5,260.2C203.5,260.5 203.1,260.9 202.6,261.1C202.2,261.4 200.2,262.5 198.2,263.7C196.2,264.8 194.2,266.0 193.6,266.4C192.8,267.0 187.9,269.6 178.6,274.3C171.9,277.8 170.2,278.4 168.5,277.5ZM173.9,268.2C175.5,267.3 179.6,265.1 182.9,263.3C186.5,261.4 189.3,260.0 189.7,260.0C190.4,260.0 194.5,257.8 196.6,256.3C197.3,255.8 199.1,254.6 200.6,253.8C202.1,252.9 204.6,251.4 206.0,250.4C207.4,249.4 209.5,248.1 210.6,247.5C211.7,247.0 213.4,245.8 214.5,245.0C215.5,244.3 217.7,242.7 219.3,241.7C220.9,240.6 223.0,239.1 223.9,238.3C224.9,237.5 226.6,236.1 227.9,235.3C229.1,234.4 230.7,233.1 231.5,232.5C232.3,231.9 234.0,230.5 235.4,229.5C236.8,228.4 238.6,227.0 239.4,226.2C240.2,225.5 242.4,223.6 244.3,222.0C251.0,216.2 259.4,208.3 266.9,200.9C269.7,198.1 273.3,194.5 275.1,192.9C278.2,189.9 278.3,189.8 278.6,188.4C279.5,184.4 280.0,181.7 280.0,180.4C280.0,179.7 280.2,178.6 280.4,178.0C281.4,175.2 282.8,164.0 283.6,151.8C284.0,146.5 284.6,45.8 284.3,43.8C284.2,43.1 283.6,42.8 278.2,40.9C275.7,40.0 272.4,38.8 270.9,38.3C263.6,35.5 261.1,34.6 257.6,33.6C255.5,33.0 253.0,32.2 252.0,31.9C245.6,29.7 237.8,27.6 229.2,25.8C228.6,25.7 227.1,25.3 225.8,25.0C204.2,20.2 176.6,17.3 162.0,18.3C151.5,19.1 149.8,19.3 147.1,19.6C145.6,19.8 143.5,20.1 142.5,20.2C141.5,20.4 138.4,20.8 135.6,21.2C132.9,21.7 129.4,22.2 127.9,22.4C122.4,23.2 115.5,24.6 110.5,26.0C108.9,26.4 104.9,27.4 101.6,28.2C93.5,30.3 78.9,34.7 72.9,37.0C67.4,39.1 64.8,40.1 61.3,41.2C57.1,42.6 56.1,43.1 55.9,43.6C55.8,44.0 56.0,137.4 56.1,145.1C56.3,153.2 56.7,158.3 57.9,166.9C58.8,173.7 59.2,175.5 61.2,183.7C61.6,185.6 62.0,187.4 62.0,187.6C62.0,188.7 63.0,190.0 66.4,193.0C69.0,195.4 70.0,196.4 70.0,196.9C70.0,197.2 70.6,198.0 71.8,199.1C72.8,200.1 74.9,202.1 76.5,203.6C82.7,209.6 90.4,216.7 94.2,220.1C96.1,221.8 98.9,224.3 100.6,225.8C102.2,227.3 104.4,229.1 105.6,229.9C106.7,230.7 108.5,232.1 109.7,233.1C110.8,234.0 112.5,235.3 113.4,235.9C114.4,236.6 116.0,237.8 117.1,238.8C118.2,239.7 120.0,241.0 121.1,241.6C122.2,242.3 123.6,243.2 124.2,243.6C126.8,245.4 128.0,246.2 130.8,247.9C132.3,248.8 134.0,249.9 134.5,250.2C135.0,250.6 136.5,251.6 137.9,252.4C139.2,253.3 141.9,254.9 143.8,256.1C148.6,259.1 150.3,260.0 151.1,260.0C151.5,260.0 152.7,260.5 153.9,261.2C163.6,266.5 169.7,269.7 170.4,269.7C170.7,269.7 172.2,269.0 173.9,268.2ZM168.7,242.3C168.5,241.0 168.2,239.3 168.1,238.5C168.0,237.7 167.8,236.0 167.6,234.6C167.4,233.2 167.0,230.1 166.8,227.6C166.5,225.2 166.1,222.1 165.9,220.8C165.7,219.4 165.5,217.6 165.4,216.8C165.3,215.9 165.1,214.2 164.9,213.1C164.7,212.0 164.2,209.2 163.9,206.8C163.5,204.3 163.1,201.6 162.9,200.6C162.7,199.7 162.3,197.4 162.1,195.5C161.6,190.6 160.8,183.8 160.5,182.2C160.4,181.5 160.1,179.6 159.9,178.1C159.7,176.6 159.3,174.2 159.1,172.8C158.9,171.3 158.5,168.4 158.2,166.4C157.4,160.0 157.4,160.0 152.7,164.3C151.8,165.0 150.3,166.3 149.2,167.1C148.2,167.9 146.5,169.4 145.5,170.4C144.5,171.5 142.7,172.9 141.5,173.7C140.3,174.5 138.7,175.9 137.9,176.8C137.1,177.6 135.1,179.4 133.6,180.7C132.1,181.9 130.1,183.7 129.1,184.5C128.2,185.4 126.9,186.3 126.4,186.7C125.8,187.0 124.5,188.2 123.5,189.3C122.5,190.4 121.1,191.6 120.6,192.0C120.0,192.4 118.2,193.9 116.7,195.4C114.1,197.8 113.2,198.4 113.3,197.7C113.3,197.2 117.2,192.7 122.3,187.4C123.9,185.7 125.7,183.8 126.3,183.0C126.9,182.2 128.2,180.8 129.2,179.8C130.1,178.7 131.3,177.5 131.7,177.0C132.0,176.5 133.4,175.1 134.6,173.8C135.9,172.4 137.4,170.7 138.1,169.9C138.8,169.1 140.1,167.6 140.9,166.7C143.4,164.1 142.8,162.8 139.9,164.1C136.3,165.5 132.7,166.6 129.2,167.3C127.7,167.6 125.0,168.2 123.4,168.7C119.3,169.8 118.8,169.9 118.8,169.5C118.8,169.0 121.4,167.8 126.2,166.0C128.1,165.3 130.8,164.3 132.2,163.7C133.6,163.2 134.9,162.8 135.1,162.8C135.6,162.8 140.0,161.3 141.1,160.7C142.4,160.1 144.6,160.1 148.0,160.6C152.9,161.4 154.5,161.4 155.4,160.7C155.8,160.4 156.7,159.7 157.4,159.2C158.1,158.8 159.8,157.5 161.1,156.4C162.5,155.3 164.2,154.0 165.0,153.5C165.8,153.1 167.0,152.2 167.7,151.6C168.4,151.0 169.1,150.5 169.3,150.5C169.6,150.5 169.7,156.5 169.7,197.6C169.7,247.2 169.7,248.2 168.7,242.3ZM221.2,196.7C216.2,193.8 212.2,190.5 213.8,190.5C214.1,190.5 214.2,190.3 214.2,190.0C214.2,188.8 215.9,190.0 222.0,195.7C224.4,197.9 224.0,198.4 221.2,196.7ZM211.6,190.1C211.5,189.9 211.3,189.8 211.1,189.8C211.0,189.8 210.0,189.1 209.1,188.4C208.1,187.6 206.3,186.4 205.0,185.8C203.7,185.1 201.7,183.9 200.6,183.0C197.4,180.6 196.7,180.1 195.1,179.2C194.3,178.8 193.2,178.1 192.7,177.8C192.2,177.4 190.0,175.9 187.9,174.4L184.0,171.7L184.1,169.1L184.3,166.6L182.4,164.1C181.4,162.8 179.3,160.1 177.9,158.2C175.4,154.9 174.8,153.8 175.6,153.8C175.8,153.8 176.0,154.0 176.2,154.4C176.4,154.7 177.0,155.3 177.6,155.7C178.8,156.6 180.1,157.7 180.7,158.3C180.9,158.5 182.2,159.6 183.5,160.9C184.8,162.1 186.8,164.0 188.0,165.1C189.2,166.2 191.1,168.0 192.4,169.1C193.6,170.2 196.0,172.5 197.8,174.1C199.5,175.8 202.1,178.2 203.6,179.4C209.1,183.8 211.9,187.0 209.9,186.6C209.4,186.6 209.0,186.6 209.0,186.7C209.0,186.9 211.0,188.8 211.3,188.8C211.4,188.8 211.5,188.9 211.5,189.1C211.5,189.3 211.8,189.5 212.1,189.6C212.5,189.7 212.8,189.9 212.8,190.1C212.8,190.6 211.8,190.6 211.6,190.1ZM183.6,159.2C182.7,158.6 181.3,157.7 180.6,157.4C179.9,157.0 178.8,156.1 178.1,155.4C176.7,153.9 175.7,153.2 175.0,153.2C174.7,153.2 174.5,153.1 174.5,153.0C174.5,152.9 174.1,152.3 173.6,151.8C173.1,151.3 172.8,150.7 172.8,150.6C172.8,149.9 192.2,150.0 193.3,150.7C193.6,150.8 193.6,151.5 193.2,151.5C193.1,151.5 193.2,151.9 193.5,152.4C193.8,152.9 194.0,153.8 194.0,154.2C194.0,155.9 195.0,157.3 196.2,157.6C198.4,158.1 197.3,158.5 190.5,159.8C185.8,160.7 185.6,160.7 183.6,159.2ZM167.4,144.8C166.6,143.6 165.1,141.5 164.1,140.1C163.2,138.8 161.8,136.8 161.2,135.8C160.6,134.7 159.7,133.3 159.3,132.6L158.5,131.3L158.9,128.1C159.4,123.6 160.2,118.6 160.5,117.4C160.7,116.6 161.7,108.6 162.3,103.2C162.4,102.1 162.8,99.2 163.2,96.8C163.7,94.3 164.1,91.4 164.3,90.2C164.4,89.1 164.7,87.4 164.9,86.5C165.7,83.0 167.0,70.2 166.5,70.0C166.0,69.9 166.4,66.5 167.7,57.9C168.0,56.2 168.3,53.9 168.5,52.7C168.7,51.2 168.9,50.5 169.1,50.5C169.7,50.5 169.9,61.1 169.6,81.2C169.4,96.8 169.4,106.1 169.6,127.5C169.8,149.7 169.9,148.6 167.4,144.8ZM172.8,146.5C172.8,146.1 174.3,143.3 175.6,141.3C176.2,140.4 177.4,138.0 178.2,136.1C180.3,131.0 181.8,128.5 182.4,129.1C182.6,129.2 183.2,133.9 183.2,134.9C183.2,136.8 184.2,137.0 185.8,135.6C186.4,135.0 188.2,133.6 189.9,132.4C193.6,129.7 194.5,128.9 197.9,126.2C201.7,123.2 202.6,122.5 206.5,119.0C208.5,117.3 211.1,115.2 212.5,114.2C213.8,113.2 215.6,111.8 216.4,111.0C218.1,109.4 219.3,108.3 221.1,106.9C221.8,106.3 223.5,104.8 224.9,103.4C227.3,101.1 228.0,100.6 228.0,101.3C228.0,101.5 226.1,103.6 223.7,106.0C221.4,108.4 217.7,112.3 215.5,114.6C213.4,117.0 210.6,119.9 209.4,121.1C206.2,124.3 198.4,132.5 195.9,135.4C195.1,136.3 195.0,136.5 195.2,137.1C195.7,138.3 195.6,138.3 193.9,138.1C192.9,138.0 192.1,138.1 191.9,138.2C191.8,138.3 189.7,139.3 187.4,140.3C185.0,141.4 181.9,142.8 180.4,143.6C178.9,144.3 176.9,145.2 176.1,145.5C175.3,145.8 174.4,146.2 174.1,146.4C173.5,146.8 172.8,146.9 172.8,146.5ZM164.0,145.5C163.5,145.2 162.6,144.9 161.9,144.6C161.2,144.4 159.1,143.5 157.1,142.5C152.8,140.2 151.3,140.0 148.1,141.1C145.0,142.1 123.8,142.5 123.8,141.6C123.8,141.4 124.0,141.2 124.7,141.2C125.7,141.2 131.4,140.4 134.4,139.8C135.5,139.6 137.3,139.3 138.5,139.1C145.9,138.0 146.4,137.8 144.9,136.0C144.4,135.5 143.8,134.6 143.6,134.1C143.4,133.6 142.5,132.4 141.6,131.5C140.8,130.6 139.4,129.0 138.6,127.9C137.8,126.8 136.4,125.1 135.3,124.0C133.7,122.4 130.0,118.0 127.3,114.7C126.1,113.2 126.4,112.6 128.1,113.2C129.4,113.7 137.5,121.2 137.5,121.9C137.5,122.4 137.0,122.3 136.4,121.9C135.7,121.4 135.2,121.4 135.2,122.0C135.2,122.7 137.8,125.4 138.3,125.2C138.8,125.0 138.9,123.9 138.5,123.6C138.2,123.4 138.2,122.8 138.5,122.8C138.7,122.8 139.2,123.1 139.8,123.5C143.3,126.0 144.3,126.8 146.2,128.7C147.4,129.8 148.9,131.1 149.4,131.5C150.0,131.9 151.2,132.9 152.0,133.7C152.9,134.5 154.7,135.9 156.0,136.9C157.3,137.9 159.2,139.4 160.2,140.3C161.1,141.2 162.8,142.6 163.8,143.6C166.3,145.8 166.4,146.8 164.0,145.5ZM154.0,123.8C152.4,122.6 152.3,122.5 151.8,120.7C151.5,119.7 151.0,118.3 150.7,117.7C150.5,117.1 150.2,116.2 150.2,115.8C150.2,115.4 149.9,113.9 149.4,112.6C147.3,106.5 147.3,106.5 147.8,106.5C148.3,106.5 150.2,109.3 150.6,110.6C150.8,111.2 151.1,112.1 151.4,112.6C151.6,113.2 151.7,114.3 151.7,115.1C151.7,116.3 151.8,116.6 152.5,117.2C153.3,118.0 156.5,124.0 156.5,124.7C156.5,125.3 155.6,125.0 154.0,123.8Z" fill="#e9edee"/><path d="M170.2,251.7C170.1,251.2 170.0,161.9 170.2,157.0C170.5,148.3 170.5,148.3 166.5,149.2C164.9,149.5 164.3,149.5 161.9,149.2C158.4,148.8 112.7,148.8 92.2,149.3C72.9,149.7 67.2,149.6 66.8,148.6C66.6,147.9 67.3,147.8 73.6,147.3C76.6,147.0 80.3,146.6 87.1,145.6C88.6,145.4 91.8,145.0 94.1,144.7C96.5,144.5 100.0,144.0 102.0,143.7C110.3,142.6 114.0,142.4 125.3,142.6C137.7,142.7 144.7,142.5 148.0,141.8C152.0,140.9 152.7,141.0 157.5,143.2C159.8,144.3 162.8,145.6 164.2,146.1C165.7,146.6 167.2,147.1 167.6,147.3C168.8,147.7 169.7,147.8 169.8,147.6C170.0,147.4 170.0,54.9 169.9,47.8C169.9,45.1 170.1,44.0 170.6,44.0C171.0,44.0 171.1,44.6 171.5,48.9C171.7,50.4 172.2,53.9 172.6,56.8C173.1,59.6 173.6,63.1 173.8,64.5C173.9,65.9 174.1,67.3 174.1,67.6C174.2,67.8 174.6,70.5 175.0,73.7C175.4,76.8 176.0,80.7 176.2,82.2C176.5,83.8 176.9,86.5 177.0,88.2C177.1,90.0 177.4,92.6 177.6,94.1C177.8,95.6 178.2,98.3 178.4,100.1C178.9,104.6 180.5,115.0 180.7,115.5C181.3,116.7 183.9,113.8 186.2,109.2C188.1,105.5 190.7,101.1 192.2,99.0C193.1,97.7 194.8,94.8 196.0,92.5C198.7,87.2 199.9,86.5 198.3,91.1C196.9,94.9 196.3,96.4 195.6,97.9C195.2,98.7 194.7,99.7 194.6,100.0C194.2,101.4 190.6,108.1 189.9,108.9C188.3,110.4 187.7,111.5 186.1,115.5C185.2,117.8 184.1,120.3 183.6,121.1C182.8,122.4 182.6,122.9 182.5,124.8C182.3,126.6 182.2,127.2 181.5,128.4C180.1,130.9 178.7,133.8 177.9,135.5C177.5,136.4 176.1,139.2 174.7,141.6C172.1,146.4 171.8,147.4 172.9,147.2C174.2,146.9 177.8,145.5 179.5,144.6C182.3,143.0 189.9,139.5 192.3,138.7C193.2,138.4 204.5,139.3 206.2,139.9C206.9,140.1 208.9,140.3 210.8,140.5C212.6,140.7 216.5,141.1 219.5,141.5C222.5,141.9 226.6,142.4 228.6,142.6C232.3,143.0 239.0,143.9 244.2,144.6C248.7,145.3 252.0,145.7 254.8,146.0C257.1,146.2 262.2,146.8 267.8,147.5C268.8,147.6 270.3,147.8 271.2,147.9C272.6,148.0 273.2,148.4 272.5,148.8C271.5,149.5 265.8,149.7 256.6,149.6C243.5,149.4 175.5,149.3 173.6,149.5C171.6,149.7 171.5,150.2 173.2,152.4C173.9,153.3 174.6,154.3 174.8,154.6C174.9,154.9 176.3,156.7 177.7,158.6C182.8,165.1 183.5,166.2 183.5,167.1C183.5,168.1 182.8,172.9 182.5,174.4C182.0,176.6 182.6,179.0 184.2,180.6C185.8,182.3 186.6,184.2 185.5,183.9C185.2,183.8 185.0,183.9 185.0,184.1C185.0,184.7 186.6,186.9 187.1,186.9C188.0,187.1 191.1,192.4 191.6,194.7C191.9,196.1 193.0,198.3 194.1,199.7C194.7,200.5 195.6,202.0 196.1,203.0C200.1,211.4 199.9,214.5 195.9,206.4C194.6,203.9 192.7,200.4 191.6,198.6C188.4,193.4 186.1,189.3 185.2,187.0C184.8,185.8 183.9,184.2 183.4,183.4C181.1,180.0 180.7,180.6 179.8,189.1C179.6,190.4 179.4,191.9 179.3,192.6C179.1,193.3 179.0,194.6 178.9,195.5C178.6,197.9 177.8,204.3 177.4,206.8C177.2,207.9 176.8,210.3 176.6,212.1C175.9,218.4 174.4,228.6 173.2,235.1C173.0,236.6 172.7,238.9 172.5,240.2C172.4,241.4 172.1,243.4 171.9,244.6C171.6,245.7 171.3,247.8 171.2,249.2C170.9,251.3 170.5,252.5 170.2,251.7ZM141.2,210.9C141.2,210.2 145.2,197.4 145.6,196.6C146.5,194.9 148.6,191.4 149.5,189.9C150.8,187.7 151.3,186.7 152.1,183.8C152.5,182.4 153.2,180.4 153.8,179.2C154.3,177.9 154.9,176.4 155.0,175.7C155.6,172.5 158.3,170.9 158.6,173.5C158.7,174.1 158.9,176.1 159.1,177.9C159.4,180.5 159.4,181.2 159.2,181.5C158.6,182.3 156.1,185.8 155.4,186.8C155.0,187.4 154.0,189.3 153.1,191.1C152.2,192.8 150.7,195.5 149.7,197.1C148.7,198.6 147.1,201.5 146.1,203.5C143.0,209.4 141.2,212.1 141.2,210.9ZM105.5,173.1C105.6,172.6 107.0,171.8 109.8,170.9C111.3,170.3 115.4,168.5 118.1,167.1C119.4,166.5 121.6,165.8 122.3,165.8C122.7,165.8 123.3,165.5 123.6,165.2C125.7,163.0 133.7,159.1 135.9,159.2C139.6,159.3 139.4,160.3 135.6,161.7C128.8,164.2 122.8,166.6 118.6,168.5C110.6,172.2 109.1,172.7 107.4,173.1C105.3,173.6 105.4,173.6 105.5,173.1ZM231.4,172.6C229.4,172.1 226.7,171.4 225.2,171.0C223.8,170.6 221.7,169.9 220.5,169.6C219.3,169.3 216.8,168.7 214.9,168.3C212.9,167.9 210.4,167.2 209.2,166.8C208.1,166.4 206.1,165.8 204.9,165.4C199.4,163.7 199.4,163.7 198.0,162.3C195.9,160.1 196.1,159.8 199.9,159.2C205.7,158.4 205.2,158.4 206.0,159.2C206.4,159.6 208.0,160.4 210.0,161.2C214.9,163.2 216.5,163.8 220.4,165.7C224.5,167.8 226.2,168.5 229.9,170.1C234.1,171.9 235.4,172.6 235.5,173.1C235.6,173.6 235.5,173.6 231.4,172.6ZM134.9,138.3C134.3,138.0 133.8,137.8 133.7,137.8C133.6,137.8 132.7,137.3 131.8,136.8C130.9,136.3 129.1,135.5 127.9,135.2C125.4,134.4 121.3,132.6 117.1,130.4C115.5,129.6 113.1,128.6 111.8,128.0C107.6,126.3 106.0,125.5 106.0,125.1C106.0,124.6 107.0,124.7 109.2,125.5C111.6,126.3 119.3,128.2 122.4,128.7C125.4,129.3 127.5,129.9 128.9,130.7C129.3,131.0 130.7,131.4 132.0,131.7C139.2,133.4 141.5,134.3 143.2,135.7C145.0,137.2 144.7,137.4 140.6,138.1C136.2,138.8 136.0,138.8 134.9,138.3ZM156.8,124.3C153.4,114.3 151.5,110.0 148.5,105.7C146.1,102.2 145.6,101.3 143.5,94.9C140.3,85.4 140.9,85.5 146.0,95.1C146.7,96.5 147.8,98.2 148.3,98.9C149.7,100.7 151.4,103.7 153.1,107.2C153.9,108.9 155.2,111.3 156.0,112.5C156.8,113.7 157.7,115.2 158.1,115.9C158.4,116.6 158.9,117.3 159.0,117.4C159.5,117.7 159.1,123.4 158.5,125.1C158.0,126.2 157.4,125.9 156.8,124.3ZM63.5,69.7C63.4,63.9 63.4,56.7 63.5,53.6L63.6,48.1L65.1,47.5C67.1,46.7 73.3,44.5 74.8,44.1C75.4,43.9 76.7,43.5 77.6,43.1C78.6,42.8 81.0,41.9 82.9,41.3C84.8,40.7 88.3,39.6 90.6,38.8C98.2,36.3 114.1,32.3 122.6,30.7C129.0,29.5 141.9,27.6 146.2,27.3C148.1,27.1 151.1,26.8 153.0,26.6C167.2,25.1 167.1,25.1 166.4,27.4C165.8,29.3 164.8,33.6 164.3,36.6C163.2,42.2 162.7,44.7 161.9,47.4C161.2,49.8 160.9,51.0 160.4,54.3C160.2,55.6 160.0,55.7 157.0,55.9C153.0,56.1 143.5,57.3 136.4,58.5C132.1,59.2 128.9,59.9 124.2,61.0C123.1,61.3 120.6,61.8 118.8,62.2C113.3,63.5 108.8,64.7 105.5,65.8C103.8,66.3 100.1,67.5 97.2,68.4C91.4,70.2 85.8,72.1 85.1,72.5C84.2,73.0 78.4,75.1 72.7,77.0C71.5,77.4 69.2,78.3 67.5,79.0C65.9,79.7 64.3,80.2 64.0,80.2C63.6,80.2 63.5,79.9 63.5,69.7ZM275.5,79.9C275.4,79.8 274.4,79.4 273.3,79.0C272.3,78.7 268.9,77.4 265.9,76.3C262.9,75.1 259.2,73.8 257.8,73.2C256.3,72.7 254.4,72.0 253.5,71.7C251.3,70.8 249.4,70.2 243.6,68.6C240.9,67.8 236.7,66.6 234.2,65.8C230.3,64.6 225.6,63.4 211.4,60.3C202.3,58.2 186.3,55.8 181.9,55.7C180.7,55.7 180.5,55.5 180.1,53.6C180.0,52.6 179.5,50.3 179.0,48.3C178.6,46.4 178.0,43.1 177.6,41.0C177.0,37.4 176.7,36.2 174.9,29.6C173.6,24.7 172.5,24.9 187.2,26.6C189.0,26.8 191.7,27.1 193.2,27.2C203.3,28.2 218.7,30.5 222.6,31.6C223.3,31.8 225.4,32.3 227.2,32.8C231.2,33.7 231.8,33.8 239.8,35.7C243.1,36.6 247.6,37.9 249.8,38.6C251.9,39.4 255.2,40.5 257.1,41.2C266.4,44.2 272.1,46.1 274.3,46.9L276.6,47.9L276.8,58.4C277.0,76.6 276.8,81.2 275.5,79.9Z" fill="#f28c28"/></g></svg>'
  };

  /* ---------------- Menu ---------------- */
  var ITEMS = [
    { id: "briefing", title: "About Joint Operations", desc: "What it is, how it works, and where it stands", tab: "About" },
    { id: "roadmap", title: "Roadmap", desc: "Where we are and what comes next", tab: "Roadmap", tabOnly: true },
    { id: "download", title: "Download", desc: "Join the private testing on Discord", tab: "Download" },
    { id: "sessions", title: "Session Browser", desc: "Find, host and join Joint Operations sessions", tab: "Sessions" },
    { id: "contribute", title: "Contribute", desc: "Take a contract and help build Joint Operations", tab: "Contribute" },
    { id: "team", title: "Team", desc: "Chain of command and the people behind Hound Protocol", tab: "Team", tabOnly: true },
    { id: "mods", title: "Mods", desc: "Mods tested to work with Joint Operations", tab: "Mods" },
    { id: "docs", title: "Documentation", desc: "The handbook, plans, decisions, research and the dev log", tab: "Docs" },
    { id: "options", title: "Options", desc: "Sound, motion and display settings", tab: "Options" }
  ];
  /* Menu icons: simple line glyphs drawn for this site, on a 24 x 24 grid */
  var MENU_ICONS = {
    briefing: '<path d="M6 3h9l3 3v15H6z"/><path d="M15 3v3h3M9 10h6M9 14h6M9 18h4"/>',
    roadmap: '<path d="M4 18l5-5 4 3 7-8"/><circle cx="4" cy="18" r="1.5"/><circle cx="20" cy="8" r="1.5"/>',
    download: '<path d="M12 3v11M7 10l5 5 5-5M4 17v3h16v-3"/>',
    sessions: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l5.5-5.5M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    contribute: '<path d="M8 4h8v3H8z"/><path d="M8 5.5H5V21h14V5.5h-3"/><path d="M8.5 13.5l2.5 2.5 4.5-5"/>',
    team: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><path d="M16 5.5a3 3 0 010 5.5M18 14.5c1.8.9 3 2.9 3 5.5"/>',
    mods: '<path d="M12 2.5l8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3z"/><path d="M3.5 7.3L12 12l8.5-4.7M12 12v9.5"/>',
    guides: '<path d="M12 6.5C10 5 7 4.5 3 5v14c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5z"/><path d="M12 6.5v14"/>',
    docs: '<path d="M4 6h6l2 2h8v11H4z"/><path d="M4 10h16"/>',
    options: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>'
  };
  function menuIcon(id) { return MENU_ICONS[id] ? '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true">' + MENU_ICONS[id] + "</svg>" : ""; }
  var MENU = ITEMS.filter(function (it) { return !it.tabOnly; });
  var cur = 0;
  function itemInfo(id) {
    switch (id) {
      case "briefing":
        var ph = currentPhase();
        return ph ? "Current: Phase " + ph.n + " · " + ph.title + " · " + ph.done + " of " + ph.total + " done" : "Project overview";
      case "roadmap":
        return "Roadmap";
      case "team":
        return "Team";
      case "download":
        if (cfg.privateTesting) return "Private testing · Join us on Discord";
        if (data.releases === undefined) return "Checking releases";
        if (playableReleases().length) return "Latest " + (playableReleases()[0].tag_name || "") + " · " + fmtDate(playableReleases()[0].published_at);
        return cfg.stage + " · No playable release yet";
      case "sessions":
        var n = data.servers ? (data.servers.servers || []).length : 0;
        return n ? plural(n, "session") + " listed" : "No sessions online";
      case "contribute":
        var list = contractList(), open = list.filter(function (c) { return c.status === "open" || c.status === "planned"; }).length;
        return list.length ? plural(open, "open contract") + " · " + plural(list.length, "total contract") : "Contract board";
      case "mods":
        var md = data.mods || { compatible: [], issues: [] };
        return (md.compatible || []).length + " compatible · " + (md.issues || []).length + " with known issues";
      case "docs":
        return data.docs ? plural((data.docs.docs || []).length, "document") : "Documentation library";
      case "options":
        return "Saved on this device";
    }
    return "";
  }
  /* Home side panels: the project on the left, Hound Protocol on the right (config.about) */
  function renderAbout() {
    var a = cfg.about || {};
    [["#aboutProject", a.project, BRAND.joColor], ["#aboutTeam", a.team, BRAND.hpColor]].forEach(function (s) {
      var el = $(s[0]), p = s[1];
      if (!el) return;
      el.hidden = !p;   // the menu renders before config loads, so this must also un-hide
      if (!p) return;
      el.innerHTML = '<div class="s-mark">' + s[2] + '</div><div class="s-label">' + esc(p.label) + "</div>" +
        '<h2 class="s-title">' + esc(p.title) + "</h2>" +
        '<p class="s-text">' + esc(p.text) + "</p>" +
        ((p.facts || []).length ? '<dl class="s-facts">' + p.facts.map(function (f) { return "<div><dt>" + esc(f[0]) + "</dt><dd>" + esc(f[1]) + "</dd></div>"; }).join("") + "</dl>" : "") +
        (p.link ? '<a class="s-link" href="' + esc(p.link[1]) + '"' + (/^https?:/.test(p.link[1]) ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + esc(p.link[0]) + ' <span aria-hidden="true">' + (/^https?:/.test(p.link[1]) ? "↗" : "→") + "</span></a>" : "");
    });
    // Hound Protocol panel: live Discord count when the widget is available
    loadDiscord().then(function (d) {
      var dl = $("#aboutTeam .s-facts");
      if (!d || !dl || $("#dOnline")) return;
      dl.insertAdjacentHTML("afterbegin", '<div id="dOnline"><dt>Discord</dt><dd><a href="' + esc(cfg.links.discord || d.invite) + '" target="_blank" rel="noopener noreferrer"><i class="live"></i>' + plural(d.online, "member") + " online</a></dd></div>");
    });
  }
  function renderMenu() {
    renderAbout();
    if ($("#hdMark")) $("#hdMark").innerHTML = BRAND.hpColor;
    $("#menu").innerHTML = MENU.map(function (it, n) {
      var shareFile = shareRouteFile(it.id, ""), href = shareFile ? shareFile + "#/" + it.id : "#/" + it.id;
      return '<a href="' + href + '" class="mi-' + it.id + '" data-n="' + n + '" style="--i:' + n + '" aria-description="' + esc(it.desc) + '"><i class="hl"></i><span class="t">' + menuIcon(it.id) + '<span>' + esc(it.title) + '</span></span><span class="win' + (it.desc.length > 56 ? " long" : "") + '" aria-hidden="true"><span class="d"></span></span></a>';
    }).join("");
    $$("#menu a").forEach(function (a) {
      var n = +a.dataset.n;
      a.addEventListener("mouseenter", function () { select(n, false); });
      a.addEventListener("focus", function () { select(n, false); });
      a.addEventListener("click", function (e) {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        var to = "#/" + MENU[n].id;
        if (location.hash === to) route(); else location.hash = to;
      });
    });
    // Discord icon hook: set links.discordIcon in config.json to Discord's official logo file.
    var dIcon = cfg.links.discordIcon ? '<img class="ico" src="' + esc(cfg.links.discordIcon) + '" alt="">' : ICON_CHAT;
    var links = [["Discord", cfg.links.discord, dIcon], ["GitHub", cfg.links.github, ""]];
    $("#links").innerHTML = links.map(function (l) {
      return l[1] ? '<a class="btn" href="' + esc(l[1]) + '" target="_blank" rel="noopener noreferrer">' + l[2] + l[0] + "</a>"
        : '<span class="btn off" aria-disabled="true" title="Invite link coming soon">' + l[2] + l[0] + "</span>";
    }).join("");
  }
  function typeInto(el, text) {
    el.textContent = "";
    for (var k = 0; k < text.length; k++) {
      var c = document.createElement("span"); c.className = "ch"; c.textContent = text[k] === " " ? "\u00a0" : text[k];
      c.style.animationDelay = (k * 9) + "ms"; el.appendChild(c);
    }
    var cur = document.createElement("i"); cur.className = "cur"; el.appendChild(cur);
  }
  function select(n, focus) {
    var prev = cur;
    cur = (n + MENU.length) % MENU.length;
    $$("#menu a").forEach(function (a, j) {
      var on = j === cur, d = a.querySelector(".d");
      if (compact()) { if (!d.childNodes.length) d.textContent = MENU[j].desc; }
      else {
        if (on && (!a.classList.contains("on") || prev !== cur || !d.childNodes.length)) typeInto(d, MENU[j].desc);
        if (!on && d) d.textContent = "";
      }
      a.classList.toggle("on", on);
    });
    if (prev !== cur && focus) blip("move");
    if (focus) { var a = $$("#menu a")[cur]; if (a) a.focus({ preventScroll: false }); }
    led($("#ledInfo"), itemInfo(MENU[cur].id));
  }
  function refreshInfo() { if (!currentView) led($("#ledInfo"), itemInfo(MENU[cur].id)); }

  /* ---------------- Interface sounds (optional, off by default) ---------------- */
  var audioCtx = null;
  function blip(kind) {
    if (!opts.sound) return;
    try {
      if (!audioCtx) { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; audioCtx = new AC(); }
      if (audioCtx.state === "suspended") audioCtx.resume();
      var t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = "triangle";
      if (kind === "go") { o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(1500, t + 0.07); }
      else { o.frequency.setValueAtTime(1250, t); }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(kind === "go" ? 0.05 : 0.03, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === "go" ? 0.11 : 0.05));
      o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + 0.12);
    } catch (e) { /* audio unavailable */ }
  }

  /* ---------------- Compatibility layer ----------------
   * Detects the browser engine, input type and platform, adds classes to <html>
   * for CSS hooks, applies fallbacks, and exposes the result as JO.env.
   * Targets: Chrome, Edge, Brave, Opera, Vivaldi (Blink), Firefox (Gecko),
   * Safari on macOS and iOS (WebKit), Chrome and Samsung Internet on Android.
   */
  var ENV = (function () {
    var ua = navigator.userAgent || "", mm = function (q) { try { return window.matchMedia && matchMedia(q).matches; } catch (e) { return false; } };
    var touch = mm("(pointer: coarse)") || ("ontouchstart" in window && !mm("(pointer: fine)"));
    var ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    var css = function (p, v) { try { return window.CSS && CSS.supports(p, v); } catch (e) { return false; } };
    var engine = css("-moz-appearance", "none") ? "gecko" : (window.chrome || /Chrom(e|ium)|Edg\//.test(ua)) ? "blink" : /AppleWebKit/.test(ua) ? "webkit" : "other";
    return {
      engine: engine,
      brave: !!(navigator.brave),
      ios: ios,
      android: /Android/.test(ua),
      touch: !!touch,
      hover: mm("(hover: hover)"),
      standalone: mm("(display-mode: standalone)") || navigator.standalone === true,
      reducedMotion: mm("(prefers-reduced-motion: reduce)"),
      features: {
        intersectionObserver: "IntersectionObserver" in window,
        clipPath: css("clip-path", "inset(0 0 0 0)"),
        dvh: css("height", "100dvh"),
        backdrop: css("backdrop-filter", "blur(2px)") || css("-webkit-backdrop-filter", "blur(2px)"),
        fetch: "fetch" in window,
        abort: "AbortController" in window,
        audio: !!(window.AudioContext || window.webkitAudioContext),
        storage: (function () { try { localStorage.setItem("_t", "1"); localStorage.removeItem("_t"); return true; } catch (e) { return false; } })()
      }
    };
  })();
  (function applyEnv() {
    var c = document.documentElement.classList, f = ENV.features;
    c.add("eng-" + ENV.engine);
    c.toggle("is-touch", ENV.touch);
    c.toggle("is-ios", ENV.ios);
    c.toggle("is-android", ENV.android);
    c.toggle("no-clip", !f.clipPath);
    c.toggle("no-dvh", !f.dvh);
    c.toggle("no-io", !f.intersectionObserver);
    // Older mobile browsers: 100vh includes the address bar. Keep a --vh unit in sync.
    function vh() { document.documentElement.style.setProperty("--vh", (window.innerHeight * 0.01) + "px"); }
    vh(); window.addEventListener("resize", vh, { passive: true }); window.addEventListener("orientationchange", vh, { passive: true });
  })();
  function compact() { try { return matchMedia("(max-width: 700px)").matches || ENV.touch; } catch (e) { return ENV.touch; } }

  /* ---------------- Views ---------------- */
  var currentView = "";
  /* The Handbook (guides) is a zone of Documentation, so it lights the Docs tab */
  function tabOf(v) { return v === "guides" ? "docs" : v; }
  function shell(kicker, title, body) {
    var cv = tabOf(currentView), now = ITEMS.filter(function (it) { return it.id === cv; })[0];
    var tabs = '<div class="secwrap"><nav class="secbar" aria-label="Sections">' + ITEMS.map(function (it) {
      return '<a href="#/' + it.id + '" class="tab-' + it.id + '" data-desc="' + esc(it.desc) + '"' + (it.id === cv ? ' aria-current="page"' : "") + ">" + menuIcon(it.id) + "<span>" + esc(it.tab) + "</span></a>";
    }).join("") + '</nav><div class="secdesc" id="secDesc" aria-hidden="true">' + esc(now ? now.desc : "") + "</div></div>";
    return tabs + '<div class="vh"><div><span class="kicker">' + esc(kicker) + '</span><h2>' + esc(title) + '</h2></div><a class="btn" href="#/">Menu</a></div><div id="vb">' + body + "</div>";
  }
  function milestone(key) { var m = cfg.milestones && cfg.milestones[key]; return m ? '<p class="note">' + esc(m) + "</p>" : ""; }
  function loading(t) { return '<p class="sub"><span class="spin"></span>' + esc(t) + "</p>"; }
  var ICON_CHAT = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h.01M12 10h.01M16 10h.01" stroke-width="2.4" stroke-linecap="round"/></svg>';
  var ICON_WIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5l8-1v8H3zM13 4l8-1v9h-8zM3 13h8v7l-8-1zM13 13h8v8l-8-1z"/></svg>';
  var ICON_LNX = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13"/><path d="M8 21h8M12 17v4M7 9l3 2-3 2M12 13h4"/></svg>';

  /* Section bar: the description under the bar follows the tab you point at, and returns to the current section */
  (function () {
    var t = 0;
    function show(a) {
      var d = $("#secDesc"); if (!d) return;
      var txt = a ? a.getAttribute("data-desc") : ((ITEMS.filter(function (it) { return it.id === tabOf(currentView); })[0] || {}).desc || "");
      if (d.textContent === txt) { d.classList.remove("out"); return; }
      d.classList.add("out"); clearTimeout(t);
      t = setTimeout(function () { d.textContent = txt; d.classList.remove("out"); }, opts.motion ? 140 : 0);
    }
    function find(e) { var el = e.target; while (el && el !== document && !(el.tagName === "A" && el.parentNode && el.parentNode.className === "secbar")) el = el.parentNode; return el && el !== document ? el : null; }
    document.addEventListener("mouseover", function (e) { var a = find(e); if (a) show(a); });
    document.addEventListener("focusin", function (e) { var a = find(e); if (a) show(a); });
    document.addEventListener("mouseout", function (e) { var a = find(e); if (a && !(e.relatedTarget && find({ target: e.relatedTarget }))) show(null); });
  })();

  /* ---------------- Click to copy ----------------
   * Anything players are meant to copy (code in documents, guides, steps and cards) copies to the
   * clipboard with one click. Pointing at it types "click to copy this text" beside the pointer.
   * Works by keyboard too: copyable text is focusable, Enter or Space copies.
   */
  var COPY_SEL = "#view code, #view pre";
  function copyTarget(el) {
    while (el && el !== document) {
      if (el.nodeType === 1 && (el.tagName === "CODE" || el.tagName === "PRE") && el.closest && el.closest("#view")) {
        if (el.tagName === "CODE" && el.parentNode && el.parentNode.tagName === "PRE") return el.parentNode;
        if (el.closest("a, button, .sw, .field")) return null;
        return el;
      }
      el = el.parentNode;
    }
    return null;
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (ok, fail) {
      // Older browsers: copy through a hidden text area
      var t = document.createElement("textarea");
      t.value = text; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
      document.body.appendChild(t); t.select();
      try { document.execCommand("copy") ? ok() : fail(); } catch (e) { fail(e); }
      document.body.removeChild(t);
    });
  }
  var copyTip = null, copyTipFor = null;
  function tipEl() {
    if (!copyTip) { copyTip = document.createElement("div"); copyTip.className = "copytip"; copyTip.setAttribute("aria-hidden", "true"); document.body.appendChild(copyTip); }
    return copyTip;
  }
  function typeTip(text, cls) {
    var t = tipEl();
    t.className = "copytip on" + (cls ? " " + cls : "");
    t.innerHTML = String(text).split("").map(function (ch, i) {
      return '<span class="ch" style="animation-delay:' + (opts.motion ? i * 18 : 0) + 'ms">' + (ch === " " ? "&nbsp;" : esc(ch)) + "</span>";
    }).join("");
  }
  function placeTip(x, y) {
    var t = tipEl(), w = t.offsetWidth || 180;
    t.style.left = Math.min(window.innerWidth - w - 8, x + 14) + "px";
    t.style.top = Math.max(8, y + 18) + "px";
  }
  function hideTip() { if (copyTip) copyTip.className = "copytip"; copyTipFor = null; }
  function doCopy(el, x, y) {
    var text = (el.innerText || el.textContent || "").replace(/\s+$/, "");
    copyText(text).then(function () {
      el.classList.add("copied"); setTimeout(function () { el.classList.remove("copied"); }, 900);
      typeTip("copied to clipboard", "ok"); if (x != null) placeTip(x, y);
      status("Copied: " + (text.length > 40 ? text.slice(0, 39) + "…" : text));
      if (typeof blip === "function") blip("go");
    }, function () { typeTip("press Ctrl+C to copy", "bad"); });
  }
  // Mark copyable text so it can be reached by keyboard and is announced as a button
  function markCopyable(root) {
    $$(COPY_SEL, root).forEach(function (el) {
      var t = copyTarget(el);
      if (!t || t.getAttribute("data-copy")) return;
      t.setAttribute("data-copy", "");
      t.setAttribute("tabindex", "0");
      t.setAttribute("role", "button");
      t.setAttribute("aria-label", "Copy: " + (t.textContent || "").trim().slice(0, 80));
    });
  }
  if (window.MutationObserver) {
    new MutationObserver(function () { var v = $("#view"); if (v && !v.hidden) markCopyable(v); }).observe(document.getElementById("view") || document.body, { childList: true, subtree: true });
  }
  document.addEventListener("mouseover", function (e) {
    var t = copyTarget(e.target);
    if (t === copyTipFor) return;
    if (!t) { hideTip(); return; }
    copyTipFor = t; typeTip("click to copy this text"); placeTip(e.clientX, e.clientY);
  });
  document.addEventListener("mousemove", function (e) { if (copyTipFor) placeTip(e.clientX, e.clientY); });
  document.addEventListener("click", function (e) {
    var t = copyTarget(e.target);
    if (!t) return;
    var sel = window.getSelection && String(window.getSelection());
    if (sel && sel.length > 0 && t.contains(window.getSelection().anchorNode)) return; // let people select part of it
    doCopy(t, e.clientX, e.clientY);
  });
  document.addEventListener("keydown", function (e) {
    if ((e.key === "Enter" || e.key === " ") && e.target && e.target.hasAttribute && e.target.hasAttribute("data-copy")) {
      e.preventDefault(); var r = e.target.getBoundingClientRect(); doCopy(e.target, r.left, r.bottom - 10);
    }
  });
  document.addEventListener("scroll", hideTip, true);

  /* ---------------- Modal window ----------------
     A centered window in the site's own design, used for sign-in and confirmations. Esc or the backdrop cancels. */
  function hpModal(o) {
    var old = $("#hpModal"); if (old) old.remove();
    document.body.insertAdjacentHTML("beforeend", '<div class="hm" id="hpModal" role="dialog" aria-modal="true" aria-labelledby="hmTitle"><div class="hm-back"></div>' +
      '<div class="hm-win' + (o.tone ? " hm-" + o.tone : "") + '"><div class="hm-bar"><span>' + esc(o.kicker || "Hound Protocol") + '</span><button type="button" class="hm-x" aria-label="Close">✕</button></div>' +
      '<div class="hm-body"><h3 id="hmTitle">' + esc(o.title || "") + '</h3><div class="hm-content">' + (o.html || "") + '</div></div><div class="hm-act"></div></div></div>');
    var el = $("#hpModal"), act = $(".hm-act", el), done = null, prev = document.activeElement, stage = $("#stage");
    /* While a window is open, the page behind it is out of reach for the keyboard and screen readers */
    if (stage) stage.setAttribute("inert", "");
    var m = {
      el: el,
      body: function (html) { $(".hm-content", el).innerHTML = html; },
      actions: function (list) {
        act.innerHTML = (list || []).map(function (a, i) { return '<button type="button" class="btn' + (a.primary ? " primary" : "") + (a.danger ? " danger" : "") + '" data-i="' + i + '">' + esc(a.label) + "</button>"; }).join("");
        $$("button", act).forEach(function (b) { b.addEventListener("click", function () { var a = list[+b.getAttribute("data-i")]; if (a.run) a.run(m); else m.close(a.value); }); });
        var f = $(".primary, .danger", act) || $("button", act); if (f) f.focus();
      },
      close: function (v) {
        document.removeEventListener("keydown", key);
        el.classList.add("out");
        setTimeout(function () {
          el.remove();
          if (stage && !document.querySelector(".hm:not(.out)")) stage.removeAttribute("inert");
          if (prev && prev.focus && document.body.contains(prev) && !document.querySelector(".hm:not(.out)")) prev.focus();
        }, opts.motion ? 220 : 0);
        if (done) { var d = done; done = null; d(v); }
      },
      result: new Promise(function (ok) { done = ok; })
    };
    function key(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (o.cancel) o.cancel(); m.close(null); return; }
      /* Tab stays inside the window */
      if (e.key === "Tab") {
        var f = $$("button:not([disabled]), a[href], input:not([disabled]), textarea, select, [tabindex]:not([tabindex='-1'])", el).filter(function (x) { return x.offsetParent !== null; });
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        else if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener("keydown", key);
    $(".hm-x", el).addEventListener("click", function () { if (o.cancel) o.cancel(); m.close(null); });
    $(".hm-back", el).addEventListener("click", function () { if (o.cancel) o.cancel(); m.close(null); });
    m.actions(o.actions);
    blip();
    return m;
  }
  /* A yes-or-no question in a modal window; resolves true when confirmed */
  function hpConfirm(title, text, yes, no, tone) {
    var m = hpModal({ kicker: "Confirm", title: title, html: "<p>" + esc(text) + "</p>", tone: tone, actions: [{ label: no || "Cancel", value: false }, { label: yes || "OK", value: true, danger: tone === "danger", primary: tone !== "danger" }] });
    return m.result.then(function (v) { return !!v; });
  }
  /* Broken pictures (a GitHub avatar that does not load): one handler for the whole page instead of inline onerror
     attributes, which the Content Security Policy does not allow. data-err says what to do. */
  document.addEventListener("error", function (e) {
    var t = e.target; if (!t || t.tagName !== "IMG" || !t.hasAttribute("data-err")) return;
    var how = t.getAttribute("data-err");
    if (how === "hide") t.style.visibility = "hidden";
    else if (how === "photo") { var box = t.parentNode, card = box && box.parentNode; if (card && card.classList) card.classList.remove("has-photo"); if (box) box.remove(); }
    else t.remove();
  }, true);

  /* ---------------- Position marker ----------------
     The browser's own scrollbar is hard to see against the frame, so a marker rides beside the right-hand ruler, like the
     depth gauge on a Metal Gear radar: an orange chevron pointing at the ruler, with how far down the page you are.
     It sits just left of the ruler (never over its lines) and between the corner brackets, and hides when the page fits. */
  function scrollMarkBoot() {
    var stage = $("#stage"), ce = $("#center");
    if (!stage || !ce || $("#posMark")) return;
    stage.insertAdjacentHTML("beforeend", '<div class="pos-mark" id="posMark" aria-hidden="true"><i class="pm-track"></i><i class="pm-fill"></i><span class="pm-k"><b>000</b><i class="pm-chev"></i></span></div>');
    var mk = $("#posMark"), k = $(".pm-k", mk), fill = $(".pm-fill", mk), num = $("b", mk), raf = 0;
    function draw() {
      raf = 0;
      var room = ce.scrollHeight - ce.clientHeight;
      /* Never over the content: with a narrow margin only the chevron shows, with less than that nothing does */
      var host = $("#view:not([hidden])") || $("#menuView"), free = host ? stage.getBoundingClientRect().right - host.getBoundingClientRect().right : 99;
      mk.classList.toggle("slim", free < 80);
      /* Start below the section bar's full-width line, so the track never crosses it */
      var sw = $("#view:not([hidden]) .secwrap"), st = stage.getBoundingClientRect().top;
      mk.style.top = Math.max(104, sw ? Math.round(sw.getBoundingClientRect().bottom - st + 16) : 0) + "px";
      var on = room > 24 && free >= 44 && !document.body.classList.contains("print");
      mk.classList.toggle("on", on);
      if (!on) return;
      var f = Math.min(1, Math.max(0, ce.scrollTop / room));
      k.style.top = fill.style.height = (f * 100).toFixed(2) + "%";
      num.textContent = ("00" + Math.round(f * 100)).slice(-3);
      mk.classList.toggle("end", f > 0.995);
    }
    function later() { if (!raf) raf = requestAnimationFrame(draw); }
    ce.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    /* Pages grow as documents and data arrive: watch the content, not only the window */
    if (typeof ResizeObserver === "function") { var ro = new ResizeObserver(later); ro.observe(ce); $$("#center > *").forEach(function (c) { ro.observe(c); }); }
    if (typeof MutationObserver === "function") new MutationObserver(later).observe(ce, { childList: true, subtree: true });
    window.addEventListener("hashchange", function () { setTimeout(later, 60); });
    later();
  }

  /* Briefing */
  function hl(t) { return esc(t).replace(/\{\{([^}]+)\}\}/g, '<mark class="key">$1</mark>'); }
  /* Line icons for the Start here buttons, drawn for this site on a 24 x 24 grid */
  var TRI_ICONS = {
    overview: '<svg class="tri-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5M3 16.5l9 5 9-5"/></svg>',
    contribute: '<svg class="tri-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8v3H8z"/><path d="M8 5.5H5V21h14V5.5h-3"/><path d="M12 10.5v7M8.5 14h7"/></svg>',
    linux: '<svg class="tri-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="1"/><path d="M6.5 9.5l3 2.5-3 2.5M11.5 15h5"/></svg>',
    web: '<svg class="tri-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/></svg>'
  };
  function viewBriefing() {
    var v = $("#view");
    v.innerHTML = shell("Overview", "About Joint Operations", loading("Loading"));
    loadLocal("briefing").then(function () {
      if (currentView !== "briefing") return;
      var b = data.briefing || {};
      $("#vb").innerHTML = '<div class="bf ab">' +
        '<section class="bf-sec ab-hero"><div class="ab-copy"><span class="ab-kick">MGSV: Joint Operations · by Hound Protocol</span><h3 class="bf-head">' + hl(b.headline || "") + "</h3>" +
          (b.summary || []).map(function (t) { return '<p class="bf-lead">' + hl(t) + "</p>"; }).join("") +
          '<div class="toolbar"><a class="btn primary" href="#/contribute">Join the Hound</a><a class="btn" href="#/roadmap">Roadmap</a><a class="btn" href="#/guides/hp-gde-001">Player Guide</a></div></div></section>' +
        /* Start here: one big button on top (the Overview), three beneath it, joined like a triangle */
        '<section class="bf-sec ab-tri-sec"><nav class="ab-tri" aria-label="Start here">' +
          '<a class="tri-b tri-top" href="#/docs/overview" style="--c:#f28c28; --k:0">' + TRI_ICONS.overview + '<span class="tri-t"><small>Start here · Library</small><b>Overview</b><span>What Joint Operations is, how a session works and where the project stands.</span></span><i class="tri-go" aria-hidden="true"></i></a>' +
          '<svg class="tri-lines" viewBox="0 0 600 48" preserveAspectRatio="none" aria-hidden="true"><path d="M300 0 L0 48 M300 0 L300 48 M300 0 L600 48"/></svg>' +
          '<div class="tri-row">' + [["hp-gde-017", "HP-GDE-017", "Can I Contribute?", "Find where you fit in five questions.", "#7fbf8a", "contribute"], ["hp-gde-002", "HP-GDE-002", "Linux and Proton", "Play on Linux, Bazzite and Steam Deck.", "#4fb3d9", "linux"], ["hp-gde-015", "HP-GDE-015", "Using the Website", "Every section, search, sign-in and clearance.", "#c9a24a", "web"]].map(function (g, k) {
            return '<a class="tri-b" href="#/guides/' + g[0] + '" style="--c:' + g[4] + "; --k:" + (k + 1) + '">' + TRI_ICONS[g[5]] + '<span class="tri-t"><small>' + g[1] + "</small><b>" + esc(g[2]) + "</b><span>" + esc(g[3]) + '</span></span><i class="tri-go" aria-hidden="true"></i></a>';
          }).join("") + "</div></nav>" +
          '<p class="tri-faq">Questions? The <a href="#/docs/faq">Frequently Asked Questions</a> are in the Library.</p></section>' +
        "</div>";
      revealSections();
      refreshInfo();
    });
  }
  function revealSections() {
    var secs = $$(".bf-sec");
    function show(el) { if (el.classList.contains("in")) return; el.classList.add("in"); $$("[data-to]", el).forEach(countUp); }
    if (!("IntersectionObserver" in window)) { secs.forEach(show); return; }
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { show(e.target); io.unobserve(e.target); } }); }, { root: $("#center"), threshold: 0.12 });
    secs.forEach(function (el, k) { setTimeout(function () { io.observe(el); }, k * 90); });
  }
  function countUp(el) {
    var to = +el.dataset.to, t0 = null;
    if (!opts.motion || to === 0) { el.textContent = to; return; }
    function step(ts) { if (!t0) t0 = ts; var p = Math.min(1, (ts - t0) / 900); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); }
    requestAnimationFrame(step);
  }

  /* ---------------- Roadmap: the base under construction ----------------
     Seen from above. Phase 0 is the command platform in the centre, every later phase is a platform on its own bridge,
     named after the phase. The fill inside a platform is the share of that phase's tasks that are done; the hatched part
     above it is still scaffolding. Point at a platform to light it, click it to read its tasks.
     Everything that moves (cargo ships unloading, crews carrying crates, cranes, boats, a helicopter, the comms mast, gulls, channel buoys, helipad lights, a windsock, helicopter lights, a mast beacon)
     is decoration and stops with Options → Animations. The data comes live from ROADMAP.md. */
  var MB_SLOTS = [[-345, -220], [345, -220], [345, 220], [-345, 220], [0, -330], [0, 330]];
  var MB_W = 1600, MB_H = 900, MB_CX = 600, MB_CY = 470;
  var MB = null;
  function mbRng(seed) { var s = (seed >>> 0) || 1; return function () { s = (Math.imul ? Math.imul(s, 1664525) : s * 1664525) + 1013904223 >>> 0; return s / 4294967296; }; }
  function mbRot(p, a) { var c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; }
  function mbF(n) { return (Math.round(n * 10) / 10).toString(); }
  function mbLen(x, y) { return Math.sqrt(x * x + y * y); }
  function mbState(p, now) { return p.total && p.done === p.total ? "done" : (p === now || p.done > 0 ? "now" : "next"); }
  function mbClamp(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
  function mbEase(t) { t = mbClamp(t); return 1 - Math.pow(1 - t, 3); }

  /* Platform outline in local units: +x points away from the command platform */
  function mbGeom(i, core) {
    var r = mbRng(i * 97 + 13), S = 1.15, R = core ? 94 : 66, sh = [], hex = [], k, zones = [];
    for (k = 0; k < 6; k++) { var a = Math.PI / 3 * k + Math.PI / 6; hex.push([Math.cos(a) * R, Math.sin(a) * R]); }
    sh.push({ t: "poly", p: hex });
    zones.push({ t: "disc", x: 0, y: 0, r: R * 0.62 });
    var flat = R * Math.cos(Math.PI / 6), pad, side = 1;
    if (core) {
      sh.push({ t: "rect", x: -39, y: -R - 39, w: 78, h: 50 });
      sh.push({ t: "rect", x: -39, y: R - 11, w: 78, h: 50 });
      pad = { x: 0, y: -R - 66, r: 30 };
      zones.push({ t: "rect", x: -32, y: R - 2, w: 64, h: 32, gate: [0, R - 6] });
    } else {
      var L = Math.round((58 + r() * 24) * S), off = Math.round((-22 + r() * 14) * S);
      side = r() < 0.5 ? -1 : 1;
      sh.push({ t: "rect", x: flat - 7, y: -25, w: L, h: 50 });
      sh.push({ t: "rect", x: off, y: side > 0 ? R - 14 : -R - 37, w: 62, h: 51 });
      pad = { x: flat + L + 21, y: 0, r: 30 };
      zones.push({ t: "rect", x: flat, y: -17, w: L - 14, h: 34, gate: [flat - 4, 0] });
      zones.push({ t: "rect", x: off + 9, y: side > 0 ? R - 5 : -R - 28, w: 44, h: 32, gate: [0, side > 0 ? R - 8 : -R + 8] });
    }
    sh.push({ t: "circ", x: pad.x, y: pad.y, r: pad.r });
    return { sh: sh, R: R, pad: pad, zones: zones, side: side };
  }
  function mbShapeSvg(s, deg, cls) {
    var tr = ' transform="rotate(' + mbF(deg) + ')"', c = cls ? ' class="' + cls + '"' : "";
    if (s.t === "poly") return "<polygon" + c + tr + ' points="' + s.p.map(function (q) { return mbF(q[0]) + "," + mbF(q[1]); }).join(" ") + '"/>';
    if (s.t === "rect") return "<rect" + c + tr + ' x="' + s.x + '" y="' + s.y + '" width="' + s.w + '" height="' + s.h + '"/>';
    return "<circle" + c + tr + ' cx="' + mbF(s.x) + '" cy="' + mbF(s.y) + '" r="' + s.r + '"/>';
  }
  function mbExtent(sh, a) {
    var e = [1e9, 1e9, -1e9, -1e9];
    function add(p, pad) { var q = mbRot(p, a); e[0] = Math.min(e[0], q[0] - pad); e[1] = Math.min(e[1], q[1] - pad); e[2] = Math.max(e[2], q[0] + pad); e[3] = Math.max(e[3], q[1] + pad); }
    sh.forEach(function (s) {
      if (s.t === "poly") s.p.forEach(function (p) { add(p, 0); });
      else if (s.t === "rect") { add([s.x, s.y], 0); add([s.x + s.w, s.y], 0); add([s.x, s.y + s.h], 0); add([s.x + s.w, s.y + s.h], 0); }
      else add([s.x, s.y], s.r);
    });
    return e;
  }
  function mbWorld(m, lp) { var p = mbRot(lp, m.a); return [m.x + p[0], m.y + p[1]]; }
  /* A random spot on a platform. Walkers only move in straight lines inside one deck area, and change area through
     its gate (a point inside both the deck and the hexagon), so nobody walks over the water */
  function mbPick(m, r, zi) {
    if (zi == null) zi = Math.floor(r() * m.g.zones.length);
    var z = m.g.zones[zi], p;
    if (z.t === "disc") { var a = r() * Math.PI * 2, d = Math.sqrt(r()) * z.r; p = [Math.cos(a) * d, Math.sin(a) * d]; }
    else p = [z.x + 4 + r() * (z.w - 8), z.y + 4 + r() * (z.h - 8)];
    var w = mbWorld(m, p); w.z = zi; return w;
  }
  function mbRoute(m, from, to) {
    var path = [], a = m.g.zones[from], b = m.g.zones[to];
    if (from !== to) { if (a.gate) path.push(mbWorld(m, a.gate)); if (b.gate) path.push(mbWorld(m, b.gate)); }
    return path;
  }

  function mbBuild(r, now) {
    var mods = r.map(function (p, i) {
      var core = i === 0, slot = core ? [0, 0] : MB_SLOTS[(i - 1) % MB_SLOTS.length];
      var a = core ? 0 : Math.atan2(slot[1], slot[0]), g = mbGeom(i, core), ext = mbExtent(g.sh, a);
      return { i: i, p: p, core: core, x: MB_CX + slot[0], y: MB_CY + slot[1], a: a, deg: a * 180 / Math.PI, g: g, ext: ext,
        pct: p.total ? Math.round(p.done / p.total * 100) : 0, st: mbState(p, now), name: p.title };
    });
    var defs = '<defs><filter id="mbGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '<pattern id="mbHatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="9"/></pattern>' +
      '<radialGradient id="mbCloudG"><stop offset="0" stop-color="#000" stop-opacity=".42"/><stop offset=".6" stop-color="#000" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="mbSea" gradientUnits="userSpaceOnUse" cx="' + MB_CX + '" cy="' + MB_CY + '" r="900"><stop offset="0" stop-color="#18343d" stop-opacity=".9"/><stop offset="1" stop-color="#060a0c" stop-opacity="0"/></radialGradient>' +
      mods.map(function (m) { return '<clipPath id="mbClip' + m.i + '">' + m.g.sh.map(function (s) { return mbShapeSvg(s, m.deg); }).join("") + "</clipPath>"; }).join("") + "</defs>";
    var bridges = mods.filter(function (m) { return !m.core; }).map(function (m) {
      var built = m.st !== "next", x1 = MB_CX, y1 = MB_CY, x2 = m.x, y2 = m.y, len = mbLen(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len, piers = "";
      for (var d = 130; d < len - 80; d += 52) piers += '<rect class="mb-pier" x="' + mbF(x1 + ux * d - 5) + '" y="' + mbF(y1 + uy * d - 5) + '" width="10" height="10"/>';
      var line = 'x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"';
      return '<g class="mb-bridge ' + (built ? "built" : "plan") + '" data-len="' + mbF(len) + '">' + (built ? piers + '<line class="b-edge" ' + line + "/>" : "") + '<line class="b-deck" ' + line + "/>" +
        (built ? '<line class="b-lane" ' + line + "/>" : "") + "</g>";
    }).join("");
    var plats = mods.map(function (m) {
      var e = m.ext, label = "Phase " + m.p.n + ": " + m.p.title + ", " + m.pct + "% complete", padC = mbRot([m.g.pad.x, m.g.pad.y], m.a);
      return '<g class="mb-mod st-' + m.st + (m.core ? " core" : "") + '" data-i="' + m.i + '" tabindex="0" role="button" aria-pressed="false" aria-label="' + esc(label) + '" transform="translate(' + m.x + " " + m.y + ')">' +
        '<g class="mb-in">' +
        '<g class="mb-edge">' + m.g.sh.map(function (s) { return mbShapeSvg(s, m.deg); }).join("") + "</g>" +
        '<g class="mb-deck">' + m.g.sh.map(function (s) { return mbShapeSvg(s, m.deg); }).join("") + "</g>" +
        '<g clip-path="url(#mbClip' + m.i + ')"><rect class="mb-hatch" x="' + mbF(e[0]) + '" y="' + mbF(e[1]) + '" width="' + mbF(e[2] - e[0]) + '" height="0" fill="url(#mbHatch)"/>' +
        '<path class="mb-fill"/><path class="mb-lvl"/></g>' +
        '<g class="mb-mark">' + mbShapeSvg({ t: "poly", p: m.g.sh[0].p.map(function (q) { return [q[0] * 0.7, q[1] * 0.7]; }) }, m.deg) +
        mbShapeSvg({ t: "circ", x: m.g.pad.x, y: m.g.pad.y, r: 19 }, m.deg) + "</g>" +
        '<text class="mb-h" x="' + mbF(padC[0]) + '" y="' + mbF(padC[1] + 5) + '">H</text>' +
        '<circle class="mb-beacon" cx="' + mbF(padC[0] + 22) + '" cy="' + mbF(padC[1] - 22) + '" r="3"/>' +
        "</g>" +
        '<text class="mb-pct" x="0" y="' + mbF(e[1] - 18) + '">0%</text>' +
        '<text class="mb-name" x="0" y="' + mbF(e[3] + 32) + '">' + esc("P" + m.p.n + " · " + m.name) + "</text>" +
        "</g>";
    }).join("");
    var waves = "";
    for (var w = 0; w < 46; w++) waves += '<line class="mb-wave"/>';
    var svg = '<svg class="mb-svg" viewBox="0 0 ' + MB_W + " " + MB_H + '" role="group" aria-label="Base under construction: one platform per roadmap phase">' + defs +
      '<rect class="mb-sea" x="0" y="0" width="' + MB_W + '" height="' + MB_H + '" fill="url(#mbSea)"/>' +
      '<g class="mb-water">' + waves + '<g id="mbRings"></g><g id="mbBuoys"></g><g id="mbBoats"></g><g id="mbShips"></g></g>' +
      '<g class="mb-bridges">' + bridges + '<g id="mbWalk"></g></g>' +
      '<g class="mb-plats">' + plats + "</g>" +
      '<g class="mb-fx" aria-hidden="true"><ellipse class="mb-shade" cx="0" cy="0" rx="190" ry="70"/><g class="mb-tanker" transform="translate(520 760)"><path d="M-34 0 L30 0 L36 -5 L-36 -5 Z"/><rect x="-30" y="-11" width="9" height="6"/><line x1="-25" y1="-11" x2="-25" y2="-15"/><circle cx="-34" cy="-3" r="1.3"/></g><g class="mb-wake" transform="translate(905 470)"><path d="M0 0 Q-30 6 -64 4"/><path d="M0 0 Q-30 -6 -64 -4"/></g><path class="mb-gull" d="M-6 0 Q-3 -3 0 0 Q3 -3 6 0"/><rect class="mb-fog" x="0" y="0" width="520" height="34" rx="17"/><circle class="mb-ring" cx="628" cy="613" r="3.2"/><g class="mb-bollards" transform="translate(600 613)"><path class="mbb-rope" d="M-18 0 Q0 7 18 0"/><circle cx="-18" cy="0" r="2.6"/><circle cx="18" cy="0" r="2.6"/></g><g class="mb-buoy" transform="translate(450 700)"><g class="mby-bob"><path class="mby-body" d="M-6 0 L6 0 L3 -12 L-3 -12 Z"/><line x1="0" y1="-12" x2="0" y2="-17"/><circle class="mby-light" cx="0" cy="-18" r="2"/></g></g><g class="mb-lantern" transform="translate(790 330)"><g class="ml-bob"><path class="ml-hull" d="M-12 0 L12 0 L8 5 L-8 5 Z"/><line x1="0" y1="0" x2="0" y2="-10"/><circle class="ml-light" cx="0" cy="-11" r="2"/></g></g><g id="mbPile"></g><g id="mbCrew"></g><g id="mbCarry"></g><g id="mbCranes"></g><g id="mbComms" class="mb-comms"><rect x="-6" y="-6" width="12" height="12"/><circle class="mb-beacon" cx="0" cy="0" r="2.4"/><line x1="0" y1="0" x2="18" y2="0"/><circle cx="18" cy="0" r="2.2"/><g class="mb-radar" transform="translate(-16 -11)"><circle class="rd" r="8.5"/><g class="mb-rad-spin"><line x1="0" y1="0" x2="8.5" y2="0"/></g></g></g><g id="mbVent"></g><g id="mbWin"></g><line id="mbStar" class="mb-star" x1="0" y1="0" x2="0" y2="0" opacity="0"/><g id="mbFlag" class="mb-flag"><line x1="0" y1="0" x2="0" y2="-26"/><path d="M0 -26 L16 -23 L0 -19 Z"/></g><g id="mbDrop" class="mb-drop" opacity="0"><path class="cn" d="M-11 -20 Q0 -33 11 -20 Z"/><path class="ln" d="M-11 -20 L-3 -5 M11 -20 L3 -5"/><rect class="cr" x="-4" y="-5" width="8" height="7"/></g><g id="mbSearch" class="mb-search"><path d="M0 0 L150 -20 A151 151 0 0 1 150 20 Z"/></g><g id="mbPadL"></g><g id="mbBridgeL"></g><g id="mbSock" class="mb-sock"><line x1="0" y1="0" x2="0" y2="-1"/><path d="M0 0 L16 -3 L16 3 Z"/><circle class="mb-sockl" cx="0" cy="0" r="1.9"/></g><g id="mbSel"><circle class="r1"/><circle class="r2"/></g><g id="mbHeli"></g><g id="mbGulls"></g></g>' +
      '<g class="mb-clouds" aria-hidden="true"><ellipse rx="300" ry="170" fill="url(#mbCloudG)"/><ellipse rx="240" ry="140" fill="url(#mbCloudG)"/><ellipse rx="340" ry="190" fill="url(#mbCloudG)"/></g>' +
      '<g class="mb-hud" aria-hidden="true"><path d="M14 44V14h30M1586 44V14h-30M14 856v30h30M1586 856v30h-30"/>' +
      '<g transform="translate(1080 70)"><circle r="20"/><path d="M0 -15L5 4 0 0-5 4z"/><text y="-28">N</text></g></g>' +
      "</svg>";
    return { mods: mods, svg: svg };
  }

  function mbPanel(m) {
    var p = m.p, word = { now: "Under construction", done: "Complete", next: "Planned" }[m.st], pill = { now: "warn", done: "ok", next: "" }[m.st];
    var sync = p.n === 2 ?
      '<div class="mb-count">SYNCHRONIZATION STATUS · CODEBASE EVIDENCE</div>' +
      '<ul class="rm-items">' +
      '<li class="done"><b>JO Packline groundwork:</b> movement lane; HELLO/WELCOME and host-assigned slots; keep-alive; ordered Events delivery with ACK/resend; JOIN/LEAVE; partner-snapshot hash checks. Implemented and host-tested, not live two-PC validated.</li>' +
      '<li class="done"><b>DDT source snapshot:</b> adopted as the Silver 1 base. Its documented architecture uses remote input to drive a native Player2 partner and synchronizes selected world events and actor state; this is source-level evidence, not proof the imported runtime is integrated.</li>' +
      '<li class="done"><b>CI and Windows PC evidence:</b> our Windows workflows build the imported ddt/ loader and launcher and package a player zip; DDT\'s own tests record 274 of 287 passing, with 13 unresolved. The lead has now run Silver 1-A on a Windows PC and confirmed that the launcher starts and works. This does not yet confirm MGSV in-game loading.</li>' +
      '</ul>' +
      '<div class="mb-count">RUNTIME VALIDATION · STILL OPEN</div>' +
      '<ul class="rm-items">' +
      '<li>Launch Taylor\'s own DDT 0.15.4 (published unchanged as Silver 1-A) in MGSV on Windows, on a copy of the game folder; verify the mod loads in-game. The launcher-only Windows smoke test is complete.</li>' +
      '<li>Complete a real two-PC Steam test for partner movement, event delivery and selected world-state synchronization.</li>' +
      '<li>Test Proton and close the remaining DDT test failures.</li>' +
      '</ul>' +
      '<p class="mb-count">The Windows launcher smoke test is complete. MGSV in-game loading and live multiplayer synchronization remain unverified. Phase progress counts the official checklist: ' + p.done + ' of ' + plural(p.total, "task") + ' done.</p>' +
      '<p class="mb-count"><a href="' + repoUrl("/blob/" + cfg.branch + "/ddt/IMPORT.md") + '" target="_blank" rel="noopener noreferrer">DDT import and test record</a> · <a href="' + repoUrl("/blob/" + cfg.branch + "/Lexicon/work-orders/bronze-1a.md") + '" target="_blank" rel="noopener noreferrer">Packline implementation record</a></p>'
      : "";
    return '<div class="mb-p st-' + m.st + '"><div class="kicker">Phase ' + p.n + (m.core ? " · command platform" : " · platform") + "</div>" +
      "<h3>" + esc(p.title) + "</h3>" +
      '<div class="mb-big"><b>' + m.pct + '%</b><span class="pill ' + pill + '">' + word + "</span></div>" +
      '<div class="meter"><i style="width:' + m.pct + '%"></i></div>' +
      '<p class="mb-count">' + p.done + " of " + plural(p.total, "task") + " done</p>" +
      sync +
      '<ul class="rm-items">' + p.items.map(function (it) { return '<li class="' + (it.done ? "done" : "") + '">' + inline(it.text, "ROADMAP.md") + "</li>"; }).join("") + "</ul></div>";
  }

  function mbStop() { if (MB) { if (MB.raf) cancelAnimationFrame(MB.raf); if (MB.onResize) window.removeEventListener("resize", MB.onResize); } MB = null; }

  function viewRoadmap() {
    mbStop();
    var v = $("#view");
    v.innerHTML = shell("Plan", "Roadmap", loading("Loading roadmap"));
    loadRoadmap().then(function () {
      if (currentView !== "roadmap") return;
      var r = data.roadmap || [], now = currentPhase();
      if (!r.length) { $("#vb").innerHTML = '<div class="empty">Roadmap unavailable<small>ROADMAP.md could not be loaded.</small></div>'; return; }
      var all = r.reduce(function (a, p) { return [a[0] + p.done, a[1] + p.total]; }, [0, 0]);
      var b = mbBuild(r, now);
      $("#vb").innerHTML = '<div class="bf"><section class="bf-sec">' +
        '<div class="mb-stage">' + b.svg +
          '<div class="mb-hudtl"><span class="kicker">Joint Operations Motherbase</span><b>' + (all[1] ? Math.round(all[0] / all[1] * 100) : 0) + "%</b><small>" + all[0] + " of " + all[1] + " tasks done</small>" +
          '<ul class="mb-key"><li class="k-done">Complete</li><li class="k-now">Under construction</li><li class="k-next">Planned</li></ul></div>' +
          '<p class="mb-hint">Click a platform for details</p>' +
          '<aside class="mb-panel" id="mbPanel" aria-live="polite"></aside>' +
        "</div>" +
        '<p class="source">Read live from <a href="' + repoUrl("/blob/" + cfg.branch + "/ROADMAP.md") + '" target="_blank" rel="noopener noreferrer">ROADMAP.md</a> · the base grows as tasks are ticked off in each release · each phase starts when the one before it is done</p>' +
        "</section></div>";
      mbStart(b.mods, r.indexOf(now));
      revealSections();
      refreshInfo();
    });
  }

  function mbStart(mods, nowIdx) {
    var svg = $(".mb-svg"), stage = $(".mb-stage"), r = mbRng(7);
    MB = { svg: svg, mods: mods, sel: -1, t: 0, last: 0, raf: 0, cargo: 0 };
    var cur = mods[nowIdx < 0 ? 0 : nowIdx];
    function fit() { var narrow = stage.clientWidth < 760; svg.setAttribute("viewBox", narrow ? "-10 20 1150 870" : "0 0 " + MB_W + " " + MB_H); stage.classList.toggle("narrow", narrow); }
    MB.onResize = fit; window.addEventListener("resize", fit); fit();
    function select(i, quiet) {
      MB.sel = i;
      $$(".mb-mod").forEach(function (g) { var on = +g.getAttribute("data-i") === i; g.classList.toggle("sel", on); g.setAttribute("aria-pressed", String(on)); });
      var pn = $("#mbPanel"); pn.innerHTML = mbPanel(mods[i]); pn.scrollTop = 0;
      if (!quiet) { blip("go"); status("Phase " + mods[i].p.n + " · " + mods[i].p.title); if (stage.classList.contains("narrow") && pn.scrollIntoView) pn.scrollIntoView({ behavior: opts.motion ? "smooth" : "auto", block: "nearest" }); }
    }
    $$(".mb-mod").forEach(function (g) {
      var i = +g.getAttribute("data-i");
      g.addEventListener("click", function () { select(i); });
      g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(i); } });
      g.addEventListener("mouseenter", function () { blip(); });
    });
    select(cur.i, true);

    /* ---- Cast ---- */
    var crew = [], walk = [], cranes = [], boats = [], ships = [], waves = [], sparks = [], rings = [], clouds = [], carriers = [], pile = [];
    mods.forEach(function (m) {
      var n = m.st === "now" ? (m.core ? 16 : 12) : m.st === "done" ? (m.core ? 7 : 5) : 2;
      for (var k = 0; k < n; k++) { var p = mbPick(m, r); crew.push({ m: m, x: p[0], y: p[1], z: p.z, path: [], wait: r() * 2, sp: m.st === "next" ? 8 : 14 + r() * 9 }); }
      if (m.st === "now") {
        [[-m.g.R * 0.36, -m.g.R * 0.3], [m.g.R * 0.32, m.g.R * 0.34]].forEach(function (lp, k) { var w = mbWorld(m, lp); cranes.push({ x: w[0], y: w[1], base: r() * 360, ph: k * 2.1, sp: 0.25 + r() * 0.2 }); });
        for (var s = 0; s < 5; s++) sparks.push({ m: m, x: 0, y: 0, on: 0, next: r() * 2 });
      }
      if (!m.core && m.st !== "next") for (var q = 0; q < 3; q++) walk.push({ m: m, u: r(), d: r() < 0.5 ? 1 : -1, lane: (q % 2 ? 3 : -3), sp: 0.03 + r() * 0.03 });
    });
    for (var bI = 0; bI < 3; bI++) boats.push({ st: "in", x: 0, y: 0, tx: 0, ty: 0, wait: 0, trail: [], tick: 0, h: 0, delay: 1.5 + bI * 4 });
    /* Cargo ships go to platforms under construction; crews carry the crates to a stockpile; builders use them up */
    var sites = mods.filter(function (m) { return m.st === "now"; }); if (!sites.length) sites = [mods[0]];
    for (var sI = 0; sI < 2; sI++) ships.push({ st: "wait", x: 0, y: 0, h: 0, trail: [], tick: 0, wait: 0.5 + sI * 7, load: 6, site: sites[sI % sites.length], cont: [] });
    for (var wI = 0; wI < 46; wI++) waves.push({ x: r() * MB_W, y: r() * MB_H, l: 10 + r() * 22, sp: 4 + r() * 7, o: 0.04 + r() * 0.1 });
    for (var rI = 0; rI < 14; rI++) rings.push({ x: 0, y: 0, t: 1, dur: 1, r0: 0, r1: 0, hot: false });
    for (var cI = 0; cI < 3; cI++) clouds.push({ x: r() * MB_W, y: 120 + r() * 660, sp: 6 + r() * 5 });
    for (var kI = 0; kI < 6; kI++) carriers.push({ st: "idle", x: 0, y: 0, ship: null, wait: kI * 0.35 });
    for (var pI = 0; pI < 10; pI++) pile.push({ on: false });

    $("#mbCrew").innerHTML = crew.map(function (c) { return '<circle class="mb-man st-' + c.m.st + '" r="2.3"/>'; }).join("") + sparks.map(function () { return '<circle class="mb-spark" r="3"/>'; }).join("");
    $("#mbWalk").innerHTML = walk.map(function () { return '<circle class="mb-man st-done" r="2"/>'; }).join("");
    $("#mbCranes").innerHTML = cranes.map(function () { return '<g class="mb-crane"><rect x="-5" y="-5" width="10" height="10"/><line x1="-11" y1="0" x2="42" y2="0"/><circle cx="42" cy="0" r="2.4"/><circle class="mb-tip" cx="44.5" cy="0" r="1.6"/></g>'; }).join("");
    $("#mbBoats").innerHTML = boats.map(function () { return '<polyline class="mb-wake"/><polygon class="mb-hull" points="14,0 6,-5 -12,-5 -12,5 6,5"/>'; }).join("");
    var CONT = [[-22, -5], [-12, -5], [-2, -5], [-22, 4], [-12, 4], [-2, 4]], COLS = ["#f28c28", "#4f8fa6", "#b8c2c5", "#c9a24a", "#4f8fa6", "#f28c28"];
    $("#mbShips").innerHTML = ships.map(function () {
      return '<polyline class="mb-wake big"/><g class="mb-ship"><polygon class="hull" points="44,0 34,-12 -40,-12 -40,12 34,12"/><rect class="deck" x="-36" y="-9" width="64" height="18"/>' +
        CONT.map(function (c, k) { return '<rect class="cont" x="' + c[0] + '" y="' + c[1] + '" width="9" height="7" fill="' + COLS[k] + '"/>'; }).join("") +
        '<rect class="bridge" x="12" y="-8" width="14" height="16"/><circle class="lamp" cx="40" cy="0" r="1.8"/></g><line class="mb-gang"/>';
    }).join("");
    $("#mbCarry").innerHTML = carriers.map(function () { return '<g class="mb-carrier"><rect class="crate" x="-3.5" y="-9" width="7" height="6"/><circle r="2.4"/></g>'; }).join("");
    $("#mbPile").innerHTML = pile.map(function () { return '<rect class="mb-crate" width="8" height="7"/>'; }).join("");
    $("#mbRings").innerHTML = rings.map(function () { return '<circle class="mb-ring"/>'; }).join("");
    $("#mbHeli").innerHTML = '<ellipse class="mb-hsh" rx="9" ry="4"/><g class="mb-heli"><g class="hb"><ellipse rx="8" ry="3.4"/><line x1="-6" y1="0" x2="-20" y2="0"/><line x1="-20" y1="-4" x2="-20" y2="4"/><circle class="nav-r" cx="2" cy="-3.6" r="1.3"/><circle class="nav-g" cx="2" cy="3.6" r="1.3"/><circle class="nav-w" cx="-20" cy="0" r="1.2"/></g><line class="rotor" x1="-14" y1="0" x2="14" y2="0"/><line class="rotor" x1="0" y1="-14" x2="0" y2="14"/></g>';
    var el = {
      men: $$("#mbCrew .mb-man"), sp: $$("#mbCrew .mb-spark"), walk: $$("#mbWalk circle"), cr: $$("#mbCranes .mb-crane"),
      wake: $$("#mbBoats .mb-wake"), hull: $$("#mbBoats .mb-hull"), swake: $$("#mbShips .mb-wake"), ship: $$("#mbShips .mb-ship"), gang: $$("#mbShips .mb-gang"),
      cont: $$("#mbShips .mb-ship").map(function (g) { return $$(".cont", g); }),
      carry: $$("#mbCarry .mb-carrier"), pile: $$("#mbPile .mb-crate"), rings: $$("#mbRings circle"), waves: $$(".mb-wave"), clouds: $$(".mb-clouds ellipse"),
      fill: $$(".mb-fill"), lvl: $$(".mb-lvl"), hatch: $$(".mb-hatch"), pct: $$(".mb-pct"), mod: $$(".mb-mod"), inner: $$(".mb-mod .mb-in"), name: $$(".mb-mod .mb-name"),
      br: $$(".mb-bridge"), sel: $("#mbSel"), selR: $$("#mbSel circle"),
      hsh: $("#mbHeli .mb-hsh"), heli: $("#mbHeli .mb-heli"), hb: $("#mbHeli .hb"), rot: $$("#mbHeli .rotor"), pat: $("#mbHatch")
    };
    function padOf(m) { return mbWorld(m, [m.g.pad.x, m.g.pad.y]); }
    var hp = padOf(mods[0]), H = { x: hp[0], y: hp[1], to: cur === mods[0] ? (mods[1] || mods[0]) : cur, st: "wait", t: 3.2, alt: 0, h: -40 };
    function edgePoint() { var s = Math.floor(r() * 4), u = r(); return s === 0 ? [u * 1150, -40] : s === 1 ? [MB_W + 40, u * MB_H] : s === 2 ? [u * 1150, MB_H + 40] : [-40, u * MB_H]; }
    function outward(m) { return m.core ? [0, 1] : [Math.cos(m.a), Math.sin(m.a)]; }
    function reach(m) { return m.core ? m.g.R + 50 : Math.max(m.ext[2] - m.ext[0], m.ext[3] - m.ext[1]) / 2 + 14; }
    function dockFor() {
      var pick = r(), m = pick < 0.5 ? cur : pick < 0.75 ? mods[0] : mods[Math.floor(r() * mods.length)], o = outward(m), d = reach(m) + 30, sd = (r() - 0.5) * 90;
      return [Math.max(20, Math.min(1140, m.x + o[0] * d - o[1] * sd)), Math.max(20, Math.min(MB_H - 20, m.y + o[1] * d + o[0] * sd))];
    }
    /* A ship docks alongside the platform's side deck, parallel to it */
    function berth(m) {
      var o = outward(m), n = [-o[1], o[0]], sgn = m.core ? 1 : m.g.side, d = m.core ? m.g.R * 0.866 + 46 : m.g.R + 70, along = m.core ? 0 : 6;
      return { x: m.x + n[0] * d * sgn + o[0] * along, y: m.y + n[1] * d * sgn + o[1] * along, h: Math.atan2(o[1], o[0]) * 180 / Math.PI, n: [n[0] * sgn, n[1] * sgn] };
    }
    function pileSpot(m, k) { var b = berth(m), base = [m.x + b.n[0] * (m.g.R * 0.45), m.y + b.n[1] * (m.g.R * 0.45)], o = outward(m); return [base[0] + o[0] * ((k % 5) - 2) * 10 - b.n[0] * Math.floor(k / 5) * 9, base[1] + o[1] * ((k % 5) - 2) * 10 - b.n[1] * Math.floor(k / 5) * 9]; }
    boats.forEach(function (b) { var e = edgePoint(), d = dockFor(); b.x = e[0]; b.y = e[1]; b.tx = d[0]; b.ty = d[1]; });
    function ring(x, y, r0, r1, dur, hot) { for (var k = 0; k < rings.length; k++) if (rings[k].t >= 1) { var g = rings[k]; g.x = x; g.y = y; g.r0 = r0; g.r1 = r1; g.dur = dur; g.t = 0; g.hot = !!hot; return; } }
    var piled = 0, ringT = 0;
    /* Comms mast on the command platform (v0.0.22): a turning dish that sends a signal ring every few seconds */
    var comms = mbWorld(mods[0], [-mods[0].g.R * 0.45, mods[0].g.R * 0.05]), commsT = 1.2, commsEl = $("#mbComms");
    /* Gulls (v0.0.24): a small flock circling on the wind over the base, flapping now and then, gliding in between */
    var gulls = [];
    for (var gi = 0; gi < 6; gi++) gulls.push({ cx: 260 + r() * 1000, cy: 160 + r() * 560, R: 26 + r() * 46, w: (r() < 0.5 ? -1 : 1) * (0.32 + r() * 0.22), ph: r() * 6.3, fl: r() * 6.3, vx: 6 + r() * 6, vy: (r() - 0.5) * 4 });
    $("#mbGulls").innerHTML = gulls.map(function () { return '<g class="mb-gull"><path class="gs" d="M-10 1.5Q-5 -4.5 0 0Q5 -4.5 10 1.5"/><path class="gb" d="M-10 1.5Q-5 -4.5 0 0Q5 -4.5 10 1.5"/></g>'; }).join("");
    var gullEls = $$("#mbGulls .mb-gull");
    /* Channel buoys (v0.0.25): red and green marks along the shipping lane, bobbing and blinking out of step */
    var buoys = [];
    [[0.18, 0.5], [0.42, 0.28], [0.62, 0.9], [0.86, 0.3], [0.08, 0.86], [0.6, 0.62]].forEach(function (q, k) { buoys.push({ x: q[0] * 1150 + 30, y: q[1] * MB_H, red: k % 2 === 0, ph: r() * 6.3, per: 2.2 + r() * 1.6 }); });
    $("#mbBuoys").innerHTML = buoys.map(function (b) { return '<g class="mb-buoy ' + (b.red ? "red" : "grn") + '" transform="translate(' + mbF(b.x) + " " + mbF(b.y) + ')"><circle class="bw" r="7"/><circle class="bb" r="4.6"/><circle class="bl" r="2.2"/></g>'; }).join("");
    var buoyEls = $$("#mbBuoys .mb-buoy");
    /* Helipad lights (v0.0.26): four lights around every pad chase in turn, faster on the pad the helicopter is heading for */
    var padL = [];
    mods.forEach(function (m) { var c = padOf(m); for (var q = 0; q < 4; q++) { var a = q * Math.PI / 2 + Math.PI / 4; padL.push({ m: m, q: q, x: c[0] + Math.cos(a) * 17, y: c[1] + Math.sin(a) * 17 }); } });
    $("#mbPadL").innerHTML = padL.map(function (l) { return '<circle class="mb-padl" r="2.1" cx="' + mbF(l.x) + '" cy="' + mbF(l.y) + '"/>'; }).join("");
    var padEls = $$("#mbPadL .mb-padl");
    /* Bridge lights (v0.0.33): small lamps along every bridge, a light running out from the command platform */
    var brL = [], core = mods[0];
    mods.forEach(function (m) { if (m === core) return; for (var q = 1; q <= 6; q++) { var t = 0.22 + q * 0.09; brL.push({ m: m, q: q, x: core.x + (m.x - core.x) * t, y: core.y + (m.y - core.y) * t }); } });
    $("#mbBridgeL").innerHTML = brL.map(function (l) { return '<circle class="mb-brl" r="1.6" cx="' + mbF(l.x) + '" cy="' + mbF(l.y) + '"/>'; }).join("");
    var brEls = $$("#mbBridgeL .mb-brl");
    /* Searchlight (v0.0.34): a slow beam sweeping the sea from the command platform */
    var srchEl = $("#mbSearch");
    /* Supply drop (v0.0.35): every half minute a crate floats down on a parachute onto a built platform */
    /* Flag (v0.0.36): a pennant waving on the command platform */
    var flagEl = $("#mbFlag"), flagP = $("#mbFlag path"), flagAt = mbWorld(core, [core.g.R * 0.42, -core.g.R * 0.32]);
    flagEl.setAttribute("transform", "translate(" + mbF(flagAt[0]) + " " + mbF(flagAt[1]) + ")");
    /* Lit windows (v0.0.38): a row of windows on the command platform, switching on and off now and then */
    var wins = [], winAt = [[-0.28, 0.42], [-0.14, 0.42], [0, 0.42], [0.14, 0.42], [0.28, 0.42]];
    $("#mbWin").innerHTML = winAt.map(function (q) { var w = mbWorld(core, [q[0] * core.g.R, q[1] * core.g.R]); wins.push({ on: r() > 0.4, t: 2 + r() * 8 }); return '<rect class="mb-win" x="' + mbF(w[0] - 3) + '" y="' + mbF(w[1] - 2) + '" width="6" height="4"/>'; }).join("");
    var winEls = $$("#mbWin .mb-win");
    /* Shooting star (v0.0.37): now and then a streak crosses the night sky */
    var star = { t: 20, x: 0, y: 0 }, starEl = $("#mbStar");
    /* Vents (v0.0.41): puffs of steam rising from two vents on the command platform */
    var vents = [[-0.42, -0.2], [0.38, 0.18]].map(function (q, i) { var w = mbWorld(core, [q[0] * core.g.R, q[1] * core.g.R]); return { x: w[0], y: w[1], t: i * 1.3 }; });
    $("#mbVent").innerHTML = vents.map(function () { return '<circle class="mb-puff" r="3"/><circle class="mb-puff" r="3"/><circle class="mb-puff" r="3"/>'; }).join("");
    var puffEls = $$("#mbVent .mb-puff");
    /* Sonar (v0.0.39): every 20 seconds a slow ring pulses out from the command platform */
    var sonarT = 4;
    var drop = { t: 9, m: null }, dropEl = $("#mbDrop"), dropCn = $("#mbDrop .cn"), dropLn = $("#mbDrop .ln");
    /* Windsock (v0.0.27): beside the command helipad, swinging with the wind and stiffening in gusts */
    var sockP = padOf(mods[0]), sockEl = $("#mbSock"), sock = [sockP[0] + 30, sockP[1] - 18];
    function shipPos(sh, k) { var c = CONT[k], q = mbRot([c[0] + 4.5, c[1] + 3.5], sh.h * Math.PI / 180); return [sh.x + q[0], sh.y + q[1]]; }

    function step(dt) {
      MB.t += dt; var T = MB.t;
      /* Intro: platforms rise in sequence, bridges are laid, then the gauges fill */
      mods.forEach(function (m, i) {
        var a = mbEase((T - 0.15 - i * 0.22) / 0.7), f = mbEase((T - 0.9 - i * 0.22) / 1.7), e = m.ext;
        el.inner[i].setAttribute("transform", a < 1 ? "scale(" + (0.55 + 0.45 * a).toFixed(3) + ")" : "");
        el.mod[i].style.opacity = a < 1 ? a.toFixed(3) : "";
        var H0 = e[3] - e[1], level = e[3] - H0 * m.pct / 100 * f, amp = (m.pct > 0 && m.pct < 100) ? 3 : 0, top = "", pts = [];
        for (var x = e[0] - 4; x <= e[2] + 4; x += 10) pts.push(mbF(x) + "," + mbF(level + amp * Math.sin(x * 0.06 + T * 2.6 + i)));
        top = "M" + pts.join(" L");
        el.fill[i].setAttribute("d", m.pct * f > 0.3 ? top + " L" + mbF(e[2] + 4) + "," + mbF(e[3] + 4) + " L" + mbF(e[0] - 4) + "," + mbF(e[3] + 4) + "Z" : "");
        el.lvl[i].setAttribute("d", amp && f > 0.02 ? top : "");
        el.hatch[i].setAttribute("height", m.st === "done" ? "0" : mbF(Math.max(0, level - e[1] + 3)));
        el.pct[i].textContent = Math.round(m.pct * f) + "%";
      });
      el.br.forEach(function (b, i) {
        var len = +b.getAttribute("data-len"), a = mbEase((T - 0.25 - (i + 1) * 0.22) / 0.8);
        b.style.opacity = a.toFixed(3);
        if (b.classList.contains("built")) $$("line", b).forEach(function (l) { if (a < 1) { l.style.strokeDasharray = len + " " + len; l.style.strokeDashoffset = mbF(len * (1 - a)); } else { l.style.strokeDasharray = ""; l.style.strokeDashoffset = ""; } });
      });
      el.pat.setAttribute("patternTransform", "rotate(45) translate(" + mbF((T * 6) % 9) + " 0)");
      /* Sea and clouds */
      waves.forEach(function (w, i) { w.x += w.sp * dt; if (w.x > MB_W + 30) w.x = -30; var l = el.waves[i]; l.setAttribute("x1", mbF(w.x)); l.setAttribute("x2", mbF(w.x + w.l)); l.setAttribute("y1", mbF(w.y)); l.setAttribute("y2", mbF(w.y)); l.style.opacity = w.o; });
      clouds.forEach(function (c, i) { c.x += c.sp * dt; if (c.x > MB_W + 380) { c.x = -380; c.y = 120 + r() * 660; } el.clouds[i].setAttribute("cx", mbF(c.x)); el.clouds[i].setAttribute("cy", mbF(c.y)); });
      ringT -= dt;
      if (ringT <= 0) { ringT = 0.35 + r() * 0.4; var rm = mods[Math.floor(r() * mods.length)]; if (rm.st !== "next") { var ang = r() * Math.PI * 2, rr = rm.g.R * 1.02; ring(rm.x + Math.cos(ang) * rr, rm.y + Math.sin(ang) * rr, 3, 20, 2.4); } }
      rings.forEach(function (g, i) {
        var c = el.rings[i];
        if (g.t >= 1) { c.style.opacity = "0"; return; }
        g.t = Math.min(1, g.t + dt / g.dur);
        c.setAttribute("cx", mbF(g.x)); c.setAttribute("cy", mbF(g.y)); c.setAttribute("r", mbF(g.r0 + (g.r1 - g.r0) * mbEase(g.t)));
        c.style.opacity = ((1 - g.t) * (g.hot ? 0.9 : 0.35)).toFixed(2); c.classList.toggle("hot", g.hot);
      });
      /* Crews */
      crew.forEach(function (c, i) {
        if (c.wait > 0) c.wait -= dt;
        else if (!c.path.length) { var p = mbPick(c.m, r); c.path = mbRoute(c.m, c.z, p.z); c.path.push(p); c.z = p.z; }
        else {
          var t0 = c.path[0], dx = t0[0] - c.x, dy = t0[1] - c.y, d = mbLen(dx, dy), s = c.sp * dt;
          if (d <= s) { c.x = t0[0]; c.y = t0[1]; c.path.shift(); if (!c.path.length) c.wait = 0.4 + r() * 2.4; }
          else { c.x += dx / d * s; c.y += dy / d * s; }
        }
        el.men[i].setAttribute("cx", mbF(c.x)); el.men[i].setAttribute("cy", mbF(c.y));
      });
      sparks.forEach(function (s, i) {
        s.next -= dt;
        if (s.next <= 0) { var p = mbPick(s.m, r); s.x = p[0]; s.y = p[1]; s.on = 0.25 + r() * 0.35; s.next = s.on + 0.5 + r() * 2; }
        s.on -= dt;
        el.sp[i].setAttribute("cx", mbF(s.x)); el.sp[i].setAttribute("cy", mbF(s.y)); el.sp[i].style.opacity = s.on > 0 ? (0.5 + 0.5 * Math.sin(T * 60 + i)).toFixed(2) : "0";
      });
      walk.forEach(function (w, i) {
        w.u += w.d * w.sp * dt; if (w.u > 1) { w.u = 1; w.d = -1; } if (w.u < 0) { w.u = 0; w.d = 1; }
        var x2 = w.m.x, y2 = w.m.y, len = mbLen(x2 - MB_CX, y2 - MB_CY), ux = (x2 - MB_CX) / len, uy = (y2 - MB_CY) / len, d = 100 + w.u * (len - 180);
        el.walk[i].setAttribute("cx", mbF(MB_CX + ux * d - uy * w.lane)); el.walk[i].setAttribute("cy", mbF(MB_CY + uy * d + ux * w.lane));
      });
      cranes.forEach(function (c, i) { el.cr[i].setAttribute("transform", "translate(" + mbF(c.x) + " " + mbF(c.y) + ") rotate(" + mbF(c.base + 60 * Math.sin(T * c.sp + c.ph)) + ")"); });
      /* Small boats */
      boats.forEach(function (b, i) {
        if (b.delay > 0) { b.delay -= dt; el.hull[i].style.opacity = "0"; el.wake[i].style.opacity = "0"; return; }
        el.hull[i].style.opacity = ""; el.wake[i].style.opacity = "";
        if (b.st === "dock") { b.wait -= dt; if (b.wait <= 0) { var e = edgePoint(); b.tx = e[0]; b.ty = e[1]; b.st = "out"; } }
        else {
          var dx = b.tx - b.x, dy = b.ty - b.y, d = mbLen(dx, dy), s = 40 * (b.st === "in" ? Math.min(1, d / 70) + 0.12 : 1) * dt;
          b.h = Math.atan2(dy, dx) * 180 / Math.PI;
          if (d <= s) { b.x = b.tx; b.y = b.ty; if (b.st === "in") { b.st = "dock"; b.wait = 2.5 + r() * 4; } else { var e2 = edgePoint(), dk = dockFor(); b.x = e2[0]; b.y = e2[1]; b.tx = dk[0]; b.ty = dk[1]; b.st = "in"; b.trail = []; } }
          else { b.x += dx / d * s; b.y += dy / d * s; }
        }
        b.tick += dt; if (b.tick > 0.12) { b.tick = 0; b.trail.push([b.x, b.y]); if (b.trail.length > 18) b.trail.shift(); }
        if (b.st === "dock" && b.trail.length) b.trail.shift();
        el.hull[i].setAttribute("transform", "translate(" + mbF(b.x) + " " + mbF(b.y) + ") rotate(" + mbF(b.h) + ")");
        el.wake[i].setAttribute("points", b.trail.map(function (p) { return mbF(p[0]) + "," + mbF(p[1]); }).join(" ") + " " + mbF(b.x) + "," + mbF(b.y));
      });
      /* Cargo ships: sail in, berth alongside, unload, sail out */
      ships.forEach(function (sh, i) {
        var g = el.ship[i];
        if (sh.st === "wait") {
          sh.wait -= dt; g.style.opacity = "0"; el.swake[i].style.opacity = "0"; el.gang[i].style.opacity = "0";
          if (sh.wait > 0) return;
          var bt = berth(sh.site), o = outward(sh.site), far = 620;
          sh.bx = bt.x; sh.by = bt.y; sh.bh = bt.h; sh.n = bt.n;
          sh.x = bt.x + o[0] * far * 0.9 + bt.n[0] * far * 0.25; sh.y = bt.y + o[1] * far * 0.9 + bt.n[1] * far * 0.25;
          sh.st = "in"; sh.load = 6; sh.trail = []; el.cont[i].forEach(function (c) { c.style.opacity = ""; });
        }
        g.style.opacity = ""; el.swake[i].style.opacity = "";
        if (sh.st === "in") {
          var dx = sh.bx - sh.x, dy = sh.by - sh.y, d = mbLen(dx, dy), s = 44 * (Math.min(1, d / 160) + 0.1) * dt, want = Math.atan2(dy, dx) * 180 / Math.PI;
          if (d < 120) want = sh.bh + 180;
          var diff = ((want - sh.h + 540) % 360) - 180; sh.h += diff * Math.min(1, dt * 1.5);
          if (d <= s) { sh.x = sh.bx; sh.y = sh.by; sh.st = "unload"; } else { sh.x += dx / d * s; sh.y += dy / d * s; }
        } else if (sh.st === "unload") {
          var dh = ((sh.bh + 180 - sh.h + 540) % 360) - 180; sh.h += dh * Math.min(1, dt * 2.5);
          if (sh.load <= 0 && !carriers.some(function (c) { return c.ship === sh; })) { sh.st = "out"; sh.ox = sh.x + outward(sh.site)[0] * 1000; sh.oy = sh.y + outward(sh.site)[1] * 1000 + sh.n[1] * 200; }
        } else if (sh.st === "out") {
          var ox = sh.ox - sh.x, oy = sh.oy - sh.y, od = mbLen(ox, oy), os = 40 * dt;
          var w2 = Math.atan2(oy, ox) * 180 / Math.PI, df = ((w2 - sh.h + 540) % 360) - 180; sh.h += df * Math.min(1, dt * 0.8);
          sh.x += ox / od * os; sh.y += oy / od * os;
          if (sh.x < -120 || sh.x > MB_W + 120 || sh.y < -120 || sh.y > MB_H + 120) { sh.st = "wait"; sh.wait = 4 + r() * 6; sh.site = sites[Math.floor(r() * sites.length)]; }
        }
        sh.tick += dt; if (sh.tick > 0.15) { sh.tick = 0; sh.trail.push([sh.x, sh.y]); if (sh.trail.length > 26) sh.trail.shift(); }
        if (sh.st === "unload" && sh.trail.length) sh.trail.shift();
        g.setAttribute("transform", "translate(" + mbF(sh.x) + " " + mbF(sh.y) + ") rotate(" + mbF(sh.h) + ") scale(1.35)");
        el.swake[i].setAttribute("points", sh.trail.map(function (p) { return mbF(p[0]) + "," + mbF(p[1]); }).join(" ") + " " + mbF(sh.x) + "," + mbF(sh.y));
        var gl = el.gang[i];
        if (sh.st === "unload") { var gp = [sh.x - sh.n[0] * 16, sh.y - sh.n[1] * 16]; gl.setAttribute("x1", mbF(gp[0])); gl.setAttribute("y1", mbF(gp[1])); gl.setAttribute("x2", mbF(sh.x - sh.n[0] * 44)); gl.setAttribute("y2", mbF(sh.y - sh.n[1] * 44)); gl.style.opacity = ""; }
        else gl.style.opacity = "0";
      });
      /* Carriers: from a berthed ship to the stockpile, one crate at a time */
      carriers.forEach(function (c, i) {
        var g = el.carry[i];
        if (c.st === "idle") {
          c.wait -= dt; g.style.opacity = "0";
          if (c.wait > 0) return;
          var sh = ships.filter(function (s) { return s.st === "unload" && s.load > 0; })[0];
          if (!sh) { c.wait = 0.5; return; }
          sh.load--; c.ship = sh; c.k = 5 - sh.load; var gp = [sh.x - sh.n[0] * 52, sh.y - sh.n[1] * 52];
          c.x = gp[0]; c.y = gp[1]; c.st = "toShip"; c.path = [[sh.x - sh.n[0] * 8, sh.y - sh.n[1] * 8]]; c.carry = false;
        }
        g.style.opacity = "";
        var t0 = c.path[0], dx = t0[0] - c.x, dy = t0[1] - c.y, d = mbLen(dx, dy), s = 30 * dt;
        if (d <= s) {
          c.x = t0[0]; c.y = t0[1]; c.path.shift();
          if (c.path.length) { /* next waypoint */ }
          else if (c.st === "toShip") {
            c.st = "toPile"; c.carry = true; var cc = el.cont[ships.indexOf(c.ship)][c.k]; if (cc) cc.style.opacity = "0";
            var slot = piled % pile.length, site = c.ship.site, ps = pileSpot(site, slot), gate = site.core ? null : site.g.zones[site.g.zones.length - 1].gate;
            c.slot = slot; c.path = [[c.ship.x - c.ship.n[0] * 52, c.ship.y - c.ship.n[1] * 52]]; if (gate) c.path.push(mbWorld(site, gate)); c.path.push(ps);
          }
          else if (c.st === "toPile") { pile[c.slot].on = true; pile[c.slot].x = c.x; pile[c.slot].y = c.y; pile[c.slot].age = 0; piled++; MB.cargo++; c.carry = false; c.st = "idle"; c.ship = null; c.wait = 0.2 + r() * 0.5; }
        } else { c.x += dx / d * s; c.y += dy / d * s; }
        g.setAttribute("transform", "translate(" + mbF(c.x) + " " + mbF(c.y) + ")");
        g.firstChild.style.opacity = c.carry ? "" : "0";
      });
      pile.forEach(function (p, i) {
        var e = el.pile[i];
        if (!p.on) { e.style.opacity = "0"; return; }
        p.age += dt;
        if (p.age > 7 + (i % 4)) { p.on = false; ring(p.x, p.y, 2, 14, 0.8, true); }
        e.setAttribute("x", mbF(p.x - 4)); e.setAttribute("y", mbF(p.y - 3.5)); e.style.opacity = "";
      });
      commsEl.setAttribute("transform", "translate(" + mbF(comms[0]) + " " + mbF(comms[1]) + ") rotate(" + mbF((T * 40) % 360) + ")");
      commsT -= dt; if (commsT <= 0) { commsT = 2.6; ring(comms[0], comms[1], 6, 70, 2.4, false); }
      var gust = 0.5 + 0.5 * Math.sin(T * 0.37) * Math.sin(T * 0.11 + 1), wind = 25 + 18 * Math.sin(T * 0.21) + 6 * Math.sin(T * 1.3);
      sockEl.setAttribute("transform", "translate(" + mbF(sock[0]) + " " + mbF(sock[1]) + ") rotate(" + mbF(wind) + ") scale(" + (0.75 + gust * 0.4).toFixed(2) + " " + (1 - gust * 0.25).toFixed(2) + ")");
      brL.forEach(function (l, i) { var k = Math.floor(T * 5) % 9; brEls[i].style.opacity = k === l.q ? "1" : "0.25"; });
      srchEl.setAttribute("transform", "translate(" + mbF(core.x) + " " + mbF(core.y) + ") rotate(" + mbF((T * 14) % 360) + ")");
      var fw = Math.sin(T * 4.2), fw2 = Math.sin(T * 4.2 + 1.3);
      flagP.setAttribute("d", "M0 -26 Q7 " + mbF(-27 + fw * 2) + " 15 " + mbF(-23 + fw2 * 1.6) + " Q7 " + mbF(-20 + fw * 1.6) + " 0 -19 Z");
      wins.forEach(function (w, i) { w.t -= dt; if (w.t <= 0) { w.on = !w.on; w.t = 3 + r() * 9; } winEls[i].style.opacity = w.on ? "1" : "0.12"; });
      vents.forEach(function (v, i) { v.t += dt; for (var k = 0; k < 3; k++) { var ph = ((v.t + k * 1.1) % 3.3) / 3.3, el2 = puffEls[i * 3 + k]; el2.setAttribute("cx", mbF(v.x + Math.sin(ph * 5 + i) * 3 + ph * 10)); el2.setAttribute("cy", mbF(v.y - ph * 26)); el2.setAttribute("r", mbF(2 + ph * 5)); el2.style.opacity = (Math.sin(ph * Math.PI) * 0.5).toFixed(2); } });
      sonarT -= dt; if (sonarT <= 0) { sonarT = 20; ring(core.x, core.y, core.g.R * 1.1, core.g.R * 4.2, 5.5, false); }
      star.t += dt;
      if (star.t > 38) { star.t = 0; star.x = 80 + r() * (MB_W - 480); star.y = 30 + r() * 160; }
      var sk = star.t / 0.9;
      if (sk < 1) { var sx = star.x + 300 * sk, sy = star.y + 100 * sk; starEl.setAttribute("x1", mbF(sx - 60)); starEl.setAttribute("y1", mbF(sy - 20)); starEl.setAttribute("x2", mbF(sx)); starEl.setAttribute("y2", mbF(sy)); starEl.setAttribute("opacity", mbF(Math.sin(sk * Math.PI))); }
      else starEl.setAttribute("opacity", "0");
      drop.t += dt;
      if (drop.t > 30 || !drop.m) { var built = mods.filter(function (m) { return m.st !== "next"; }); drop.m = built[Math.floor(r() * built.length)] || core; drop.t = 0; drop.ox = (r() - 0.5) * drop.m.g.R * 0.6; drop.oy = (r() - 0.5) * drop.m.g.R * 0.6; }
      var dk = Math.min(drop.t / 7, 1), de = 1 - Math.pow(1 - dk, 2), dsw = Math.sin(drop.t * 1.6) * 6 * (1 - dk);
      dropEl.setAttribute("transform", "translate(" + mbF(drop.m.x + drop.ox + dsw) + " " + mbF(drop.m.y + drop.oy - 90 * (1 - de)) + ") scale(" + mbF(1.6 - 0.6 * de) + ")");
      dropEl.setAttribute("opacity", drop.t < 1 ? mbF(drop.t) : drop.t > 11 ? mbF(Math.max(0, 12 - drop.t)) : "1");
      var cnA = drop.t < 7 ? 1 : Math.max(0, 1 - (drop.t - 7) / 1.2); dropCn.style.opacity = cnA; dropLn.style.opacity = cnA;
      padL.forEach(function (l, i) {
        var fast = H.to === l.m && H.st === "fly", k = Math.floor(T * (fast ? 8 : 2.5)) % 4;
        padEls[i].style.opacity = k === l.q ? "1" : (fast ? "0.25" : "0.12");
      });
      buoys.forEach(function (b, i) {
        var e = buoyEls[i], t = (T + b.ph) % b.per, bob = 1 + 0.08 * Math.sin(T * 1.7 + b.ph);
        e.lastChild.style.opacity = t < 0.35 ? "1" : "0.15";
        e.childNodes[1].setAttribute("r", mbF(4.6 * bob));
        e.firstChild.setAttribute("r", mbF(5 + ((T * 0.6 + b.ph) % 1) * 9)); e.firstChild.style.opacity = (0.35 * (1 - ((T * 0.6 + b.ph) % 1))).toFixed(2);
      });
      gulls.forEach(function (g, i) {
        g.cx += g.vx * dt; g.cy += g.vy * dt;
        if (g.cx > MB_W + 120) { g.cx = -120; g.cy = 160 + r() * 560; }
        var a = T * g.w + g.ph, x = g.cx + Math.cos(a) * g.R, y = g.cy + Math.sin(a) * g.R * 0.8;
        var hd = Math.atan2(Math.cos(a) * g.w * 0.8, -Math.sin(a) * g.w) * 180 / Math.PI;
        var flapping = Math.sin(T * 0.7 + g.fl) > 0.35, f = flapping ? 0.35 + 0.65 * Math.abs(Math.sin(T * 9 + g.fl)) : 0.55;
        gullEls[i].setAttribute("transform", "translate(" + mbF(x) + " " + mbF(y) + ") rotate(" + mbF(hd + 90) + ")");
        gullEls[i].lastChild.setAttribute("transform", "scale(1 " + f.toFixed(2) + ")");
        var so = mbRot([9, 13], -(hd + 90) * Math.PI / 180);
        gullEls[i].firstChild.setAttribute("transform", "translate(" + mbF(so[0]) + " " + mbF(so[1]) + ") scale(0.9 " + f.toFixed(2) + ")");
      });
      /* Selection ring */
      var sm = mods[MB.sel];
      if (sm) {
        var rad = Math.max(sm.ext[2] - sm.ext[0], sm.ext[3] - sm.ext[1]) / 2 + 10;
        el.sel.setAttribute("transform", "translate(" + mbF(sm.x + (sm.ext[0] + sm.ext[2]) / 2) + " " + mbF(sm.y + (sm.ext[1] + sm.ext[3]) / 2) + ") rotate(" + mbF((T * 14) % 360) + ")");
        el.selR[0].setAttribute("r", mbF(rad)); el.selR[1].setAttribute("r", mbF(rad + 7 + 2 * Math.sin(T * 3)));
      }
      /* Helicopter: wait on a pad, lift, fly, settle */
      H.t -= dt;
      if (H.st === "wait") { H.alt = Math.max(0, H.alt - dt * 0.8); if (H.t <= 0) { H.st = "fly"; H.k = 0; var a2 = padOf(H.to); H.sx = H.x; H.sy = H.y; H.ex = a2[0]; H.ey = a2[1]; H.dur = Math.max(2.5, mbLen(H.ex - H.sx, H.ey - H.sy) / 95); H.h = Math.atan2(H.ey - H.sy, H.ex - H.sx) * 180 / Math.PI; } }
      else {
        H.k += dt; var k = Math.min(1, H.k / H.dur), e3 = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        H.x = H.sx + (H.ex - H.sx) * e3; H.y = H.sy + (H.ey - H.sy) * e3; H.alt = Math.min(1, H.alt + dt);
        if (k >= 1) { H.st = "wait"; H.t = 3 + r() * 3; H.to = H.to === mods[0] ? (cur === mods[0] ? mods[1 + Math.floor(r() * (mods.length - 1))] || mods[0] : cur) : mods[0]; }
      }
      var off = 3 + H.alt * 14;
      el.hsh.setAttribute("cx", mbF(H.x + off)); el.hsh.setAttribute("cy", mbF(H.y + off * 1.3)); el.hsh.style.opacity = (0.35 - H.alt * 0.15).toFixed(2);
      el.heli.setAttribute("transform", "translate(" + mbF(H.x) + " " + mbF(H.y) + ") scale(" + (1 + H.alt * 0.2).toFixed(2) + ")");
      el.hb.setAttribute("transform", "rotate(" + mbF(H.h) + ")");
      var spin = (T * (H.st === "wait" && H.alt < 0.05 ? 160 : 1500)) % 360;
      /* Navigation lights (v0.0.30): red and green steady, the white tail light blinks */
      el.hb.lastChild.style.opacity = (T % 1.2) < 0.15 ? "1" : "0.15";
      el.rot[0].setAttribute("transform", "rotate(" + mbF(spin) + ")"); el.rot[1].setAttribute("transform", "rotate(" + mbF(spin) + ")");
    }
    if (!opts.motion) { MB.t = 30; step(0); return; }
    step(0);
    function frame(ts) {
      if (!MB || currentView !== "roadmap" || !document.body.contains(svg)) { mbStop(); return; }
      var dt = MB.last ? Math.min(0.05, (ts - MB.last) / 1000) : 0; MB.last = ts;
      step(dt);
      MB.raf = requestAnimationFrame(frame);
    }
    MB.raf = requestAnimationFrame(frame);
  }

  /* Download */
  var dlOS = null;
  function guessOS() {
    var ua = (navigator.userAgent || "") + " " + (navigator.platform || "");
    return /Linux|X11|SteamOS/i.test(ua) && !/Android/i.test(ua) ? "linux" : "windows";
  }
  var DL_STEPS = {
    windows: ["Install Metal Gear Solid V from Steam and start it once.", "Make a copy of the game folder. Test builds go into the copy, not your real game.", "Download the Windows zip below and unzip it into the copy, next to mgsvtpp.exe.", "Run DiamondDogsTogether.exe and follow the setup screen. It builds the two-player runtime archive on your PC from your own game files; that file never leaves your PC."],
    linux: ["Install Metal Gear Solid V in Steam and start it once with Proton.", "Download the Linux zip below and unzip it anywhere. It needs SDL2 and curl.", "Open a terminal in that folder and run <code>./jo-launcher</code> (if it says permission denied, run <code>chmod +x jo-launcher</code> once). Follow the setup screen; it finds Steam and your game folder and builds the runtime archive on your PC from your own game files.", 'Press Play. This is the first native Linux build and is still being tested. More: <a href="#/guides/hp-gde-002">Linux and Proton Guide</a>.']
  };
  /* Private testing (config.privateTesting): no build is offered here, the page sends players to Discord. Remove the text to bring the release back. */
  function drawPrivateTesting(v) {
    v.innerHTML = shell("Releases", "Download", "");
    v.querySelector("#vb").innerHTML = '<div class="dl-hero"><div class="dl-main" id="privateTesting"><span class="kicker">Private testing</span><h3>Testing has moved to Discord</h3><p>' + esc(cfg.privateTesting) + "</p>" + joinDiscord() + "</div></div>" +
      '<div class="dl-grid"><section class="panel"><div class="label">How to take part</div><ol class="steps"><li>Join our Discord with the button above.</li><li>Read #field-manual. It explains how testing works, step by step.</li><li>Watch for the next test call and join the session.</li></ol></section>' +
      '<section class="panel"><div class="label">Requirements</div><dl class="dl-req">' + [["Game", "Your own copy of MGSV: The Phantom Pain on Steam"], ["Windows", "Windows 10 or 11"], ["Linux", "Through Proton, including Steam Deck and Bazzite"], ["Price", "Free"]].map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl></section></div>" +
      '<p class="note">You need your own copy of Metal Gear Solid V. Joint Operations never includes game files and has no connection to Konami.</p>';
    refreshInfo();
  }
  function viewDownload() {
    var v = $("#view");
    if (cfg.privateTesting) { drawPrivateTesting(v); return; }
    v.innerHTML = shell("Releases", "Download", loading("Checking releases on GitHub"));
    // Everything on this page is about the game mod. Website and foundation updates are in the Changelog and the Dev Log (Library).
    Promise.all([loadReleases(), loadRoadmap()]).then(function (res) {
      var rel = res[0];
      if (currentView !== "download") return;
      dlOS = dlOS || guessOS();
      var latest = playableReleases()[0], ph = currentPhase(), road = data.roadmap || [];
      var done = road.reduce(function (a, p) { return a + p.done; }, 0), total = road.reduce(function (a, p) { return a + p.total; }, 0);
      var files = latest ? (latest.assets || []).filter(function (a) { return !/^SHA256SUMS/i.test(a.name); }) : [];
      var hero = latest
        ? '<div class="dl-hero ready"><div class="dl-main"><span class="kicker">Latest release · ' + (latest.prerelease ? "Pre-release" : "Stable") + '</span><h3>Joint Operations ' + esc(latest.tag_name) + (cfg.launcher ? ' · Launcher ' + esc(cfg.launcher) : '') + '</h3><p>Published ' + fmtDate(latest.published_at) + ". Free and open source.</p>" +
            '<div class="dl-files">' + (files.length ? files.map(function (a) {
              var label = /source/i.test(a.name) ? "Source code" : /linux/i.test(a.name) ? "Linux" : /windows|\.zip$/i.test(a.name) ? "Windows" : a.name;
              return '<a class="btn" data-dl href="' + esc(a.browser_download_url) + '">' + esc(label) + ' <small>' + fmtBytes(a.size) + "</small></a>";
            }).join("") : '<span class="sub">This release has no attached files yet.</span>') + "</div>" +
            '<div class="toolbar"><a class="btn" href="' + esc(latest.html_url) + '" target="_blank" rel="noopener noreferrer">Release notes</a><a class="btn" href="' + repoUrl("/releases") + '" target="_blank" rel="noopener noreferrer">All releases</a></div>' + joinDiscord() + '</div></div>'
        : '<div class="dl-hero"><div class="dl-main"><span class="kicker">Game release</span><h3>Bronze 1 (ALPHA) is on its way</h3>' +
            "<p>" + (rel === null ? "GitHub could not be reached, so the release status is not shown. Try again later." : "The mod is in development and there is no playable version yet. When the first playable Bronze build is released, the download appears here automatically, for Windows and Linux.") + "</p>" +
            '<div class="dl-status"><div><span>Mod status</span><b>In development</b></div><div><span>First playable</span><b>Bronze 1 (ALPHA)</b></div><div><span>Current phase</span><b>' + (ph ? "Phase " + ph.n + " · " + esc(ph.title) : "–") + "</b></div></div>" +
            (total ? '<div class="dl-progress"><div class="meter"><i style="width:' + Math.round(done / total * 100) + '%"></i></div><small>Roadmap: ' + done + " of " + total + " roadmap tasks done</small></div>" : "") +
            '<div class="toolbar"><a class="btn primary" href="#/roadmap">Follow the roadmap</a><a class="btn" href="#/contribute">Contribute to Joint Operations</a></div>' + joinDiscord() + '</div></div>';
      var req = [["Game", "Your own copy of MGSV: The Phantom Pain on Steam"], ["Windows", "Windows 10 or 11"], ["Linux", "Through Proton, including Steam Deck and Bazzite"], ["Online", "Steam running. No ports to open"], ["Players", "Two players per session today (16 is the long-term goal)"], ["Price", "Free"]];
      var body = hero +
        '<div class="dl-grid"><section class="panel"><div class="label">Install</div>' +
          '<div class="tabs small" role="tablist">' + [["windows", "Windows"], ["linux", "Linux · Proton"]].map(function (t) {
            return '<button role="tab" data-os="' + t[0] + '" aria-selected="' + (dlOS === t[0]) + '">' + (t[0] === "windows" ? ICON_WIN : ICON_LNX) + t[1] + "</button>";
          }).join("") + "</div>" +
          '<ol class="steps" id="dlSteps">' + DL_STEPS[dlOS].map(function (s) { return "<li>" + s + "</li>"; }).join("") + "</ol>" +
          '<p class="sub">We guessed your system from your browser. Pick the other tab if that is wrong.</p></section>' +
        '<section class="panel"><div class="label">Requirements</div><dl class="dl-req">' + req.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl></section></div>" +
        '<p class="note">You need your own copy of Metal Gear Solid V. Joint Operations never includes game files and has no connection to Konami. Step-by-step help: <a href="#/guides/hp-gde-001">Player Guide</a>.</p>';
      v.querySelector("#vb").innerHTML = body;
      /* Downloading a build is an action: LV1 is asked to sign in or request a guest pass first */
      $$('[data-os]').forEach(function (b) {
        b.addEventListener("click", function () {
          dlOS = b.dataset.os;
          $$('[data-os]').forEach(function (x) { x.setAttribute("aria-selected", String(x === b)); });
          $("#dlSteps").innerHTML = DL_STEPS[dlOS].map(function (s) { return "<li>" + s + "</li>"; }).join("");
        });
      });
      refreshInfo();
    });
  }

  /* Sessions */
  var sessState = { q: "", region: "all", hideFull: false, sort: "ping", dir: 1 };
  function serverList() { return (data.servers && data.servers.servers) || []; }
  function viewSessions() {
    var v = $("#view");
    v.innerHTML = shell("Joint Operations", "Session Browser", loading("Looking for sessions"));
    loadLocal("servers").then(function () { if (currentView === "sessions") drawSessions(); });
  }
  /* First-time banner: shown to everyone; "Hide" is remembered in this browser only. Says Bronze 1 is being built and points to Discord until the one-time installer ships. */
  function installBanner() {
    try { if (localStorage.getItem("jo-install-banner") === "hide") return ""; } catch (e) { /* storage blocked: show it */ }
    var dc = (cfg.links && cfg.links.discord) || "";
    return '<div class="note" id="installBanner"><b>Playing Joint Operations for the first time?</b> Bronze 1 (Alpha) is currently being built, so there is nothing to install yet. ' +
      (dc ? 'You can see progress on the <a href="' + esc(dc) + '" target="_blank" rel="noopener noreferrer">Discord</a>. ' : "") +
      '<button class="btn small" id="installBannerHide" type="button">Hide</button></div>';
  }
  function drawSessions() {
    var all = serverList(), regions = {};
    all.forEach(function (s) { if (s.region) regions[s.region] = 1; });
    var list = all.filter(function (s) {
      var q = sessState.q.toLowerCase();
      if (q && (String(s.name) + " " + String(s.host) + " " + String(s.details)).toLowerCase().indexOf(q) < 0) return false;
      if (sessState.region !== "all" && s.region !== sessState.region) return false;
      if (sessState.hideFull && s.players >= (s.maxPlayers || 16)) return false;
      return true;
    }).sort(function (a, b) {
      var k = sessState.sort, x = a[k], y = b[k];
      if (typeof x === "string") return x.localeCompare(y) * sessState.dir;
      return ((x == null ? 1e9 : x) - (y == null ? 1e9 : y)) * sessState.dir;
    });
    var online = all.filter(function (s) { return /online|open|in progress/i.test(s.status || ""); }).length;
    var players = all.reduce(function (n, s) { return n + (+s.players || 0); }, 0);
    function th(k, t) { return '<th><button data-sort="' + k + '">' + t + (sessState.sort === k ? (sessState.dir > 0 ? " ▲" : " ▼") : "") + "</button></th>"; }
    function pingCls(p) { return p == null ? "" : p < 60 ? "ping-good" : p < 120 ? "ping-mid" : "ping-bad"; }
    var rows = list.map(function (s) {
      var full = s.players >= (s.maxPlayers || 16);
      return "<tr><td>" + esc(s.name) + "</td><td>" + esc(s.host || "—") + "</td><td>" + esc(s.details || "—") + '</td><td class="num">' + (+s.players || 0) + " / " + (s.maxPlayers || 16) +
        '</td><td><span class="pill ' + (full ? "bad" : "ok") + '">' + esc(full ? "Full" : (s.status || "Open")) + '</span></td><td class="num ' + pingCls(s.ping) + '">' + (s.ping != null ? s.ping + " ms" : "—") + "</td></tr>";
    }).join("");
    $("#vb").innerHTML = installBanner() + (all.length ? "" : milestone("sessions")) +
      '<div class="stats"><div class="stat"><b>' + all.length + '</b><span>Sessions</span></div><div class="stat"><b>' + online + '</b><span>Online</span></div><div class="stat"><b>' + players + '</b><span>Total players</span></div></div>' +
      '<div class="toolbar"><input class="field grow" id="sq" type="search" placeholder="Search sessions" value="' + esc(sessState.q) + '" aria-label="Search sessions">' +
      '<select class="field" id="sr" aria-label="Region"><option value="all">All regions</option>' + Object.keys(regions).sort().map(function (r) { return '<option' + (sessState.region === r ? " selected" : "") + ">" + esc(r) + "</option>"; }).join("") + "</select>" +
      '<button class="btn' + (sessState.hideFull ? " sel" : "") + '" id="sf" aria-pressed="' + sessState.hideFull + '">Hide full</button>' +
      '<button class="btn" id="srf">Refresh</button>' +
        '<span class="btn primary off" aria-disabled="true" title="Hosting arrives with the first playable Bronze build">Host a session</span></div>' +
      '<div class="tw"><table><tr>' + th("name", "Session") + th("host", "Host") + "<th>Details</th>" + th("players", "Players") + "<th>Status</th>" + th("ping", "Ping") + "</tr>" +
      rows + "</table></div>" +
      (rows ? "" : all.length ? '<div class="empty" id="noServers">No sessions match<small>Try other filters.</small></div>'
        : '<div class="nolink" id="noServers"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 20a23 23 0 0132 0M14 26a15 15 0 0120 0M20 32a7 7 0 018 0"/><circle cx="24" cy="38" r="2"/><path class="x" d="M9 9l30 30"/></svg>' +
            '<b>No sessions online</b><small>Live sessions appear here from the first playable Bronze build. Hosts list their game, you pick one and deploy.</small></div>') +
      '<p class="source">Source: data/servers.json' + (data.serversHooked ? " · live hook" : "") + "</p>";
    var ib = $("#installBannerHide");
    if (ib) ib.addEventListener("click", function () { try { localStorage.setItem("jo-install-banner", "hide"); } catch (e) { /* not kept */ } var b = $("#installBanner"); if (b) b.remove(); });
    $("#sq").addEventListener("input", function (e) { sessState.q = e.target.value; drawSessionsKeepFocus("#sq"); });
    $("#sr").addEventListener("change", function (e) { sessState.region = e.target.value; drawSessions(); });
    $("#sf").addEventListener("click", function () { sessState.hideFull = !sessState.hideFull; drawSessions(); });
    $("#srf").addEventListener("click", function () {
      data.servers = null; data.serversHooked = false; status("Refreshing sessions");
      loadLocal("servers").then(function () { if (currentView === "sessions") { drawSessions(); status(plural(serverList().length, "session") + " found"); } });
    });
    $$("th button[data-sort]").forEach(function (b) {
      b.addEventListener("click", function () { var k = b.dataset.sort; if (sessState.sort === k) sessState.dir *= -1; else { sessState.sort = k; sessState.dir = 1; } drawSessions(); });
    });
  }
  function drawSessionsKeepFocus(sel) {
    var el = $(sel), pos = el ? el.selectionStart : 0;
    drawSessions();
    var n = $(sel); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* not a text field */ } }
  }

  /* Contribute */
  var MODULES = { launcher: "Launcher / Injector", hooks: "Game Hooks", session: "Session / Host", net: "Networking", modapi: "Mod API", lobby: "Lobby App", web: "Web", docs: "Docs", testing: "Testing", legal: "Legal" };
  // Contractor ranks, Mother Base style, by completed contracts (docs/departments.md)
  // Contractor grades follow Mother Base staff grades (E to S++). As in MGSV, a contractor holds a grade in every field
  // (like a unit), earned from contract points in that field; the thresholds climb steeply. See docs/departments.md.
  var GRADES = [
    ["E", 1, "Contractor role on Discord, listed on the contributor wall"],
    ["D", 4, ""], ["C", 8, ""],
    ["B", 14, "Hold two contracts at once"],
    ["A", 22, "Review {{easy:Easy}} contracts in this field, as advice to Quality"],
    ["A+", 32, "Review {{medium:Medium}} contracts in this field"],
    ["A++", 50, "Mentor new contractors in this field"],
    ["S", 80, "Review {{hard:Hard}} contracts in this field"],
    ["S+", 125, "Can be invited into a department"],
    ["S++", 200, "Candidate for a lead position"]
  ];
  var CP = { easy: 2, medium: 5, hard: 10 }; // contract points per completed contract
  // Contract difficulty (docs/departments.md): information only, never a gate. Name, short label, and what makes it this hard
  var DIFF = {
    easy: ["Easy", "Good first contract", "Clear steps and a small scope. No game knowledge needed: docs, test runs, small tools."],
    medium: ["Medium", "Some experience", "Some research or design. Touches a few files or systems, or needs the game and a test rig."],
    hard: ["Hard", "Deep skills", "Unknown ground: reverse engineering, networking, core systems. Needs deep skills and careful testing."]
  };
  var DIFF_ORDER = ["easy", "medium", "hard"];
  // Board columns: field, description, modules, icon
  var FIELDS = [
    ["code", "Code", "Networking, session, launcher and the mod API", ["net", "session", "launcher", "modapi"], "devlog"],
    ["re", "Architecture Research", "How the game is built inside, and where we hook in", ["hooks"], "sessions"],
    ["qa", "Testing", "Test rigs, harnesses and bad-network profiles", ["testing"], "contribute"],
    ["design", "Design and web", "Screens, the lobby and the website", ["lobby", "web"], "mods"],
    ["docs", "Docs and legal", "Writing, research summaries and the legal position", ["docs", "legal"], "guides"]
  ];
  var CORE_NOTE = "Core: on the Bronze 1 critical path. Development Department only.";
  // {{easy:Text}} color-codes a word by difficulty; {{key:Text}} uses the amber accent
  function tint(s) { return esc(s).replace(/\{\{(easy|medium|hard|key):([^}]+)\}\}/g, function (_, k, w) { return '<b class="tint ' + k + '">' + w + "</b>"; }); }
  function diffPill(c) {
    var d = DIFF[c.difficulty];
    return (d ? '<span class="pill diff ' + esc(c.difficulty) + '" title="' + esc(d[0] + ": " + d[2]) + '">' + esc(d[0]) + "</span>" : "") +
      (c.core ? '<span class="pill diff core" title="' + esc(CORE_NOTE) + '">Core</span>' : "");
  }
  var conState = { module: "all", status: "all", diff: "all", q: "" };
  function contractList() {
    if (data.issues && data.issues.length) return data.issues;
    var p = data.contracts && data.contracts.contracts;
    return (p || []).map(function (c) { return Object.assign({ status: "planned", by: [], live: false }, c); });
  }
  function gradeFor(p) { var r = null; GRADES.forEach(function (x) { if (p >= x[1]) r = x; }); return r; }
  function gradeIdx(g) { return g ? GRADES.indexOf(g) : -1; }
  function fieldOf(module) { var f = FIELDS.filter(function (x) { return x[3].indexOf(module) > -1; })[0]; return f ? f[0] : "code"; }
  // items: [{ login, name, difficulty, module }] -> sorted [{ login, name, n, f: {field: points}, best: grade }]
  function tallyGrades(items) {
    var by = {};
    items.forEach(function (it) {
      var u = by[it.login] = by[it.login] || { login: it.login, name: it.name, n: 0, f: {} }, k = fieldOf(it.module);
      u.n++; if (it.name) u.name = it.name;
      u.f[k] = (u.f[k] || 0) + (CP[it.difficulty] || CP.easy);
    });
    return Object.keys(by).map(function (k) {
      var u = by[k], best = null;
      Object.keys(u.f).forEach(function (f) { var g = gradeFor(u.f[f]); if (gradeIdx(g) > gradeIdx(best)) best = g; });
      u.best = best; return u;
    }).sort(function (a, b) { return gradeIdx(b.best) - gradeIdx(a.best) || b.n - a.n || a.login.localeCompare(b.login); });
  }
  var conFresh = "";
  /* Every card lists its contributors: who completed it, who is working on it, and who claimed it on the website */
  function conPeople(c, done) {
    var rows = [], seen = {};
    function add(login, role, at) { var k = String(login).toLowerCase(); if (seen[k]) return; seen[k] = 1; rows.push({ login: login, role: role, at: at }); }
    (done ? (c.by || []) : []).forEach(function (u) { add(u, "Completed"); });
    (c.working || []).forEach(function (u) { add(u, "Working on it"); });
    if (!done && c.live) (c.by || []).forEach(function (u) { add(u, "Claimed"); });
    if (!rows.length) return "";
    var fresh = conFresh === c.id;
    return '<details class="kc-contrib ' + (done ? "done" : "wip") + '"' + (fresh ? " open" : "") + '><summary><span class="kp-l">' + (done ? "✓ " : '<i class="kp-dot"></i>') + "Contributors <em class=\"kp-n\">" + rows.length + '</em></span><span class="kp-faces">' +
      rows.slice(0, 5).map(function (r) { return '<img src="https://github.com/' + encodeURIComponent(r.login) + '.png?size=40" alt="" loading="lazy" referrerpolicy="no-referrer" data-err="hide">'; }).join("") + "</span></summary><ul>" +
      rows.map(function (r, k) {
        return '<li class="" style="--k:' + k + '"><a href="https://github.com/' + encodeURIComponent(r.login) + '" target="_blank" rel="noopener noreferrer"><img src="https://github.com/' + encodeURIComponent(r.login) + '.png?size=40" alt="" loading="lazy" referrerpolicy="no-referrer" data-err="hide">' + esc(r.login) + "</a><small>" + esc(r.role) + (r.at ? " · " + esc(fmtDate(new Date(r.at).toISOString().slice(0, 10))) : "") + "</small></li>";
      }).join("") + "</ul>" + (c.agents && c.agents.length ? '<p class="kp-agent">With ' + esc(c.agents.join(", ")) + " (credited as the contributors' tool)</p>" : "") + "</details>";
  }
  /* GitHub is the login (ADR 0021): a contract is claimed on its GitHub issue with /claim, which the claims workflow
     turns into an assignment. The button copies /claim and opens the issue; the board shows the claim on its next check. */
  function conClaimBtn(c) {
    if (!c.live) return '<span class="kc-soon">Claims open once it is published on GitHub</span>';
    return c.status === "done" ? "" : '<a class="btn small primary" data-gh-claim="' + esc(c.id) + '" href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">Claim on GitHub</a>';
  }
  function conClaimWire() {
    $$("[data-gh-claim]").forEach(function (a) {
      a.addEventListener("click", function () {
        var said = "Comment /claim on the issue to claim " + a.getAttribute("data-gh-claim") + "; /unclaim to leave it";
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText("/claim").then(function () { status("/claim copied. " + said); }, function () { status(said); });
        else status(said);
      });
    });
  }
  function viewContribute() {
    var v = $("#view");
    v.innerHTML = shell("Contract network", "Contribute", loading("Loading the contract board"));
    cardsAnim = true;
    Promise.all([loadContracts(), loadLocal("contracts")]).then(function () { if (currentView === "contribute") drawContribute(); refreshInfo(); });
  }
  /* Live board: while the board is open and visible, ask GitHub again every two minutes (the same rhythm as the cache,
     inside GitHub's limit of 60 requests an hour for visitors) and redraw only when a claim, review or completion changed */
  function conSig() { return JSON.stringify((data.issues || []).map(function (c) { return [c.num, c.status, (c.by || []).join(",")]; })); }
  setInterval(function () {
    if (currentView !== "contribute" || document.hidden || $("#hpModal")) return;
    var before = conSig(); data.issues = undefined;
    loadContracts().then(function () {
      if (currentView === "contribute" && conSig() !== before) { cardsAnim = false; drawContribute(); status("Contract board updated from GitHub"); }
    }, function () { /* offline: try again next time */ });
  }, 2 * 60 * 1000 + 5000);
  function drawContribute() {
    var list = contractList(), live = !!(data.issues && data.issues.length);
    var counts = { open: 0, planned: 0, claimed: 0, review: 0, done: 0 };
    list.forEach(function (c) { counts[c.status] = (counts[c.status] || 0) + 1; });
    var shown = list.filter(function (c) {
      if (conState.module !== "all" && c.module !== conState.module) return false;
      if (conState.status !== "all" && c.status !== conState.status) return false;
      if (conState.diff !== "all" && c.difficulty !== conState.diff) return false;
      if (conState.q && (c.id + " " + c.title + " " + (c.skills || "") + " " + (c.goal || "")).toLowerCase().indexOf(conState.q.toLowerCase()) < 0) return false;
      return true;
    });
    // Board: one column per field, cards sorted open first (easy to hard), finished work last
    var STATUS = { planned: ["○", "Planned"], open: ["●", "Open"], blocked: ["✕", "Blocked"], claimed: ["◐", "Claimed"], review: ["◑", "In review"], done: ["✓", "Done"] };
    var rank = { open: 0, planned: 1, claimed: 2, review: 3, blocked: 4, done: 5 };
    function card(c, n) {
      var st = c.blocked && c.status === "open" ? "blocked" : c.status;
      var S = STATUS[st] || ["", st];
      var action = "";
      if (c.live) action = (st !== "done" ? conClaimBtn(c) : "") +
        '<a class="btn small" href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">View on GitHub</a>';
      else action = conClaimBtn(c);
      var done = st === "done";
      return '<article class="kc st-' + esc(st) + " d-" + esc(c.difficulty || "none") + '" style="--i:' + n + '">' +
        '<div class="kc-top"><span class="kc-id">' + esc(c.id) + '</span><span class="kc-st">' + S[0] + " " + S[1] + (c.by && c.by.length > 1 && !done ? " · " + c.by.length : "") + "</span></div>" +
        "<h3>" + esc(c.title) + "</h3>" +
        conPeople(c, done) +
        '<div class="kc-tags">' + diffPill(c) + (c.module ? '<span class="pill mod">' + esc(MODULES[c.module] || c.module) + "</span>" : "") + "</div>" +
        (done
          ? '<div class="kc-stamp">Completed' + (c.completed ? " · " + esc(fmtDate(c.completed)) : "") + "</div>" + (c.live ? '<div class="actions">' + action + "</div>" : "")
          : (c.depends && c.depends.length ? '<div class="meta' + (c.blocked ? " blocked" : "") + '">' + (c.blocked ? "Waiting for " : "After ") + esc(c.depends.join(", ")) + "</div>" : "") +
            (c.goal ? '<p class="goal">' + esc(c.goal) + "</p>" : "") +
            ((c.acceptance && c.acceptance.length) || c.deliverable ? '<details class="spec"><summary><span>Done when</span><i aria-hidden="true">' + (c.acceptance ? c.acceptance.length : 0) + "</i></summary>" +
              (c.deliverable ? '<div class="meta">Deliverable: ' + esc(c.deliverable) + "</div>" : "") +
              (c.acceptance && c.acceptance.length ? "<ul>" + c.acceptance.map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("") + "</ul>" : "") + "</details>" : "") +
            (c.skills ? '<div class="meta">Skills: ' + esc(c.skills) + "</div>" : "") +
            '<div class="actions">' + action + "</div>") +
        "</article>";
    }
    var board = FIELDS.map(function (f) {
      var all = list.filter(function (c) { return f[3].indexOf(c.module) > -1; });
      var cs = shown.filter(function (c) { return f[3].indexOf(c.module) > -1; }).sort(function (a, b) {
        var sa = a.blocked && a.status === "open" ? "blocked" : a.status, sb = b.blocked && b.status === "open" ? "blocked" : b.status;
        return (rank[sa] - rank[sb]) || (DIFF_ORDER.indexOf(a.difficulty) - DIFF_ORDER.indexOf(b.difficulty));
      });
      if (!all.length) return "";
      var dn = all.filter(function (c) { return c.status === "done"; }).length;
      return '<section class="kcol f-' + f[0] + '"><header class="kcol-h"><div class="kcol-t">' + menuIcon(f[4]) + "<b>" + esc(f[1]) + "</b><i>" + cs.length + "</i></div>" +
        "<p>" + esc(f[2]) + '</p><div class="kcol-m"><span style="width:' + Math.round(dn / all.length * 100) + '%"></span></div><small>' + dn + " of " + all.length + " done</small></header>" +
        '<div class="kcol-b">' + (cs.length ? cs.map(card).join("") : '<div class="kcol-e">Nothing matches the filters</div>') + "</div></section>";
    }).join("");
    // Module progress
    var mods = Object.keys(MODULES).map(function (k) {
      var l = list.filter(function (c) { return c.module === k; }), d = l.filter(function (c) { return c.status === "done"; }).length;
      return { k: k, n: l.length, d: d };
    }).filter(function (m) { return m.n; });
    // Leaderboard from completed live contracts
    var items = [];
    list.forEach(function (c) { if (c.status === "done") (c.by || []).forEach(function (u) { items.push({ login: u, difficulty: c.difficulty, module: c.module }); }); });
    var ops = tallyGrades(items);
    var opt = function (val, cur, txt) { return '<option value="' + val + '"' + (cur === val ? " selected" : "") + ">" + txt + "</option>"; };
    $("#vb").innerHTML =
      '<div class="conbar"><div class="tabs" role="tablist">' + [["board", "Contract board"], ["ranks", "Contractor grades"]].map(function (t) {
        return '<button role="tab" data-tab="' + t[0] + '" aria-selected="' + (conTab === t[0]) + '">' + t[1] + "</button>";
      }).join("") + "</div>" +
      '<div class="howbox"><a class="btn howbtn" href="#/guides/hp-gde-019">How it works</a><small>The contribution guidelines, in the Handbook</small></div>' +
      '<div class="conupd">' + conUpdated(live) + "</div></div>" +
      '<div id="ctab"></div>';
    var tabHtml = {
      board:
        (live ? "" : '<p class="note">This is the plan. Bronze 1 (ALPHA) is being built by the project lead, and contracts open to the Contractor Department after the first playable Bronze build. Testers are welcome now: join the Discord. Not sure you can help? <a href="#/guides/hp-gde-017">Can I Contribute?</a></p>') +
        '<div class="crow-sep"><span>Overview</span></div>' +
        '<div class="stats">' + (live
          ? '<div class="stat"><b>' + counts.open + '</b><span>Open</span></div><div class="stat"><b>' + counts.claimed + '</b><span>Claimed</span></div><div class="stat"><b>' + counts.review + '</b><span>In review</span></div><div class="stat"><b>' + counts.done + "</b><span>Done</span></div>"
          : '<div class="stat"><b>' + counts.planned + '</b><span>Planned</span></div><div class="stat"><b>' + mods.length + '</b><span>Modules</span></div><div class="stat"><b>' + counts.done + '</b><span>Done</span></div>') + "</div>" +
        '<div class="crow-sep"><span>Difficulty</span></div>' +
        '<p class="diffhint">Select your difficulty to apply filters' + (conState.diff !== "all" ? ' · <button class="linkbtn" id="dclr">Show all difficulties</button>' : "") + "</p>" +
        '<div class="diffs' + (conState.diff !== "all" ? " picking" : "") + '">' + DIFF_ORDER.map(function (k) {
          var d = DIFF[k], n2 = list.filter(function (c) { return c.difficulty === k; }).length;
          return '<button class="diffcard ' + k + (conState.diff === k ? " sel" : "") + '" data-diff="' + k + '" aria-pressed="' + (conState.diff === k) + '"><span class="dc-on" aria-hidden="true">✓ Filter on</span><span class="dc-h"><b>' + d[0] + "</b><i>" + plural(n2, "contract") + "</i></span>" +
            '<span class="dc-who">' + d[1] + '</span><span class="dc-what">' + d[2] + "</span></button>";
        }).join("") + "</div>" +
        '<p class="sub diffnote">Difficulty tells you what to expect. It is not a gate: anyone can take any contract. <span class="pill diff core">Core</span> ' + esc(CORE_NOTE) + "</p>" +
        '<div class="crow-sep"><span>Contract board</span></div>' +
        '<div class="toolbar"><input class="field grow" id="cq" type="search" placeholder="Search contracts" value="' + esc(conState.q) + '" aria-label="Search contracts">' +
        '<select class="field" id="cm" aria-label="Module">' + opt("all", conState.module, "All modules") + Object.keys(MODULES).map(function (k) { return opt(k, conState.module, MODULES[k]); }).join("") + "</select>" +
        '<select class="field" id="cs" aria-label="Status">' + opt("all", conState.status, "All statuses") + (live ? opt("open", conState.status, "Open") + opt("claimed", conState.status, "Claimed") + opt("review", conState.status, "In review") + opt("done", conState.status, "Done") : opt("planned", conState.status, "Planned")) + "</select>" +
        '<select class="field" id="cz" aria-label="Difficulty">' + opt("all", conState.diff, "All difficulties") + DIFF_ORDER.map(function (k) { return opt(k, conState.diff, DIFF[k][0]); }).join("") + "</select></div>" +
        (shown.length ? '<div class="kanban' + (cardsAnim ? " anim" : "") + '">' + board + "</div>" : '<div class="empty">No contracts match<small>Change the filters.</small></div>') +
        (live ? '<p class="sub claimnote">To claim, comment <code>/claim</code> on the contract\'s GitHub issue. Several people can claim the same contract, and every claimant shows here with their token. <code>/unclaim</code> leaves it. The board refreshes every 2 minutes.</p>' : "") +
        '<p class="source">Source: ' + (live ? "GitHub issues labeled contract, live" : data.issues === null ? "data/contracts.json · GitHub could not be reached" : "data/contracts.json") + "</p>",
      ranks:
        '<p class="sub">Contractors are graded like Mother Base staff, from <b>E</b> to <b>S++</b>. As in the game, you hold a grade in <b>each field</b>, the way staff hold a grade in each unit. Every completed contract earns points in its field: <b class="tint easy">Easy</b> ' + CP.easy + ', <b class="tint medium">Medium</b> ' + CP.medium + ', <b class="tint hard">Hard</b> ' + CP.hard + '. Each grade needs more points than the last, so the top grades take real work. Your best grade is your rank on Discord.</p>' +
        '<div class="ranks">' + GRADES.map(function (r, k) { return '<div class="rank' + (r[2] ? "" : " quiet") + '" style="--i:' + k + '"><b class="r-grade">' + esc(r[0]) + '</b><span class="r-n">' + r[1] + " point" + (r[1] === 1 ? "" : "s") + '</span><span class="r-u">' + (r[2] ? tint(r[2]) : "Experience in the field") + "</span></div>"; }).join("") + "</div>" +
        '<ul class="notes"><li><b>Commendations</b> work like medals: Administration can award one for exceptional work. It adds ' + CP.medium + ' points to every field and is listed publicly with the reason.</li>' +
        '<li>Grades never go down. Leaving and coming back is normal.</li>' +
        '<li>Grades give no authority over other people. Reviews are advice: Quality and Development still decide. See <a href="#/team">the chain of command</a>.</li></ul>' +
        '<div class="label">Contract difficulty</div>' +
        '<div class="tw"><table><tr><th>Difficulty</th><th>What makes it this hard</th></tr>' + DIFF_ORDER.map(function (k) { return '<tr><td><span class="pill diff ' + k + '">' + DIFF[k][0] + "</span></td><td>" + DIFF[k][2] + "</td></tr>"; }).join("") +
        '<tr><td><span class="pill diff core">Core</span></td><td>On the Bronze 1 critical path, at any difficulty. Reserved for the Development Department until the first playable Bronze build.</td></tr></table></div>' +
        '<div class="label">Contractors</div>' +
        (ops.length ? '<div class="tw"><table><tr><th>Contractor</th><th>Contracts</th><th>Grade</th>' + FIELDS.map(function (f) { return "<th>" + esc(f[1]) + "</th>"; }).join("") + "</tr>" + ops.map(function (u) {
          return '<tr><td><a href="https://github.com/' + encodeURIComponent(u.login) + '" target="_blank" rel="noopener noreferrer">' + esc(u.login) + '</a></td><td class="num">' + u.n + "</td><td><b>" + esc(u.best ? u.best[0] : "–") + "</b></td>" +
            FIELDS.map(function (f) { var g = gradeFor(u.f[f[0]] || 0); return '<td class="num">' + (g ? esc(g[0]) : "–") + "</td>"; }).join("") + "</tr>";
        }).join("") + "</table></div>" : '<div class="empty">No completed contracts yet<small>Contractors appear here when contracts are closed on GitHub.</small></div>')
    };
    if (!tabHtml[conTab]) conTab = "board";
    $("#ctab").innerHTML = tabHtml[conTab];
    cardsAnim = false;
    $$('[data-tab]').forEach(function (b) { b.addEventListener("click", function () { conTab = b.dataset.tab; drawContribute(); }); });
    conClaimWire();
    if (conTab === "board") {
      $("#cq").addEventListener("input", function (e) { conState.q = e.target.value; var p = e.target.selectionStart; drawContribute(); var n = $("#cq"); n.focus(); try { n.setSelectionRange(p, p); } catch (x) { /* ignore */ } });
      $("#cm").addEventListener("change", function (e) { conState.module = e.target.value; drawContribute(); });
      $("#cs").addEventListener("change", function (e) { conState.status = e.target.value; drawContribute(); });
      $("#cz").addEventListener("change", function (e) { conState.diff = e.target.value; drawContribute(); });
      $$("[data-diff]").forEach(function (b) { b.addEventListener("click", function () { conState.diff = conState.diff === b.dataset.diff ? "all" : b.dataset.diff; cardsAnim = true; drawContribute(); status(conState.diff === "all" ? "Showing all difficulties" : DIFF[conState.diff][0] + " contracts only"); }); });
      if ($("#dclr")) $("#dclr").addEventListener("click", function () { conState.diff = "all"; cardsAnim = true; drawContribute(); });
    }
  }
  var conTab = "board", cardsAnim = true;
  function conUpdated(live) {
    var t = live ? data.issuesAt : (data.contracts && data.contracts.updated);
    if (!t) return "";
    var d = new Date(t), ago = live ? Math.max(0, Math.round((Date.now() - d) / 60000)) : -1;
    return '<span class="upd-k">Last update</span><b>' + (live ? (ago < 1 ? "just now" : ago + " min ago") : esc(fmtDate(t))) + "</b><small>" + (live ? "Live from GitHub, every 2 minutes" : "Planned contracts") + "</small>";
  }

  // Keep claims live while the Contribute page is open and visible
  setInterval(function () {
    if (currentView !== "contribute" || document.hidden || !data.issues || !data.issues.length) return;
    session.clear("jo-gh:/repos/" + cfg.repo + "/issues?labels=contract");
    data.issues = undefined;
    loadContracts().then(function () { if (currentView === "contribute" && conTab === "board") { cardsAnim = false; drawContribute(); } });
  }, 120000);

  /* Mods */
  var modState = { tab: "compatible", q: "" };
  function viewMods() {
    var v = $("#view");
    v.innerHTML = shell("Community", "Mods", loading("Loading mods"));
    loadLocal("mods").then(function () { if (currentView === "mods") drawMods(); refreshInfo(); });
  }
  function drawMods() {
    var md = data.mods || { compatible: [], issues: [] }, list = (md[modState.tab] || []).filter(function (m) {
      return !modState.q || (m.name + " " + m.author + " " + (m.notes || "")).toLowerCase().indexOf(modState.q.toLowerCase()) > -1;
    });
    $("#vb").innerHTML =
      '<div class="tabs" role="tablist"><button role="tab" data-mt="compatible" aria-selected="' + (modState.tab === "compatible") + '">Compatible<span class="count">' + (md.compatible || []).length + "</span></button>" +
      '<button role="tab" data-mt="issues" aria-selected="' + (modState.tab === "issues") + '">Known issues<span class="count">' + (md.issues || []).length + "</span></button></div>" +
      ((md.compatible || []).length + (md.issues || []).length ? "" : milestone("mods")) +
      '<p class="sub">' + (modState.tab === "compatible" ? "Re-engineered and tested to work with Joint Operations." : "These work, with known issues. Read the notes before you install.") + "</p>" +
      '<div class="toolbar"><input class="field grow" id="mq" type="search" placeholder="Search mods" value="' + esc(modState.q) + '" aria-label="Search mods">' +
      '<a class="btn primary" href="' + esc(repoUrl("/issues/new?template=mod-submission.md")) + '" target="_blank" rel="noopener noreferrer">Upload a mod</a></div>' +
      (list.length ? '<div class="modgrid">' + list.map(function (m, k) {
        return '<article class="modc ' + (modState.tab === "issues" ? "warn" : "ok") + '" style="--k:' + k + '"><header><h3>' + esc(m.name) + '</h3><span class="pill ' + (modState.tab === "issues" ? "warn" : "ok") + '">' + (modState.tab === "issues" ? "Known issues" : "Compatible") + "</span></header>" +
          '<dl><div><dt>Version</dt><dd>' + esc(m.version || "–") + '</dd></div><div><dt>Author</dt><dd>' + esc(m.author || "–") + '</dd></div><div><dt>Tested on</dt><dd>' + esc(m.tested || "–") + "</dd></div></dl>" +
          (m.notes ? "<p>" + esc(m.notes) + "</p>" : "") +
          (m.url && /^https?:/i.test(m.url) ? '<a class="btn small" href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer">Get the mod</a>' : "") + "</article>";
      }).join("") + "</div>"
        : '<div class="empty">' + (modState.q ? "No mods match<small>Try another search.</small>" : "No mods listed yet<small>Curated mods appear here after review. Upload yours to be the first.</small>") + "</div>") +
      '<div class="label">How a mod gets listed</div><ol class="modflow"><li><b>Upload</b><span>Open a mod submission on GitHub with a link, version and what it changes.</span></li><li><b>Quality review</b><span>Quality installs it with Joint Operations on Windows and Proton and notes any issues.</span></li><li><b>Listed</b><span>It appears here as Compatible or with Known issues, and is retested on new releases.</span></li></ol>' +
      '<p class="sub">Mods must not contain game files, code copied from other mods without permission, or generative AI art, music or voices (<a href="#/guides/hp-pol-002">AI Use Policy</a>).</p>' +
      '<p class="source">Source: data/mods.json</p>';
    $$("[data-mt]").forEach(function (b) { b.addEventListener("click", function () { modState.tab = b.dataset.mt; drawMods(); }); });
    $("#mq").addEventListener("input", function (e) { modState.q = e.target.value; var p = e.target.selectionStart; drawMods(); var n = $("#mq"); n.focus(); try { n.setSelectionRange(p, p); } catch (x) { /* ignore */ } });
  }

  /* ---------------- Documentation ----------------
     The Docs section is the dossier cabinet (17b-cabinet.js). loadDoc reads a document from the bundled copy,
     the deployed site or GitHub. */
  /* #/docs asks first: Library or Handbook. #/docs/library opens the Library on its Overview; #/docs/<id> opens a document. */
  function viewDocs(id) { if (!id) return viewDocPick(); return viewCabinet(id === "library" ? "" : id); }
  /* The two zones' own icons: a filing cabinet for the Library, a ring binder for the Handbook */
  var ZONE_ICO = {
    lib: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="9" y="4" width="30" height="40" rx="1.5"/><path d="M9 17.5h30M9 31h30"/><rect class="zi-f" x="19" y="8.5" width="10" height="4"/><rect class="zi-f" x="19" y="22" width="10" height="4"/><rect class="zi-f" x="19" y="35.5" width="10" height="4"/><path d="M12 47h4M32 47h4"/></svg>',
    hb: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M13 4h26v40H13z"/><path class="zi-f" d="M13 4h6v40h-6z"/><circle cx="16" cy="13" r="2.4"/><circle cx="16" cy="24" r="2.4"/><circle cx="16" cy="35" r="2.4"/><path d="M24 14h10M24 19h10M24 24h7"/><path class="zi-s" d="M25 34l9-6"/></svg>'
  };
  function docCounts() {
    var all = (data.docs && data.docs.docs) || [], hb = ((data.guides && data.guides.guides) || []).length || all.filter(function (d) { return d.group === "Handbook"; }).length;
    return { lib: all.filter(function (d) { return d.group !== "Handbook"; }).length, hb: hb };
  }
  /* The first step of Docs: two large doors, each with its texture, icon and a clear way in */
  function viewDocPick() {
    var v = $("#view");
    function door(id, href, name, kick, sub, go) {
      var n = docCounts()[id];
      return '<a class="door d-' + id + '" href="' + href + '"><span class="door-tex" aria-hidden="true"></span><span class="door-ico">' + ZONE_ICO[id] + '</span>' +
        '<span class="door-t"><small>' + kick + "</small><b>" + name + '</b><span class="door-n">' + (n ? n + " documents" : "&nbsp;") + "</span><span>" + sub + "</span></span>" +
        '<span class="door-go">' + go + '<i aria-hidden="true">→</i></span></a>';
    }
    v.innerHTML = shell("Documentation", "Choose a zone",
      '<p class="sub">Documentation has two zones. Pick one; you can switch at any time from the bar at the top.</p>' +
      '<div class="doors">' +
      door("lib", "#/docs/library", "Library", "Zone 1 · Reference", "Plans, decisions, research, the Dev Log, technical and legal. Start here to understand the project.", "Open the Library") +
      door("hb", "#/guides", "Handbook", "Zone 2 · How to", "Guides, policies and procedures: how to play, contribute, test and run Hound Protocol. Printable on A4.", "Open the Handbook") +
      "</div>");
    Promise.all([loadLocal("docs"), loadLocal("guides")]).then(function () {
      if (currentView !== "docs" || !$(".doors")) return;
      var c = docCounts(); $$(".door").forEach(function (a) { var n = c[a.classList.contains("d-lib") ? "lib" : "hb"]; $(".door-n", a).textContent = n ? n + " documents" : ""; });
    }, function () {});
  }
  /* Documentation has two zones: the Library (plans, decisions, research, the Dev Log…) and the Handbook (guides, policies, procedures) */
  function docZones(active) {
    var all = (data.docs && data.docs.docs) || [], hb = ((data.guides && data.guides.guides) || []).length || all.filter(function (d) { return d.group === "Handbook"; }).length;
    var lib = all.filter(function (d) { return d.group !== "Handbook"; }).length;
    function z(id, href, name, sub) {
      return '<a class="zone z-' + id + (active === id ? " on" : "") + '" href="' + href + '"' + (active === id ? ' aria-current="page"' : "") + '><span class="door-tex" aria-hidden="true"></span><span class="z-ico" aria-hidden="true">' + ZONE_ICO[id] + "</span><b>" + name + "</b><small>" + sub + '</small><i class="z-go" aria-hidden="true">' + (active === id ? "You are here" : "Switch →") + "</i></a>";
    }
    return '<nav class="zones" aria-label="Documentation zones">' +
      z("lib", "#/docs/library", "Library", (lib ? lib + " documents · " : "") + "plans, decisions, research, the dev log, technical and legal") +
      z("hb", "#/guides", "Handbook", (hb ? hb + " documents · " : "") + "guides, policies and procedures, printable on A4") + "</nav>";
  }
  function addZones(active) { var vh = $(".vh"); if (vh && !$(".zones")) vh.insertAdjacentHTML("afterend", docZones(active)); }
  function loadDoc(doc) {
    if (docCache[doc.path]) return Promise.resolve(docCache[doc.path]);
    if (EMBED && EMBED.content && EMBED.content[doc.path] != null) return Promise.resolve(docCache[doc.path] = EMBED.content[doc.path]);
    var raw = "https://raw.githubusercontent.com/" + cfg.repo + "/" + cfg.branch + "/" + doc.path;
    return fetchText("content/" + doc.path).catch(function () { return fetchText(raw); }).then(function (t) { docCache[doc.path] = t; return t; });
  }

  /* ---------------- Docs: dossier cabinet ----------------
     Every library group is a drawer of folders. Opening a folder lays the document on the desk beside the cabinet:
     a typed page clipped into a kraft folder, with paper and colour that show its class (policy, procedure, guide,
     decision record, research, technical, community, project, legal).
     Search (Ctrl+K or /) filters the folders themselves, Library only: every word must match the file number, the title
     or the text. Matching folders stay in their drawers, best first; arrow keys move between them, Enter opens one, and
     the opened page highlights and scrolls to the first match. */
  var CAB_GROUPS = {
    Handbook: ["HB", "#c9a24a", "#7d5f15"], Decisions: ["ADR", "#e0453f", "#a3352b"], Research: ["RES", "#5aa7d6", "#1d6a8a"],
    Technical: ["TEC", "#f28c28", "#a8560f"], Community: ["COM", "#7fbf8a", "#3b7446"], Project: ["PRJ", "#c9d0d2", "#4d5a60"], Legal: ["LEG", "#b07cd6", "#6e4a96"],
    Staff: ["LV3", "#7fbf8a", "#3b7446"], Leads: ["LV5", "#f28c28", "#a8560f"], Administration: ["LV6", "#a77de0", "#5e3d8f"]
  };
  var CAB_CLASS = { Decisions: ["decision", "Decision record"], Research: ["research", "Research"], Technical: ["technical", "Technical"],
    Community: ["community", "Community"], Project: ["project", "Project"], Legal: ["legal", "Legal"],
    Staff: ["restricted", "Restricted"], Leads: ["restricted", "Restricted"], Administration: ["restricted", "Restricted"] };
  var CAB_ORDER = ["Project", "Handbook", "Decisions", "Research", "Technical", "Community", "Legal", "Staff", "Leads", "Administration"];
  /* Clearance. Everything in the public repository is LV1: anyone can read it. Restricted documents live in private
     repositories, one per clearance (config.signin.areas); GitHub itself decides who can read them (ADR 0011, 0017).
     Each restricted area is a drawer: its files when your card and GitHub both allow it, otherwise one locked file. */
  var cabX = {}, cabDocs = [];
  /* Search by name or by content: a small switch under each search box (Library and Handbook) */
  function smSwitch(id, mode) {
    return '<div class="sm" role="group" aria-label="Search by" id="' + id + 'Sm"><span>Search by</span>' +
      [["name", "Name"], ["text", "Content"]].map(function (m) { return '<button type="button" data-sm="' + m[0] + '" aria-pressed="' + (mode === m[0]) + '">' + m[1] + "</button>"; }).join("") + "</div>";
  }
  function smWire(id, on) {
    $$("#" + id + "Sm [data-sm]").forEach(function (b) {
      b.addEventListener("click", function () { $$("#" + id + "Sm [data-sm]").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); }); blip(); on(b.getAttribute("data-sm")); });
    });
  }
  function cabSlug(p) { return p.replace(/\.md$/i, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase(); }
  /* Restricted areas (config.signin.areas): one drawer each, opened on GitHub, which lets in the right team (ADR 0021) */
  function cabXDocs() {
    var areas = (cfg.signin && cfg.signin.areas) || [];
    return areas.map(function (a, i) {
      return { id: "r" + i + "-restricted", title: a.title + " files", locked: "gh", group: a.title, restricted: { area: i, repo: a.repo, card: a.card, need: +String(a.card).slice(2) } };
    });
  }
  var cabMode = "name", cabOpen = {}, cabQ = "", cabJump = false, cabHL = null, cabHLDoc = null, cabHLWords = null, cabIdx = null, cabIdxP = null, cabSel = 0, cabRes = [];
  function cabGroup(g) { return CAB_GROUPS[g] || ["DOC", "#c9d0d2", "#4d5a60"]; }
  /* File number and plain title: HP-POL-009, ADR-0012, or the group prefix and position */
  function cabCode(d, docs) {
    var m = /^(HP-[A-Z]{3}-\d{3})\s+(.*)$/.exec(d.title);
    if (m) return [m[1], m[2]];
    m = /^(\d{4})\s+(.*)$/.exec(d.title);
    if (m) return ["ADR-" + m[1], m[2]];
    var same = docs.filter(function (x) { return x.group === d.group; }), n = same.indexOf(d) + 1;
    return [cabGroup(d.group)[0] + "-" + (n < 10 ? "0" : "") + n, d.title];
  }
  /* The document's class: the handbook type from its code, otherwise its library group */
  /* Classification stamp, in the middle of a Library document's header: public documents are not classified,
     LV3 to LV5 are low-clearance classified, LV6 and LV7 high-clearance classified */
  function cabStamp(x) {
    if (!x) return '<span class="ds-cls c-open"><b>Not classified</b><small>Public</small></span>';
    return '<span class="ds-cls ' + (x.need >= 6 ? 'c-high"><b>Classified</b><small>High clearance</small>' : 'c-low"><b>Classified</b><small>Low clearance</small>') + "</span>";
  }
  function cabWarn(x) {
    return x ? '<p class="ds-warn"><b>Classified LV' + esc(x.need) + ".</b> Do not share this document, or anything in it, with anyone below LV" + esc(x.need) + ".</p>" : "";
  }
  function cabClass(d, code) {
    if (/-POL-/.test(code)) return ["policy", "Policy"];
    if (/-SOP-/.test(code)) return ["procedure", "Procedure"];
    if (/-GDE-/.test(code)) return ["guide", "Guide"];
    return CAB_CLASS[d.group] || ["project", d.group];
  }

  function viewCabinet(id) {
    var v = $("#view");
    if (!$("#cab")) { v.innerHTML = shell("Documentation", "Library", loading("Opening the cabinet")); addZones("lib"); }
    Promise.all([loadLocal("docs"), loadLocal("guides")]).then(function (res) {
      if (currentView !== "docs") return;
      var man = res[0], all = (man && man.docs) || [];
      function xChanged() {
        if (currentView !== "docs" || !$("#cab")) return;
        cabDocs = all.concat(cabXDocs(xChanged)); drawDrawers(cabDocs);
        var want = (location.hash.split("/")[2] || ""), cur = $("#docBody").getAttribute("data-id");
        if (/^r\d+-/.test(want) && cur !== want) { var d2 = cabDocs.filter(function (d) { return d.id === want; })[0]; if (d2) openDossier(d2, cabDocs); else { var ph = cabDocs.filter(function (d) { return d.restricted && d.locked && want.indexOf("r" + d.restricted.area + "-") === 0; })[0]; if (ph) openDossier(ph, cabDocs); } }
      }
      var docs = cabDocs = all.concat(cabXDocs(xChanged));
      var zn = $(".zones"); if (zn) zn.outerHTML = docZones("lib");
      if (!docs.length) { $("#vb").innerHTML = '<div class="empty">No documents<small>data/docs.json could not be loaded.</small></div>'; return; }
      var doc = docs.filter(function (d) { return d.id === id; })[0];
      /* A restricted link before its drawer is read: show that drawer's placeholder until it is */
      if (!doc && /^r\d+-/.test(id || "")) doc = docs.filter(function (d) { return d.restricted && id.indexOf("r" + d.restricted.area + "-") === 0; })[0];
      /* Handbook documents live in the Handbook zone */
      if (doc && doc.group === "Handbook") { location.replace("#/guides/" + doc.id); return; }
      /* Docs always opens on the Overview, however you arrive */
      doc = doc || docs.filter(function (d) { return d.id === "overview"; })[0] || docs.filter(function (d) { return d.group !== "Handbook"; })[0];
      /* One drawer open at a time: the one holding the open document */
      cabOpen = {}; cabOpen[doc.group] = true;
      if (!$("#cab")) {
        $("#vb").innerHTML = '<div class="cab" id="cab"><div class="cab-side">' +
          '<label class="cab-q"><span aria-hidden="true">⌕</span><input id="cq" type="search" placeholder="' + (cabMode === "text" ? "Search inside the Library\'s documents" : "Search the Library: numbers and titles") + '" aria-label="Search the Library" aria-controls="cabDrawers" autocomplete="off" spellcheck="false"><kbd>Ctrl K</kbd><i class="cab-scan" aria-hidden="true"></i></label>' + smSwitch("cab", cabMode) +
          '<div class="cab-count" id="cabCount" aria-live="polite"></div><div class="cab-drawers" id="cabDrawers"></div></div>' +
          '<article class="dossier" id="docBody" tabindex="-1"></article></div>';
        var dw = $("#cabDrawers"); dw.classList.add("first"); setTimeout(function () { dw.classList.remove("first"); }, 1400);
        var q = $("#cq");
        q.value = cabQ;
        q.addEventListener("input", function () { cabQ = q.value; cabSel = 0; cabFind(docs); });
        smWire("cab", function (m) { cabMode = m; cabSel = 0; q.placeholder = m === "text" ? "Search inside the Library's documents" : "Search the Library: numbers and titles"; cabFind(cabDocs); q.focus(); });
        q.addEventListener("keydown", function (e) {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!cabRes.length) return; e.preventDefault(); cabSel = (cabSel + (e.key === "ArrowDown" ? 1 : -1) + cabRes.length) % cabRes.length; cabMark(true); }
          else if (e.key === "Enter") { var id = cabRes[cabSel]; if (id) { e.preventDefault(); cabGo(id); } }
          else if (e.key === "Escape" && q.value) { e.preventDefault(); e.stopPropagation(); q.value = ""; cabQ = ""; cabFind(docs); }
        });
      }
      drawDrawers(docs, doc.id, true);
      openDossier(doc, docs);
      if (cabQ.trim() && !cabIdx) cabFind(docs);
    });
  }
  /* Query words, lightly stemmed so "appeals" finds "appeal" and "signing" finds "sign" */
  function cabWords() { return cabQ.trim().toLowerCase().split(/\s+/).filter(Boolean).map(function (w) { var s = w.replace(/(ing|ed|es|s)$/, ""); return s.length >= 3 ? s : w; }); }
  function cabRe(words) { return new RegExp("(" + words.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")[a-z]*", "ig"); }
  /* A word matches a file number by prefix or by number: "pol 9" finds HP-POL-009, "12" finds ADR-0012 */
  function cabCodeHit(w, code) {
    return code.toLowerCase().split("-").some(function (s) { return s.indexOf(w) === 0 || (/^\d+$/.test(w) && /^\d+$/.test(s) && +s === +w); });
  }
  function cabTitleHit(words, d, code) {
    var t = (code[0] + " " + code[1] + " " + d.group).toLowerCase();
    return words.every(function (w) { return t.indexOf(w) > -1 || cabCodeHit(w, code[0]); });
  }
  /* Which Library folders match the search, with a score: file number and title count most, then headings, then the text.
     Before the text index is ready only numbers and titles are searched; the folders update when it is. */
  function cabMatch(docs) {
    var words = cabWords();
    if (!words.length || cabQ.trim().length < 2) return null;
    var by = {}, whole = cabQ.trim().toLowerCase();
    if (cabIdx && cabMode === "text") cabIdx.forEach(function (e) { by[e.d.id] = e; });
    var out = {};
    docs.forEach(function (d) {
      if (d.group === "Handbook") return;
      var c = cabCode(d, docs), title = (c[0] + " " + c[1] + " " + d.group).toLowerCase(), e = by[d.id], score = 0, inName = true;
      var ok = words.every(function (w) {
        var t = title.indexOf(w) > -1, k = cabCodeHit(w, c[0]), at = e ? e.low.indexOf(w) : -1, n = 0, j = at;
        if (!t && !k) inName = false;
        if (!t && !k && at < 0) return false;
        while (j > -1 && n < 10) { n++; j = e.low.indexOf(w, j + w.length); }
        score += (k ? 30 : 0) + (t ? 20 : 0) + (e && e.hlow.indexOf(w) > -1 ? 6 : 0) + n;
        return true;
      });
      if (!ok) return;
      if (title.indexOf(whole) > -1) score += 25;
      out[d.id] = { score: score, text: !inName };
    });
    return out;
  }
  /* Runs the search: numbers and titles at once, the text as soon as the index is read */
  function cabFind(docs) {
    var cab = $("#cab"), live = !!(cabQ.trim().length >= 2);
    if (!cab) return;
    cab.classList.toggle("searching", live);
    drawDrawers(docs);
    if (live && !cabIdx && cabMode === "text") {
      cab.classList.add("indexing");
      var q = cabQ;
      cabIndex(docs).then(function () { if (currentView !== "docs" || !$("#cab")) return; $("#cab").classList.remove("indexing"); if (cabQ === q) drawDrawers(docs); });
    }
  }
  function drawDrawers(docs, active, follow) {
    var on = $(".fold.on");
    active = active || (on ? on.getAttribute("data-id") : "");
    var words = cabWords(), hits = cabMatch(docs), by = {}, total = 0;
    docs.forEach(function (d) { (by[d.group] = by[d.group] || []).push(d); });
    delete by.Handbook;
    var re = hits ? cabRe(words) : null;
    function hl(t) { return re ? esc(t).replace(re, function (m) { return "<mark>" + m + "</mark>"; }) : esc(t); }
    var groups = CAB_ORDER.filter(function (g) { return by[g]; }).concat(Object.keys(by).filter(function (g) { return CAB_ORDER.indexOf(g) < 0; }));
    /* While searching, the drawer with the best match comes first */
    if (hits) {
      var best = {};
      groups.forEach(function (g) { best[g] = Math.max.apply(null, [0].concat(by[g].map(function (d) { return hits[d.id] ? hits[d.id].score : 0; }))); });
      groups = groups.slice().sort(function (a, b) { return best[b] - best[a]; });
    }
    $("#cabDrawers").innerHTML = groups.map(function (g, gi) {
      var gc = cabGroup(g), list = by[g];
      if (hits) list = list.filter(function (d) { return hits[d.id]; }).sort(function (a, b) { return hits[b.id].score - hits[a.id].score; });
      if (hits && !list.length) return "";
      total += list.length;
      var open = hits ? true : !!cabOpen[g];
      var rx = list[0] && list[0].restricted, rlock = rx && list[0].locked && list[0].locked !== "loading";
      return '<section class="drawer' + (open ? " open" : "") + (rx ? " rx" : "") + (rlock ? " rlock" : "") + '" style="--g:' + gc[1] + "; --d:" + gi + '">' +
        '<button class="dr-head" data-g="' + esc(g) + '" aria-expanded="' + open + '"><span class="dr-handle" aria-hidden="true"></span><b>' + esc(g) + "</b>" + (rx ? '<em class="dr-lv">' + esc(rx.card) + (rlock ? " · locked" : "") + "</em>" : "<small>" + plural(list.length, "file") + "</small>") + '<i aria-hidden="true"></i></button>' +
        '<div class="dr-body"><div class="dr-files">' + list.map(function (d, n) {
          var c = cabCode(d, docs), h = hits && hits[d.id];
          return '<a class="fold' + (d.id === active ? " on" : "") + (h ? " hit" : "") + (d.locked ? " locked" : "") + '" data-id="' + esc(d.id) + '" href="#/docs/' + esc(d.id) + '" style="--k:' + n + "; --tx:" + ((n % 3) * 30) + 'px"><span class="f-tab">' + hl(c[0]) + '</span><span class="f-t">' + hl(c[1]) + "</span>" +
            (h && h.text ? '<span class="f-in">In text</span>' : "") + "</a>";
        }).join("") + "</div></div></section>";
    }).join("") || (hits ? '<div class="cab-none"><b>No match</b>No file in the Library matches every word of “' + esc(cabQ.trim()) + '”.<small>Guides, policies and procedures are searched in the Handbook.</small></div>' : "");
    cabRes = hits ? $$("#cabDrawers .fold").map(function (f) { return f.getAttribute("data-id"); }) : [];
    if (follow && hits && cabRes.indexOf(active) > -1) cabSel = cabRes.indexOf(active);
    if (cabSel >= cabRes.length) cabSel = 0;
    var cnt = $("#cabCount");
    if (cnt) cnt.innerHTML = hits ? '<span class="n">' + plural(total, "file") + '</span> match' + (cabIdx || cabMode !== "text" ? "" : '<span class="cab-wait"> · reading the text…</span>') + '<span class="cab-keys">↑↓ select · ↵ open · Esc clear</span>' : "";
    cabMark(false);
    $$(".fold").forEach(function (f) { f.addEventListener("click", function () { cabJump = true; cabHLDoc = null; cabHL = cabWords().length ? cabWords() : null; }); });
    /* Open and close in place, so only that drawer slides */
    $$(".dr-head").forEach(function (b) {
      b.addEventListener("click", function () {
        if (cabRes.length || cabWords().length) return;
        var s = b.parentNode, open = !s.classList.contains("open");
        /* Opening a drawer closes the others */
        if (open) $$("#cabDrawers .drawer.open").forEach(function (o) { o.classList.remove("open"); $(".dr-head", o).setAttribute("aria-expanded", "false"); });
        cabOpen = {}; if (open) cabOpen[b.getAttribute("data-g")] = true;
        s.classList.toggle("open", open); b.setAttribute("aria-expanded", String(open)); blip();
        if (open) { s.classList.add("opening"); setTimeout(function () { s.classList.remove("opening"); }, 1200); }
      });
    });
  }
  /* The clearance line above every document */
  function cabClr(ok, x, need) {
    var card = x ? x.card : "LV1", lv = (typeof KC_LV !== "undefined" && KC_LV[card]) || ["Public", "#8b9599"];
    return '<div class="clr ' + (ok ? "ok" : "no") + '" style="--hk:' + lv[1] + '"><i aria-hidden="true"></i><b>Access ' + (ok ? "granted" : "denied") + "</b><span>" +
      (ok ? esc(card) + " · " + (x ? esc(lv[0]) + " clearance" : "Public") : esc(need || card) + " required") + "</span></div>";
  }
  /* A document you may not open: a greyed-out draft behind an access-denied screen */
  function cabDenied(body, doc, c) {
    var x = doc.restricted, why = doc.locked;
    if (why === "loading") { body.innerHTML = cabClr(true, x).replace("Access granted", "Checking clearance") + loading("Checking your clearance with GitHub"); return; }
    if (why === "empty") { body.innerHTML = cabClr(true, x) + '<div class="empty">No documents here yet<small>' + esc(x.repo) + " is empty.</small></div>"; return; }
    /* GitHub is the login (ADR 0021): restricted documents are read on GitHub, which lets in the accounts of the right team */
    if (why === "gh") {
      body.innerHTML = cabClr(false, x, x.card).replace("Access denied", "Opens on GitHub") +
        '<div class="ds-tab"><b>' + esc(c[0]) + "</b>" + esc(doc.group) + '</div><div class="ds-folder"><div class="ds-page">' +
        '<header class="ds-head"><span><img src="assets/brand/hound-protocol-mark-light.svg" alt="" width="20" height="20">Hound Protocol</span>' + cabStamp(x) + '<span class="ds-class">Restricted · ' + esc(x.card) + "</span></header>" +
        '<h1 class="ds-title">' + esc(doc.group) + ' documents</h1><div class="sh-body ds-body"><p>These documents are for <b>' + esc(x.card) + "</b> and up. They live in a private GitHub repository, and GitHub opens it for the accounts in the matching Hound-Protocol team.</p>" +
        '<div class="toolbar"><a class="btn primary" href="https://github.com/' + esc(x.repo) + '" target="_blank" rel="noopener noreferrer">Open on GitHub</a><a class="btn" href="#/guides/hp-gde-009">How clearance works</a></div>' +
        '<p class="sub">GitHub shows <i>404</i> when your account is not in the team yet. Ask Administration.</p></div></div></div>';
      body.classList.remove("is-denied"); body.classList.remove("in"); void body.offsetWidth; body.classList.add("in");
      return;
    }
    var lines = ""; for (var n = 0; n < 14; n++) lines += '<span style="width:' + (55 + (n * 37) % 40) + '%"></span>';
    var msg = why === "level" ? "LV" + x.need + " clearance required." : why === "github" ? "Your card allows it, but GitHub has not given your account access yet." : "Could not reach GitHub to check your clearance.";
    body.innerHTML = cabClr(false, x, x.card) +
      '<div class="ds-tab"><b>' + esc(c[0]) + "</b>" + esc(doc.group) + '</div><div class="ds-folder denied"><div class="ds-page">' +
      '<header class="ds-head"><span><img src="assets/brand/hound-protocol-mark-light.svg" alt="" width="20" height="20">Hound Protocol</span>' + cabStamp(x) + '<span class="ds-class">Restricted · ' + esc(x.card) + "</span></header>" +
      '<div class="ad-draft" aria-hidden="true"><b></b>' + lines + "</div>" +
      '<div class="ad" role="alert"><div class="ad-box"><small>Security</small><strong>Access denied</strong><em>' + esc(msg) + "</em>" +
        "<p>Please contact Administration.</p>" +
        '<div class="ad-act">' +
        '<a class="btn small" href="#/guides/hp-gde-009">How clearance works</a><a class="btn small" href="#/team">Contact Administration</a></div></div></div>' +
      "</div></div>";
    body.classList.add("is-denied"); body.classList.remove("in"); void body.offsetWidth; body.classList.add("in");
    blip();
  }
  function openDossier(doc, docs) {
    /* A page that is drawn again (the sign-in proof settling, a second route) keeps its highlight: the words stay with their document until another one opens */
    if (cabHLDoc !== doc.id) { cabHLDoc = null; cabHLWords = null; }
    var body = $("#docBody"), gc = cabGroup(doc.group), c = cabCode(doc, docs), k = cabClass(doc, c[0]);
    $$(".fold").forEach(function (f) { f.classList.toggle("on", f.getAttribute("data-id") === doc.id); });
    body.style.setProperty("--g", gc[1]); body.style.setProperty("--gd", gc[2]);
    body.className = "dossier k-" + k[0];
    body.setAttribute("data-id", doc.id);
    var x = doc.restricted;
    if (x && doc.locked) return cabDenied(body, doc, c);
    body.innerHTML = loading("Opening " + c[0]);
    var src = loadDoc(doc);
    src.then(function (md) {
      if (currentView !== "docs") return;
      var html = markdown(md.replace(/^# .*\n/, "").replace(/^Code: .*\n/, ""), doc.path);
      var url = shareAbsoluteUrl("docs/" + encodeURIComponent(doc.id) + ".html");
      /* Keep the SPA document viewer, but give this document a crawlable path URL. The fragment remains for in-app routing; social crawlers ignore it and read the static page metadata. */
      if (history && history.replaceState) history.replaceState(null, "", url + location.hash);
      var gh = x ? "https://github.com/" + x.repo + "/blob/HEAD/" + doc.path : repoUrl("/blob/" + cfg.branch + "/" + doc.path);
      var ed = x ? "https://github.com/" + x.repo + "/edit/HEAD/" + doc.path : repoUrl("/edit/" + cfg.branch + "/" + doc.path);
      body.innerHTML = cabClr(true, x) +
        '<div class="ds-tab"><b>' + esc(c[0]) + "</b>" + esc(doc.group) + "</div>" +
        '<div class="ds-folder"><div class="ds-page">' +
          '<span class="ds-clip" aria-hidden="true"></span><span class="ds-holes" aria-hidden="true"></span>' +
          '<header class="ds-head"><span><img src="assets/brand/hound-protocol-mark-light.svg" alt="" width="20" height="20">Hound Protocol</span>' + cabStamp(x) + '<span class="ds-class">Class: ' + esc(k[1]) + "</span></header>" + cabWarn(x) +
          '<h1 class="ds-title">' + esc(c[1]) + "</h1>" +
          '<div class="ds-meta"><span>' + esc(c[0]) + " · " + esc(doc.path) + "</span>" +
            '<a href="' + esc(gh) + '" target="_blank" rel="noopener noreferrer">GitHub</a>' +
            '<a href="' + esc(ed) + '" target="_blank" rel="noopener noreferrer">Suggest an edit</a>' +
            (/^HP-/.test(c[0]) ? '<a href="#/guides/' + esc(doc.id) + '">Printable sheet</a>' : "") +
            '<button type="button" class="ds-link" data-url="' + esc(url) + '" aria-label="Copy shareable document link with its own preview">Copy preview link</button></div>' +
          '<div class="sh-body ds-body">' + html + "</div>" +
          '<footer class="ds-foot"><span>' + esc(c[0]) + " · " + esc(k[1]) + " · " + esc(doc.path) + "</span><span>" + (x ? "Restricted to " + esc(x.card) + " and up. Do not copy it to public places." : "Read live from the repository") + "</span></footer>" +
        "</div></div>";
      body.classList.remove("in"); void body.offsetWidth; body.classList.add("in");
      var cl = $(".ds-link", body);
      cl.addEventListener("click", function () {
        var u = cl.getAttribute("data-url");
        (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { cl.textContent = "Copied"; status("Preview link copied"); }, function () { cl.textContent = u; });
      });
      led($("#ledInfo"), doc.title);
      if (cabHL) { cabHLDoc = doc.id; cabHLWords = cabHL; }
      cabHL = null;
      var first = cabHLWords && cabHLDoc === doc.id ? cabHighlight($(".ds-body", body), cabHLWords) : null;
      if (first && first.scrollIntoView) setTimeout(function () { first.scrollIntoView({ behavior: opts.motion ? "smooth" : "auto", block: "center" }); }, opts.motion ? 260 : 0);
      else if (cabJump && window.innerWidth <= 900 && body.scrollIntoView) body.scrollIntoView({ behavior: opts.motion ? "smooth" : "auto", block: "start" });
      cabJump = false;
    }, function (e) {
      if (currentView !== "docs") return;
      if (x) return cabDenied(body, Object.assign({}, doc, { locked: e && (e.status === 404 || e.status === 403) ? "github" : "offline" }), c);
      body.innerHTML = '<div class="empty">Could not open this document<small><a href="' + repoUrl("/blob/" + cfg.branch + "/" + doc.path) + '" target="_blank" rel="noopener noreferrer">Open it on GitHub</a></small></div>';
    });
  }
  /* Marks every search word in the opened page and returns the first mark */
  function cabHighlight(root, words) {
    /* Only real words: a one- or two-letter word would light up half the page */
    words = (words || []).filter(function (w) { return w.length >= 3; });
    if (!root || !words.length) return null;
    var re = new RegExp("(" + words.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + "[a-z]*)", "ig"), first = null, nodes = [];
    var walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false), n;
    while ((n = walk.nextNode())) if (n.nodeValue.trim() && !/^(SCRIPT|STYLE|MARK)$/.test(n.parentNode.nodeName)) nodes.push(n);
    nodes.forEach(function (t) {
      re.lastIndex = 0;
      if (!re.test(t.nodeValue)) return;
      var frag = document.createDocumentFragment(), parts = t.nodeValue.split(re);
      parts.forEach(function (p, i) {
        if (!p) return;
        if (i % 2) { var m = document.createElement("mark"); m.className = "hl"; m.textContent = p; frag.appendChild(m); if (!first) first = m; }
        else frag.appendChild(document.createTextNode(p));
      });
      t.parentNode.replaceChild(frag, t);
    });
    return first;
  }
  /* The search index: plain text, headings and their positions, built once on the first search */
  function cabIndex(docs) {
    if (cabIdx) return Promise.resolve(cabIdx);
    if (cabIdxP) return cabIdxP;
    return (cabIdxP = Promise.all(docs.filter(function (d) { return d.group !== "Handbook" && !d.restricted; }).map(function (d) { return loadDoc(d).then(function (t) { return [d, t]; }, function () { return [d, ""]; }); })).then(function (all) {
      cabIdx = all.map(function (p) {
        var lines = p[1].split("\n"), heads = [], text = "", pos = [];
        lines.forEach(function (l) {
          var h = /^#{2,4}\s+(.*)$/.exec(l);
          var clean = l.replace(/^#+\s+/, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*`|>_]+/g, " ").replace(/\s+/g, " ").trim();
          if (h) heads.push({ at: text.length, t: clean });
          if (clean) { pos.push(text.length); text += clean + " "; }
        });
        return { d: p[0], text: text, low: text.toLowerCase(), heads: heads, hlow: heads.map(function (h) { return h.t.toLowerCase(); }).join(" ") };
      });
      return cabIdx;
    }));
  }
  /* The selected result: a ring around that folder */
  function cabMark(scroll) {
    $$("#cabDrawers .fold").forEach(function (f) {
      var on = cabRes.length && f.getAttribute("data-id") === cabRes[cabSel];
      f.classList.toggle("sel", !!on);
      if (on && scroll && f.scrollIntoView) f.scrollIntoView({ block: "nearest", behavior: opts.motion ? "smooth" : "auto" });
    });
  }
  function cabGo(id) {
    if (!id) return;
    cabHLDoc = null; cabHL = cabWords(); cabJump = true;
    var to = "#/docs/" + id;
    if (location.hash === to) { route(); return; }
    location.hash = to;
  }
  /* Ctrl+K or / jumps to the search on the Docs page */
  document.addEventListener("keydown", function (e) {
    if (currentView !== "docs") return;
    var tag = (e.target && e.target.tagName) || "", q = $("#cq");
    if (!q) return;
    if (((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) || (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(tag))) { e.preventDefault(); q.focus(); q.select(); }
  });

  /* Options */
  var OPT_PRESETS = {
    full: ["Full effects", "Everything on, as designed", { glitch: true, grid: true, motion: true, ledFx: true, emblem: true }],
    calm: ["Calm", "No glitch or flicker, gentle motion", { glitch: false, grid: true, motion: true, ledFx: false, emblem: true }],
    light: ["Performance", "Static and light, for older or slower computers", { glitch: false, grid: false, motion: false, ledFx: false, emblem: false }]
  };
  function presetNow() {
    var hit = "";
    Object.keys(OPT_PRESETS).forEach(function (k) {
      var p = OPT_PRESETS[k][2], same = Object.keys(p).every(function (o) { return !!opts[o] === p[o]; });
      if (same && !hit) hit = k;
    });
    return hit;
  }
  function viewOptions() {
    var v = $("#view");
    function sw(k, label, sub) {
      return '<div class="orow"><span>' + label + "<small>" + sub + '</small></span><button class="sw" role="switch" data-opt="' + k + '" aria-checked="' + !!opts[k] + '" aria-label="' + label + '"></button></div>';
    }
    function seg(id, cur, list, label) {
      return '<div class="seg" role="radiogroup" aria-label="' + label + '" id="' + id + '">' + list.map(function (s) {
        return '<button role="radio" data-v="' + s[0] + '" aria-checked="' + (cur === s[0]) + '">' + s[1] + "</button>";
      }).join("") + "</div>";
    }
    var pre = presetNow();
    v.innerHTML = shell("Settings", "Options",
      '<div class="presets">' + Object.keys(OPT_PRESETS).map(function (k) {
        var p = OPT_PRESETS[k];
        return '<button class="preset' + (pre === k ? " on" : "") + '" data-preset="' + k + '"><b>' + p[0] + "</b><small>" + p[1] + "</small></button>";
      }).join("") + "</div>" +
      '<div class="opt">' +
        '<section class="ogroup"><div class="label">Look</div>' +
          sw("glitch", "Glitch effect", "A light distortion every 5 to 20 seconds") +
          sw("grid", "Background grid", "The tactical grid behind every page") +
          sw("emblem", "Background logo", "The faint Joint Operations badge behind the menu") +
          sw("ledFx", "LED glow", "Glowing, letter-by-letter status lines") +
          sw("contrast", "High contrast", "Brighter secondary text and lines") +
        "</section>" +
        '<section class="ogroup"><div class="label">Motion and sound</div>' +
          sw("motion", "Animations", "Turn off for a static interface. Off by default if your system asks for reduced motion") +
          sw("sound", "Interface sounds", "Short, quiet tones when selecting and opening sections") +
          '<div class="label">Reading</div>' +
          '<div class="orow"><span>Text size<small>Applies to the whole site</small></span>' + seg("osz", opts.size, [["1", "Normal"], ["1.1", "Large"], ["1.2", "Larger"]], "Text size") + "</div>" +
        "</section>" +
        '<section class="ogroup"><div class="label">Data</div>' +
          '<div class="orow"><span>GitHub data<small>Releases and contracts are cached for ' + (cfg.cacheMinutes || 10) + ' minutes</small></span><button class="btn small" id="oclr">Refresh now</button></div>' +
          '<div class="orow"><span>Site build<small>' + esc(buildLabel()) + " · " + esc(cfg.stage) + (data.build && data.build.date ? " · " + esc(fmtDate(data.build.date)) : "") + "</small></span><a class=\"btn small\" href=\"#/docs/devlog\">Dev log</a></div>" +
          '<div class="orow"><span>Privacy<small>No cookies, analytics or trackers. Settings stay in this browser</small></span><a class="btn small" href="#/docs/privacy">Read</a></div>' +
          '<div class="orow"><span>Restore defaults<small>Resets every setting on this page</small></span><button class="btn small" id="orst">Reset</button></div>' +
        "</section>" +
      "</div>");
    function changed(msg) { store.set(OPT_KEY, opts); applyOpts(); status(msg); var p = presetNow(); $$("[data-preset]").forEach(function (b) { b.classList.toggle("on", b.dataset.preset === p); }); }
    $$("[data-opt]").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.dataset.opt; opts[k] = !opts[k];
        b.setAttribute("aria-checked", String(!!opts[k])); changed(b.getAttribute("aria-label") + (opts[k] ? " on" : " off"));
      });
    });
    $$("[data-preset]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = OPT_PRESETS[b.dataset.preset];
        Object.keys(p[2]).forEach(function (k) { opts[k] = p[2][k]; });
        $$("[data-opt]").forEach(function (s) { s.setAttribute("aria-checked", String(!!opts[s.dataset.opt])); });
        changed(p[0] + " preset applied");
      });
    });
    function segBind(id, fn) {
      $$("#" + id + " button").forEach(function (b) {
        b.addEventListener("click", function () { $$("#" + id + " button").forEach(function (x) { x.setAttribute("aria-checked", String(x === b)); }); fn(b.dataset.v); });
      });
    }
    segBind("osz", function (val) { opts.size = val; changed("Text size changed"); });
    $("#oclr").addEventListener("click", function () { JO.refresh(); status("GitHub data cleared · reloading"); });
    $("#orst").addEventListener("click", function () { opts = Object.assign({}, DEFAULT_OPTS); store.set(OPT_KEY, opts); applyOpts(); viewOptions(); status("Settings reset"); });
  }

  /* Team */
  function viewTeam() {
    var v = $("#view");
    v.innerHTML = shell("Hound Protocol", "Team", loading("Loading team"));
    Promise.all([loadLocal("team"), loadLocal("records")]).then(function (res) {
      var t = res[0];
      if (currentView !== "team") return;
      t = t || { members: [], seats: [], roles: [], departments: [] };
      var still = !opts.motion;
      $("#vb").innerHTML = '<div class="bf">' +
        '<section class="bf-sec team-brand"><div class="tb-mark">' + BRAND.hpColor + '</div><div><div class="tb-name">Hound Protocol</div><p>An open-source, non-commercial community. We make <b>Joint Operations</b>, a multiplayer mod for Metal Gear Solid V: The Phantom Pain.</p></div><div class="tb-mark jo"><img src="assets/brand/joint-operations-mark.svg" alt="Joint Operations"></div></section>' +
        '<section class="bf-sec team-members">' + t.members.map(function (m) {
          return '<article class="member"><div class="portrait"><picture>' +
            (m.still ? '<source srcset="' + esc(m.still) + '" media="(prefers-reduced-motion: reduce)">' : "") +
            '<img src="' + esc(still && m.still ? m.still : m.image) + '" alt="' + esc(m.name) + '" width="168" height="168" loading="lazy"></picture><i class="pc tl"></i><i class="pc br"></i></div>' +
            '<div><div class="m-role">' + esc(m.role) + '</div><h3 class="m-name">' + esc(m.name) + '</h3><p>' + esc(m.bio) + "</p></div></article>";
        }).join("") + "</section>" +
        '<section class="bf-sec team-testers"><div class="label">Tester credits</div><p class="sub">Portraits and credits for the people testing Joint Operations will appear here.</p></section>' +
        "</div>";
      revealSections();
    });
  }

  // Chain of command (HP-POL-007): one tier per keycard level, authority badges per role

  // The hierarchy and department cards already show authority, departments, units and testing roles.
  // Keep only the contribution-grade scale here to avoid repeating the same role catalogue twice.
  function teamRoleGroups(groups) {
    var grades = (groups || []).filter(function (g) { return g.name === "Contribution Grades"; })[0];
    if (!grades) return "";
    return '<section class="bf-sec"><div class="label">Contribution grades</div>' +
      '<div class="posgrid"><section class="posdept"><header><h3>Contractor contribution scale</h3></header>' +
      '<ul class="chips small">' + grades.roles.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' +
      (grades.note ? '<p class="sub">' + esc(grades.note) + '</p>' : '') +
      '</section></div></section>';
  }

  // Open positions, grouped by department: seats show filled slots; open roles take anyone
  function teamPositions(list) {
    var depts = [];
    list.forEach(function (p) { if (depts.indexOf(p.dept) < 0) depts.push(p.dept); });
    var open = list.reduce(function (n, p) { return n + (p.kind === "seat" && !p.after ? Math.max(0, p.need - p.holders.length) : p.kind === "open" ? 1 : 0); }, 0);
    return '<section class="bf-sec"><div class="label">Positions</div>' +
      '<p class="sub">' + plural(open, "position") + " open now. Seats have a set number of holders; critical seats are filled once there is a playable prototype. Open roles take anyone who wants to help. Ask on Discord or see <a href=\"#/guides/hp-gde-008\">how roles are given</a>.</p>" +
      '<div class="posgrid">' + depts.map(function (d) {
        var rows = list.filter(function (p) { return p.dept === d; });
        return '<section class="posdept"><header><h3>' + esc(d) + "</h3><small>" + plural(rows.length, "position") + "</small></header>" + rows.map(function (p) {
          var state, pips = "";
          if (p.kind === "seat") {
            var free = Math.max(0, p.need - p.holders.length);
            for (var i = 0; i < p.need; i++) pips += '<i class="' + (i < p.holders.length ? "on" : "") + '"></i>';
            state = !free ? '<span class="pill ok">Filled</span>' : p.after === "prototype" ? '<span class="pill" title="Critical seats are filled once there is a playable prototype">After prototype</span>' : '<span class="pill warn">' + free + " open</span>";
          } else state = p.kind === "open" ? '<span class="pill warn">Open</span>' : '<span class="pill">After Bronze 1</span>';
          return '<div class="pos k-' + esc(p.kind) + '"><div class="pos-main"><b>' + esc(p.title) + "</b><span>" + esc(p.about) + "</span></div>" +
            '<div class="pos-who">' + (p.holders.length ? esc(p.holders.join(", ")) : p.kind === "seat" ? "Vacant" : "Anyone") + (pips ? '<span class="pips" aria-label="' + p.holders.length + " of " + p.need + ' filled">' + pips + "</span>" : "") + "</div>" + state + "</div>";
        }).join("") + "</section>";
      }).join("") + "</div>" +
      '<div class="toolbar" style="margin-top:18px"><a class="btn primary" href="#/contribute">Join the Hound</a><a class="btn" href="https://hound-protocol.github.io/hound-protocol-web/docs.html#governance">How seats work</a></div></section>';
  }

  // Contractors active in the last 7 days, from signed contributor records (live from data/records.json)
  function activeStrip() {
    var recs = (data.records && data.records.records) || [], since = Date.now() - 7 * 864e5, seen = {}, list = [];
    recs.slice().reverse().forEach(function (r) {
      var t = Date.parse(r.date); if (isNaN(t) || t < since || seen[r.login]) return;
      seen[r.login] = 1; list.push(r);
    });
    return '<div class="active-strip"><span class="as-k"><i></i>Active this week</span>' + (list.length ? list.map(function (r) {
      return '<a class="as-b" href="#/verify" title="Last delivery ' + esc(r.date) + (r.assisted && r.assisted.length ? ", with " + esc(r.assisted.join(", ")) : "") + '">' + esc(r.name || r.login) + "</a>";
    }).join("") : '<span class="as-none">No deliveries in the last 7 days</span>') + "</div>";
  }

  /* The public roster: every signed card, grouped by clearance, highest first. Cards are checked in the browser
     against the records key; banned accounts (LV0) are kept privately and never listed (docs/guides/HP-SOP-012-bans.md). */
  function teamRoster() {
    Promise.all([loadLocal("staff"), loadLocal("records-key")]).then(function (res) {
      if (currentView !== "team") return;
      var staff = ((res[0] && res[0].staff) || []).filter(function (x) { return x.status === "active"; }), keys = (res[1] && res[1].keys) || [];
      /* The owner holds LV7 by owning the GitHub organization; until a signed card exists, show that card too */
      var oc = (cfg.signin || {}).ownerCard, oid = (cfg.signin || {}).owner;
      if (oc && oid && !staff.some(function (x) { return String(x.github_id) === String(oid); }))
        staff.unshift({ id: "OWNER", login: oc.login, name: oc.name, github_id: oid, card: "LV7", department: oc.department || "Administration", since: "", status: "active", owner: true });
      var by = {}; staff.forEach(function (x) { (by[x.card] = by[x.card] || []).push(x); });
      var lv = ["LV7", "LV6", "LV5", "LV4", "LV3", "LV2"].filter(function (l) { return by[l]; });
      var html = '<section class="bf-sec in roster"><div class="label">Roster</div>' +
        '<p class="sub">Everyone holding a Hound ID card, by clearance. Signed cards are checked against the records key in your browser; the owner holds LV7 by owning the GitHub organization. Prove that someone really holds a card on <a href="#/verify">Verify</a>.</p>' +
        (lv.length ? lv.map(function (l) {
          return '<div class="ro-lv" style="--hk:' + (KC_LV[l] || KC_LV.LV3)[1] + '"><h4><i>' + esc(l) + "</i>" + esc((KC_LV[l] || [""])[0]) + "<small>" + plural(by[l].length, "member") + '</small></h4><div class="hks">' + by[l].map(function (x, n) { return keycard(x, { link: !x.owner, i: n }); }).join("") + "</div></div>";
        }).join("") : '<div class="empty">No signed cards yet<small>The roster fills as the owner issues signed cards (<a href="#/guides/hp-gde-009">how</a>).</small></div>') +
        "</section>";
      $(".bf", $("#vb")).insertAdjacentHTML("beforeend", html);
      var signed = staff.filter(function (x) { return !x.owner; });
      if (keys.length) markVerified(signed, keys);
      $$('.roster [data-rid="OWNER"] .vs').forEach(function (el) { el.innerHTML = '<span class="status done">Owner · GitHub</span>'; });
    });
  }

  /* Verify: signed contributor records and the contributor wall */
  function b64bytes(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  // Same bytes as canonical() in tools/records.py: record without sig, keys sorted, no spaces, UTF-8
  /* The signed bytes: keys sorted at every depth, no spaces, UTF-8, exactly like tools/records.py (json.dumps sort_keys) */
  function canonJSON(v) {
    if (Array.isArray(v)) return "[" + v.map(canonJSON).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + canonJSON(v[k]); }).join(",") + "}";
    return JSON.stringify(v);
  }
  function canonicalRecord(r) {
    var body = {}; Object.keys(r).forEach(function (k) { if (k !== "sig") body[k] = r[k]; });
    return new TextEncoder().encode(canonJSON(body));
  }
  var keyCache = {};
  // Resolves "ok", "bad", "nokey" or "unsupported" (browser without Ed25519 in Web Crypto)
  function verifyRecord(r, keys) {
    var k = (keys || []).filter(function (x) { return x.id === r.key; })[0];
    if (!k) return Promise.resolve("nokey");
    if (!(window.crypto && crypto.subtle && window.TextEncoder)) return Promise.resolve("unsupported");
    var kp = keyCache[k.id] || (keyCache[k.id] = crypto.subtle.importKey("raw", b64bytes(k.public), { name: "Ed25519" }, false, ["verify"]));
    return kp.then(function (key) {
      return crypto.subtle.verify({ name: "Ed25519" }, key, b64bytes(r.sig || ""), canonicalRecord(r));
    }).then(function (ok) { return ok ? "ok" : "bad"; }, function (e) {
      delete keyCache[k.id];
      return e && (e.name === "NotSupportedError" || e.name === "TypeError") ? "unsupported" : "bad";
    });
  }
  var VSTATE = { ok: ["Verified", "done"], bad: ["Signature invalid", "bad"], nokey: ["Unknown key", "bad"], unsupported: ["Can't check in this browser", "claimed"], wait: ["Checking", "planned"] };
  function vBadge(s) { var v = VSTATE[s] || VSTATE.wait; return '<span class="status ' + v[1] + '">' + v[0] + "</span>"; }
  function recordCard(r, n) {
    return '<article class="card rec" style="--i:' + (n || 0) + '" data-rid="' + esc(r.id) + '"><div class="id">' + esc(r.id) + " · " + esc(fmtDate(r.date)) + "</div>" +
      "<h3>" + esc(r.contract) + " · " + esc(r.title) + "</h3><div>" +
      '<span class="pill">' + esc(r.name ? r.name + " (" + r.login + ")" : r.login) + "</span>" +
      (r.assisted && r.assisted.length ? '<span class="pill agent" title="AI agents used for this contract, credited as the contributor\'s tools">with ' + esc(r.assisted.join(", ")) + "</span>" : "") +
      '<span class="pill">' + esc((DIFF[r.difficulty] || [r.difficulty])[0]) + "</span></div>" +
      '<div class="vs">' + vBadge("wait") + "</div>" +
      '<div class="actions"><a class="btn small" href="#/verify/' + encodeURIComponent(r.id) + '">Details</a>' +
      (r.pr ? '<a class="btn small" href="' + esc(repoUrl("/pull/" + r.pr)) + '" target="_blank" rel="noopener noreferrer">Pull request</a>' : "") +
      (r.commit ? '<a class="btn small" href="' + esc(repoUrl("/commit/" + r.commit)) + '" target="_blank" rel="noopener noreferrer">Commit</a>' : "") + "</div></article>";
  }
  function markVerified(list, keys) {
    list.forEach(function (r) {
      verifyRecord(r, keys).then(function (s) {
        $$('[data-rid="' + r.id + '"] .vs').forEach(function (el) { el.innerHTML = vBadge(s); });
      });
    });
  }
  function viewVerify(rid) {
    var v = $("#view");
    v.innerHTML = shell("Contract network", "Verify", loading("Loading contributor records"));
    Promise.all([loadLocal("records"), loadLocal("records-key"), loadLocal("staff"), loadLocal("contracts"), loadLocal("certificates")]).then(function (res) {
      if (currentView !== "verify") return;
      var recs = (res[0] && res[0].records) || [], keys = (res[1] && res[1].keys) || [], staff = (res[2] && res[2].staff) || [];
      var key = keys[keys.length - 1];
      var keyHtml = key
        ? '<div class="tw"><table><tr><th>Key</th><th>Fingerprint</th><th>Owner</th><th>Since</th></tr>' + keys.map(function (k) {
            return "<tr><td>" + esc(k.id) + '</td><td><code>' + esc(k.fingerprint) + "</code>" + "</td><td>" + esc(k.owner) + "</td><td>" + esc(fmtDate(k.added)) + "</td></tr>";
          }).join("") + "</table></div>"
        : '<div class="empty">No signing key published yet<small>The project lead creates it before the first record is issued.</small></div>';
      if (rid && /^HPC-/i.test(rid)) return viewCertificate(rid.toUpperCase(), recs, keys);
      if (rid && /^HND-/i.test(rid)) {
        var sc = staff.filter(function (x) { return x.id.toUpperCase() === rid.toUpperCase(); })[0];
        var specimen = !sc && rid.toUpperCase() === "HND-0000";
        if (!sc && !specimen) { $("#vb").innerHTML = '<div class="empty">No staff card ' + esc(rid) + '<small><a href="#/verify">Back to Verify</a></small></div>'; return; }
        var c = sc || KC_SPECIMEN;
        $("#vb").innerHTML = '<p class="sub"><a href="#/verify">All staff and records</a></p>' +
          '<div class="kc-profile">' + keycard(c, { big: true, specimen: specimen }) +
          '<dl class="kc-facts"><div><dt>GitHub</dt><dd>' + (specimen ? "–" : '<a href="https://github.com/' + encodeURIComponent(c.login) + '" target="_blank" rel="noopener noreferrer">' + esc(c.login) + "</a> · account #" + esc(c.github_id)) + "</dd></div>" +
          (c.discord_id ? "<div><dt>Discord ID</dt><dd>" + esc(c.discord_id) + "</dd></div>" : "") +
          "<div><dt>Owner key</dt><dd>" + (c.ssh_key ? "<code>" + esc(c.ssh_key) + "</code> (pinned)" : "Any SSH signing key on the GitHub account") + "</dd></div>" +
          "<div><dt>Status</dt><dd>" + (c.status === "revoked" ? "Revoked " + esc(fmtDate(c.revoked)) + (c.reason ? " · " + esc(c.reason) : "") : specimen ? "Specimen, not a real card" : "Active") + "</dd></div></dl></div>" +
          '<div class="label">Prove this card</div>' + kcProofHtml(c.id) +
          (specimen ? "" : '<div class="label">Signed data</div><pre class="code">' + esc(JSON.stringify(c, null, 2)) + "</pre>");
        if (sc && sc.status !== "revoked") markVerified([sc], keys);
        kcProofBind(staff, keys);
        return;
      }
      if (rid) {
        var r = recs.filter(function (x) { return x.id === rid; })[0];
        $("#vb").innerHTML = r
          ? '<p class="sub"><a href="#/verify">All records</a></p><div class="cards">' + recordCard(r) + '</div><div class="label">Signed data</div><pre class="code">' + esc(JSON.stringify(r, null, 2)) + "</pre>"
          : '<div class="empty">No record ' + esc(rid) + '<small><a href="#/verify">Back to all records</a></small></div>';
        if (r) markVerified([r], keys);
        return;
      }
      // Contributor wall
      // Grades per field, from each record's difficulty and its contract's module (data/contracts.json)
      var specs = {}; ((data.contracts && data.contracts.contracts) || []).forEach(function (c) { specs[c.id] = c; });
      var wall = tallyGrades(recs.map(function (r) { return { login: r.login, name: r.name, difficulty: r.difficulty, module: (specs[r.contract] || {}).module }; }));
      // Agents each person worked with, across their records (ADR 0015)
      var tools = {};
      recs.forEach(function (r) { (r.assisted || []).forEach(function (t) { var m = tools[r.login] = tools[r.login] || []; if (m.indexOf(t) < 0) m.push(t); }); });
      $("#vb").innerHTML =
        '<p class="sub">Every completed contract earns a contributor record, signed with the project\'s key. This page checks each signature in your browser. Hand-written and AI-assisted work earn the same record.</p>' +
        '<div class="label">Contributor wall</div>' +
        (wall.length ? '<div class="wall">' + wall.map(function (u, n) {
          var grade = u.best ? u.best[0] : "–";
          return '<a class="op" style="--i:' + n + '" href="https://github.com/' + encodeURIComponent(u.login) + '" target="_blank" rel="noopener noreferrer"><span class="mono">' + esc(grade) + "</span><b>" + esc(u.name || u.login) + "</b><small>Grade " + esc(grade) + " · " + u.n + " contract" + (u.n === 1 ? "" : "s") + (tools[u.login] ? " · with " + esc(tools[u.login].join(", ")) : "") + "</small></a>";
        }).join("") + "</div>" : '<div class="empty">No records yet<small>The wall fills as contracts are completed and signed.</small></div>') +
        (recs.length ? '<div class="label">Records</div><div class="cards">' + recs.slice().reverse().map(recordCard).join("") + "</div>" : "") +
        '<div class="label">Certificates of service</div>' +
        '<p class="sub">A certificate is a signed summary of someone\'s work for the project: every record, grades per field and clearance. Anyone can check it here; the signature breaks if a single line is changed.</p>' +
        (certList().length ? '<div class="cert-list">' + certList().slice().reverse().map(function (c, n) {
          return '<a class="cert-card' + (c.status === "revoked" ? " revoked" : "") + '" style="--i:' + n + "; --hk:" + (KC_LV[c.clearance] || KC_LV.LV3)[1] + '" href="#/verify/' + esc(c.id) + '"><small>' + esc(c.id) + " · " + esc(fmtDate(c.issued)) + "</small><b>" + esc(c.name || c.login) + "</b><span>" + plural(c.records.length, "contract") + " · grade " + esc(c.grade || "–") + " · " + esc(c.clearance) + (c.status === "revoked" ? " · revoked" : "") + "</span></a>";
        }).join("") + "</div>" : '<div class="empty">No certificates issued yet<small>Certificates are issued by the owner from signed records (<a href="#/guides/hp-sop-004">how</a>).</small></div>') +
        '<div class="label">Hound staff</div>' +
        '<p class="sub">Every staff member has a permanent <b class="tint key">Hound ID</b>, tied to their GitHub account number, which never changes even if they rename the account. Check anyone who claims to be staff here.</p>' +
        '<div class="toolbar"><input class="field grow" id="sfind" type="search" placeholder="Hound ID, GitHub name or Discord ID" aria-label="Find staff"><span id="sres"></span></div>' +
        '<div class="hks">' + (staff.length ? staff.map(function (s, n) { return keycard(s, { link: true, i: n }); }).join("") :
          keycard(KC_SPECIMEN, { link: true, specimen: true }) + '<div class="empty">No staff cards issued yet<small>This is a specimen. The owner issues real cards once the signing key exists.</small></div>') + "</div>" +
        '<div class="label">Prove a Hound ID</div>' +
        '<p class="sub">A card can be copied, so it only shows what someone claims. To check that a person really holds a Hound ID, give them a challenge to sign with the SSH key on their GitHub account. You can try it now with any GitHub name.</p>' +
        kcProofHtml("") +
        '<div class="label">Check a record</div>' +
        '<p class="sub">Paste a record someone shared with you.</p>' +
        '<textarea class="field" id="vpaste" rows="5" spellcheck="false" aria-label="Record JSON" placeholder="{&quot;id&quot;: &quot;HP-0001&quot;, ...}"></textarea>' +
        '<div class="toolbar"><button class="btn small primary" id="vcheck">Check</button><span id="vres"></span></div>' +
        '<div class="label">Signing keys</div>' + keyHtml +
        '<p class="source">Source: data/records.json · checked with tools/records.py in CI</p>';
      markVerified(recs, keys);
      markVerified(staff.filter(function (s) { return s.status !== "revoked"; }), keys);
      kcProofBind(staff, keys);
      $("#sfind").addEventListener("input", function (e) {
        var q = e.target.value.trim().toLowerCase(), out = $("#sres");
        if (!q) { out.innerHTML = ""; return; }
        var s = staff.filter(function (x) { return x.id.toLowerCase() === q || String(x.login).toLowerCase() === q || String(x.discord_id || "") === q; })[0];
        if (!s) { out.innerHTML = '<span class="status bad">Not Hound staff</span>'; return; }
        if (s.status === "revoked") { out.innerHTML = '<span class="status bad">' + esc(s.id) + " · card revoked</span>"; return; }
        out.innerHTML = vBadge("wait");
        verifyRecord(s, keys).then(function (st) { out.innerHTML = st === "ok" ? '<span class="status done">' + esc(s.id) + " · " + esc(s.card) + " · " + esc(s.department) + " · verified</span>" : vBadge(st); });
      });
      $("#vcheck").addEventListener("click", function () {
        var out = $("#vres"), r;
        try { r = JSON.parse($("#vpaste").value); } catch (e) { out.innerHTML = vBadge("bad").replace("Signature invalid", "Not valid JSON"); return; }
        if (!r || typeof r !== "object" || !r.sig || !r.key) { out.innerHTML = vBadge("bad").replace("Signature invalid", "Not a record"); return; }
        out.innerHTML = vBadge("wait");
        verifyRecord(r, keys).then(function (s) {
          var listed = recs.some(function (x) { return x.id === r.id && x.sig === r.sig; });
          out.innerHTML = vBadge(s) + (s === "ok" ? ' <span class="sub">' + (listed ? "Listed on this page" : "Valid signature, but not in the published list") + "</span>" : "");
        });
      });
    });
  }

  /* ---------------- Certificates of service (ADR 0020) ----------------
     A signed summary of a person's work: every signed record, grades per field, clearance and AI tools credited.
     The page checks the certificate's signature and every record it lists, in the browser, against the records key. */
  var CERT_FIELDS = { code: "Code", re: "Architecture Research", qa: "Testing", design: "Design and web", docs: "Docs and legal" };
  function certList() { return (data.certificates && data.certificates.certificates) || []; }
  function viewCertificate(id, recs, keys) {
    var c = certList().filter(function (x) { return x.id === id; })[0];
    if (!c) { $("#vb").innerHTML = '<div class="empty">No certificate ' + esc(id) + '<small><a href="#/verify">Back to Verify</a></small></div>'; return; }
    var url = (cfg.siteUrl || "https://hound-protocol.github.io/joint-operations-web/") + "#/verify/" + c.id, lv = (KC_LV[c.clearance] || KC_LV.LV3);
    $("#vb").innerHTML = '<p class="sub"><a href="#/verify">All records and certificates</a></p>' +
      '<div class="toolbar sheet-bar"><button class="btn small primary" id="cPrint">Print or save as PDF</button><button class="btn small" id="cLink">Copy link</button></div>' +
      '<article class="cert' + (c.status === "revoked" ? " revoked" : "") + '" style="--hk:' + lv[1] + '" id="cert">' +
        '<header class="cert-head"><img src="assets/brand/hound-protocol-mark-light.svg" alt="" width="54" height="54"><div><b>Hound Protocol</b><span>Certificate of Service</span></div><div class="cert-id"><small>Certificate</small>' + esc(c.id) + "</div></header>" +
        '<p class="cert-lead">This certifies that</p><h2 class="cert-name">' + esc(c.name || c.login) + '</h2><p class="cert-who">GitHub <b>@' + esc(c.login) + "</b> · account #" + esc(c.github_id) + (c.hound_id ? " · Hound ID <b>" + esc(c.hound_id) + "</b>" : "") + "</p>" +
        '<p class="cert-lead">completed the following work for MGSV: Joint Operations, between ' + esc(fmtDate(c.from)) + " and " + esc(fmtDate(c.to)) + ".</p>" +
        '<div class="cert-sum"><div><small>Contracts</small><b>' + c.records.length + "</b></div><div><small>Overall grade</small><b>" + esc(c.grade || "–") + '</b></div><div><small>Clearance</small><b style="color:var(--hk)">' + esc(c.clearance) + "</b></div><div><small>Issued</small><b>" + esc(fmtDate(c.issued)) + "</b></div></div>" +
        '<table class="cert-t"><tr><th>Record</th><th>Contract</th><th>Difficulty</th><th>Date</th><th>Check</th></tr>' + c.records.map(function (r) {
          return '<tr data-cr="' + esc(r.id) + '"><td><a href="#/verify/' + esc(r.id) + '">' + esc(r.id) + "</a></td><td>" + esc(r.contract) + " · " + esc(r.title) + "</td><td>" + esc((DIFF[r.difficulty] || [r.difficulty])[0]) + "</td><td>" + esc(fmtDate(r.date)) + '</td><td class="vs">' + vBadge("wait") + "</td></tr>";
        }).join("") + "</table>" +
        (c.grades ? '<div class="cert-grades">' + Object.keys(c.grades).map(function (f) { return "<span><small>" + esc(CERT_FIELDS[f] || f) + "</small><b>" + esc(c.grades[f]) + "</b><i>" + esc((c.points || {})[f] || 0) + " points</i></span>"; }).join("") + "</div>" : "") +
        (c.assisted && c.assisted.length ? '<p class="cert-note">AI tools credited as the contributor\'s tools: ' + esc(c.assisted.join(", ")) + ".</p>" : "") +
        (c.statement ? '<blockquote class="cert-q">' + esc(c.statement) + "</blockquote>" : "") +
        '<footer class="cert-foot"><div class="cert-seal" aria-hidden="true"><img src="assets/brand/hound-protocol-mark-light.svg" alt=""></div><div><b>Signed with the Hound Protocol records key</b> <code>' + esc(c.key) + '</code><span class="vs" id="cVs">' + vBadge("wait") + "</span>" +
          "<small>Check it at " + esc(url) + ". The signature covers every line above; changing any of it breaks the check.</small></div></footer>" +
        (c.status === "revoked" ? '<span class="hk-void" aria-hidden="true">REVOKED</span>' : "") +
      "</article>";
    verifyRecord(c, keys).then(function (st) { var el = $("#cVs"); if (el) el.innerHTML = c.status === "revoked" ? '<span class="status bad">Revoked ' + esc(fmtDate(c.revoked || "")) + "</span>" : vBadge(st); });
    c.records.forEach(function (x) {
      var r = recs.filter(function (y) { return y.id === x.id; })[0], el = $('[data-cr="' + x.id + '"] .vs');
      if (!r) { if (el) el.innerHTML = vBadge("bad"); return; }
      verifyRecord(r, keys).then(function (st) { if (el) el.innerHTML = vBadge(st); });
    });
    $("#cPrint").addEventListener("click", function () { document.body.classList.add("print-cert"); window.print(); setTimeout(function () { document.body.classList.remove("print-cert"); }, 500); });
    var cl = $("#cLink"); cl.addEventListener("click", function () { (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { cl.textContent = "Copied"; }, function () { window.prompt("Certificate link", url); }); });
    led($("#ledInfo"), c.id);
  }

  /* Guides: the handbook (guides, policies, procedures) as A4 documents */
  /* The type stripe: a band 20% in from the right edge, in the type colour, with the type written along it */
  function typeStripe(type, n) { var w = "<b>" + esc(type) + "</b>", out = ""; for (var k = 0; k < n; k++) out += w; return '<span class="stripe" aria-hidden="true">' + out + "</span>"; }
  var GUIDE_AUD = ["All", "Players", "Contributors", "Quality", "Administration"];
  var guideAud = "All";
  function viewGuides(id) {
    var v = $("#view");
    v.innerHTML = shell("Documentation", "Handbook", loading("Loading the handbook")); addZones("hb");
    Promise.all([loadLocal("guides"), loadLocal("docs")]).then(function (res) {
      if (currentView !== "guides") return;
      var list = (res[0] && res[0].guides) || [];
      if (id) return drawGuide(list, id);
      /* The Handbook always opens on its folders; Return to Handbook Library reopens the folder you came from */
      guideOpen = hbBack; hbBack = null;
      drawGuideList(list);
    });
  }
  /* Handbook filter: every word must appear (whole or in part) in the code, title, summary, type, audience, owner or text.
     A few everyday words also find their handbook terms, so "ban" finds suspensions and "linux" finds Proton. */
  var guideQ = "", guideMode = "name", guideIdx = null, guideIdxP = null;
  var GUIDE_RELATED = {
    login: ["sign-in", "sign in", "github", "keycard"], signin: ["sign-in", "github"], account: ["security", "two-factor", "github"],
    password: ["security", "two-factor", "passkey"], "2fa": ["two-factor"], hack: ["security", "incident"], leak: ["incident", "secret"],
    ban: ["suspension", "infraction", "moderation"], kick: ["moderation", "suspension"], punish: ["infraction", "suspension"], warn: ["infraction"],
    rule: ["policy", "conduct"], behaviour: ["conduct", "moderation"], behavior: ["conduct", "moderation"], toxic: ["conduct", "moderation"],
    linux: ["proton", "bazzite"], deck: ["proton"], bazzite: ["proton"], install: ["installing", "player guide"], play: ["player"],
    bug: ["report", "triage", "testing"], crash: ["report", "triage"], problem: ["report"], issue: ["report", "issue"],
    test: ["quality", "testing", "tester", "benchmark"], benchmark: ["tester", "lighthouse", "frame"], performance: ["benchmark", "lighthouse"], qa: ["quality"], pr: ["pull request", "review"], pull: ["pull request"], merge: ["review", "pull request"],
    code: ["contributor", "pull request"], contract: ["contract", "claim"], job: ["contract"], task: ["contract"],
    rank: ["grade"], level: ["grade", "keycard"], clearance: ["keycard"], boss: ["chain of command"], leader: ["chain of command", "lead"],
    join: ["onboarding", "contributor", "discord"], leave: ["offboarding"], quit: ["offboarding"], new: ["quick start", "basics"],
    chat: ["discord"], server: ["discord"], logo: ["brand"], art: ["brand", "media"], license: ["licensing"], copyright: ["licensing", "clean-room"],
    ai: ["ai", "agent"], bot: ["agent"], backup: ["backup", "restore"], version: ["release"], update: ["release"], website: ["website"], site: ["website"]
  };
  function guideWords() {
    return guideQ.trim().toLowerCase().split(/\s+/).filter(Boolean).map(function (w) {
      var stem = w.replace(/(ing|ed|es|s)$/, ""); if (stem.length < 3) stem = w;
      return [w, stem].concat(GUIDE_RELATED[w] || GUIDE_RELATED[stem] || []);
    });
  }
  function guideHay(g) { return [g.code, g.title, g.summary, g.type, g.audience, g.owner, guideIdx && guideMode === "text" ? guideIdx[g.id] || "" : ""].join(" ").toLowerCase(); }
  function guideMatch(g, words) {
    var h = guideHay(g);
    return words.every(function (alts) { return alts.some(function (a) { return h.indexOf(a) > -1 || (a.length > 3 && h.replace(/-/g, " ").indexOf(a) > -1); }); });
  }
  function guideIndex(list) {
    if (guideIdx) return Promise.resolve(guideIdx);
    return guideIdxP || (guideIdxP = Promise.all(list.map(function (g) { return loadDoc({ path: g.path }).then(function (t) { return [g.id, t]; }, function () { return [g.id, ""]; }); })).then(function (all) {
      guideIdx = {}; all.forEach(function (p) { guideIdx[p[0]] = p[1].replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*`#|>_]+/g, " ").replace(/\s+/g, " "); }); return guideIdx;
    }));
  }
  function drawGuideList(list) {
    $("#vb").innerHTML =
      '<p class="sub">Everything you need to play, contribute, test and run Hound Protocol, written down. Every document is versioned, owned by a department and printable on A4.</p>' +
      '<div class="hb-tools"><label class="cab-q hb-q"><span aria-hidden="true">⌕</span><input id="hq" type="search" placeholder="' + (guideMode === "text" ? "Filter by what the documents say" : "Filter by name: a word, part of one, or a topic") + '" aria-label="Filter the Handbook" aria-controls="hbList" autocomplete="off" spellcheck="false"><kbd>Ctrl K</kbd><i class="cab-scan" aria-hidden="true"></i></label>' + smSwitch("hb", guideMode) +
      '<div class="tabs" role="tablist">' + GUIDE_AUD.map(function (a) { return '<button role="tab" data-aud="' + a + '" aria-selected="' + (guideAud === a) + '">' + a + "</button>"; }).join("") + "</div></div>" +
      '<div class="cab-count" id="hbCount" aria-live="polite"></div><div class="hb-folders" id="hbFolders"></div><div id="hbList"></div>' +
      '<p class="source">Source: docs/guides/ · index generated by tools/guides_index.py</p>';
    var q = $("#hq");
    q.value = guideQ;
    function needText() { if (guideQ.trim() && !guideIdx && guideMode === "text") { $(".hb-q").classList.add("busy"); var at = guideQ; guideIndex(list).then(function () { var b = $(".hb-q"); if (b) b.classList.remove("busy"); if (currentView === "guides" && guideQ === at && $("#hbList")) drawGuideSheets(list); }); } }
    smWire("hb", function (m) { guideMode = m; q.placeholder = m === "text" ? "Filter by what the documents say" : "Filter by name: a word, part of one, or a topic"; drawGuideSheets(list); needText(); q.focus(); });
    q.addEventListener("input", function () {
      guideQ = q.value; drawGuideSheets(list);
      if (guideQ.trim() && !guideIdx && guideMode === "text") { $(".hb-q").classList.add("busy"); var at = guideQ; guideIndex(list).then(function () { var b = $(".hb-q"); if (b) b.classList.remove("busy"); if (currentView === "guides" && guideQ === at && $("#hbList")) drawGuideSheets(list); }); }
    });
    q.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && q.value) { e.preventDefault(); e.stopPropagation(); q.value = ""; guideQ = ""; drawGuideSheets(list); }
      else if (e.key === "Enter") { var a = $("#hbList .mini"); if (a) { e.preventDefault(); a.click(); } }
    });
    $$("[data-aud]").forEach(function (b) { b.addEventListener("click", function () { guideAud = b.dataset.aud; $$("[data-aud]").forEach(function (x) { x.setAttribute("aria-selected", String(x === b)); }); drawGuideSheets(list); }); });
    drawGuideSheets(list, true);
    if (guideQ.trim() && !guideIdx && guideMode === "text") guideIndex(list).then(function () { if (currentView === "guides" && $("#hbList")) drawGuideSheets(list); });
  }
  function drawGuideSheets(list, fly) {
    var words = guideWords(), filtering = !!words.length;
    var shown = list.filter(function (g) { return (guideAud === "All" || g.audience === guideAud) && (!filtering || guideMatch(g, words)); });
    var re = filtering ? new RegExp("(" + words.map(function (a) { return a[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")", "ig") : null;
    function hl(t) { return re ? esc(t).replace(re, "<mark>$1</mark>") : esc(t); }
    var byType = { Guide: [], Policy: [], Procedure: [] };
    shown.forEach(function (g) { (byType[g.type] = byType[g.type] || []).push(g); });
    /* Folders: one per type. The open folder lays its sheets out below; switching folders sends the sheets back in first */
    if (guideOpen ? !(byType[guideOpen] || []).length : filtering) { var first = HB_FOLDERS.filter(function (f) { return byType[f[0]].length; })[0]; if (first) guideOpen = first[0]; }
    var bar = $("#hbFolders");
    bar.innerHTML = HB_FOLDERS.map(function (f, k) {
      var n = byType[f[0]].length;
      return '<button type="button" class="hbf t-' + f[0].toLowerCase() + (f[0] === guideOpen ? " open" : "") + (n ? "" : " empty") + '" data-t="' + f[0] + '" style="--k:' + k + '" aria-expanded="' + (f[0] === guideOpen) + '"' + (n ? "" : " disabled") + '>' +
        '<span class="hbf-tab">' + esc(f[1]) + '</span><span class="hbf-body"><b>' + n + "</b><small>" + esc(f[2]) + '</small></span><span class="hbf-papers" aria-hidden="true"><i></i><i></i><i></i></span></button>';
    }).join("");
    $$("#hbFolders .hbf").forEach(function (b) { b.addEventListener("click", function () { var t = b.getAttribute("data-t"); if (t !== guideOpen) hbSwitch(list, t); }); });
    var l = byType[guideOpen] || [];
    $("#hbList").innerHTML = (l.length ? '<div class="sheets">' + l.map(function (g, n) {
        return '<a class="mini t-' + esc(g.type.toLowerCase()) + '" style="--i:' + n + '" href="#/guides/' + esc(g.id) + '"><span class="m-top"><b>' + hl(g.code) + "</b><i>v" + esc(g.version) + "</i></span>" +
          '<span class="m-title">' + hl(g.title) + '</span><span class="m-sum">' + hl(g.summary) + "</span>" +
          '<span class="m-foot">' + esc(g.owner) + " Dept</span>" + typeStripe(g.type, 3) + "</a>";
      }).join("") + "</div>" : "") +
      (!guideOpen && shown.length ? '<p class="hb-pick">Select a folder to display content</p>' : "") +
      (shown.length ? "" : filtering ? '<div class="cab-none"><b>No match</b>No handbook document matches “' + esc(guideQ.trim()) + '”' + (guideAud !== "All" ? " for " + esc(guideAud) : "") + '.<small>Try fewer words, part of a word, or the All tab.</small></div>' : '<div class="empty">No documents for this audience yet</div>');
    if (fly) hbFly(true);
    $("#hbCount").innerHTML = filtering ? '<span class="n">' + plural(shown.length, "document") + "</span> match" + (guideIdx || guideMode !== "text" ? "" : '<span class="cab-wait"> · reading the text…</span>') + '<span class="cab-keys">↵ open the first · Esc clear</span>' : "";
    $("#hbList").classList.toggle("filtering", filtering);
    $$("#hbList .mini").forEach(function (a) { a.addEventListener("click", function (e) { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; if (hbZoom(a)) e.preventDefault(); }); });
  }
  var HB_FOLDERS = [["Guide", "Guides", "All guides relevant to the Joint Operations Platform"], ["Policy", "Policies", "Rules & Standards"], ["Procedure", "Procedures", "How Joint Operations handles the process"]];
  var guideOpen = null, hbBack = null, hbBusy = false;
  /* Sheets fly between the open folder and the grid (Web Animations; without it, they simply appear) */
  function hbFly(out, done) {
    var f = $("#hbFolders .hbf.open"), sheets = $$("#hbList .mini");
    if (!f || !sheets.length || !opts.motion || !sheets[0].animate) { if (done) done(); return; }
    var fr = f.getBoundingClientRect(), fx = fr.left + fr.width / 2, fy = fr.top + fr.height / 2, left = sheets.length;
    sheets.forEach(function (m, i) {
      var r = m.getBoundingClientRect(), dx = fx - (r.left + r.width / 2), dy = fy - (r.top + r.height / 2);
      var away = { transform: "translate(" + dx + "px," + dy + "px) scale(.18) rotate(" + (i % 2 ? 8 : -8) + "deg)", opacity: 0 }, home = { transform: "none", opacity: 1 };
      var a = m.animate(out ? [away, home] : [home, away], { duration: out ? 520 : 320, delay: out ? i * 40 : (sheets.length - 1 - i) * 22, easing: out ? "cubic-bezier(.2,.8,.2,1)" : "cubic-bezier(.5,0,.8,.4)", fill: "both" });
      a.onfinish = function () { if (out) a.cancel(); if (--left === 0 && done) done(); };
    });
  }
  /* Opening a sheet takes 1 second in all, swift but smooth: the others and the Handbook controls fade while the chosen sheet glides to the middle
     and, in the same motion, zooms up into the reading view, which grows in from the same spot. */
  var hbZoomIn = false;
  function hbZoom(a) {
    if (!opts.motion || !a.animate || hbBusy) return false;
    hbBusy = true; if (typeof hbpHide === "function") hbpHide(true);
    var href = a.getAttribute("href"), routeAt = href.indexOf("#/"), targetHash = routeAt >= 0 ? href.slice(routeAt) : href, fade = { duration: 320, fill: "forwards", easing: "cubic-bezier(.4,0,.2,1)" };
    $$("#hbList .mini").forEach(function (m) { if (m !== a) m.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(.96)" }], fade); });
    [".zones", ".hb-tools", "#hbCount", "#hbFolders", "#vb > p.sub", ".vh"].forEach(function (sel) { $$(sel).forEach(function (el) { el.animate([{ opacity: 1 }, { opacity: 0 }], fade); }); });
    var r = a.getBoundingClientRect(), dx = window.innerWidth / 2 - (r.left + r.width / 2), dy = window.innerHeight / 2 - (r.top + r.height / 2);
    a.style.position = "relative"; a.style.zIndex = 5;
    var mid = "translate(" + dx + "px," + dy + "px) scale(1.3)";
    /* One continuous move: glide to the middle, then straight on into the zoom (no pause) */
    var z = a.animate([
      { transform: "none", opacity: 1, easing: "cubic-bezier(.33,0,.2,1)" },
      { offset: 0.55, transform: mid, opacity: 1, easing: "cubic-bezier(.55,0,.7,.4)" },
      { transform: "translate(" + dx + "px," + dy + "px) scale(3.2)", opacity: 0 }
    ], { duration: 650, fill: "forwards" });
    z.onfinish = function () { hbZoomIn = true; hbBusy = false; location.hash = targetHash; };
    blip();
    return true;
  }
  function hbAim() {
    var run = function () { var ce = $("#center"), vh = $(".vh"); if (!ce || !vh) return; ce.style.scrollBehavior = "auto"; ce.scrollTop += vh.getBoundingClientRect().top - ce.getBoundingClientRect().top; ce.style.scrollBehavior = ""; };
    run(); if (window.requestAnimationFrame) requestAnimationFrame(run);
  }
  function hbSwitch(list, t) {
    if (hbBusy) return; hbBusy = true; blip();
    hbFly(false, function () { guideOpen = t; drawGuideSheets(list, true); hbBusy = false; });
  }
  /* Ctrl+K or / jumps to the Handbook filter */
  document.addEventListener("keydown", function (e) {
    if (currentView !== "guides") return;
    var tag = (e.target && e.target.tagName) || "", q = $("#hq");
    if (!q) return;
    if (((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) || (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(tag))) { e.preventDefault(); q.focus(); q.select(); }
  });
  function drawGuide(list, id) {
    var g = list.filter(function (x) { return x.id === id; })[0];
    if (!g) { $("#vb").innerHTML = '<div class="empty">No document ' + esc(id) + '<small><a href="#/guides">Back to the handbook</a></small></div>'; return; }
    $("#vb").innerHTML = loading("Opening " + g.code);
    loadDoc({ path: g.path }).then(function (src) {
      if (currentView !== "guides") return;
      // The sheet header carries the title and metadata, so drop them from the body
      var body = src.replace(/^# .*\n/, "").replace(/^Code: .*\n/, "");
      var html = markdown(body, g.path).replace(/href="#\/docs\/(hp-(?:pol|sop|gde)-\d{3})"/g, 'href="#/guides/$1"');
      var url = shareAbsoluteUrl("docs/" + encodeURIComponent(g.id) + ".html");
      /* The PDFs are rendered on a local server: print the public address there, never 127.0.0.1 */
      var footerUrl = cfg.siteUrl && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) ? cfg.siteUrl.replace(/\/*$/, "/") + "docs/" + encodeURIComponent(g.id) + ".html" : url;
      if (history && history.replaceState) history.replaceState(history.state, "", url + location.hash);
      $("#vb").innerHTML =
        cabClr(true, null).replace('class="clr ok"', 'class="clr ok hb-clr"') +
        '<div class="toolbar sheet-bar"><a class="btn small sb-pdf" id="gpdf" href="guides/pdf/' + esc(g.code) + '.pdf" download hidden>Download PDF</a><button class="btn small sb-print" id="gprint">Print</button>' +
        '<a class="btn small sb-gh" href="' + esc(repoUrl("/blob/" + cfg.branch + "/" + g.path)) + '" target="_blank" rel="noopener noreferrer">View on GitHub</a>' +
        '<a class="btn small sb-back" href="#/guides"><span aria-hidden="true">◂</span> Return to Handbook Library</a><button type="button" class="btn small sb-share" id="gshare">Copy link</button></div>' +
        '<article class="sheet t-' + esc(g.type.toLowerCase()) + '" aria-label="' + esc(g.code + " " + g.title) + '">' +
          typeStripe(g.type, 6) +
          '<header class="sh-head"><div class="sh-org"><img src="assets/brand/hound-protocol-mark-light.svg" alt="" width="34" height="34"><span><b>Hound Protocol</b><i>MGSV: Joint Operations</i></span></div>' +
          '<div class="sh-code"><b>' + esc(g.code) + "</b><i>" + esc(g.type) + "</i></div></header>" +
          '<h1 class="sh-title">' + esc(g.title) + "</h1>" +
          '<dl class="sh-meta"><div><dt>Version</dt><dd>' + esc(g.version) + "</dd></div><div><dt>Effective</dt><dd>" + esc(g.effective) + "</dd></div>" +
          "<div><dt>Owner</dt><dd>" + esc(g.owner) + " Dept</dd></div><div><dt>For</dt><dd>" + esc(g.for) + "</dd></div><div><dt>Classification</dt><dd>Public</dd></div></dl>" +
          '<div class="sh-body">' + html + "</div>" +
          '<footer class="sh-foot"><span>' + esc(g.code) + " · v" + esc(g.version) + " · " + esc(g.effective) + '</span><span>Uncontrolled when printed. Current version: ' + esc(footerUrl) + "</span></footer>" +
        "</article>";
      $("#gprint").addEventListener("click", function () { printSheet(); });
      $("#gshare").addEventListener("click", function () {
        var button = $("#gshare");
        if (!(navigator.clipboard && navigator.clipboard.writeText)) { button.textContent = url; return; }
        navigator.clipboard.writeText(url).then(function () { button.textContent = "Copied"; status("Handbook link copied"); }, function () { button.textContent = url; });
      });
      $(".sb-back").addEventListener("click", function () { hbBack = g.type; });
      /* Opening a sheet puts the "Documentation · Handbook" heading on the top line of the page (the camera moves; the layout does not) */
      hbAim();
      if (hbZoomIn) {
        hbZoomIn = false;
        var sh = $("#vb .sheet"), bar = $("#vb .sheet-bar");
        if (sh && sh.animate) sh.animate([{ transform: "scale(.55)", opacity: 0, filter: "blur(3px)" }, { transform: "none", opacity: 1, filter: "none" }], { duration: 350, easing: "cubic-bezier(.16,1,.3,1)" });
        if (bar && bar.animate) bar.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, delay: 100, fill: "backwards" });
      }
      /* Opened from a Documentation search: mark the words and scroll to the first */
      if (cabHL) { var hit = cabHighlight($(".sh-body"), cabHL); cabHL = null; if (hit && hit.scrollIntoView) setTimeout(function () { hit.scrollIntoView({ behavior: opts.motion ? "smooth" : "auto", block: "center" }); }, opts.motion ? 260 : 0); }
      // The PDF exists on the deployed site (built by tools/guides_pdf.py); show the button only when it is there
      if (typeof fetch === "function") fetch("guides/pdf/" + encodeURIComponent(g.code) + ".pdf", { method: "HEAD" }).then(function (r) { var b = $("#gpdf"); if (b && r.ok) b.hidden = false; }, function () { /* offline or local copy */ });
      document.title = g.code + " " + g.title + " · " + cfg.project;
    }, function () {
      $("#vb").innerHTML = '<div class="empty">Could not load ' + esc(g.code) + '<small><a href="#/guides">Back to the handbook</a></small></div>';
    });
  }

  // Print with a fallback: some browsers (for example Flatpak browsers without a print portal) never open the dialog
  function printSheet() {
    var opened = false;
    function mark() { opened = true; }
    window.addEventListener("beforeprint", mark);
    try { window.focus(); window.print(); } catch (e) { /* handled below */ }
    setTimeout(function () {
      window.removeEventListener("beforeprint", mark);
      if (opened) return;
      var mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
      status("No print dialog? Press " + (mac ? "Cmd+P" : "Ctrl+P") + ($("#gpdf") && !$("#gpdf").hidden ? ", or use Download PDF" : ""), true);
    }, 600);
  }

  /* ---------------- Keycards and Hound ID proof ----------------
     A staff card is shown as a keycard: level, department, Hound ID, grade. The card itself is public and can be copied,
     so it proves nothing about who is holding it. The proof is a fresh challenge signed with the holder's SSH signing key:
     the key must be one of the signing keys on the GitHub account the card is tied to (by account number), and if the card
     pins a key fingerprint, it must be that key. Everything is checked in this browser (ADR 0017). */
  var KC_LV = {
    LV0: ["Banned", "#5d6468"], LV1: ["Visitor", "#7d93a6"], LV2: ["Member", "#dfe5e7"], LV3: ["Contractor", "#7fbf8a"], LV4: ["Quality", "#4fb3d9"],
    LV5: ["Development", "#f28c28"], LV6: ["Administration", "#a77de0"], LV7: ["Owner", "#c0141f"]
  };
  var KC_NS = "hound-id";
  function kcHash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (Math.imul ? Math.imul(h, 16777619) : h * 16777619) >>> 0; } return h; }
  function kcBars(id) {
    var h = kcHash(id), x = 0, out = "";
    for (var i = 0; i < 34; i++) { h = (h ^ (h << 13)) >>> 0; h = (h ^ (h >>> 17)) >>> 0; h = (h ^ (h << 5)) >>> 0; var w = 1 + (h % 3); if (i % 2 === 0) out += '<rect x="' + x + '" y="0" width="' + w + '" height="18"/>'; x += w + 1; }
    return '<svg class="hk-bars" viewBox="0 0 ' + x + ' 18" preserveAspectRatio="none" aria-hidden="true">' + out + "</svg>";
  }
  function kcGrade(login) {
    var recs = (data.records && data.records.records) || [], specs = {};
    ((data.contracts && data.contracts.contracts) || []).forEach(function (c) { specs[c.id] = c; });
    var mine = recs.filter(function (r) { return String(r.login).toLowerCase() === String(login).toLowerCase(); });
    if (!mine.length || typeof tallyGrades !== "function") return "–";
    var t = tallyGrades(mine.map(function (r) { return { login: r.login, name: r.name, difficulty: r.difficulty, module: (specs[r.contract] || {}).module }; }))[0];
    return t && t.best ? t.best[0] : "–";
  }
  /* s: a staff card (or a member card from sign-in). o.specimen marks a sample card, o.big the profile size, o.link wraps it
     in a link to the profile. The holder's GitHub picture is shown when the card knows their account; without a picture the card is plain. */
  function kcPhoto(s) { return s.avatar || (s.github_id ? "https://avatars.githubusercontent.com/u/" + encodeURIComponent(s.github_id) + "?s=176&v=4" : ""); }
  function keycard(s, o) {
    o = o || {};
    var lv = KC_LV[s.card] || KC_LV.LV3, n = String(s.card || "LV3").slice(2), revoked = s.status === "revoked", photo = o.specimen ? "" : kcPhoto(s);
    var tag = o.link ? 'a href="#/verify/' + encodeURIComponent(s.id) + '"' : "div";
    return "<" + tag + ' class="hk' + (o.big ? " big" : "") + " hk-l" + esc(n) + (s.guest ? " guest" : "") + (revoked ? " revoked" : "") + (o.specimen ? " specimen" : "") + (photo ? " has-photo" : "") + '" style="--hk:' + lv[1] + "; --i:" + (o.i || 0) + '" data-rid="' + esc(s.id) + '">' +
      '<span class="hk-pat" aria-hidden="true"></span>' + (n === "4" ? '<span class="hk-seal" aria-hidden="true">QA</span>' : "") +
      (photo ? '<span class="hk-photo"><img src="' + esc(photo) + '" alt="" loading="lazy" referrerpolicy="no-referrer" data-err="photo"></span>' : "") +
      '<span class="hk-band"><img src="assets/brand/hound-protocol-mark-light.svg" alt="" width="22" height="22"><span>Hound Protocol<small>Access Credential · ' + esc(s.guest ? "Guest" : lv[0]) + '</small></span></span>' +
      '<span class="hk-lv" aria-label="Keycard level ' + n + '"><small>LV</small><b class="hk-n">' + esc(n) + "</b></span>" +
      '<img class="hk-wm" src="assets/brand/hound-protocol-mark-light.svg" alt="" aria-hidden="true">' +
      '<span class="hk-who"><b class="hk-v">' + esc(s.name || s.login) + '</b><small class="hk-v">' + esc(s.guest ? "Guest pass holder" : s.name ? "@" + s.login : "GitHub #" + s.github_id) + "</small></span>" +
      '<span class="hk-meta"><span><i>Hound ID</i><em class="hk-v">' + esc(s.member ? "Member" : s.id) + '</em></span><span><i>Clearance</i><em class="hk-v">Level ' + esc(n) + '</em></span><span><i>Dept</i><em class="hk-v">' + esc(s.department) + '</em></span><span><i>Grade</i><em class="hk-v">' + esc(o.specimen ? "B" : kcGrade(s.login)) + "</em></span>" + (s.since ? '<span class="k-since"><i>Since</i><em class="hk-v">' + esc(fmtDate(s.since)) + "</em></span>" : "") + "</span>" +
      '<span class="hk-foot">' + kcBars(s.id) + '<span class="vs">' + (o.specimen ? '<span class="status planned">Specimen</span>' : s.guest ? '<span class="status planned">Guest · until ' + esc(new Date(s.exp).toTimeString().slice(0, 5)) + "</span>" : revoked ? '<span class="status bad">Revoked</span>' : s.member ? '<span class="status claimed">Signed in</span>' : vBadge("wait")) + "</span>" + (s.ssh_key ? '<span class="hk-key" title="SSH signing key pinned to this card">KEY</span>' : "") + "</span>" +
      (revoked ? '<span class="hk-void" aria-hidden="true">VOID</span>' : "") +
      (s.guest ? '<span class="hk-guest" aria-hidden="true">Guest pass · 24 h</span>' : "") +
      "</" + (o.link ? "a" : "div") + ">";
  }
  /* The sign-in reveal: the card rises and fades in from below, every credential is scrambled and clears left to right
     into the real text, and the level counts up to the holder's. Played once, right after signing in or opening a pass. */
  var KC_GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&@$/<>[]";
  function kcReveal(card) {
    if (!card || !opts.motion || !window.requestAnimationFrame) return;
    card.classList.add("hk-reveal");
    $$(".hk-v", card).forEach(function (el, i) {
      var target = el.textContent, t0 = null, delay = 380 + i * 110, dur = 620;
      el.textContent = target.replace(/\S/g, function () { return KC_GLYPHS[Math.floor(Math.random() * KC_GLYPHS.length)]; });
      el.classList.add("scr");
      (function frame(ts) {
        if (!t0) t0 = ts;
        var p = Math.max(0, (ts - t0 - delay) / dur), out = "";
        for (var k = 0; k < target.length; k++) out += target[k] === " " || k / target.length < p ? target[k] : KC_GLYPHS[Math.floor(Math.random() * KC_GLYPHS.length)];
        el.textContent = out;
        if (p < 1) requestAnimationFrame(frame); else { el.textContent = target; el.classList.remove("scr"); }
      })(0);
    });
    var nEl = $(".hk-n", card), to = nEl ? +nEl.textContent : 0, t1 = null;
    if (nEl && to > 1) (function count(ts) {
      if (!t1) t1 = ts || 0;
      var p = Math.min(1, Math.max(0, ((ts || 0) - t1 - 300) / (180 * to)));
      nEl.textContent = Math.max(1, Math.round(p * to));
      if (p < 1) requestAnimationFrame(count);
    })(0);
    setTimeout(function () { card.classList.remove("hk-reveal"); }, 2200);
  }
  var KC_SPECIMEN = { id: "HND-0000", login: "your-github-name", name: "Your Name", github_id: 0, card: "LV5", department: "Development", since: "2026-10-23", status: "active" };

  /* -------- SSH signatures (ssh-keygen -Y sign), checked with Web Crypto -------- */
  function kcTE(s) { return new TextEncoder().encode(s); }
  function kcTxt(u) { return new TextDecoder().decode(u); }
  function kcCat(list) { var n = 0, o = 0; list.forEach(function (a) { n += a.length; }); var out = new Uint8Array(n); list.forEach(function (a) { out.set(a, o); o += a.length; }); return out; }
  function kcStr(b) { var n = b.length; return kcCat([new Uint8Array([n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255]), b]); }
  function kcB64(u) { var s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function kcB64url(u) { return kcB64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function kcStrip(u) { var i = 0; while (i < u.length - 1 && u[i] === 0) i++; return u.subarray(i); }
  function kcPad(u, n) { u = kcStrip(u); if (u.length >= n) return u.subarray(u.length - n); var o = new Uint8Array(n); o.set(u, n - u.length); return o; }
  function kcReader(u) {
    var o = 0;
    function u32() { if (o + 4 > u.length) throw new Error("truncated"); var v = ((u[o] << 24) >>> 0) + (u[o + 1] << 16) + (u[o + 2] << 8) + u[o + 3]; o += 4; return v; }
    return { u32: u32, str: function () { var n = u32(); if (o + n > u.length) throw new Error("truncated"); var s = u.subarray(o, o + n); o += n; return s; } };
  }
  function kcParseSig(text) {
    var m = /-----BEGIN SSH SIGNATURE-----([\s\S]*?)-----END SSH SIGNATURE-----/.exec(String(text || ""));
    if (!m) throw new Error("That is not an SSH signature. Paste everything from -----BEGIN SSH SIGNATURE----- to -----END SSH SIGNATURE-----.");
    var u = b64bytes(m[1].replace(/\s+/g, ""));
    if (kcTxt(u.subarray(0, 6)) !== "SSHSIG") throw new Error("Not an SSH signature.");
    var r = kcReader(u.subarray(6));
    if (r.u32() !== 1) throw new Error("Unknown SSH signature version.");
    return { pub: r.str(), ns: kcTxt(r.str()), reserved: r.str(), hash: kcTxt(r.str()), sig: r.str() };
  }
  function kcFingerprint(pub) { return crypto.subtle.digest("SHA-256", pub).then(function (h) { return "SHA256:" + kcB64(new Uint8Array(h)).replace(/=+$/, ""); }); }
  function kcVerifySig(s, message) {
    var H = { sha512: "SHA-512", sha256: "SHA-256" }[s.hash];
    if (!H) return Promise.reject(new Error("Unsupported hash " + s.hash + "."));
    return crypto.subtle.digest(H, kcTE(message)).then(function (h) {
      var blob = kcCat([kcTE("SSHSIG"), kcStr(kcTE(s.ns)), kcStr(s.reserved), kcStr(kcTE(s.hash)), kcStr(new Uint8Array(h))]);
      var pk = kcReader(s.pub), type = kcTxt(pk.str()), sg = kcReader(s.sig), stype = kcTxt(sg.str()), sdata = sg.str(), ec;
      if (type === "ssh-ed25519") {
        return crypto.subtle.importKey("raw", pk.str(), { name: "Ed25519" }, false, ["verify"]).then(function (k) { return crypto.subtle.verify({ name: "Ed25519" }, k, sdata, blob); });
      }
      if (type === "ssh-rsa") {
        var e = pk.str(), n = pk.str(), rh = { "rsa-sha2-512": "SHA-512", "rsa-sha2-256": "SHA-256" }[stype];
        if (!rh) return Promise.reject(new Error("Unsupported RSA signature type " + stype + "."));
        return crypto.subtle.importKey("jwk", { kty: "RSA", n: kcB64url(kcStrip(n)), e: kcB64url(kcStrip(e)), ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: rh }, false, ["verify"])
          .then(function (k) { return crypto.subtle.verify({ name: "RSASSA-PKCS1-v1_5" }, k, sdata, blob); });
      }
      if ((ec = /^ecdsa-sha2-nistp(256|384)$/.exec(type))) {
        pk.str(); var q = pk.str(), len = ec[1] === "256" ? 32 : 48, rs = kcReader(sdata), raw = kcCat([kcPad(rs.str(), len), kcPad(rs.str(), len)]);
        return crypto.subtle.importKey("raw", q, { name: "ECDSA", namedCurve: "P-" + ec[1] }, false, ["verify"])
          .then(function (k) { return crypto.subtle.verify({ name: "ECDSA", hash: ec[1] === "256" ? "SHA-256" : "SHA-384" }, k, raw, blob); });
      }
      return Promise.reject(new Error("Key type " + type + " is not supported here. Use an ed25519, RSA or ECDSA key."));
    });
  }
  function kcGitHubKeys(gidOrLogin) {
    var who = typeof gidOrLogin === "number" ? fetchJSON("https://api.github.com/user/" + gidOrLogin) : Promise.resolve({ login: gidOrLogin });
    return who.then(function (u) {
      return fetchJSON("https://api.github.com/users/" + encodeURIComponent(u.login) + "/ssh_signing_keys").then(function (keys) { return { login: u.login, keys: keys || [] }; });
    });
  }
  function kcChallenge(id) {
    var a = new Uint8Array(6); crypto.getRandomValues(a);
    var code = Array.prototype.map.call(a, function (b) { return "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]; }).join("");
    return "HOUND-ID PROOF " + id + " " + new Date().toISOString().slice(0, 16) + "Z " + code.slice(0, 3) + "-" + code.slice(3);
  }
  /* Who: a staff card, or a plain GitHub login (to try the check before any card exists) */
  function kcProve(who, challenge, sigText) {
    var s;
    try { s = kcParseSig(sigText); } catch (e) { return Promise.reject(e); }
    if (s.ns !== KC_NS) return Promise.reject(new Error('The signature was made for "' + s.ns + '", not "' + KC_NS + '". Use -n ' + KC_NS + "."));
    var card = who.card ? who : null;
    return Promise.all([kcFingerprint(s.pub), kcVerifySig(s, challenge), kcGitHubKeys(card ? card.github_id : who.login)]).then(function (res) {
      var fp = res[0], ok = res[1], gh = res[2], b = kcB64(s.pub);
      var onGitHub = gh.keys.some(function (k) { return String(k.key || "").split(/\s+/)[1] === b; });
      if (!ok) throw new Error("The signature does not match this challenge. Sign the exact text shown, with no extra line break.");
      if (card && card.ssh_key && card.ssh_key !== fp) throw new Error("Signed with " + fp + ", but this card pins " + card.ssh_key + ".");
      if (!onGitHub && !(card && card.ssh_key)) throw new Error("The key " + fp + " is not a signing key on GitHub account " + gh.login + ". Add it under Settings → SSH and GPG keys → New SSH key → Signing key.");
      return { fp: fp, login: gh.login, pinned: !!(card && card.ssh_key), onGitHub: onGitHub };
    });
  }

  /* The proof panel: a checker issues a challenge, the holder signs it and sends back the signature */
  function kcProofHtml(id) {
    return '<div class="kc-proof">' +
      '<div class="tabs" role="tablist"><button role="tab" class="on" data-kt="check" aria-selected="true">Check someone</button><button role="tab" data-kt="sign" aria-selected="false">Prove it\'s me</button></div>' +
      '<div class="kt" data-kp="check">' +
        '<p class="sub">Ask the person for their Hound ID, give them the challenge below, and paste back the signature they send you. Only the holder of the card\'s SSH signing key can make it.</p>' +
        '<div class="toolbar"><input class="field" id="kcWho" value="' + esc(id || "") + '" placeholder="Hound ID (HND-0001) or GitHub name" aria-label="Hound ID or GitHub name"><button class="btn small" id="kcNew">New challenge</button></div>' +
        '<pre class="code" id="kcCh" data-copy></pre>' +
        '<textarea class="field" id="kcSig" rows="6" spellcheck="false" aria-label="Signature" placeholder="-----BEGIN SSH SIGNATURE-----&#10;...&#10;-----END SSH SIGNATURE-----"></textarea>' +
        '<div class="toolbar"><button class="btn small primary" id="kcCheck">Check signature</button><span id="kcRes" aria-live="polite"></span></div>' +
      "</div>" +
      '<div class="kt" data-kp="sign" hidden>' +
        '<p class="sub">Paste the challenge you were given. Copy the command for your system, run it, and send back everything it prints. Your private key never leaves your computer.</p>' +
        '<input class="field grow" id="kcIn" placeholder="HOUND-ID PROOF HND-0001 …" aria-label="Challenge">' +
        '<div class="label">Linux, macOS, Git Bash</div><pre class="code" id="kcCmdU" data-copy></pre>' +
        '<div class="label">Windows PowerShell</div><pre class="code" id="kcCmdW" data-copy></pre>' +
        '<p class="sub">Use your own key file if it is not <code>id_ed25519</code>. The key must be added on GitHub as a <b>signing key</b> (Settings → SSH and GPG keys → New SSH key → Key type: Signing Key). Guide: <a href="#/guides/hp-gde-009">HP-GDE-009</a>.</p>' +
      "</div></div>";
  }
  function kcProofBind(staff, keys) {
    var ch = "";
    function fresh() {
      var w = $("#kcWho").value.trim();
      ch = kcChallenge(w ? w.toUpperCase().indexOf("HND-") === 0 ? w.toUpperCase() : "@" + w : "HND-0000");
      $("#kcCh").textContent = ch; $("#kcRes").innerHTML = "";
    }
    $$(".kc-proof [data-kt]").forEach(function (b) {
      b.addEventListener("click", function () {
        $$(".kc-proof [data-kt]").forEach(function (x) { var on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-selected", String(on)); });
        $$(".kc-proof .kt").forEach(function (p) { p.hidden = p.getAttribute("data-kp") !== b.getAttribute("data-kt"); });
      });
    });
    $("#kcNew").addEventListener("click", fresh);
    $("#kcWho").addEventListener("change", fresh);
    fresh();
    $("#kcCheck").addEventListener("click", function () {
      var w = $("#kcWho").value.trim(), out = $("#kcRes"), card = null;
      if (!w) { out.innerHTML = '<span class="status bad">Enter a Hound ID or GitHub name</span>'; return; }
      if (/^HND-\d+$/i.test(w)) {
        card = staff.filter(function (x) { return x.id.toUpperCase() === w.toUpperCase(); })[0];
        if (!card) { out.innerHTML = '<span class="status bad">No staff card ' + esc(w) + "</span>"; return; }
        if (card.status === "revoked") { out.innerHTML = '<span class="status bad">' + esc(card.id) + " is revoked</span>"; return; }
      }
      if (!(window.crypto && crypto.subtle)) { out.innerHTML = vBadge("unsupported"); return; }
      out.innerHTML = vBadge("wait");
      Promise.all([card ? verifyRecord(card, keys) : Promise.resolve("ok"), kcProve(card || { login: w.replace(/^@/, "") }, ch, $("#kcSig").value)]).then(function (r) {
        if (r[0] !== "ok") { out.innerHTML = '<span class="status bad">The card itself failed its check (' + esc((VSTATE[r[0]] || [r[0]])[0]) + ")</span>"; return; }
        var p = r[1];
        out.innerHTML = '<span class="status done">' + (card ? esc(card.id) + " · " + esc(card.card) + " · proven" : "Controls GitHub account " + esc(p.login) + " (not a staff card)") + "</span>" +
          ' <span class="sub">Key ' + esc(p.fp) + (p.pinned ? " (pinned on the card)" : " (signing key on GitHub " + esc(p.login) + ")") + "</span>";
        status("Hound ID proof checked");
      }, function (e) { out.innerHTML = '<span class="status bad">Not proven</span> <span class="sub">' + esc(e && e.message || "Check failed") + "</span>"; });
    });
    function cmds() {
      var c = $("#kcIn").value.trim().replace(/'/g, ""), q = c || "PASTE-THE-CHALLENGE";
      $("#kcCmdU").textContent = "printf '%s' '" + q + "' | ssh-keygen -Y sign -n " + KC_NS + " -f ~/.ssh/id_ed25519";
      $("#kcCmdW").textContent = "Set-Content -NoNewline -Path challenge.txt -Value '" + q + "'; ssh-keygen -Y sign -n " + KC_NS + " -f $HOME\\.ssh\\id_ed25519 challenge.txt; Get-Content challenge.txt.sig";
    }
    $("#kcIn").addEventListener("input", cmds); cmds();
  }

  /* ---------------- Hound ID core (ADR 0021: GitHub is the login) ----------------
     The website has no sign-in. These helpers are shared by the Hound ID lookup (19i-hid.js), the Verify page and the
     Library: the access rules per card (config.signin.access, ADR 0011), staff card signature checks, certificates and
     the clearance level overview. Restricted documents and contract claims are handled by GitHub itself. */
  var siV = {};
  function siCfg() { return cfg.signin || {}; }
  function siVerify(card) {
    siV[card.id] = "wait";
    loadLocal("records-key").then(function (k) { return verifyRecord(card, (k && k.keys) || []); }).then(function (r) {
      siV[card.id] = r; siBadge();
      if (r === "ok" || r === "unsupported") { if (currentView === "profile") route(); }
    });
  }
  function siAccess(lvl, areas) {
    var levels = siCfg().access || [], got = [], not = [];
    levels.forEach(function (L) { (+String(L.card).slice(2) <= lvl ? got : not).push(L); });
    function item(it, open) {
      if (it.area != null) {
        var a = areas[it.area]; if (!a) return "";
        /* Information only: the documents themselves open from the Library */
        return '<li class="ax-doc"><span class="ax-t">' + esc(a.title) + " documents</span></li>";
      }
      return '<li><span class="ax-t">' + esc(it.t) + "</span>" + (it.s ? '<em class="ax-s">' + esc(it.s) + "</em>" : "") + "</li>";
    }
    function group(L, open, n) {
      var lv = KC_LV[L.card] || KC_LV.LV2;
      return '<section class="ax-lv" style="--hk:' + lv[1] + "; --n:" + n + '"><header><i>' + esc(L.card) + "</i><b>" + esc(lv[0]) + "</b>" +
        (open ? "" : "<small>Needs " + esc(L.card) + "</small>") + "</header><ul>" + L.items.map(function (it) { return item(it, open); }).join("") + "</ul></section>";
    }
    var next = not[0];
    return '<div class="ax">' +
      '<div class="ax-col ax-ok"><div class="ax-head"><span class="ax-ico" aria-hidden="true"></span><b>Access granted</b><small>Level ' + lvl + " clearance · " + plural(got.reduce(function (n, L) { return n + L.items.length; }, 0), "right") + "</small></div>" +
        got.slice().reverse().map(function (L, n) { return group(L, true, n); }).join("") + "</div>" +
      '<div class="ax-col ax-no"><div class="ax-head"><span class="ax-ico" aria-hidden="true"></span><b>Access restricted</b><small>' + (not.length ? "Opens with a higher card" : "Nothing: you hold the highest card") + "</small></div>" +
        (not.length ? not.map(function (L, n) { return group(L, false, n); }).join("") : '<p class="sub">Every level is open to you.</p>') +
        (next ? '<p class="ax-how">' + (lvl < 3 ? "A completed contract earns <b>LV3</b>; higher cards come with a department. " : "Higher cards come with a department role. ") + 'How cards are issued: <a href="#/guides/hp-gde-009">Grades, Records and Hound IDs</a>. Not sure where you fit? <a href="#/guides/hp-gde-017">Can I Contribute?</a></p>' : "") + "</div>" +
      "</div>" +
      '<p class="sub ax-note">GitHub decides what you can read in the restricted areas, through your teams; your card shows what your clearance should open. Restricted documents open from the <a href="#/docs/library">Library</a>. Items marked with a date or <em>Planned</em> arrive with the session browser and the API server (<a href="#/docs/adr-0011">ADR 0011</a>).</p>';
  }
  function siCerts(c) {
    var mine = ((data.certificates && data.certificates.certificates) || []).filter(function (x) { return !c.guest && x.github_id === c.github_id; });
    if (!mine.length) return "";
    return '<section class="si-certs"><div class="label">Your certificates</div><div class="cert-list">' + mine.slice().reverse().map(function (x, n) {
      return '<a class="cert-card' + (x.status === "revoked" ? " revoked" : "") + '" style="--i:' + n + "; --hk:" + (KC_LV[x.clearance] || KC_LV.LV3)[1] + '" href="#/verify/' + esc(x.id) + '"><small>' + esc(x.id) + " · " + esc(fmtDate(x.issued)) + "</small><b>Certificate of Service</b><span>" + plural(x.records.length, "contract") + " · grade " + esc(x.grade || "–") + "</span></a>";
    }).join("") + "</div></section>";
  }
  var SI_LV_INFO = {
    LV0: "Banned: cannot claim contracts or join sessions, on any linked account.", LV1: "Everyone: read every section and look up any Hound ID.", LV2: "Every GitHub account: your Hound ID, claiming contracts on GitHub.", LV3: "Contractors: Staff documents on GitHub.",
    LV4: "Quality: reviews and testing.", LV5: "Development: Leads documents, site and contract data.", LV6: "Administration: moderation, Administration documents.", LV7: "The owner: everything."
  };
  function siLevelsIntro() {
    var lv = ["LV0", "LV1", "LV2", "LV3", "LV4", "LV5", "LV6", "LV7"];
    return '<section class="si-levels"><div class="label">Clearance levels</div>' +
      '<ol class="si-how"><li><b>Your GitHub account is your Hound ID</b>: every account holds a member card, <b>LV2</b>.</li><li><b>Higher cards are earned:</b> a completed contract brings LV3; LV4 to LV6 come with a department. Each staff card is signed, so it cannot be faked.</li>' +
      '<li><b>GitHub guards the doors:</b> restricted documents live in private repositories, and GitHub opens each one to the team at its level. Guests the owner knows get a temporary team invitation; banned accounts are <b>LV0</b>.</li></ol>' +
      '<div class="si-lvrow">' + lv.map(function (l, k) {
        var n = +l.slice(2), spec = { id: n > 2 ? "HND-000" + n : ["REVOKED", "VISITOR", "MEMBER"][n], login: "agent", name: "Agent", github_id: 0, card: l, department: (KC_LV[l] || [""])[0], since: "", status: n === 0 ? "revoked" : "active" };
        return '<figure style="--k:' + k + '">' + keycard(spec, { specimen: true }) + "<figcaption><b>" + esc(l) + " · " + esc((KC_LV[l] || [""])[0]) + "</b>" + esc(SI_LV_INFO[l]) + "</figcaption></figure>";
      }).join("") + "</div>" +
      '<p class="sub">Full details: <a href="#/guides/hp-gde-009">Grades, Records and Hound IDs</a> · <a href="#/docs/adr-0011">ADR 0011</a></p></section>';
  }
  /* The top bar shows a proven Hound ID, or the way to look one up */
  function siBadge() { hidBadge(); }
  function viewProfile(who) {
    var v = $("#view");
    v.innerHTML = shell("Hound ID", "Profile", loading("Opening Hound ID"));
    Promise.all([loadLocal("staff"), loadLocal("records-key"), loadLocal("certificates")]).then(function () { if (currentView === "profile") hidView(who ? decodeURIComponent(who) : ""); });
  }

  /* ---------------- Storage helpers and top-bar messages ----------------
     Messages are a small list in the top bar, kept in this browser. The clearance gate, guest passes and the relay
     that used to live here were retired with Site 2.0.0 (ADR 0021). */
  function lsv(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, String(v)); } catch (e) { /* storage blocked: this visit only */ } return null; }
  function ssv(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, String(v)); } catch (e) { /* this page only */ } return null; }
  /* ---- Messages: a small list in the top bar, kept in this browser (clearance changes, guest passes, requests) ---- */
  /* Once you open the menu, each message shows a bar that runs out; when it does, the message clears itself */
  var MSG_KEY = "hp.msgs", MSG_LIFE = 20 * 1000;
  function msgAll() { try { return JSON.parse(lsv(MSG_KEY) || "[]") || []; } catch (e) { return []; } }
  function msgAdd(id, title, body, tone) {
    var all = msgAll(); if (all.some(function (x) { return x.id === id; })) return;
    all.unshift({ id: id, t: title, b: body, k: tone || "info", at: Date.now(), r: 0 });
    lsv(MSG_KEY, JSON.stringify(all.slice(0, 30))); msgDraw();
  }
  /* Clear messages whose timer has run out (the timer starts the first time the menu shows them) */
  setInterval(function () {
    var all = msgAll(), keep = all.filter(function (x) { return !x.s || Date.now() - x.s < MSG_LIFE; });
    if (keep.length !== all.length) { lsv(MSG_KEY, JSON.stringify(keep)); msgDraw(); }
  }, 1000);
  function msgAgo(t) { var s = Math.round((Date.now() - t) / 1000); return s < 60 ? "just now" : s < 3600 ? Math.floor(s / 60) + " min ago" : s < 86400 ? Math.floor(s / 3600) + " h ago" : fmtDate(new Date(t).toISOString().slice(0, 10)); }
  function msgDraw() {
    var b = $("#tbMsg"); if (!b) return;
    var all = msgAll(), n = all.filter(function (x) { return !x.r; }).length;
    b.querySelector(".tb-n").textContent = n > 9 ? "9+" : n || "";
    b.classList.toggle("unread", n > 0);
    b.setAttribute("aria-label", "Messages" + (n ? ", " + n + " unread" : ""));
    var menu = $("#msgMenu");
    if (menu && !menu.hidden) menu.innerHTML = '<div class="mm-head"><b>Messages</b>' + (all.length ? '<button type="button" id="mmClear">Clear all</button>' : "") + "</div>" +
      (all.length ? "<ul>" + all.map(function (x) {
        var left = x.s ? Math.max(0, MSG_LIFE - (Date.now() - x.s)) : MSG_LIFE;
        return '<li class="mm-' + esc(x.k) + (x.r ? "" : " new") + '"><i aria-hidden="true"></i><div><b>' + esc(x.t) + "</b><p>" + esc(x.b) + "</p><small>" + esc(msgAgo(x.at)) + "</small></div>" +
          '<span class="mm-bar" aria-hidden="true"><em style="--f:' + (left / MSG_LIFE).toFixed(3) + "; --t:" + left + 'ms"></em></span></li>';
      }).join("") + "</ul>" : '<p class="mm-none">No messages yet.</p>');
    var c = $("#mmClear"); if (c) c.onclick = function (e) { e.stopPropagation(); lsv(MSG_KEY, "[]"); msgDraw(); };
  }
  function msgToggle(open) {
    var menu = $("#msgMenu"), b = $("#tbMsg"); if (!menu || !b) return;
    if (open == null) open = menu.hidden;
    menu.hidden = !open; b.setAttribute("aria-expanded", String(open));
    if (open) { var all = msgAll(), now = Date.now(); all.forEach(function (x) { x.r = 1; if (!x.s) x.s = now; }); lsv(MSG_KEY, JSON.stringify(all)); msgDraw(); setTimeout(function () { var bb = $("#tbMsg"); if (bb) { bb.querySelector(".tb-n").textContent = ""; bb.classList.remove("unread"); } }, 600); blip(); }
  }
  /* The top bar: messages, then the gear (Profile details), then the access credential */
  function tbMount() {
    if ($("#tbId")) return true;
    var keys = $("#keys"); if (!keys) return false;
    keys.insertAdjacentHTML("beforebegin", '<div class="tb-id" id="tbId">' +
      '<div class="tb-wrap"><button type="button" class="tb-btn" id="tbMsg" aria-haspopup="true" aria-expanded="false" title="Messages"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h17v11h-17z"/><path d="M3.5 7l8.5 6.5L20.5 7"/></svg><span class="tb-n"></span></button><div class="msg-menu" id="msgMenu" hidden></div></div>' +
      '<a class="tb-btn tb-prof" id="tbGear" href="#/profile" title="View Profile"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M5.5 18.5l1.9-1.9M16.6 7.4l1.9-1.9"/><circle cx="12" cy="12" r="6.6"/></svg><span>View Profile</span></a>' +
      '<div class="si-badge" id="siBadge" role="status"></div></div>');
    $("#tbMsg").addEventListener("click", function (e) { e.stopPropagation(); msgToggle(); });
    document.addEventListener("click", function (e) { var m = $("#msgMenu"); if (m && !m.hidden && !m.contains(e.target)) msgToggle(false); });
    document.addEventListener("keydown", function (e) { var m = $("#msgMenu"); if (e.key === "Escape" && m && !m.hidden) { e.stopPropagation(); msgToggle(false); $("#tbMsg").focus(); } }, true);
    msgDraw();
    return true;
  }

  /* ---------------- Handbook previews ----------------
     Hovering or focusing any button that links to a Handbook document shows a small preview of that sheet, as wide
     as the button: its code, type, title and summary. The Handbook is the source of truth, so buttons point there. */
  var hbpT = null, HBP_SEL = 'a.btn[href^="#/' + 'guides/hp-"], a.hb-link';
  function hbpFor(el) {
    var m = /#\/guides\/(hp-(?:gde|pol|sop)-\d{3})/.exec(el.getAttribute("href") || "");
    var list = (data.guides && data.guides.guides) || [];
    return m && list.filter(function (g) { return g.id === m[1]; })[0];
  }
  function hbpShow(el) {
    var g = hbpFor(el); if (!g) return;
    hbpHide(true);
    var r = el.getBoundingClientRect(), w = Math.max(r.width, 200);
    document.body.insertAdjacentHTML("beforeend", '<div class="hbp t-' + esc(g.type.toLowerCase()) + '" id="hbp" role="tooltip"><span class="hbp-top"><b>' + esc(g.code) + "</b><i>" + esc(g.type) + " · v" + esc(g.version) + '</i></span><span class="hbp-t">' + esc(g.title) + '</span><span class="hbp-s">' + esc(g.summary) + '</span><span class="hbp-go">Open in the Handbook →</span></div>');
    var p = $("#hbp"), left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8), below = r.bottom + 10 + 170 < window.innerHeight;
    p.style.width = w + "px"; p.style.left = left + "px";
    if (below) p.style.top = (r.bottom + 8) + "px"; else { p.style.top = (r.top - 8) + "px"; p.classList.add("up"); }
  }
  function hbpHide(now) { clearTimeout(hbpT); var p = $("#hbp"); if (!p) return; if (now || !opts.motion) { p.remove(); return; } p.classList.add("out"); setTimeout(function () { if (p.parentNode) p.remove(); }, 160); }
  function hbpTarget(e) { var t = e.target && e.target.closest ? e.target.closest(HBP_SEL) : null; return t && hbpFor(t) ? t : null; }
  document.addEventListener("mouseover", function (e) { var t = hbpTarget(e); if (!t) return; clearTimeout(hbpT); hbpT = setTimeout(function () { hbpShow(t); }, 180); });
  document.addEventListener("mouseout", function (e) { if (hbpTarget(e)) { clearTimeout(hbpT); hbpHide(); } });
  document.addEventListener("focusin", function (e) { var t = hbpTarget(e); if (t) hbpShow(t); });
  document.addEventListener("focusout", function (e) { if (hbpTarget(e)) hbpHide(); });
  window.addEventListener("hashchange", function () { hbpHide(true); });
  document.addEventListener("scroll", function () { hbpHide(true); }, true);

  /* ---------------- Hound ID by GitHub username (ADR 0021: GitHub is the login) ----------------
     The site runs no sign-in and keeps no server. It looks people up by their public GitHub account and shows their
     card (a signed staff card, the owner card named in the site's configuration, or a member card), their certificates
     and their contracts. A looked-up card is NOT proof of who is looking: anyone can look up anyone, so every card says
     "Not proven". Proof is a signature: the person signs a one-time challenge with an SSH signing key on their GitHub account
     (ADR 0017 section 1), the browser checks it against GitHub's public key list, and only then does the top bar show their
     card, for this tab. Claims and restricted documents happen on GitHub, which checks the account itself. */
  var HID_KEY = "hp.hid.proof";
  try { localStorage.removeItem("hp.hid"); } catch (e) { /* the old unproven "This is me" from Site 2.0.0 */ }
  function hidMe() { try { var u = JSON.parse(sessionStorage.getItem(HID_KEY) || "null"); return u && u.login && u.exp > Date.now() ? u : null; } catch (e) { return null; } }
  function hidSetMe(u) {
    try { if (u) sessionStorage.setItem(HID_KEY, JSON.stringify({ id: u.id, login: u.login, name: u.name || "", avatar: u.avatar || "", fp: u.fp, via: u.via || "", exp: u.exp || Date.now() + 8 * 3600 * 1000 })); else sessionStorage.removeItem(HID_KEY); } catch (e) { /* storage blocked: this page only */ }
    siBadge();
  }
  /* GitHub's public profile of one account (cached for an hour per tab) */
  function hidUser(login) {
    return gh("/users/" + encodeURIComponent(login), 60).then(function (u) {
      if (!u || !u.login) throw new Error("No such GitHub account");
      return { id: u.id, login: u.login, name: u.name || "", avatar: u.avatar_url, type: u.type };
    });
  }
  /* A person's card: their active staff card once its signature checks out, the owner card, or a member card (LV2) */
  function hidCard(u) {
    if (!u) return null;
    var staff = (data.staff && data.staff.staff) || [];
    var s = staff.filter(function (x) { return x.github_id === u.id && x.status === "active"; })[0];
    if (s) {
      var v = siV[s.id];
      if (!v) siVerify(s);
      else if (v === "ok" || v === "unsupported") return Object.assign({}, s, { avatar: u.avatar, name: s.name || u.name, unchecked: v === "unsupported" });
    }
    if (String(u.id) === String(siCfg().owner || ""))
      return { id: "OWNER", login: u.login, name: u.name, github_id: u.id, avatar: u.avatar, card: "LV7", department: "Administration", since: "", status: "active", owner: true };
    return { id: "MEMBER", login: u.login, name: u.name, github_id: u.id, avatar: u.avatar, card: "LV2", department: "Member", since: "", status: "active", member: true };
  }
  /* The top bar: the remembered person's card, or a way to look yourself up */
  function hidBadge() {
    if (!tbMount()) return;
    var b = $("#siBadge"), me = hidMe(), c = me ? hidCard(me) : null, lv = c ? KC_LV[c.card] || KC_LV.LV2 : null;
    var pl = !c && typeof siPlayers === "function" ? siPlayers()[0] : null;
    b.style.setProperty("--hk", lv ? lv[1] : "var(--jo)");
    $("#tbId").style.setProperty("--hk", lv ? lv[1] : "var(--jo)");
    b.innerHTML = c
      ? '<span class="sb-pic"><img src="' + esc(kcPhoto(c)) + '" alt="" referrerpolicy="no-referrer" data-err="remove"></span>' +
        '<span class="sb-txt"><b>' + esc(c.name || c.login) + "</b><small>" + (me.via === "github" ? "Signed in" : "Proven") + " · " + esc(lv[0]) + "</small></span>" +
        '<span class="sb-lv"><small>LV</small>' + esc(String(c.card).slice(2)) + "</span>"
      : pl ? '<span class="sb-pic id">' + (pl.p === "steam" ? "ST" : "DC") + '</span><span class="sb-txt"><b>' + esc(siLabel(pl)) + "</b><small>Signed in · " + esc(SI_PROV[pl.p].t) + "</small></span>"
      : '<span class="sb-pic id">ID</span><span class="sb-txt"><b>Hound ID</b><small>' + (siAuth() ? "Sign in · look up" : "Look up · prove it\'s you") + "</small></span>";
    b.classList.toggle("in", !!c); b.classList.remove("guest");
    b.setAttribute("aria-label", c ? (me.via === "github" ? "Signed in: Hound ID of " : "Proven Hound ID of ") + (c.name || c.login) + ", " + c.card : pl ? "Signed in with " + SI_PROV[pl.p].t + " as " + siLabel(pl) : "Hound ID: sign in, look up a card or prove it is you");
  }
  /* Contracts that name this person on GitHub: working on (assigned) or completed (closed while assigned) */
  function hidContracts(login) {
    var me = String(login).toLowerCase();
    return (data.issues || []).filter(function (c) { return (c.by || []).some(function (b) { return String(b).toLowerCase() === me; }); });
  }
  function hidContractList(list) {
    if (!list.length) return '<p class="sub">No contracts yet. Pick one on the <a href="#/contribute">contract board</a> and comment <code>/claim</code> on its GitHub issue.</p>';
    return '<ul class="hid-cons">' + list.map(function (c) {
      return '<li class="st-' + esc(c.status) + '"><a href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer"><b>' + esc(c.id) + "</b>" + esc(c.title) + "</a><em>" + (c.status === "done" ? "Completed" : c.status === "review" ? "In review" : "Working on it") + "</em></li>";
    }).join("") + "</ul>";
  }
  /* The profile: one person's Hound ID, or the lookup when nobody is named */
  function hidView(login) {
    var me = hidMe();
    if (!login && me) login = me.login;
    $("#vb").innerHTML = loading(login ? "Looking up " + login + " on GitHub" : "Opening Hound ID");
    if (!login) { hidLookup(); return; }
    Promise.all([hidUser(login), loadContracts().then(null, function () { return null; })]).then(function (res) {
      if (currentView !== "profile") return;
      var u = res[0], c = hidCard(u), mine = !!(me && String(me.id) === String(u.id)), lvl = +String(c.card).slice(2);
      var proof = mine ? (me.via === "github" ? '<p class="hid-proof ok"><b>Signed in with GitHub</b> in this tab. <button type="button" class="linkish" id="hidForget">Sign out</button></p>'
          : '<p class="hid-proof ok"><b>Proven in this tab</b> with signing key ' + esc(me.fp) + '. <button type="button" class="linkish" id="hidForget">End</button></p>')
        : '<p class="hid-proof"><b>Not proven.</b> Anyone can look up any GitHub account, so this card says nothing about who is looking at it.</p>';
      var cardLine = c.owner ? "Owner card, as named in this site's configuration." : c.member ? 'Member card: anyone with a GitHub account. Staff cards are issued by Administration (<a href="#/guides/hp-gde-009">how</a>).' : 'Signed staff card <a href="#/verify/' + esc(c.id) + '">' + esc(c.id) + "</a>, checked against the published records key.";
      $("#vb").innerHTML =
        '<div class="kc-profile">' + keycard(c, { big: true }) +
        '<div class="kc-side"><dl class="kc-facts">' +
          '<div><dt>GitHub</dt><dd><a href="https://github.com/' + encodeURIComponent(u.login) + '" target="_blank" rel="noopener noreferrer">' + esc(u.login) + "</a> · account #" + esc(u.id) + "</dd></div>" +
          "<div><dt>Card</dt><dd>" + cardLine + "</dd></div>" +
          "<div><dt>Contracts</dt><dd>" + hidContractList(hidContracts(u.login)) + "</dd></div></dl>" + proof +
          '<div class="toolbar hid-act">' + (mine ? "" : (siAuth() ? '<a class="btn primary" href="#/signin">Sign in with GitHub</a>' : "") + '<button type="button" class="btn' + (siAuth() ? "" : " primary") + '" id="hidProve">Prove it\'s you</button>') +
          '<button type="button" class="btn" id="hidOther">Look up someone else</button></div>' +
          '<div id="hidProofBox" hidden></div>' +
        "</div></div>" +
        siCerts(c) + hidAccess(lvl);
      var keysP = loadLocal("records-key");
      if (!c.member && !c.owner) keysP.then(function (k) { var issued = ((data.staff && data.staff.staff) || []).filter(function (x) { return x.id === c.id; })[0] || c; /* check the card as issued: the copy shown has extra fields (avatar, name) that were never signed */ if (k && k.keys && k.keys.length) markVerified([issued], k.keys); });
      else $$('.kc-profile [data-rid] .vs').forEach(function (el) { el.innerHTML = '<span class="status ' + (c.owner ? "done" : "planned") + '">' + (c.owner ? "Owner" : "Member") + "</span>"; });
      var pb = $("#hidProve"); if (pb) pb.addEventListener("click", function () { pb.disabled = true; hidProveOpen(u); });
      var fb = $("#hidForget"); if (fb) fb.addEventListener("click", function () { hidSetMe(null); status(me.via === "github" ? "Signed out" : "Proof ended in this tab"); hidView(u.login); });
      $("#hidOther").addEventListener("click", function () { hidLookup(); });
      if (location.hash.replace(/^#\/?/, "") !== "profile/" + u.login) history.replaceState(null, "", "#/profile/" + encodeURIComponent(u.login));
    }, function (e) {
      if (currentView !== "profile") return;
      hidLookup(e && /404/.test(String(e.message)) ? "There is no GitHub account called " + login + "." : "Could not reach GitHub. Try again in a minute.", login);
    });
  }
  function hidLookup(err, value) {
    $("#vb").innerHTML =
      '<div class="kc-profile">' + keycard(KC_SPECIMEN, { big: true, specimen: true }) +
      '<div class="si-intro"><h3>Your Hound ID</h3>' +
        "<p>Your Hound ID is your GitHub account. Type a GitHub username to see its card, certificates and contracts. To show that a card is yours, " + (siAuth() ? "<b>sign in</b>, or open it and choose <b>Prove it's you</b>." : "open it and choose <b>Prove it's you</b>.") + "</p>" +
        (siAuth() ? '<div class="toolbar"><a class="btn primary" href="#/signin">Sign in</a></div>' : "") +
        '<form class="hid-form" id="hidForm"><label><span>GitHub username</span><input id="hidName" type="text" maxlength="39" autocomplete="username" spellcheck="false" autocapitalize="off" placeholder="your-github-name" value="' + esc(value || "") + '"></label>' +

        '<p class="ga-msg" id="hidMsg" aria-live="polite">' + esc(err || "") + '</p><div class="toolbar"><button class="btn primary" type="submit">Look up</button>' +
        '<a class="btn" href="https://github.com/signup" target="_blank" rel="noopener noreferrer">No GitHub account? Create one</a></div></form>' +
        '<p class="sub">How it works and what is kept: <a href="#/docs/signin">Hound ID</a> · <a href="#/docs/privacy">privacy</a></p></div></div>' + siLevelsIntro();
    var f = $("#hidForm"), inp = $("#hidName");
    if (inp && !value) inp.focus();
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var n = String(inp.value || "").trim().replace(/^@/, "");
      if (!/^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(n)) { $("#hidMsg").textContent = "That is not a GitHub username: letters, digits and single hyphens, up to 39 characters."; inp.focus(); return; }
      $("#hidMsg").textContent = "Looking up " + n + "…";
      hidUser(n).then(function (u) {
        location.hash = "#/profile/" + encodeURIComponent(u.login);
      }, function (er) { $("#hidMsg").textContent = er && /404/.test(String(er.message)) ? "There is no GitHub account called " + n + "." : "Could not reach GitHub. Try again in a minute."; });
    });
  }
  /* What each card opens: the rights from ADR 0011 (config.signin.access), restricted areas as their GitHub repositories */
  function hidAccess(lvl) {
    var areas = siCfg().areas || [];
    return siAccess(lvl, areas).replace(/<p class="sub ax-note">[\s\S]*?<\/p>/, "") +
      '<p class="sub ax-note">GitHub decides who can read the restricted documents, through the teams of the Hound-Protocol organization: ' +
      areas.map(function (a) { return '<a href="https://github.com/' + esc(a.repo) + '" target="_blank" rel="noopener noreferrer">' + esc(a.title) + "</a> (" + esc(a.card) + ")"; }).join(" · ") + ".</p>";
  }
  /* Prove it's you: sign a one-time challenge with an SSH signing key on this GitHub account (ADR 0017 section 1).
     The private key never leaves the person's computer; the browser checks the signature against GitHub's public list. */
  function hidProveOpen(u) {
    var box = $("#hidProofBox"); if (!box) return;
    var ch = kcChallenge("@" + u.login);
    var qc = ch.replace(/'/g, "");
    box.hidden = false;
    box.innerHTML = '<div class="hid-pbox"><div class="label">1 · Your challenge (valid in this tab only)</div><pre class="code" data-copy>' + esc(ch) + "</pre>" +
      '<div class="label">2 · Sign it on your computer</div><p class="sub">Linux, macOS, Git Bash:</p><pre class="code" data-copy>' + esc("printf '%s' '" + qc + "' | ssh-keygen -Y sign -n " + KC_NS + " -f ~/.ssh/id_ed25519") + "</pre>" +
      '<p class="sub">Windows PowerShell:</p><pre class="code" data-copy>' + esc("Set-Content -NoNewline -Path challenge.txt -Value '" + qc + "'; ssh-keygen -Y sign -n " + KC_NS + " -f $HOME\\.ssh\\id_ed25519 challenge.txt; Get-Content challenge.txt.sig") + "</pre>" +
      '<p class="sub">The key must be on your GitHub account as a <b>signing key</b>: Settings → SSH and GPG keys → New SSH key → Key type: Signing Key (<a href="#/guides/hp-gde-009">guide</a>). Use your own key file if it is not <code>id_ed25519</code>.</p>' +
      '<div class="label">3 · Paste everything it printed</div><textarea class="field" id="hidSig" rows="6" spellcheck="false" aria-label="Signature" placeholder="-----BEGIN SSH SIGNATURE-----&#10;...&#10;-----END SSH SIGNATURE-----"></textarea>' +
      '<div class="toolbar"><button class="btn primary" id="hidCheck">Check and prove</button><span id="hidRes" aria-live="polite"></span></div></div>';
    if (typeof wireCopy === "function") wireCopy(box);
    $("#hidCheck").addEventListener("click", function () {
      var out = $("#hidRes");
      if (!(window.crypto && crypto.subtle)) { out.innerHTML = '<span class="status bad">This browser cannot check signatures</span>'; return; }
      out.innerHTML = '<span class="status planned">Checking with GitHub…</span>';
      kcProve({ login: u.login }, ch, $("#hidSig").value).then(function (p) {
        if (String(p.login).toLowerCase() !== String(u.login).toLowerCase()) throw new Error("The key belongs to " + p.login + ".");
        hidSetMe(Object.assign({}, u, { fp: p.fp })); status("Proven: " + u.login); blip("go");
        hidView(u.login);
      }).then(null, function (e) { out.innerHTML = '<span class="status bad">Not proven</span> <span class="sub">' + esc(e && e.message || "Check failed") + "</span>"; });
    });
    var ta = $("#hidSig"); if (ta) ta.focus();
  }

  /* ---------------- Sign-in (ADR 0022) ----------------
     The hp-auth Worker (tools/hp-auth) confirms a GitHub, Discord or Steam account and sends the visitor back to
     #/signin/<pass>: base64url(JSON) "." base64url(Ed25519 signature). This tab checks the signature against
     config signin.auth.passKey, the one-time number it sent (n) and the expiry, then keeps the pass in session storage
     only. GitHub is the Hound ID (contributor features); Steam and Discord are player identities and open nothing on
     the contributor side. No token ever reaches the site. */
  var SI_PROV = {
    github: { t: "GitHub", s: "Your Hound ID: your card in the top bar. Contracts are still claimed on GitHub." },
    steam: { t: "Steam", s: "Player identity, for sessions and the server browser later. Opens nothing for contributors." },
    discord: { t: "Discord", s: "Community identity. Opens nothing for contributors." }
  };
  var SI_N = "hp.signin.n", SI_R = "hp.signin.r", SI_PASS = "hp.pass.";
  function siAuth() { var a = siCfg().auth || {}; return a.url && a.passKey ? a : null; }
  function siStore(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }
  function siRead(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function b64urlBytes(s) { return b64bytes(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4)); }
  function maskSteam(id) { id = String(id || ""); return id.length > 8 ? id.slice(0, 4) + "..." + id.slice(-4) : id; }
  /* A player identity (Steam or Discord) held in this tab, or null */
  function siPlayer(p) {
    try { var x = JSON.parse(siRead(SI_PASS + p) || "null"); return x && x.exp * 1000 > Date.now() ? x : null; } catch (e) { return null; }
  }
  function siPlayers() { return ["steam", "discord"].map(siPlayer).filter(Boolean); }
  function siLabel(x) { return x.p === "steam" ? (x.name || "Steam " + maskSteam(x.id)) : (x.name || x.login || "Discord"); }
  /* Begin: remember where to come back to and a one-time number, then go to the Worker */
  function siStart(p, ret) {
    var a = siAuth(); if (!a || !SI_PROV[p]) return;
    var r = new Uint8Array(24); crypto.getRandomValues(r);
    var n = btoa(String.fromCharCode.apply(null, r)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    siStore(SI_N, n); siStore(SI_R, /^#\/[A-Za-z0-9/_.-]*$/.test(ret || "") ? ret : "#/profile");
    blip("go");
    location.href = String(a.url).replace(/\/+$/, "") + "/start/" + p + "?n=" + encodeURIComponent(n);
  }
  /* Check a pass from the Worker; resolves to its contents or rejects with a reason for the visitor */
  function siCheck(pass) {
    var a = siAuth();
    if (!a) return Promise.reject(new Error("Sign-in is not set up on this site yet."));
    if (!(window.crypto && crypto.subtle && window.TextEncoder)) return Promise.reject(new Error("This browser cannot check sign-in passes. Try a current Chrome, Edge, Firefox or Safari."));
    var m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{86})$/.exec(pass || "");
    if (!m) return Promise.reject(new Error("That sign-in answer is damaged. Try again."));
    return crypto.subtle.importKey("raw", b64bytes(a.passKey), { name: "Ed25519" }, false, ["verify"]).then(function (key) {
      return crypto.subtle.verify({ name: "Ed25519" }, key, b64urlBytes(m[2]), new TextEncoder().encode(m[1]));
    }).then(function (ok) {
      if (!ok) throw new Error("That sign-in answer was not signed by our sign-in service.");
      var x = JSON.parse(new TextDecoder().decode(b64urlBytes(m[1]))), now = Date.now() / 1000;
      if (x.v !== 1 || !SI_PROV[x.p] || !x.id) throw new Error("That sign-in answer is in a format this page does not know. Reload and try again.");
      if (!x.n || x.n !== siRead(SI_N)) throw new Error("This sign-in was not started in this tab, so it was not accepted. Start it here.");
      if (!(x.exp > now) || x.iat > now + 300) throw new Error("That sign-in has expired. Try again.");
      return x;
    }, function (e) {
      if (e && e.message && /signed|format|started|expired/.test(e.message)) throw e;
      throw new Error(e && (e.name === "NotSupportedError" || e.name === "TypeError") ? "This browser cannot check sign-in passes. Try a current Chrome, Edge, Firefox or Safari." : "That sign-in answer could not be checked. Try again.");
    });
  }
  /* Keep a checked pass for this tab: GitHub becomes the Hound ID in the top bar, Steam and Discord are kept beside it */
  function siKeep(x) {
    siStore(SI_N, null);
    if (x.p === "github") hidSetMe({ id: +x.id, login: x.login, name: x.name, avatar: x.avatar, fp: "GitHub sign-in", via: "github", exp: x.exp * 1000 });
    else { siStore(SI_PASS + x.p, JSON.stringify({ p: x.p, id: x.id, login: x.login || "", name: x.name || "", exp: x.exp })); siBadge(); }
  }
  function siSignOut(p) {
    if (p === "github") { var me = hidMe(); if (me && me.via === "github") hidSetMe(null); }
    else { siStore(SI_PASS + p, null); siBadge(); }
  }
  var SI_ERR = {
    denied: "Sign-in was cancelled. Nothing was shared.",
    expired: "The sign-in took too long or was started in another tab or browser. Try again.",
    failed: "The account could not be confirmed. Try again in a minute.",
    setup: "This sign-in option is not switched on yet."
  };
  function viewSignin(arg) {
    var v = $("#view");
    v.innerHTML = shell("Hound ID", "Sign in", loading("Checking"));
    if (arg && arg.charAt(0) !== "!") {
      siCheck(decodeURIComponent(arg)).then(function (x) {
        siKeep(x);
        status("Signed in with " + SI_PROV[x.p].t); blip("go");
        var r = siRead(SI_R) || "#/profile"; siStore(SI_R, null);
        location.replace(x.p === "github" && r === "#/profile" ? "#/profile/" + encodeURIComponent(x.login) : r);
      }, function (e) {
        history.replaceState(null, "", "#/signin");
        siPanel(e.message);
      });
      return;
    }
    siPanel(arg ? SI_ERR[arg.slice(1)] || SI_ERR.failed : "");
  }
  function siPanel(msg) {
    if (currentView !== "signin") return;
    var a = siAuth(), me = hidMe(), gh = me && me.via === "github" ? me : null;
    function row(p) {
      var held = p === "github" ? gh : siPlayer(p);
      var who = !held ? "" : p === "github" ? esc(held.name || held.login) + " (@" + esc(held.login) + ")" : esc(siLabel(held)) + (p === "steam" && held.name ? " · " + esc(maskSteam(held.id)) : p === "discord" && held.login ? " (@" + esc(held.login) + ")" : "");
      return '<li class="si-prov si-' + p + (held ? " in" : "") + '"><div><b>' + esc(SI_PROV[p].t) + "</b><small>" + (held ? "Signed in as " + who : esc(SI_PROV[p].s)) + "</small></div>" +
        (held ? '<button type="button" class="btn small" data-out="' + p + '">Sign out</button>'
          : '<button type="button" class="btn' + (p === "github" ? " primary" : "") + '" data-in="' + p + '"' + (a ? "" : " disabled") + ">Sign in with " + esc(SI_PROV[p].t) + "</button>") + "</li>";
    }
    $("#vb").innerHTML =
      '<div class="si-intro si-panel"><h3>Choose an account</h3>' +
      "<p>Sign in shows who you are on this site. <b>GitHub</b> is your Hound ID, the account contributors work with. <b>Steam</b> and <b>Discord</b> are for players and the community, and open nothing on the contributor side. You can use any of them, or none: every page stays readable without signing in.</p>" +
      (msg ? '<p class="ga-msg" role="alert">' + esc(msg) + "</p>" : "") +
      (a ? "" : '<p class="note">Sign-in is being set up. Until then, look yourself up by GitHub username on the <a href="#/profile">Hound ID</a> page and choose <b>Prove it\'s you</b>.</p>') +
      '<ul class="si-provs">' + ["github", "steam", "discord"].map(row).join("") + "</ul>" +
      '<p class="sub">We receive only your account number, name and picture, never your password, email or friends. GitHub and Discord access is withdrawn as soon as your account has been read; Steam shares only your Steam ID. This tab keeps the sign-in for up to 12 hours; closing it signs you out. More: <a href="#/docs/signin">Hound ID</a> · <a href="#/docs/privacy">privacy</a></p></div>';
    $$("#vb [data-in]").forEach(function (b) { b.addEventListener("click", function () { b.disabled = true; siStart(b.getAttribute("data-in"), siRead(SI_R) || "#/profile"); }); });
    $$("#vb [data-out]").forEach(function (b) { b.addEventListener("click", function () { var p = b.getAttribute("data-out"); siSignOut(p); status("Signed out of " + SI_PROV[p].t); siPanel(""); }); });
  }

  /* ---------------- Router ---------------- */
  var VIEWS = { briefing: viewBriefing, roadmap: viewRoadmap, team: viewTeam, devlog: function () { location.replace("#/docs/devlog"); }, download: viewDownload, sessions: viewSessions, contribute: viewContribute, verify: viewVerify, profile: viewProfile, signin: viewSignin, guides: viewGuides, mods: viewMods, docs: viewDocs, options: viewOptions };
  /* Stable share paths for the public sections and document library. */
  var SHARE_ROUTE_FILES = { briefing:"about.html", roadmap:"roadmap.html", download:"download.html", sessions:"sessions.html", contribute:"contribute.html", team:"team.html", mods:"mods.html", docs:"documentation.html", guides:"handbook.html", options:"options.html" };
  var SHARE_FILE_ROUTES = { "about.html":"briefing", "roadmap.html":"roadmap", "download.html":"download", "sessions.html":"sessions", "contribute.html":"contribute", "team.html":"team", "mods.html":"mods", "documentation.html":"docs", "library.html":"docs/library", "handbook.html":"guides", "options.html":"options" };
  function shareBasePath() { var root = "", configured = cfg && cfg.siteUrl, base = document.querySelector("base"), parsed; if (configured) { try { parsed = new URL(configured, location.href); if (parsed.origin === location.origin) root = parsed.pathname; } catch (e) { /* use the document base below */ } } if (!root && base) { try { root = new URL(base.href, location.href).pathname; } catch (e) { /* use the current directory below */ } } if (!root) root = new URL(".", location.href).pathname; return root.charAt(root.length - 1) === "/" ? root : root + "/"; }
  function shareAbsoluteUrl(file) { return location.origin + shareBasePath() + file; }
  function shareRouteFile(name, sub) { if (name === "docs" && sub) return sub === "library" ? "library.html" : "docs/" + encodeURIComponent(sub) + ".html"; if (name === "guides" && sub) return "docs/" + encodeURIComponent(sub) + ".html"; return SHARE_ROUTE_FILES[name] || ""; }
  function routeFromSharePath(pathname) { var root = shareBasePath(), rel = pathname || location.pathname; if (rel.indexOf(root) === 0) rel = rel.slice(root.length); rel = rel.replace(/^\/+|\/+$/g, ""); while (/^docs\/docs\//i.test(rel)) rel = rel.slice(5); if (SHARE_FILE_ROUTES[rel]) return SHARE_FILE_ROUTES[rel]; var match = /^docs\/([a-z0-9-]+)\.html$/i.exec(rel); if (match) return (/^hp-(?:gde|pol|sop)-\d{3}$/i.test(match[1]) ? "guides/" : "docs/") + match[1]; return ""; }
  function syncShareAddress(name, sub, routeSpec) { var file = shareRouteFile(name, sub); if (!file || !history || !history.replaceState) return; var target = shareBasePath() + file; var hash = location.hash || (routeSpec ? "#/" + routeSpec : ""); var next = target + location.search + hash; if (location.pathname + location.search + location.hash !== next) history.replaceState(history.state, "", next); }
  function upgradeShareLinks(rootNode) {
    if (!rootNode || !rootNode.querySelectorAll) return;
    var anchors = [];
    if (rootNode.nodeType === 1 && rootNode.tagName === "A" && (rootNode.getAttribute("href") || "").slice(0, 2) === "#/") anchors.push(rootNode);
    Array.prototype.push.apply(anchors, rootNode.querySelectorAll('a[href^="#/"]'));
    anchors.forEach(function (a) {
      var spec = (a.getAttribute("href") || "").slice(2), bits = spec.split("/"), file = shareRouteFile(bits[0], bits[1]);
      if (file) a.setAttribute("href", shareBasePath() + file + "#/" + spec);
    });
  }
  function routeShareClick(e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a || a.target || a.hasAttribute("download")) return;
    var raw = a.getAttribute("href") || "", u, spec = "";
    try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.origin !== location.origin) return;
    if (raw.slice(0, 2) === "#/") spec = raw.slice(2);
    else if (u.hash.slice(0, 2) === "#/") spec = u.hash.slice(2);
    else spec = routeFromSharePath(u.pathname);
    if (!spec) return;
    var bits = spec.split("/"), file = shareRouteFile(bits[0], bits[1]);
    if (!file) return;
    e.preventDefault();
    var next = shareBasePath() + file + u.search + "#/" + spec;
    history.pushState(history.state, "", next);
    route();
  }
  if (window.MutationObserver && document.body) {
    var shareLinkObserver = new MutationObserver(function (records) {
      records.forEach(function (record) {
        Array.prototype.forEach.call(record.addedNodes, function (node) { if (node.nodeType === 1) upgradeShareLinks(node); });
      });
    });
    shareLinkObserver.observe(document.body, { childList: true, subtree: true });
    upgradeShareLinks(document.body);
  }
  document.addEventListener("click", routeShareClick);
  var goTimer;
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function flash() {
    var st = $("#stage");
    blip("go");
    st.classList.remove("going"); void st.offsetWidth; st.classList.add("going");
    clearTimeout(goTimer); goTimer = setTimeout(function () { st.classList.remove("going"); }, 450);
  }
  /* Light background glitch at a random interval of 5 to 20 seconds */
  function scheduleGlitch() {
    setTimeout(function () {
      var st = $("#stage");
      if (opts.glitch && opts.motion && !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        $$(".gl i").forEach(function (b) { b.style.setProperty("--y", (Math.random() * 90 + 5).toFixed(1) + "%"); b.style.setProperty("--h", (Math.random() * 10 + 2).toFixed(0) + "px"); });
        st.style.setProperty("--d", (0.16 + Math.random() * 0.12).toFixed(2) + "s");
        st.classList.add("glitch");
        setTimeout(function () { st.classList.remove("glitch"); }, 320);
      }
      scheduleGlitch();
    }, 5000 + Math.random() * 15000);
  }
  var booted = false;
  function route() {
    if (booted) flash();
    booted = true;
    var routeSpec = location.hash ? location.hash.replace(/^#\/?/, "") : routeFromSharePath(location.pathname);
    var parts = routeSpec.split("/"), name = parts[0], known = hasOwn(VIEWS, name);
    var menu = $("#menuView"), view = $("#view");
    $("#keys").innerHTML = known ? "<kbd>←</kbd><kbd>→</kbd>Section<kbd>Esc</kbd>Menu" : "<kbd>↑</kbd><kbd>↓</kbd>Select<kbd>Enter</kbd>Confirm";
    if (!known) {
      if (currentView) {
        currentView = ""; view.hidden = true; view.innerHTML = ""; menu.hidden = false;
        document.body.classList.remove("in-view");
        var idx = MENU.map(function (i) { return i.id; }).indexOf(lastView);
        select(idx > -1 ? idx : cur, true);
      }
      document.title = cfg.team + " · " + cfg.project;
      bootDone();
      return;
    }
    syncShareAddress(name, parts[1], routeSpec);
    var same = currentView === name;
    currentView = name; lastView = name;
    menu.hidden = true; view.hidden = false; document.body.classList.add("in-view");
    view.dataset.v = name;
    if (!same || name !== "docs") { view.innerHTML = ""; var ce = $("#center"); ce.style.scrollBehavior = "auto"; ce.scrollTop = 0; ce.style.scrollBehavior = ""; }
    var EXTRA = { verify: { title: "Verify" }, guides: { title: "Handbook" }, profile: { title: "Profile" }, signin: { title: "Sign in" } };
    var item = ITEMS.filter(function (i) { return i.id === name; })[0] || (hasOwn(EXTRA, name) ? EXTRA[name] : undefined);
    led($("#ledInfo"), item ? item.title : "");
    document.title = (item ? item.title + " · " : "") + cfg.project;
    VIEWS[name](parts[1]);
    /* Screen readers hear the new section's name (one short line, not the whole page), and focus moves to its heading */
    if (!same) {
      var sr = $("#srNav"); if (sr) sr.textContent = item ? item.title : "";
      var h2 = $("#view .vh h2"); if (h2 && booted && document.activeElement !== h2 && !$("#hpModal")) { h2.setAttribute("tabindex", "-1"); try { h2.focus({ preventScroll: true }); } catch (e) { h2.focus(); } }
    }
    if (!same) readyView();
    var tab = $('.secbar a[aria-current="page"]');
    if (tab) { var bar = tab.parentNode; bar.scrollLeft = Math.max(0, tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2); }
  }
  var lastView = "";

  /* ---------------- Ready, then reveal ----------------
     A page stays hidden behind a thin loading line until its content is in place: the loading placeholder has been
     replaced, web fonts are ready and the images inside have loaded (or 2.5 s have passed). Then it fades in at once,
     so nothing pops in piece by piece. The first screen after a cold start is revealed the same way. */
  var readyObs = null, readyTimer = 0;
  function waitAssets(root) {
    var imgs = Array.prototype.slice.call(root.querySelectorAll("img")).filter(function (i) { return !i.complete && i.loading !== "lazy"; });
    var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    var all = Promise.all([fonts].concat(imgs.map(function (i) { return new Promise(function (ok) { i.addEventListener("load", ok); i.addEventListener("error", ok); }); })));
    return Promise.race([all, new Promise(function (ok) { setTimeout(ok, 2500); })]);
  }
  function readyView() {
    var view = $("#view");
    if (!view) return;
    if (readyObs) { readyObs.disconnect(); readyObs = null; }
    clearTimeout(readyTimer);
    view.classList.remove("vw-ready"); view.classList.add("vw-wait");
    var done = false, waiting = false;
    function reveal() {
      if (done) return; done = true;
      if (readyObs) { readyObs.disconnect(); readyObs = null; }
      clearTimeout(readyTimer);
      requestAnimationFrame(function () { view.classList.remove("vw-wait"); view.classList.add("vw-ready"); bootDone(); });
    }
    function check() {
      if (done || waiting) return;
      var vb = $("#vb");
      if (!vb || !vb.children.length || $(".spin", vb)) return;
      waiting = true;
      waitAssets(vb).then(reveal);
    }
    if (window.MutationObserver) { readyObs = new MutationObserver(check); readyObs.observe(view, { childList: true, subtree: true }); }
    readyTimer = setTimeout(reveal, 4000);
    check();
  }
  /* The whole interface fades in once, after the config, the first screen and the fonts are ready */
  var booting = true;
  function bootDone() {
    if (!booting) return;
    booting = false;
    var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    Promise.race([fonts, new Promise(function (ok) { setTimeout(ok, 1500); })]).then(function () {
      requestAnimationFrame(function () { document.documentElement.classList.remove("booting"); });
    });
  }

  /* ---------------- New version announcement ----------------
     Every few minutes, and when the tab comes back into view, the site asks the server for its build number. When a newer
     release is live, a small notice slides in at the top and offers to reload. "Later" hides it until the next release. */
  var upSeen = "", upLast = 0;
  function upCheck() {
    if (EMBED || location.protocol === "file:" || !data.build || !data.build.sha || typeof fetch !== "function") return;
    upLast = Date.now();
    fetch("data/build.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (b) {
      if (!b || !b.sha || b.sha === data.build.sha || b.sha === upSeen) return;
      return fetch("data/config.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : {}; }, function () { return {}; }).then(function (c) { upShow(b, c.version); });
    }, function () { /* offline: try again later */ });
  }
  function upShow(b, version) {
    if ($("#upNote")) return;
    document.body.insertAdjacentHTML("beforeend", '<div class="up-note" id="upNote" role="status"><svg class="up-spin" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.2 6.2A5.5 5.5 0 0 0 3.1 5"/><path d="M2.8 9.8A5.5 5.5 0 0 0 12.9 11"/><path class="hd" d="M3.1 1.9V5h3.1"/><path class="hd" d="M12.9 14.1V11H9.8"/></svg><b>Update available</b><span>' +
      esc("Site " + (version || "") + (b.build ? " · build " + b.build : "")) + ' is live</span>' +
      '<button class="up-go" id="upGo">Reload</button><button class="up-x" id="upLater" aria-label="Later">✕</button></div>');
    blip();
    $("#upGo").addEventListener("click", function () { location.reload(); });
    $("#upLater").addEventListener("click", function () { upSeen = b.sha; var n = $("#upNote"); n.classList.add("out"); setTimeout(function () { n.remove(); }, 400); });
  }
  setInterval(upCheck, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden && Date.now() - upLast > 60 * 1000) upCheck(); });

  /* ---------------- Keyboard ---------------- */
  document.addEventListener("keydown", function (e) {
    var tag = (e.target && e.target.tagName) || "";
    /* A window (sign-in, guest pass, welcome) or the messages menu is open: its own keys come first, and Esc closes it,
       never the section behind it */
    var mm = $("#msgMenu");
    if ($("#hpModal") || (mm && !mm.hidden)) return;
    if (e.key === "Escape") {
      if (/INPUT|SELECT|TEXTAREA/.test(tag) && e.target.value) return;
      if (currentView) { location.hash = "#/"; e.preventDefault(); }
      else select(0, true);
      return;
    }
    if (currentView && !/INPUT|SELECT|TEXTAREA/.test(tag) && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      var ids = ITEMS.map(function (i) { return i.id; }), k = ids.indexOf(tabOf(currentView));
      location.hash = "#/" + ids[(k + (e.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length]; e.preventDefault(); return;
    }
    if (currentView || /INPUT|SELECT|TEXTAREA/.test(tag)) return;
    if (e.key === "ArrowDown") { select(cur + 1, true); e.preventDefault(); }
    else if (e.key === "ArrowUp") { select(cur - 1, true); e.preventDefault(); }
    else if (e.key === "Enter" && tag !== "A") { location.hash = "#/" + MENU[cur].id; e.preventDefault(); }
  });

  /* ---------------- Hooks ---------------- */
  window.JO = {
    env: ENV,
    setServers: function (list) { data.servers = { servers: Array.isArray(list) ? list : [] }; data.serversHooked = true; if (currentView === "sessions") drawSessions(); refreshInfo(); },
    setMods: function (m) { data.mods = { compatible: (m && m.compatible) || [], issues: (m && m.issues) || [] }; if (currentView === "mods") drawMods(); refreshInfo(); },
    docsView: function () { var f = document.querySelector(".fold.on"); return { mode: "cabinet", open: f ? f.getAttribute("data-id") : "", drawers: document.querySelectorAll(".drawer").length }; },
    refresh: function () { session.clear("jo-gh:"); data.releases = undefined; data.issues = undefined; preload(); if (currentView) route(); }
  };

  /* ---------------- Boot ---------------- */
  function buildLabel() {
    var b = data.build;
    /* The website has its own version line (Site X.Y.Z); the mod's versions are tiers, Bronze 1 first (ADR 0028, HP-SOP-003) */
    return "Site " + cfg.version + (b && b.build ? " · build " + b.build : "") + (b && b.sha ? " · " + String(b.sha).slice(0, 7) : "");
  }
  function applyConfig() {
    $("#teamName").textContent = cfg.team;
    $("#projectName").textContent = cfg.project;
    $("#tagline").textContent = cfg.tagline || "";
    $("#build").textContent = buildLabel() + " · " + cfg.stage;
    document.title = cfg.team + " · " + cfg.project;
    var logo = cfg.logo || {};
    if (logo.src) {
      var img = new Image(); img.alt = logo.alt || ""; img.src = logo.src;
      document.documentElement.style.setProperty("--logo-opacity", logo.opacity != null ? logo.opacity : 0.18);
      var box = $("#logo"); box.textContent = ""; box.appendChild(img);
    }
  }
  function preload() {
    loadLocal("staff").then(function () { siBadge(); });
    Promise.all([loadLocal("servers"), loadLocal("mods"), loadLocal("docs"), loadLocal("contracts"), loadLocal("briefing"), loadLocal("team"), loadRoadmap(), loadReleases(), loadContracts()]).then(function () {
      refreshInfo();
      if (data.releases === null || data.issues === null) status("GitHub unreachable · showing bundled data");
    });
  }
  applyOpts();
  scheduleGlitch();
  renderMenu(); select(0, false);
  (EMBED && EMBED.config ? Promise.resolve(EMBED.config) : fetchJSON("data/config.json")).then(function (c) {
    cfg = Object.assign({}, DEFAULT_CFG, c, { links: Object.assign({}, DEFAULT_CFG.links, c.links), logo: Object.assign({}, DEFAULT_CFG.logo, c.logo), milestones: Object.assign({}, c.milestones) });
  }, function () { /* keep defaults */ }).then(function () {
    loadLocal("build").then(function () { applyConfig(); siBadge(); renderMenu(); select(cur, false); route(); preload(); scrollMarkBoot(); });
  });
  /* A hash change fires popstate and hashchange together: route once, or the second run wipes what the first showed (for example a sign-in message) */
  var routedAt = 0;
  function routeEvent() { var t = Date.now(); if (t - routedAt < 50) return; routedAt = t; route(); }
  window.addEventListener("hashchange", routeEvent);
  window.addEventListener("popstate", routeEvent);
})();
