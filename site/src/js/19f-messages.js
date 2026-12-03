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
