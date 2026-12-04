/* Tests for the hp-auth sign-in Worker (tools/hp-auth/worker.js, ADR 0022). Run: node tests/auth_test.mjs
   GitHub, Discord and Steam are replaced by a fake fetch; nothing leaves this machine. */
import assert from "node:assert/strict";
import worker, { signPass } from "../tools/hp-auth/worker.js";

const W = "https://hp-auth.example.workers.dev";
const SITE = "https://hound-protocol.github.io/joint-operations-web/";
const kp = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const PKCS8 = Buffer.from(await crypto.subtle.exportKey("pkcs8", kp.privateKey)).toString("base64");
const env = { SITE_URL: SITE, PASS_SIGNING_KEY: PKCS8, GITHUB_CLIENT_ID: "gh-id", GITHUB_CLIENT_SECRET: "gh-secret", DISCORD_CLIENT_ID: "dc-id", DISCORD_CLIENT_SECRET: "dc-secret" };
const N = "tabnonce_0123456789abcdef";

let calls = [], steamValid = true;
globalThis.fetch = async (u, o = {}) => {
  const url = String(u); calls.push({ url, o });
  const J = (x, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { "Content-Type": "application/json" } });
  if (url === "https://github.com/login/oauth/access_token") return J(JSON.parse(o.body).code === "good" ? { access_token: "gho_tok" } : { error: "bad_verification_code" });
  if (url === "https://api.github.com/user") return J({ id: 4242, login: "Forge77", name: "TrueMan", email: "never@used" });
  if (url.startsWith("https://api.github.com/applications/")) return new Response(null, { status: 204 });
  if (url === "https://discord.com/api/oauth2/token") return J(new URLSearchParams(o.body).get("code") === "good" ? { access_token: "dc_tok" } : { error: "invalid_grant" }, 200);
  if (url === "https://discord.com/api/users/@me") return J({ id: "123456789012345678", username: "trueman", global_name: "TrueMan" });
  if (url === "https://discord.com/api/oauth2/token/revoke") return J({});
  if (url === "https://steamcommunity.com/openid/login") return new Response("ns:http://specs.openid.net/auth/2.0\nis_valid:" + (steamValid ? "true" : "false") + "\n");
  throw new Error("unexpected fetch " + url);
};

const get = (path, cookie) => worker.fetch(new Request(W + path, { headers: cookie ? { Cookie: cookie } : {} }), env);
const frag = (r) => { assert.equal(r.status, 302); const l = r.headers.get("Location"); assert.ok(l.startsWith(SITE + "#/signin/"), l); return l.slice((SITE + "#/signin/").length); };
async function begin(p) {
  const r = await get("/start/" + p + "?n=" + N);
  assert.equal(r.status, 302);
  const c = r.headers.get("Set-Cookie"); assert.match(c, /HttpOnly; Secure; SameSite=Lax/);
  const cookie = c.split(";")[0];
  return { loc: new URL(r.headers.get("Location")), cookie, state: cookie.split(".")[1] };
}
async function open(pass) {
  const [body, sig] = pass.split(".");
  const ok = await crypto.subtle.verify({ name: "Ed25519" }, kp.publicKey, Buffer.from(sig, "base64url"), new TextEncoder().encode(body));
  assert.ok(ok, "signature checks out");
  return JSON.parse(Buffer.from(body, "base64url").toString());
}
let n = 0; const t = async (name, f) => { calls = []; await f(); n++; console.log("ok -", name); };

await t("health says what is set, never values", async () => {
  const h = await (await get("/health")).json();
  assert.deepEqual(h, { ok: true, service: "hp-auth", version: 1, github: true, discord: true, steam: true, key: true, site: true });
  assert.ok(!JSON.stringify(h).includes("secret"));
});

await t("GitHub: asks for no permissions, signs the pass, revokes the token", async () => {
  const s = await begin("github");
  assert.equal(s.loc.origin + s.loc.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(s.loc.searchParams.get("scope"), "");
  assert.equal(s.loc.searchParams.get("redirect_uri"), W + "/callback/github");
  const pass = frag(await get("/callback/github?code=good&state=" + s.state, s.cookie));
  const p = await open(pass);
  assert.equal(p.p, "github"); assert.equal(p.id, "4242"); assert.equal(p.login, "Forge77"); assert.equal(p.n, N);
  assert.equal(p.exp - p.iat, 12 * 3600);
  assert.ok(!("email" in p) && !pass.includes("gho_tok"));
  assert.ok(calls.some((c) => c.o.method === "DELETE" && c.url.endsWith("/applications/gh-id/token")), "token revoked");
});

await t("Discord: identify only, revokes the token", async () => {
  const s = await begin("discord");
  assert.equal(s.loc.searchParams.get("scope"), "identify");
  const p = await open(frag(await get("/callback/discord?code=good&state=" + s.state, s.cookie)));
  assert.deepEqual([p.p, p.id, p.name], ["discord", "123456789012345678", "TrueMan"]);
  assert.ok(calls.some((c) => c.url.endsWith("/token/revoke")));
});

await t("Steam: confirmed with Steam, Steam ID only", async () => {
  const s = await begin("steam");
  const ret = s.loc.searchParams.get("openid.return_to");
  assert.equal(ret, W + "/callback/steam?state=" + s.state);
  const q = new URLSearchParams({ state: s.state, "openid.ns": "http://specs.openid.net/auth/2.0", "openid.mode": "id_res", "openid.op_endpoint": "https://steamcommunity.com/openid/login", "openid.return_to": ret, "openid.claimed_id": "https://steamcommunity.com/openid/id/76561197960287930", "openid.identity": "https://steamcommunity.com/openid/id/76561197960287930", "openid.sig": "x" });
  const p = await open(frag(await get("/callback/steam?" + q, s.cookie)));
  assert.deepEqual([p.p, p.id], ["steam", "76561197960287930"]);
  const sent = new URLSearchParams(calls.find((c) => c.url.includes("steamcommunity")).o.body);
  assert.equal(sent.get("openid.mode"), "check_authentication"); assert.equal(sent.get("state"), null);
  steamValid = false;
  assert.equal(frag(await get("/callback/steam?" + q, s.cookie)), "!failed", "Steam says not valid");
  steamValid = true;
  q.set("openid.return_to", "https://evil.example/callback/steam?state=" + s.state);
  assert.equal(frag(await get("/callback/steam?" + q, s.cookie)), "!failed", "answer meant for another site");
});

await t("refuses a callback without the matching state cookie (login CSRF)", async () => {
  const s = await begin("github");
  assert.equal(frag(await get("/callback/github?code=good&state=" + s.state)), "!expired");
  assert.equal(frag(await get("/callback/github?code=good&state=other", s.cookie)), "!expired");
  const d = await begin("discord");
  assert.equal(frag(await get("/callback/github?code=good&state=" + d.state, d.cookie)), "!expired", "cookie for another provider");
});

await t("cancel, bad code, bad tab number, not set up", async () => {
  const s = await begin("github");
  assert.equal(frag(await get("/callback/github?error=access_denied&state=" + s.state, s.cookie)), "!denied");
  assert.equal(frag(await get("/callback/github?code=bad&state=" + s.state, s.cookie)), "!failed");
  assert.equal(frag(await get("/start/github?n=short")), "!expired");
  const bare = await worker.fetch(new Request(W + "/start/discord?n=" + N), { SITE_URL: SITE, PASS_SIGNING_KEY: PKCS8 });
  assert.equal(frag(bare), "!setup");
});

await t("only GET; unknown paths are 404", async () => {
  assert.equal((await worker.fetch(new Request(W + "/start/github", { method: "POST" }), env)).status, 405);
  assert.equal((await get("/start/twitter?n=" + N)).status, 404);
  assert.equal((await get("/admin")).status, 404);
});

await t("pass format matches what the site checks", async () => {
  const pass = await signPass({ v: 1, p: "github", id: "1" }, PKCS8);
  assert.match(pass, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/);
});

console.log(n + " tests passed");
