import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const htmlPages = [
  "index.html",
  "memo.html",
  "evidence-index.html",
  "probe-pack.html",
  "verification-log.html",
  "baseline-test.html",
  "in-force/index.html"
];

const secondaryPages = [
  "memo.html",
  "evidence-index.html",
  "probe-pack.html",
  "verification-log.html",
  "baseline-test.html"
];

test("pilot-data.json has canonical 9 instruments, 17 provisions, and 18 claims", () => {
  const data = JSON.parse(fs.readFileSync(path.join(rootDir, "data/pilot-data.json"), "utf8"));
  assert.equal(data.instruments.length, 9);
  const provisionCount = data.instruments.reduce((n, item) => n + (item.units || []).length, 0);
  assert.equal(provisionCount, 17);
  assert.equal(data.claims.length, 18);
});

test("all HTML pages have valid structure and resolve local links/assets", () => {
  for (const relPath of htmlPages) {
    const fullPath = path.join(rootDir, relPath);
    const html = fs.readFileSync(fullPath, "utf8");
    assert.match(html, /<!DOCTYPE html>/i, `${relPath} missing DOCTYPE`);
    assert.match(html, /<html lang="en">/, `${relPath} missing html lang`);
    assert.match(html, /<title>[^<]+<\/title>/, `${relPath} missing title`);

    const refs = [...html.matchAll(/\b(?:href|src)="([^"]+)"/g)].map(m => m[1]);
    for (const ref of refs) {
      if (
        ref.startsWith("http://") ||
        ref.startsWith("https://") ||
        ref.startsWith("data:") ||
        ref.startsWith("#") ||
        ref.startsWith("mailto:")
      ) {
        continue;
      }
      const cleanRef = ref.split("#")[0].split("?")[0];
      const target = path.resolve(path.dirname(fullPath), cleanRef);
      assert.ok(fs.existsSync(target), `Broken local reference "${ref}" in ${relPath}`);
    }
  }
});

test("secondary pages use shared styles/doc.css and memo.html has no ACFTA date drift", () => {
  assert.ok(fs.existsSync(path.join(rootDir, "styles/doc.css")));
  for (const relPath of secondaryPages) {
    const html = fs.readFileSync(path.join(rootDir, relPath), "utf8");
    assert.match(html, /<link rel="stylesheet" href="styles\/doc\.css">/, `${relPath} missing shared stylesheet`);
    assert.doesNotMatch(html, /@page\s*\{/, `${relPath} still duplicates inline @page CSS`);
  }

  const memoHtml = fs.readFileSync(path.join(rootDir, "memo.html"), "utf8");
  assert.doesNotMatch(memoHtml, /ACFTA IIA \(in force 2010\)/);
  assert.match(memoHtml, /ACFTA IIA \(in force by 2020; exact 2010 date unresolved\)/);
});

test("canonical claim IDs and probe IDs stay aligned across pages", () => {
  const data = JSON.parse(fs.readFileSync(path.join(rootDir, "data/pilot-data.json"), "utf8"));
  const canonicalClaimIds = new Set(data.claims.map(c => c.id));

  const indexHtml = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const indexClaims = new Set([...indexHtml.matchAll(/<span class="id">([^<]+)<\/span>/g)].map(m => m[1]));
  assert.deepEqual(indexClaims, canonicalClaimIds);

  const evHtml = fs.readFileSync(path.join(rootDir, "evidence-index.html"), "utf8");
  const evClaims = new Set([...evHtml.matchAll(/<tbody>([\s\S]*?)<\/tbody>/g)][0][1]
    .matchAll(/<tr><td>([^<]+)<\/td>/g)
    .map(m => m[1]));
  assert.deepEqual(evClaims, canonicalClaimIds);

  const indexProbes = new Set([...indexHtml.matchAll(/<tr><td>(P\d+)<\/td>/g)].map(m => m[1]));
  const probePackHtml = fs.readFileSync(path.join(rootDir, "probe-pack.html"), "utf8");
  const packProbes = new Set([...probePackHtml.matchAll(/<tr><td>(P\d+)<\/td>/g)].map(m => m[1]));
  assert.equal(indexProbes.size, 12);
  assert.deepEqual(packProbes, indexProbes);
});

test("in-force HTML uses ES module, sibling ARIA status container, and no dead state.active", () => {
  const inForceHtml = fs.readFileSync(path.join(rootDir, "in-force/index.html"), "utf8");
  const appJs = fs.readFileSync(path.join(rootDir, "in-force/app.js"), "utf8");

  assert.match(inForceHtml, /<script type="module" src="\.\/app\.js"><\/script>/);
  assert.match(inForceHtml, /<ul class="list" id="list" role="listbox" aria-label="Instruments"><\/ul>\s*<div class="rail-empty" id="rail-empty" role="status" aria-live="polite" hidden><\/div>/);
  assert.match(inForceHtml, /<section class="panel" id="panel" aria-live="polite"><\/section>/);
  assert.doesNotMatch(appJs, /state\.active/);
  assert.doesNotMatch(appJs, /active\s*:/);
});
