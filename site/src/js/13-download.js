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
