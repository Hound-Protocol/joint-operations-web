  /* Download */
  var dlOS = null;
  function guessOS() {
    var ua = (navigator.userAgent || "") + " " + (navigator.platform || "");
    return /Linux|X11|SteamOS/i.test(ua) && !/Android/i.test(ua) ? "linux" : "windows";
  }
  var DL_STEPS = {
    windows: ["Install Metal Gear Solid V from Steam and start it once.", "Download the latest release.", "Run the installer. It backs up your saves first.", "Start the game, then host a session or join one from the Session Browser."],
    linux: ["Install Metal Gear Solid V in Steam and start it once with Proton.", "Download the same release as Windows and install it into the game folder.", 'In Steam, open MGSV → Properties → Launch Options and paste:<br><code>WINEDLLOVERRIDES="dinput8=n,b" %command%</code>', 'Start the game. Full steps and Bazzite notes: <a href="#/guides/hp-gde-002">Linux and Proton Guide</a>.']
  };
  /* Probes: test kits published as GitHub pre-releases tagged probe-<n>-<m><x> (JO_Workbench), and a later fixed build of
     the same probe probe-<n>-<m><x>-v<Workbench version>. The newest one is shown here, so the page updates itself when
     a probe is published. Probes are not game releases (isPlayable ignores them). */
  var PROBE_TAG = /^probe-(\d+)-(\d+)([a-z]?)(?:-v(\d+)\.(\d+)\.(\d+))?$/i;
  /* Tiers (ADR 0028): bronze-<n>, a hotfix bronze-<n>a, a fixed build bronze-<n>-v<Workbench version>. They rank above every
     old probe tag, so the newest Bronze build is the one shown. */
  var TIER_TAG = /^(bronze)-(\d+)([a-z]?)(?:-v(\d+)\.(\d+)\.(\d+))?$/i;
  function isTier(tag) { return TIER_TAG.test(tag || ""); }
  function probeKey(tag) {
    var t = TIER_TAG.exec(tag || "");
    if (t) return 1e15 + +t[2] * 1e9 + (t[3] ? t[3].toLowerCase().charCodeAt(0) - 96 : 0) * 1e7 + (+t[4] || 0) * 1e4 + (+t[5] || 0) * 1e2 + (+t[6] || 0);
    var m = PROBE_TAG.exec(tag || "");
    return m ? +m[1] * 1e12 + +m[2] * 1e9 + (m[3] ? m[3].toLowerCase().charCodeAt(0) - 96 : 0) * 1e7 + (+m[4] || 0) * 1e4 + (+m[5] || 0) * 1e2 + (+m[6] || 0) : -1;
  }
  function probeName(tag) {
    var t = TIER_TAG.exec(tag || "");
    if (t) return "Bronze " + t[2] + (t[3] || "").toLowerCase() + (t[4] ? " \u00b7 Workbench " + t[4] + "." + t[5] + "." + t[6] : "");
    var m = PROBE_TAG.exec(tag || "");
    return "Probe " + m[1] + "-" + m[2] + (m[3] || "").toUpperCase() + (m[4] ? " \u00b7 Workbench " + m[4] + "." + m[5] + "." + m[6] : "");
  }
  function latestProbe(rel) {
    return (rel || []).filter(function (r) { return probeKey(r.tag_name) >= 0; })
      .sort(function (a, b) { return probeKey(b.tag_name) - probeKey(a.tag_name); })[0] || null;
  }
  var PROBE_STEPS = {
    windows: ["Already have a kit from Probe 5-0C on? Press <b>Update now</b> in its banner instead. Otherwise: download <code>JO_Workbench.exe</code> (one file) and run it. If Windows warns, choose More info → Run anyway: test kits are not code-signed yet.",
      "Type your name and press <b>Install</b>. The Build tile should show 1.0.15.4.",
      "Press <b>Launch game</b>, play about 5 minutes, then quit the game fully.",
      "Tick <b>Include crash dumps</b>, press <b>Make report</b>, and post the zip from your Desktop in <b>#probe-reports</b> on our Discord."],
    linux: ["Already have a kit from Probe 5-0C on? Press <b>Update now</b> in its banner instead. Otherwise: download <code>jo-workbench</code> (one file), allow it to run (Properties → Executable, or <code>chmod +x</code>) and start it (Steam Deck: desktop mode). <b>Add to app menu</b> gives it an icon.",
      "Type your name and press <b>Install</b>, then <b>Copy</b> the Proton launch option into Steam → MGSV → Properties → Launch Options.",
      "Press <b>Launch game</b>, play about 5 minutes, then quit the game fully.",
      "Tick <b>Include crash dumps</b>, press <b>Make report</b>, and post the zip in <b>#probe-reports</b> on our Discord."]
  };
  /* Probes that stay open next to the newest one while their results come in (config.json probesOpen: [{probe, note}]).
     Each shows the newest build of that probe, its two files and a one-line note. Remove the entry to close it. */
  function probeId(tag) { var t = TIER_TAG.exec(tag || ""); if (t) return ("BRONZE-" + t[2] + (t[3] || "")).toUpperCase(); var m = PROBE_TAG.exec(tag || ""); return m ? (m[1] + "-" + m[2] + (m[3] || "")).toUpperCase() : ""; }
  function openProbes(rel, os) {
    var main = latestProbe(rel), list = (cfg.probesOpen || []);
    return list.map(function (o) {
      var p = (rel || []).filter(function (r) { return probeId(r.tag_name) === String(o.probe || "").toUpperCase() && (!main || r.tag_name !== main.tag_name); })
        .sort(function (a, b) { return probeKey(b.tag_name) - probeKey(a.tag_name); })[0];
      if (!p) return "";
      var files = (p.assets || []).filter(function (a) { return a.name === "JO_Workbench.exe" || a.name === "jo-workbench"; })
        .sort(function (x, y) { return ((y.name === "jo-workbench" ? "linux" : "windows") === os ? 1 : 0) - ((x.name === "jo-workbench" ? "linux" : "windows") === os ? 1 : 0); });
      if (files.length < 2) return "";
      return '<section class="panel dl-open"><span class="kicker">Still open · ' + fmtDate(p.published_at) + "</span><h4>" + esc(probeName(p.tag_name)) + "</h4>" +
        (o.note ? '<p class="sub">' + esc(o.note) + "</p>" : "") +
        '<div class="dl-files">' + files.map(function (a) {
          var lnx = a.name === "jo-workbench";
          return '<a class="btn" data-dl href="' + esc(a.browser_download_url) + '" download="' + esc(a.name) + '">' + (lnx ? ICON_LNX : ICON_WIN) + (lnx ? "Linux · jo-workbench" : "Windows · .exe") + " <small>" + fmtBytes(a.size) + "</small></a>";
        }).join("") + '</div><p class="sub"><a href="' + esc(p.html_url) + '" target="_blank" rel="noopener noreferrer">probe notes</a></p></section>';
    }).join("");
  }
  function probePanel(rel, os) {
    var p = latestProbe(rel), intro = "We are currently in probing phase, discovering how the game communicates with our loader and mapping out the interactions. Join here.";
    var head = '<div class="label">Probing phase</div>', tier = !!(p && isTier(p.tag_name));
    if (tier) {
      intro = "Bronze is the first tier of Joint Operations (ALPHA): two players in one game. These are pre-release builds for testers. Join here.";
      head = '<div class="label">Bronze \u00b7 ALPHA</div>';
    }
    if (!p) {
      return '<section class="panel dl-probe">' + head + "<h3>Test kits</h3><p>" + intro + "</p>" +
        '<p class="sub">' + (rel === null ? "GitHub could not be reached, so the current probe is not shown. Try again later, or ask on Discord." : "The next probe is being prepared. It appears here as soon as it is published.") + "</p>" + joinDiscord() + "</section>";
    }
    var name = probeName(p.tag_name);
    // From Probe 5-1A the kit is one file per system (JO_Workbench.exe, jo-workbench); older probes had zips
    var single = (p.assets || []).filter(function (a) { return a.name === "JO_Workbench.exe" || a.name === "jo-workbench"; });
    if (single.length < 2) single = [];                         // both systems, or the zips
    var files = (single.length ? single : (p.assets || []).filter(function (a) { return /\.(zip|tar\.gz)$/i.test(a.name); })).map(function (a) {
      return { a: a, lnx: a.name === "jo-workbench" || /linux/i.test(a.name) };
    }).sort(function (x, y) { return ((y.lnx ? "linux" : "windows") === os ? 1 : 0) - ((x.lnx ? "linux" : "windows") === os ? 1 : 0); });
    var sums = (p.assets || []).filter(function (a) { return /SHA256SUMS/i.test(a.name); })[0];
    return '<section class="panel dl-probe">' + head +
      '<div class="dl-probe-top"><div><span class="kicker">' + (tier ? "Current build" : "Current probe") + ' · ' + fmtDate(p.published_at) + "</span><h3>" + esc(name) + "</h3></div></div>" +
      "<p>" + intro + "</p>" +
      '<div class="dl-files">' + (files.length ? files.map(function (f, i) {
        var a = f.a, lnx = f.lnx;
        return '<a class="btn' + (i === 0 ? " primary" : "") + '" data-dl href="' + esc(a.browser_download_url) + '"' + (single.length ? ' download="' + esc(a.name) + '"' : "") + ">" + (lnx ? ICON_LNX : ICON_WIN) + (lnx ? "Linux" : "Windows") + (single.length ? (lnx ? " · jo-workbench" : " · .exe") : " kit") + " <small>" + fmtBytes(a.size) + "</small></a>";
      }).join("") : '<span class="sub">This probe has no files attached yet.</span>') + "</div>" +
      '<ol class="steps" id="probeSteps">' + PROBE_STEPS[os].map(function (s) { return "<li>" + s + "</li>"; }).join("") + "</ol>" +
      joinDiscord() +
      '<p class="sub">The kit changes nothing in the game and contains no game files; <b>Remove</b> puts the game folder back as it was. Every kit is built and signed off by GitHub from our public code: ' +
        '<a href="' + esc(p.html_url) + '" target="_blank" rel="noopener noreferrer">' + (tier ? "release notes" : "probe notes") + '</a>' + (sums ? ', <a href="' + esc(sums.browser_download_url) + '">SHA-256 checksums</a>' : "") +
        ', or <code>gh attestation verify &lt;file&gt; -R ' + esc(cfg.repo) + "</code>.</p></section>";
  }
  function viewDownload() {
    var v = $("#view");
    v.innerHTML = shell("Releases", "Download", loading("Checking releases on GitHub"));
    // Everything on this page is about the game mod. Website and foundation updates are in the Changelog and the Dev Log (Library).
    Promise.all([loadReleases(), loadRoadmap()]).then(function (res) {
      var rel = res[0];
      if (currentView !== "download") return;
      dlOS = dlOS || guessOS();
      var latest = playableReleases()[0], ph = currentPhase(), road = data.roadmap || [];
      var done = road.reduce(function (a, p) { return a + p.done; }, 0), total = road.reduce(function (a, p) { return a + p.total; }, 0);
      var files = latest ? (latest.assets || []) : [];
      var hero = latest
        ? '<div class="dl-hero ready"><div class="dl-main"><span class="kicker">Latest release · ' + (latest.prerelease ? "Pre-release" : "Stable") + '</span><h3>Joint Operations ' + esc(latest.tag_name) + '</h3><p>Published ' + fmtDate(latest.published_at) + ". Free and open source.</p>" +
            '<div class="dl-files">' + (files.length ? files.map(function (a) {
              return '<a class="btn primary" data-dl href="' + esc(a.browser_download_url) + '">' + esc(a.name) + ' <small>' + fmtBytes(a.size) + "</small></a>";
            }).join("") : '<span class="sub">This release has no attached files yet.</span>') + "</div>" +
            '<div class="toolbar"><a class="btn" href="' + esc(latest.html_url) + '" target="_blank" rel="noopener noreferrer">Release notes</a><a class="btn" href="' + repoUrl("/releases") + '" target="_blank" rel="noopener noreferrer">All releases</a></div></div></div>'
        : '<div class="dl-hero"><div class="dl-main"><span class="kicker">Game release</span><h3>Joint Operations 0.1 is on its way</h3>' +
            "<p>" + (rel === null ? "GitHub could not be reached, so the release status is not shown. Try again later." : "The mod is in development and there is no playable version yet. When 0.1 is released, the download appears here automatically, for Windows and Linux.") + "</p>" +
            '<div class="dl-status"><div><span>Mod status</span><b>In development</b></div><div><span>First playable</span><b>Version 0.1</b></div><div><span>Current phase</span><b>' + (ph ? "Phase " + ph.n + " · " + esc(ph.title) : "–") + "</b></div></div>" +
            (total ? '<div class="dl-progress"><div class="meter"><i style="width:' + Math.round(done / total * 100) + '%"></i></div><small>Road to 0.1: ' + done + " of " + total + " roadmap tasks done</small></div>" : "") +
            '<div class="toolbar"><a class="btn primary" href="#/roadmap">Follow the road to 0.1</a><a class="btn" href="#/contribute">Contribute to Joint Operations</a></div></div></div>';
      var req = [["Game", "Your own copy of MGSV: The Phantom Pain on Steam"], ["Windows", "Windows 10 or 11"], ["Linux", "Through Proton, including Steam Deck and Bazzite"], ["Online", "Steam running. No ports to open"], ["Players", "Up to 16 per session"], ["Price", "Free"]];
      var body = hero + probePanel(rel, dlOS) + openProbes(rel, dlOS) +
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
          var ps = $("#probeSteps");
          if (ps) ps.innerHTML = PROBE_STEPS[dlOS].map(function (s) { return "<li>" + s + "</li>"; }).join("");
        });
      });
      refreshInfo();
    });
  }
