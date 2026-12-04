# hp-auth: sign-in for the website

Decision: [ADR 0022](https://github.com/Hound-Protocol/Joint-Operations/blob/main/docs/decisions/0022-sign-in-returns.md) · Tests: `node tests/auth_test.mjs`

A small Cloudflare Worker that tells the website which **GitHub**, **Discord** or **Steam** account a visitor holds. It answers with a short pass signed with its own key, which the website checks in the browser. It keeps no storage and no logs, and it asks for no permissions beyond who someone is. GitHub and Discord access is revoked as soon as the account has been read.

| Address | What it does |
|---|---|
| `/start/<github\|discord\|steam>?n=…` | Sends the visitor to the provider's sign-in page |
| `/callback/<provider>` | Confirms the account, signs the pass, sends the visitor back to `SITE_URL#/signin/<pass>` |
| `/health` | Which settings are present (yes or no only) |

## Settings

| Name | Kind | Where it comes from |
|---|---|---|
| `SITE_URL` | variable, `wrangler.toml` | The website's address |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | secrets | GitHub OAuth app *Hound Protocol Sign-in* |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | secrets | Discord application *Hound Protocol*, OAuth2 page |
| `PASS_SIGNING_KEY` | secret | `keygen.mjs`; its public half goes into the website's `signin.auth.passKey` |

Secrets are typed into `npx wrangler secret put <NAME>` on the owner's computer and never written to a file, chat or this repository. Steam needs no key.

## Setup (owner, once)
1. `cd tools/hp-auth && npx wrangler login && npx wrangler deploy`. Note the address it prints: `https://hp-auth.<your-subdomain>.workers.dev`.
2. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App. Homepage: the website. Callback URL: `<worker>/callback/github`. Generate a client secret.
3. Discord Developer Portal → your application → OAuth2 → Redirects: add `<worker>/callback/discord`. Copy the Client ID; reset and copy the Client Secret.
4. `npx wrangler secret put` for each of the four GitHub and Discord settings.
5. `node keygen.mjs 2> pass-public.txt | npx wrangler secret put PASS_SIGNING_KEY`.
6. Put the Worker address and the content of `pass-public.txt` into the website's `site/data/config.json` under `signin.auth` (`url`, `passKey`).
7. Check: `<worker>/health` shows `true` everywhere.

## Changing the key
Run step 5 again, then update `signin.auth.passKey`. Passes signed with the old key stop working at once.

## Turning it off
`npx wrangler delete hp-auth`, delete the GitHub OAuth app, remove the Discord redirect, and clear `signin.auth.url`. The website then hides sign-in and keeps the username lookup and *Prove it's you*.
