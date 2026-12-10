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
