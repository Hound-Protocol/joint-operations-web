/* hp-auth: Hound Protocol sign-in (Cloudflare Worker). Decision: ADR 0022. Setup: tools/hp-auth/README.md.

   One job: find out which GitHub, Discord or Steam account a visitor holds, and hand the website a short signed pass
   that says so. Nothing else.
   - Stateless: no storage, no database, no logs of accounts, tokens or IP addresses.
   - Identity only: GitHub and Discord are asked for no permissions beyond who the person is. Their access token is
     used once to read the account, revoked straight away and never leaves the Worker.
   - Steam uses Steam's OpenID sign-in; the Worker confirms the answer with Steam itself. No Steam key is needed.
   - The pass is signed with an Ed25519 key that only this Worker holds; the website checks it with the public key in
     its configuration (signin.auth.passKey). The pass travels in the address fragment (#/signin/<pass>), which
     browsers never send to any server.
   - Login protection: a one-time state in a short-lived cookie on this Worker's own address, and a one-time number
     from the website's tab (n) written into the pass, which the tab checks.

   Settings
     Variable (wrangler.toml): SITE_URL
     Secrets (wrangler secret put): GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET,
     PASS_SIGNING_KEY (PKCS#8, base64, made by keygen.mjs) */
export const VERSION = 1;
export const PASS_HOURS = 12;
const STATE_MIN = 10;
const UA = "hound-protocol-hp-auth";
const PROVIDERS = ["github", "discord", "steam"];
const STEAM_OP = "https://steamcommunity.com/openid/login";

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean);
    try {
      if (req.method !== "GET" && req.method !== "HEAD") return text("Method not allowed", 405);
      if (url.pathname === "/" || url.pathname === "/health") return health(env);
      if (parts[0] === "start" && PROVIDERS.includes(parts[1]) && parts.length === 2) return start(parts[1], url, env);
      if (parts[0] === "callback" && PROVIDERS.includes(parts[1]) && parts.length === 2) return await callback(parts[1], req, url, env);
      return text("Not found", 404);
    } catch (e) {
      return back(env, "!failed");
    }
  }
};

/* ---------- Health: what is set up (yes or no only, never values) ---------- */
function health(env) {
  return json({
    ok: true, service: "hp-auth", version: VERSION,
    github: !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
    discord: !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET),
    steam: true,
    key: !!env.PASS_SIGNING_KEY,
    site: !!env.SITE_URL
  });
}

/* ---------- Start: send the visitor to the provider ---------- */
function start(p, url, env) {
  if (!env.SITE_URL || !env.PASS_SIGNING_KEY) return back(env, "!setup");
  if (p === "github" && !(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET)) return back(env, "!setup");
  if (p === "discord" && !(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET)) return back(env, "!setup");
  const n = url.searchParams.get("n") || "";
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(n)) return back(env, "!expired");
  const state = randomId();
  const cb = url.origin + "/callback/" + p;
  let to;
  if (p === "github") {
    to = new URL("https://github.com/login/oauth/authorize");
    to.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
    to.searchParams.set("redirect_uri", cb);
    to.searchParams.set("scope", "");
    to.searchParams.set("state", state);
    to.searchParams.set("allow_signup", "true");
  } else if (p === "discord") {
    to = new URL("https://discord.com/oauth2/authorize");
    to.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
    to.searchParams.set("redirect_uri", cb);
    to.searchParams.set("response_type", "code");
    to.searchParams.set("scope", "identify");
    to.searchParams.set("state", state);
    to.searchParams.set("prompt", "none");
  } else {
    to = new URL(STEAM_OP);
    const ret = new URL(cb); ret.searchParams.set("state", state);
    to.searchParams.set("openid.ns", "http://specs.openid.net/auth/2.0");
    to.searchParams.set("openid.mode", "checkid_setup");
    to.searchParams.set("openid.return_to", ret.toString());
    to.searchParams.set("openid.realm", url.origin);
    to.searchParams.set("openid.identity", "http://specs.openid.net/auth/2.0/identifier_select");
    to.searchParams.set("openid.claimed_id", "http://specs.openid.net/auth/2.0/identifier_select");
  }
  return redirect(to.toString(), "hp_auth=" + p + "." + state + "." + n + "; Path=/callback/" + p + "; Max-Age=" + STATE_MIN * 60 + "; HttpOnly; Secure; SameSite=Lax");
}

/* ---------- Callback: confirm the account, sign the pass, send the visitor back ---------- */
async function callback(p, req, url, env) {
  const m = (req.headers.get("Cookie") || "").match(/(?:^|;\s*)hp_auth=([a-z]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/);
  const clear = "hp_auth=; Path=/callback/" + p + "; Max-Age=0; HttpOnly; Secure; SameSite=Lax";
  const state = url.searchParams.get("state");
  if (!m || m[1] !== p || !state || m[2] !== state) return back(env, "!expired", clear);
  const n = m[3];
  if (url.searchParams.get("error") || url.searchParams.get("openid.mode") === "cancel") return back(env, "!denied", clear);
  let who;
  if (p === "github") who = await github(url, env);
  else if (p === "discord") who = await discord(url, env);
  else who = await steam(url);
  if (!who) return back(env, "!failed", clear);
  const now = Math.floor(Date.now() / 1000);
  const pass = await signPass(Object.assign({ v: 1, p }, who, { n, iat: now, exp: now + PASS_HOURS * 3600 }), env.PASS_SIGNING_KEY);
  return back(env, pass, clear);
}

async function github(url, env) {
  const code = url.searchParams.get("code");
  if (!code) return null;
  const t = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": UA },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: url.origin + "/callback/github" })
  }).then((r) => r.json());
  if (!t || !t.access_token) return null;
  try {
    const u = await fetch("https://api.github.com/user", { headers: { Authorization: "Bearer " + t.access_token, Accept: "application/vnd.github+json", "User-Agent": UA } }).then((r) => (r.ok ? r.json() : null));
    if (!u || !u.id || !u.login) return null;
    return { id: String(u.id), login: String(u.login), name: String(u.name || "").slice(0, 80), avatar: "https://avatars.githubusercontent.com/u/" + u.id };
  } finally {
    /* The token was only needed to read the account: revoke it now (best effort) */
    await fetch("https://api.github.com/applications/" + encodeURIComponent(env.GITHUB_CLIENT_ID) + "/token", {
      method: "DELETE",
      headers: { Authorization: "Basic " + btoa(env.GITHUB_CLIENT_ID + ":" + env.GITHUB_CLIENT_SECRET), Accept: "application/vnd.github+json", "Content-Type": "application/json", "User-Agent": UA },
      body: JSON.stringify({ access_token: t.access_token })
    }).catch(() => null);
  }
}

async function discord(url, env) {
  const code = url.searchParams.get("code");
  if (!code) return null;
  const form = (o) => new URLSearchParams(o).toString();
  const t = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA },
    body: form({ client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: url.origin + "/callback/discord" })
  }).then((r) => r.json());
  if (!t || !t.access_token) return null;
  try {
    const u = await fetch("https://discord.com/api/users/@me", { headers: { Authorization: "Bearer " + t.access_token, "User-Agent": UA } }).then((r) => (r.ok ? r.json() : null));
    if (!u || !/^\d{5,25}$/.test(String(u.id || ""))) return null;
    return { id: String(u.id), login: String(u.username || "").slice(0, 40), name: String(u.global_name || u.username || "").slice(0, 80) };
  } finally {
    await fetch("https://discord.com/api/oauth2/token/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA },
      body: form({ client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, token: t.access_token, token_type_hint: "access_token" })
    }).catch(() => null);
  }
}

/* Steam OpenID 2.0: the answer must come back to our own callback, from Steam, and Steam must confirm it */
async function steam(url) {
  const q = url.searchParams;
  if (q.get("openid.mode") !== "id_res" || q.get("openid.op_endpoint") !== STEAM_OP) return null;
  const ret = q.get("openid.return_to") || "";
  const mine = url.origin + "/callback/steam?state=" + encodeURIComponent(q.get("state") || "");
  if (ret !== mine) return null;
  const id = (q.get("openid.claimed_id") || "").match(/^https:\/\/steamcommunity\.com\/openid\/id\/(7656\d{13})$/);
  if (!id || q.get("openid.identity") !== q.get("openid.claimed_id")) return null;
  const body = new URLSearchParams();
  for (const [k, v] of q) if (k.startsWith("openid.")) body.set(k, v);
  body.set("openid.mode", "check_authentication");
  const r = await fetch(STEAM_OP, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA }, body: body.toString() }).then((x) => x.text());
  if (!/(^|\n)is_valid:true(\n|$)/.test(r)) return null;
  return { id: id[1], login: "", name: "" };
}

/* ---------- The pass: base64url(JSON) "." base64url(Ed25519 signature over the first part) ---------- */
let keyCache = null;
export async function signPass(payload, pkcs8b64) {
  if (!keyCache || keyCache.src !== pkcs8b64) {
    keyCache = { src: pkcs8b64, key: await crypto.subtle.importKey("pkcs8", b64bytes(pkcs8b64), { name: "Ed25519" }, false, ["sign"]) };
  }
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, keyCache.key, new TextEncoder().encode(body)));
  return body + "." + b64url(sig);
}

/* ---------- Helpers ---------- */
function back(env, frag, cookie) {
  const site = env.SITE_URL || "https://hound-protocol.github.io/joint-operations-web/";
  return redirect(site.replace(/#.*$/, "") + "#/signin/" + frag, cookie);
}
function redirect(to, cookie) {
  const h = new Headers({ Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
  if (cookie) h.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers: h });
}
function json(o) { return new Response(JSON.stringify(o), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } }); }
function text(s, status) { return new Response(s, { status, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } }); }
function randomId() { return b64url(crypto.getRandomValues(new Uint8Array(24))); }
function b64url(bytes) { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function b64bytes(s) { const bin = atob(String(s).replace(/\s+/g, "")); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
