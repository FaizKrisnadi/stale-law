import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  TODAY,
  PAST,
  eventTiming,
  statusOf,
  shortStatus,
  prepareIndex,
  parseCitation,
  matchEntry,
  filterResults,
  resolveBootState
} from "../in-force/lib.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const pilotData = JSON.parse(fs.readFileSync(path.join(rootDir, "data/pilot-data.json"), "utf8"));
const INDEX = prepareIndex(pilotData.instruments);

test("eventTiming classifies full dates and year-only intervals", () => {
  assert.equal(eventTiming("2 Nov 2020", PAST), "after");
  assert.equal(eventTiming("2 Nov 2020", TODAY), "before");
  assert.equal(eventTiming("31 Mar 2015", "2015-03-31"), "before");
  assert.equal(eventTiming("2022", TODAY), "before");
  assert.equal(eventTiming("2022", PAST), "after");
  assert.equal(eventTiming("2020", PAST), "unknown");
  assert.equal(eventTiming("not-a-date", TODAY), "unknown");
});

test("statusOf resolves treaty survival, not-yet-in-force, amended, and unresolved dates", () => {
  const bit = INDEX.find(e => e.id === "bit-1994");
  assert.equal(statusOf(bit, "2014-01-01").tone, "ok");
  assert.equal(statusOf(bit, PAST).word, "Terminated · survival running");
  assert.equal(statusOf(bit, TODAY).tone, "bad");
  assert.equal(statusOf(bit, TODAY).word, "Not available");

  const uu25 = INDEX.find(e => e.id === "uu-25-2007");
  assert.equal(statusOf(uu25, PAST).word, "In force");
  assert.equal(statusOf(uu25, TODAY).word, "In force · amended");

  const perpres10 = INDEX.find(e => e.id === "perpres-10-2021");
  assert.equal(statusOf(perpres10, PAST).word, "Not yet in force");
  assert.equal(statusOf(perpres10, TODAY).word, "In force · amended");

  const acfta = INDEX.find(e => e.id === "acfta-iia");
  assert.equal(statusOf(acfta, PAST).word, "In force");
  assert.equal(statusOf(acfta, TODAY).word, "In force");

  const syntheticUnresolved = {
    id: "synthetic",
    since: "2015-01-01",
    events: [{ date: "2020", label: "Test", amend: true }]
  };
  assert.equal(statusOf(syntheticUnresolved, PAST).word, "Date unresolved");
  assert.equal(shortStatus(statusOf(syntheticUnresolved, PAST)), "check date");
});

test("parseCitation preserves Art. vs Pasal prefix and enforces word boundaries", () => {
  assert.deepEqual(parseCitation("UU 25/2007 Pasal 1"), {
    article: "1",
    articleLabel: "Pasal",
    row: null
  });
  assert.deepEqual(parseCitation("ACFTA Art. 99"), {
    article: "99",
    articleLabel: "Art.",
    row: null
  });
  assert.deepEqual(parseCitation("Perpres 10/2021 KBLI 24202B1"), {
    article: null,
    articleLabel: null,
    row: "24202B1"
  });
  assert.deepEqual(parseCitation("part 7 of something"), {
    article: null,
    articleLabel: null,
    row: null
  });
});

test("matchEntry does not prefix-match unrecorded citations onto longer provisions", () => {
  const uu25 = INDEX.find(e => e.id === "uu-25-2007");
  const p1 = matchEntry(uu25, "UU 25/2007 Pasal 1");
  assert.ok(p1.score > 0);
  assert.equal(p1.unit, null);

  const p3 = matchEntry(uu25, "UU 25/2007 Pasal 3");
  assert.ok(p3.score > 0);
  assert.equal(p3.unit, null);

  const p12 = matchEntry(uu25, "UU 25/2007 Pasal 12");
  assert.equal(p12.unit?.ref, "Pasal 12");

  const p32 = matchEntry(uu25, "UU 25/2007 Pasal 32");
  assert.equal(p32.unit?.ref, "Pasal 32");

  const acfta = INDEX.find(e => e.id === "acfta-iia");
  assert.equal(matchEntry(acfta, "ACFTA Art. 1").unit, null);
  assert.equal(matchEntry(acfta, "ACFTA Art. 99").unit, null);
  assert.equal(matchEntry(acfta, "ACFTA Art. 7").unit?.ref, "Art. 7(2)(a)");

  const perpres10 = INDEX.find(e => e.id === "perpres-10-2021");
  assert.equal(matchEntry(perpres10, "KBLI 24202").unit?.short, "24202");
  assert.equal(matchEntry(perpres10, "KBLI 24202B1").unit?.short, "24202B1");
});

test("filterResults respects status filters on both pilot dates", () => {
  const endedToday = filterResults(INDEX, { filter: "ended", asof: TODAY });
  assert.deepEqual(endedToday.map(r => r.e.id), ["bit-1994"]);

  const endedPast = filterResults(INDEX, { filter: "ended", asof: PAST });
  assert.deepEqual(endedPast, []);

  const amendedToday = filterResults(INDEX, { filter: "amended", asof: TODAY });
  assert.deepEqual(amendedToday.map(r => r.e.id), ["uu-25-2007", "uu-5-1986", "perpres-10-2021"]);
});

test("resolveBootState handles malformed hashes, optional unit segments, and single decoding", () => {
  assert.doesNotThrow(() => resolveBootState("#uu-25-2007/100%", INDEX));
  const malformed = resolveBootState("#uu-25-2007/100%", INDEX);
  assert.equal(malformed.id, "uu-25-2007");
  assert.equal(malformed.unit, "Pasal 7");

  const badWhole = resolveBootState("#bad%hash", INDEX);
  assert.equal(badWhole.id, "uu-25-2007");
  assert.equal(badWhole.unit, "Pasal 7");

  const noSlash = resolveBootState("#bit-1994", INDEX);
  assert.equal(noSlash.id, "bit-1994");
  assert.equal(noSlash.unit, "Survival clause");

  const noSlashWithQuery = resolveBootState("#bit-1994?asof=2020-03-01", INDEX);
  assert.equal(noSlashWithQuery.id, "bit-1994");
  assert.equal(noSlashWithQuery.unit, "Survival clause");
  assert.equal(noSlashWithQuery.asof, PAST);

  const singleDecode = resolveBootState("#uu-25-2007/100%25", INDEX);
  assert.equal(singleDecode.id, "uu-25-2007");
  assert.equal(singleDecode.unit, "100%");

  const full = resolveBootState("#uu-25-2007/Pasal%2032?asof=2020-03-01&cmp=1", INDEX);
  assert.equal(full.id, "uu-25-2007");
  assert.equal(full.unit, "Pasal 32");
  assert.equal(full.asof, PAST);
  assert.equal(full.compare, true);
});
