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
