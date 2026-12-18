/* Tests for the claims block the Discord jobs board writes into contract issues (site/src/js/03-data.js).
   Run: node tests/claims_block_test.mjs. The helpers sit between two marker comments so they can be loaded without the browser. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../site/src/js/03-data.js", import.meta.url), "utf8");
const a = src.indexOf("/* claims-block:start */"), b = src.indexOf("/* claims-block:end */");
assert.ok(a > -1 && b > a, "03-data.js must wrap the claims helpers in claims-block:start / claims-block:end markers");
const { parseClaimsBlock, contractId, mergeContractLists } = new Function(src.slice(a, b) + "; return { parseClaimsBlock, contractId, mergeContractLists };")();
const S = "<!-- hound-claims -->", E = "<!-- /hound-claims -->";

assert.deepEqual(parseClaimsBlock(`Goal\n${S}1:Mira;2:Jonas;1:Mira again${E}\nmore`), ["Mira", "Jonas"], "names, de-duplicated by id");
assert.deepEqual(parseClaimsBlock(null), []);
assert.deepEqual(parseClaimsBlock(""), []);
assert.deepEqual(parseClaimsBlock(`${S}1:Mira`), [], "unterminated block");
assert.deepEqual(parseClaimsBlock(`${S}1:a${E} ${S}2:b${E}`), [], "doubled block");
assert.deepEqual(parseClaimsBlock(`${S}abc:bad;3:ok;4:${E}`), ["ok"], "malformed entries skipped");
assert.deepEqual(parseClaimsBlock("1:Mira;2:Jonas outside the block"), [], "text outside the block is ignored");
assert.deepEqual(parseClaimsBlock(`${E}1:x${S}`), [], "closing before opening");

assert.equal(contractId("<!-- hound-contract:C07 -->\nGoal"), "C07");
assert.equal(contractId("no marker"), "");
assert.equal(contractId(null), "");
assert.equal(contractId("no marker", "[C22] Website accessibility pass"), "C22", "tools/publish_contracts.py puts [Cxx] in the title");
assert.equal(contractId("<!-- hound-contract:C07 -->", "[C99] other"), "C07", "the body marker wins");
assert.equal(contractId("x", "Plain title"), "");
assert.equal(contractId("x", "[not an id here] title"), "");

const live = [{ id: "#12", cid: "C01", live: true }, { id: "#13", cid: "", live: true }];
const planned = [{ id: "C01", status: "planned" }, { id: "C02", status: "planned" }, { id: "C03", status: "done" }];
assert.deepEqual(mergeContractLists(live, planned).map((c) => c.id), ["#12", "#13", "C02", "C03"], "published contracts replace their plan; the rest stay");
assert.deepEqual(mergeContractLists([], planned).map((c) => c.id), ["C01", "C02", "C03"]);
console.log("claims block tests passed");
