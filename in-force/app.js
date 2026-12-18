import {
  TODAY, PAST, esc, fmt, eventTiming, statusOf, shortStatus,
  prepareIndex, parseCitation, filterResults, resolveBootState
} from "./lib.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const COPY_LABEL = "Copy citation";

let INDEX = [];
let copyTimer = null;

const state = { id:"uu-25-2007", unit:"Pasal 7", asof:TODAY, compare:false, q:"", filter:"all" };

function results(){
  return filterResults(INDEX, { q: state.q, filter: state.filter, asof: state.asof });
}

function emptyRailMarkup(){
  return state.q
    ? `Nothing matches “${esc(state.q)}”.<br>Try a number and a year, for example <b>25/2007</b>.`
    : `No instrument has that status on ${fmt(state.asof)}.<br><b>Ended</b> only matches an instrument that is no longer available.`;
}

function emptyPanelMarkup(){
  return state.q
    ? '<p class="gloss" role="status">No matching instrument. Try another citation or search term.</p>'
    : `<p class="gloss" role="status">No instrument has that status on ${esc(fmt(state.asof))}.</p>`;
}

function renderRail(){
  const rows = results();
  const list = $("#list");
  const railEmpty = $("#rail-empty");

  if(!rows.length){
    list.innerHTML = "";
    list.hidden = true;
    railEmpty.innerHTML = emptyRailMarkup();
    railEmpty.hidden = false;
  } else {
    railEmpty.hidden = true;
    railEmpty.innerHTML = "";
    list.hidden = false;
    list.innerHTML = rows.map((r, i) => {
      const st = statusOf(r.e, state.asof);
      const sel = r.e.id === state.id;
      return `<li class="row" role="option" tabindex="0" data-id="${r.e.id}"
                  aria-selected="${sel}" data-i="${i}">
        <span class="r-ref">${esc(r.e.ref)}</span>
        <span class="r-status ${st.cls}">${esc(shortStatus(st))}</span>
        <span class="r-title">${esc(r.e.title)}</span>
        ${r.hit && state.q ? `<span class="r-hit">matched <b>${esc(r.hit)}</b></span>` : ""}
      </li>`;
    }).join("");
  }

  $("#railfoot").innerHTML = `${rows.length} of ${INDEX.length} shown · press <b style="color:var(--muted)">/</b> to search`;
}

function entryById(id){ return INDEX.find(e => e.id === id) || INDEX[0]; }
function unitOf(entry, ref){ return (entry.units || []).find(u => u.ref === ref) || null; }
function chipLabel(u){
  if(!u) return "";
  if(u.ref.indexOf("Pasal ") === 0) return u.ref;
  return u.short || u.ref;
}

function renderPanel(){
  if(copyTimer){ clearTimeout(copyTimer); copyTimer = null; }
  const e = entryById(state.id);
  const panel = $("#panel");

  if(!e){ panel.innerHTML = ""; return; }

  const st = statusOf(e, state.asof);
  const stPast = statusOf(e, PAST);
  const stCurrent = statusOf(e, TODAY);

  const requested = parseCitation(state.q);
  // Do not display an unrelated provision when an explicit citation is absent.
  const unit = unitOf(e, state.unit) || ((!requested.article && !requested.row) ? (e.units || [])[0] : null) || null;
  const last = (e.events || []).filter(x => x.amend && eventTiming(x.date, state.asof) === "before").slice(-1)[0];

  const head = state.compare ? `
    <div class="eyebrow"><span class="verdict ${st.cls}">${esc(e.ref)}</span>
      <span class="asof">two dates</span></div>
    <h1 class="p-title">${esc(e.title)}</h1>
    <div class="p-sub">${esc(e.titleId)}</div>` : `
    <div class="eyebrow"><span class="verdict ${st.cls}">${esc(st.word)}</span>
      <span class="asof">on ${fmt(state.asof)}</span></div>
    <h1 class="p-title">${esc(e.title)}</h1>
    <div class="p-sub">${esc(e.ref)} · ${esc(e.titleId)}</div>`;

  const controls = `
    <div class="controls">
      ${state.compare ? "" : `
      <div class="seg" role="group" aria-label="As-of date">
        <button data-asof="${PAST}" aria-pressed="${state.asof===PAST}">1 Mar 2020</button>
        <button data-asof="${TODAY}" aria-pressed="${state.asof===TODAY}">9 Nov 2026</button>
      </div>
`}
      <button class="ghost" id="cmp" aria-pressed="${state.compare}">Compare 1 Mar 2020 / 9 Nov 2026</button>
      ${state.compare ? "" : `<button class="ghost" id="copy">${COPY_LABEL}</button>`}
    </div>`;

  const compareBlock = state.compare ? `
    <div class="compare">
      <div>
        <span class="c-date">${fmt(PAST)}</span>
        <span class="c-verdict ${stPast.cls}">${esc(stPast.word)}</span>
        <p>${esc(stPast.note)}</p>
      </div>
      <div>
        <span class="c-date">${fmt(TODAY)}</span>
        <span class="c-verdict ${stCurrent.cls}">${esc(stCurrent.word)}</span>
        <p>${esc(stCurrent.note)}</p>
      </div>
    </div>` : "";

  const ended = st.tone === "bad" || st.word.indexOf("Terminated") === 0;
  const facts = state.compare ? "" : `
    <dl class="facts">
      <div class="fact"><dt>${ended ? "Terminated" : (st.word === "Not yet in force" ? "Not yet in force" : (e.sinceWord || "In force since"))}</dt><dd class="num">${esc(ended ? "31 Mar 2015" : e.sinceLabel)}</dd></div>
      <div class="fact"><dt>${st.tone === "bad" ? "Survival expired" : (ended ? "Survival runs to" : "Last change")}</dt><dd>${st.tone === "bad" ? "31 Mar 2025" : (ended ? "31 Mar 2025" : (last ? `<span class="v">${esc(last.label)}</span><span class="d">${esc(last.date)}</span>` : "None known"))}</dd></div>
      <div class="fact"><dt>Provisions here</dt><dd class="num">${(e.units || []).length}</dd></div>
      <div class="fact"><dt>Amendments</dt><dd class="num">${(e.events || []).filter(x => x.amend && eventTiming(x.date, state.asof) === "before").length}</dd></div>
    </dl>`;

  const canShowProvision = !state.compare && state.asof === TODAY && st.word !== "Not yet in force" && st.tone !== "bad";
  const provision = unit && !canShowProvision ? `
    <h2 class="part">Provision</h2>
    <p class="gloss">The index does not reconstruct article text for historical dates or reproduce excerpts from an instrument that had ended. Select 9 Nov 2026 to view a recorded excerpt where available. Consult the linked source for historical wording.</p>
  ` : unit ? `
    <h2 class="part">Provision recorded 9 Nov 2026</h2>
    <div class="p-ref"><span class="k">${esc(unit.ref)}</span>
      <span class="tag ${unit.state}">${esc(unit.label)}</span></div>
    ${(unit.text && unit.text.length) ? `<blockquote>${unit.text.map(t => `<p>${esc(t)}</p>`).join("")}</blockquote>` : ""}
    <p class="gloss">${esc(unit.gloss)}</p>
    ${unit.note ? `<p class="note">${esc(unit.note)}</p>` : ""}
  ` : (state.q && (requested.article || requested.row) ? `
    <h2 class="part">Provision</h2>
    <p class="gloss"><b>${esc(requested.article ? `${requested.articleLabel} ${requested.article}` : `KBLI ${requested.row}`)}</b> is not recorded in this index. It may exist and be unquoted, or it may not exist. The chain below shows what changed in the statute.</p>
  ` : "");

  const chain = `
    <h2 class="part">Recorded chain · includes later events</h2>
    <table class="chain">
      <caption class="sr">Amendment chain for ${esc(e.ref)}</caption>
      <thead><tr><th scope="col">Date</th><th scope="col">Change</th></tr></thead>
      <tbody>
        ${(e.events || []).map(ev => `
          <tr class="${ev.amend ? "amend" : ""}">
            <td class="d num">${esc(ev.date)}</td>
            <td><p>${ev.label ? `<b class="inst">${esc(ev.label)}</b> · ` : ""}${esc(ev.what)}</p>${ev.loc ? `<span class="loc">${esc(ev.loc)}</span>` : ""}</td>
          </tr>`).join("")}
      </tbody>
    </table>`;

  const others = (e.units || []).filter(u => !unit || u.ref !== unit.ref);
  const chips = others.length ? `
    <h2 class="part">Other provisions</h2>
    <div class="chips">
      ${others.map(u => `<button data-unit="${esc(u.ref)}">${esc(chipLabel(u))}</button>`).join("")}
    </div>` : "";

  const prov = `
    <div class="prov">
      <div><b>Source</b> · <a href="${e.source.url}" target="_blank" rel="noopener">${esc(e.source.label)}</a></div>
      <div class="row2"><b>Retrieved</b> · 9 November 2026</div>
      <div class="row2"><b>Limits</b> · ${esc(e.source.notes)}</div>
    </div>`;

  panel.innerHTML = `<div class="p-head">${head}</div>${controls}${compareBlock}${facts}${provision}${chain}${chips}${prov}`;
  bindPanel(e);
}

function bindPanel(e){
  $$("[data-asof]", $("#panel")).forEach(b => b.addEventListener("click", () => {
    state.asof = b.getAttribute("data-asof");
    state.compare = false;
    renderAll();
  }));

  const cmp = $("#cmp");
  if(cmp) cmp.addEventListener("click", () => { state.compare = !state.compare; renderAll(); });

  const cp = $("#copy");
  if(cp) cp.addEventListener("click", () => copyCitation(e));

  $$("[data-unit]", $("#panel")).forEach(b => b.addEventListener("click", () => {
    state.unit = b.getAttribute("data-unit");
    renderAll();
    const head = document.querySelector(".part");
    if(head) head.scrollIntoView({block:"start", behavior:"smooth"});
  }));
}

function copyCitation(e){
  const unit = unitOf(e, state.unit);
  const st = statusOf(e, state.asof);
  const text = `${e.ref}${unit ? ", " + unit.ref : ""} — ${st.word.toLowerCase()} on ${fmt(state.asof)}.`;
  const done = () => {
    const b = $("#copy");
    if(!b) return;
    if(copyTimer) clearTimeout(copyTimer);
    b.textContent = "Copied";
    copyTimer = setTimeout(() => {
      copyTimer = null;
      const btn = $("#copy");
      if(btn) btn.textContent = COPY_LABEL;
    }, 1200);
  };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done).catch(fallback);
  } else fallback();

  function fallback(){
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); done(); } catch(_) {}
    document.body.removeChild(ta);
  }
}

function renderAll(){
  renderRail();
  renderPanel();
  $("#counts").textContent = `${INDEX.length} instruments · ${INDEX.reduce((n,e) => n + (e.units || []).length, 0)} provisions`;
  const url = `#${state.id}/${encodeURIComponent(state.unit || "")}?asof=${state.asof}${state.compare ? "&cmp=1" : ""}`;
  history.replaceState(null, "", url);
}

function syncView(){
  const rows = results();
  if(!rows.length){
    renderRail();
    $("#panel").innerHTML = emptyPanelMarkup();
    return;
  }
  if(!rows.some(r => r.e.id === state.id)){
    openRow(rows[0], false);
    return;
  }
  if(!state.q && !state.unit){
    const cur = entryById(state.id);
    state.unit = ((cur.units || [])[0] || {}).ref || null;
  }
  renderAll();
}

function openRow(r, focusPanel){
  state.id = r.e.id;
  const requested = parseCitation(state.q);
  state.unit = r.unit ? r.unit.ref : (requested.article || requested.row ? null : ((r.e.units || [])[0] || {}).ref || null);
  state.compare = false;
  renderAll();
  if(focusPanel) $("#panel").scrollIntoView({block:"start", behavior:"smooth"});
}

function bindEvents(){
  $("#q").addEventListener("input", ev => {
    state.q = ev.target.value;
    if(!state.q){ syncView(); return; }
    renderRail();
    const rows = results();
    if(rows.length){ openRow(rows[0], false); }
    else { $("#panel").innerHTML = emptyPanelMarkup(); }
  });

  $("#q").addEventListener("keydown", ev => {
    const rows = results();
    if(ev.key === "ArrowDown" || ev.key === "ArrowUp"){
      ev.preventDefault();
      if(!rows.length) return;
      const dir = ev.key === "ArrowDown" ? 1 : -1;
      const cur = Math.max(0, rows.findIndex(r => r.e.id === state.id));
      const next = rows[(cur + dir + rows.length) % rows.length];
      openRow(next, false);
    }
    if(ev.key === "Enter"){ ev.preventDefault(); $("#q").blur(); }
    if(ev.key === "Escape"){
      ev.target.value = "";
      state.q = "";
      syncView();
    }
  });

  $("#list").addEventListener("click", ev => {
    const li = ev.target.closest(".row");
    if(!li) return;
    const rows = results();
    const r = rows.find(x => x.e.id === li.getAttribute("data-id"));
    if(r) openRow(r, true);
  });

  $("#list").addEventListener("keydown", ev => {
    if(ev.key !== "Enter" && ev.key !== " ") return;
    const li = ev.target.closest(".row");
    if(!li) return;
    ev.preventDefault();
    const rows = results();
    const r = rows.find(x => x.e.id === li.getAttribute("data-id"));
    if(r) openRow(r, true);
  });

  $("#filters").addEventListener("click", ev => {
    const b = ev.target.closest("button[data-f]");
    if(!b) return;
    state.filter = b.getAttribute("data-f");
    $$("#filters button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    syncView();
  });

  document.addEventListener("keydown", ev => {
    if(ev.key === "/" && document.activeElement.tagName !== "INPUT"){
      ev.preventDefault(); $("#q").focus(); $("#q").select();
    }
  });
}

async function boot(){
  try {
    const res = await fetch("../data/pilot-data.json");
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    INDEX = prepareIndex(data.instruments || []);
  } catch(_) {
    $("#panel").innerHTML = '<p class="gloss" role="status">Could not load the instrument index. Serve this site over HTTP to load <code>data/pilot-data.json</code>.</p>';
    return;
  }

  Object.assign(state, resolveBootState(location.hash, INDEX, state));
  bindEvents();
  renderAll();
}

boot();
