/* Make the pass signing key for hp-auth (ADR 0022). Run on the owner's own computer:
     node tools/hp-auth/keygen.mjs 2> pass-public.txt | npx wrangler secret put PASS_SIGNING_KEY
   The private key goes straight from this program into the Worker's secret store and is never shown or saved.
   The public key (safe to share) is written to standard error, into pass-public.txt: it goes into the website's
   site/data/config.json as signin.auth.passKey. */
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const b64 = (buf) => Buffer.from(buf).toString("base64");
process.stdout.write(b64(await crypto.subtle.exportKey("pkcs8", privateKey)));
process.stderr.write(b64(await crypto.subtle.exportKey("raw", publicKey)) + "\n");
