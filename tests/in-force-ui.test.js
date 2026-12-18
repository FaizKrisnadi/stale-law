import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const pilotJsonText = fs.readFileSync(path.join(rootDir, "data/pilot-data.json"), "utf8");

function makeElement(id, tagName = "DIV"){
  const listeners = {};
  const attrs = {};
  return {
    id,
    tagName,
    value: "",
    innerHTML: "",
    textContent: "",
    hidden: false,
    style: {},
    children: [],
    setAttribute(k, v){ attrs[k] = String(v); },
    getAttribute(k){ return attrs[k] ?? null; },
    addEventListener(type, fn){ (listeners[type] ||= []).push(fn); },
    dispatch(type, ev = {}){
      const event = { preventDefault(){}, target: this, ...ev };
      for(const fn of listeners[type] || []) fn(event);
    },
    closest(){ return null; },
    focus(){},
    select(){},
    blur(){},
    scrollIntoView(){},
    querySelectorAll(){ return []; }
  };
}

test("app.js UI flows: Art. vs Pasal fallback, Escape reset, filter sync, ARIA empty state, and copyCitation", async () => {
  const els = {
    "#q": makeElement("q", "INPUT"),
    "#list": makeElement("list", "UL"),
    "#rail-empty": makeElement("rail-empty", "DIV"),
    "#railfoot": makeElement("railfoot", "DIV"),
    "#panel": makeElement("panel", "SECTION"),
    "#counts": makeElement("counts", "SPAN"),
    "#filters": makeElement("filters", "DIV")
  };

  const filterButtons = ["all", "amended", "clean", "ended"].map(f => {
    const b = makeElement("", "BUTTON");
    b.setAttribute("data-f", f);
    b.setAttribute("aria-pressed", f === "all" ? "true" : "false");
    return b;
  });

  let copyBtn = null;
  let clipboardCalls = 0;

  // Intercept #panel innerHTML writes to expose dynamic #copy button
  let panelHtml = "";
  Object.defineProperty(els["#panel"], "innerHTML", {
    get(){ return panelHtml; },
    set(val){
      panelHtml = val;
      copyBtn = val.includes('id="copy"') ? makeElement("copy", "BUTTON") : null;
      if(copyBtn) copyBtn.textContent = "Copy citation";
    }
  });

  els["#panel"].querySelectorAll = () => [];
  els["#filters"].querySelectorAll = () => filterButtons;

  globalThis.document = {
    activeElement: { tagName: "BODY" },
    body: { appendChild(){}, removeChild(){} },
    querySelector(sel){
      if(sel === "#copy") return copyBtn;
      return els[sel] || null;
    },
    querySelectorAll(sel){
      if(sel === "#filters button") return filterButtons;
      return [];
    },
    addEventListener(){},
    createElement(){ return makeElement("", "TEXTAREA"); }
  };
  globalThis.location = { hash: "#uu-25-2007/100%" };
  globalThis.history = { replaceState(_s, _t, url){ globalThis.location.hash = url; } };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText(){
          clipboardCalls += 1;
          return Promise.resolve();
        }
      }
    }
  });
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => JSON.parse(pilotJsonText)
  });

  await import(`../in-force/app.js?t=${Date.now()}`);
  await new Promise(r => setTimeout(r, 20));

  // Malformed boot hash should not crash and should render default instrument
  assert.match(els["#panel"].innerHTML, /Investment law/);
  assert.equal(els["#rail-empty"].hidden, true);

  // Searching "ACFTA Art. 99" should show "Art. 99 is not recorded", not "Pasal 99"
  els["#q"].value = "ACFTA Art. 99";
  els["#q"].dispatch("input", { target: els["#q"] });
  assert.match(els["#panel"].innerHTML, /<b>Art\. 99<\/b> is not recorded/);

  // Searching "UU 25/2007 Pasal 1" should show "Pasal 1 is not recorded", not Pasal 12
  els["#q"].value = "UU 25/2007 Pasal 1";
  els["#q"].dispatch("input", { target: els["#q"] });
  assert.match(els["#panel"].innerHTML, /<b>Pasal 1<\/b> is not recorded/);

  // Searching unmatched query moves empty message to #rail-empty (outside #list) and updates #panel
  els["#q"].value = "zzzz-no-match";
  els["#q"].dispatch("input", { target: els["#q"] });
  assert.equal(els["#list"].innerHTML, "");
  assert.equal(els["#list"].hidden, true);
  assert.equal(els["#rail-empty"].hidden, false);
  assert.match(els["#rail-empty"].innerHTML, /Nothing matches/);
  assert.match(els["#panel"].innerHTML, /No matching instrument/);

  // Pressing Escape clears search and restores #panel (does not stay stuck on "No matching instrument")
  els["#q"].dispatch("keydown", { key: "Escape", target: els["#q"] });
  assert.equal(els["#q"].value, "");
  assert.equal(els["#rail-empty"].hidden, true);
  assert.equal(els["#list"].hidden, false);
  assert.match(els["#panel"].innerHTML, /Investment law/);

  // Clicking "Ended" filter syncs #panel to the matching ended instrument (bit-1994)
  els["#filters"].dispatch("click", {
    target: { closest: () => filterButtons[3] }
  });
  assert.match(els["#panel"].innerHTML, /China–Indonesia bilateral investment treaty/);

  // Reset filter to "all" and verify rapid double-click on Copy citation restores "Copy citation"
  els["#filters"].dispatch("click", {
    target: { closest: () => filterButtons[0] }
  });
  assert.ok(copyBtn);
  copyBtn.dispatch("click");
  await new Promise(r => setTimeout(r, 10));
  assert.equal(copyBtn.textContent, "Copied");

  copyBtn.dispatch("click");
  await new Promise(r => setTimeout(r, 10));
  assert.equal(copyBtn.textContent, "Copied");
  assert.equal(clipboardCalls, 2);

  await new Promise(r => setTimeout(r, 1250));
  assert.equal(copyBtn.textContent, "Copy citation");
});
