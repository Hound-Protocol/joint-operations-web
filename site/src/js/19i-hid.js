  /* ---------------- Hound ID by GitHub username (ADR 0021: GitHub is the login) ----------------
     The site runs no sign-in and keeps no server. It looks people up by their public GitHub account and shows their
     card (a signed staff card, the owner card named in the site's configuration, or a member card), their certificates
     and their contracts. "This is me" remembers a username in this browser only, to show that card in the top bar: it
     proves nothing and opens nothing. Everything that needs proof of who you are happens on GitHub, which checks it:
     claiming a contract (/claim on its issue) and reading restricted documents (private repositories, by team). */
  var HID_KEY = "hp.hid";
  function hidMe() { try { var u = JSON.parse(localStorage.getItem(HID_KEY) || "null"); return u && u.login ? u : null; } catch (e) { return null; } }
  function hidSetMe(u) {
    try { if (u) localStorage.setItem(HID_KEY, JSON.stringify({ id: u.id, login: u.login, name: u.name || "", avatar: u.avatar || "" })); else localStorage.removeItem(HID_KEY); } catch (e) { /* storage blocked: this visit only */ }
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
    b.style.setProperty("--hk", lv ? lv[1] : "var(--jo)");
    $("#tbId").style.setProperty("--hk", lv ? lv[1] : "var(--jo)");
    b.innerHTML = c
      ? '<span class="sb-pic"><img src="' + esc(kcPhoto(c)) + '" alt="" referrerpolicy="no-referrer" data-err="remove"></span>' +
        '<span class="sb-txt"><b>' + esc(c.name || c.login) + "</b><small>Hound ID · " + esc(lv[0]) + "</small></span>" +
        '<span class="sb-lv"><small>LV</small>' + esc(String(c.card).slice(2)) + "</span>"
      : '<span class="sb-pic id">ID</span><span class="sb-txt"><b>Hound ID</b><small>Look up your card</small></span>';
    b.classList.toggle("in", !!c); b.classList.remove("guest");
    b.setAttribute("aria-label", c ? "Hound ID of " + (c.name || c.login) + ", " + c.card : "Hound ID: look up your card");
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
      var cardLine = c.owner ? "Owner card, as named in this site's configuration." : c.member ? 'Member card: anyone with a GitHub account. Staff cards are issued by Administration (<a href="#/guides/hp-gde-009">how</a>).' : 'Signed staff card <a href="#/verify/' + esc(c.id) + '">' + esc(c.id) + "</a>, checked against the published records key.";
      $("#vb").innerHTML =
        '<div class="kc-profile">' + keycard(c, { big: true }) +
        '<div class="kc-side"><dl class="kc-facts">' +
          '<div><dt>GitHub</dt><dd><a href="https://github.com/' + encodeURIComponent(u.login) + '" target="_blank" rel="noopener noreferrer">' + esc(u.login) + "</a> · account #" + esc(u.id) + "</dd></div>" +
          "<div><dt>Card</dt><dd>" + cardLine + "</dd></div>" +
          "<div><dt>Contracts</dt><dd>" + hidContractList(hidContracts(u.login)) + "</dd></div></dl>" +
          '<div class="toolbar hid-act">' + (mine ? '<button type="button" class="btn" id="hidForget">Forget me on this browser</button>' : '<button type="button" class="btn primary" id="hidMine">This is me</button>') +
          '<button type="button" class="btn" id="hidOther">Look up someone else</button></div>' +
          '<p class="sub hid-note">Hound IDs come from public GitHub accounts. "This is me" only remembers the name in this browser; GitHub checks who you are when you claim a contract or open a restricted document.</p>' +
        "</div></div>" +
        siCerts(c) + hidAccess(lvl);
      var keysP = loadLocal("records-key");
      if (!c.member && !c.owner) keysP.then(function (k) { if (k && k.keys && k.keys.length) markVerified([c], k.keys); });
      else $$('.kc-profile [data-rid] .vs').forEach(function (el) { el.innerHTML = '<span class="status ' + (c.owner ? "done" : "planned") + '">' + (c.owner ? "Owner" : "Member") + "</span>"; });
      var mb = $("#hidMine"); if (mb) mb.addEventListener("click", function () { hidSetMe(u); status("Remembered as " + u.login); hidView(u.login); });
      var fb = $("#hidForget"); if (fb) fb.addEventListener("click", function () { hidSetMe(null); status("Forgotten on this browser"); location.hash = "#/profile"; hidView(""); });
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
        "<p>Your Hound ID is your GitHub account. Type a GitHub username to see its card, certificates and contracts.</p>" +
        '<form class="hid-form" id="hidForm"><label><span>GitHub username</span><input id="hidName" type="text" maxlength="39" autocomplete="username" spellcheck="false" autocapitalize="off" placeholder="your-github-name" value="' + esc(value || "") + '"></label>' +
        '<label class="hm-check"><input type="checkbox" id="hidRem" checked><span><b>This is me</b><small>Remember it in this browser, to show your card in the top bar. Leave it off on shared computers.</small></span></label>' +
        '<p class="ga-msg" id="hidMsg" aria-live="polite">' + esc(err || "") + '</p><div class="toolbar"><button class="btn primary" type="submit">Show my Hound ID</button>' +
        '<a class="btn" href="https://github.com/signup" target="_blank" rel="noopener noreferrer">No GitHub account? Create one</a></div></form>' +
        '<p class="sub">How it works and what is kept: <a href="#/docs/signin">Hound ID</a> · <a href="#/docs/privacy">privacy</a></p></div></div>' + siLevelsIntro();
    var f = $("#hidForm"), inp = $("#hidName");
    if (inp && !value) inp.focus();
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var n = String(inp.value || "").trim().replace(/^@/, "");
      if (!/^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(n)) { $("#hidMsg").textContent = "That is not a GitHub username: letters, digits and single hyphens, up to 39 characters."; inp.focus(); return; }
      var rem = $("#hidRem").checked;
      $("#hidMsg").textContent = "Looking up " + n + "…";
      hidUser(n).then(function (u) {
        if (rem) hidSetMe(u);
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
