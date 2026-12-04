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
