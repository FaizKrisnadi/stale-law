export const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
export const TODAY = "2026-11-09";
export const PAST = "2020-03-01";

export function esc(s){
  return String(s == null ? "" : s)
    .replace(/&/g,"&amp;")
    .replace(/</g,"&lt;")
    .replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;");
}

export function fmt(iso){
  const [y,m,d] = (iso || "").split("-").map(Number);
  return m ? `${d} ${MONTHS[m - 1]} ${y}` : String(y || "");
}

export const norm = s => String(s || "").toLowerCase();

/* A year alone is an interval, not an invented effective date. */
export function eventTiming(label, date){
  const value = String(label);
  const y = value.match(/^(\d{4})$/);
  if(y){
    const year = Number(y[1]), selected = Number(date.slice(0,4));
    return year < selected ? "before" : year > selected ? "after" : "unknown";
  }
  const m = value.match(/^(\d{1,2})\s+([A-Za-z]{3})\w*\s+(\d{4})$/);
  if(!m) return "unknown";
  const mi = MONTHS.findIndex(x => x.toLowerCase() === m[2].toLowerCase());
  if(mi < 0) return "unknown";
  const iso = `${m[3]}-${String(mi + 1).padStart(2,"0")}-${m[1].padStart(2,"0")}`;
  return iso <= date ? "before" : "after";
}

export function statusOf(entry, date){
  const t = date;

  if(entry.id === "bit-1994"){
    if(t < "2015-03-31") return {tone:"ok", word:"In force", cls:"s-ok", note:"The treaty was in force on this date."};
    if(t < "2025-03-31") return {tone:"warn", word:"Terminated · survival running", cls:"s-warn",
      note:"Terminated on 31 March 2015. The signed text continues Articles I–XII for qualifying pre-termination investments until 31 March 2025. Article IX is within that range; its arbitration limb covers only the amount of compensation for expropriation."};
    return {tone:"bad", word:"Not available", cls:"s-bad",
      note:"Terminated on 31 March 2015, and the survival clause expired on 31 March 2025. A measure taken after that date cannot, as a general matter, be brought under this treaty."};
  }

  if(entry.since && t < entry.since)
    return {tone:"warn", word:"Not yet in force", cls:"s-warn", note:"The curated record indicates this instrument was not yet in force on the selected date; verify its official commencement date."};

  const uncertain = (entry.events || []).filter(e => e.amend && eventTiming(e.date, t) === "unknown");
  if(uncertain.length) return {tone:"warn", word:"Date unresolved", cls:"s-warn",
    note:`The index records an amendment in ${uncertain.map(e => e.date).join(", ")} but not its effective day. Check the source before relying on this status.`};
  const amends = (entry.events || []).filter(e => e.amend && eventTiming(e.date, t) === "before");
  const last = amends.length ? amends[amends.length - 1] : null;
  const hasAmends = (entry.events || []).some(e => e.amend);

  if(last) return {tone:"warn", word:"In force · amended", cls:"s-warn",
    note:`The listed chain records ${last.label} as the last amendment by this date. Check its effective date and the full official amendment history.`};

  return {tone:"ok", word:"In force", cls:"s-ok",
    note: hasAmends ? `No listed amendment is known to be in effect on this date. Check the official amendment history.` : `The curated record indicates the instrument was in force on this date; check the official source.`};
}

export function shortStatus(st){
  if(st.tone === "bad") return "ended";
  if(st.word.includes("amended")) return "amended";
  if(st.word === "Not yet in force") return "not yet";
  if(st.word === "Date unresolved") return "check date";
  if(st.word.startsWith("Terminated")) return "survival";
  return "in force";
}

export function prepareIndex(instruments){
  return instruments.map(entry => {
    const _unitsHay = (entry.units || []).map(u => ({
      u,
      hay: norm([u.ref, u.short, u.gloss, u.note, (u.text || []).join(" ")].join(" "))
    }));
    const _hay = norm([
      entry.ref, entry.title, entry.titleId, entry.subject, entry.summary,
      (entry.events || []).map(x => x.label + " " + x.what).join(" "),
      _unitsHay.map(x => x.hay).join(" ")
    ].join(" "));
    return { ...entry, _unitsHay, _hay };
  });
}

export function hasTerm(hay, q){
  if(!q) return false;
  if(/[0-9]/.test(q)){
    const e = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^0-9a-z])" + e + "([^0-9a-z]|$)").test(hay);
  }
  return hay.includes(q);
}

export function parseCitation(q){
  const qq = norm(q).trim();
  const art = qq.match(/\b(pasal|art(?:icle)?\.?)\s*(\d+[a-z]?)(?![0-9a-z])/);
  const row = !art
    ? qq.match(/\b(?:kbli\s*)?(\d{5}[a-z0-9]*)\b/)
    : qq.match(/\bkbli\s*(\d{5}[a-z0-9]*)\b/);
  return {
    article: art ? art[2].toUpperCase() : null,
    articleLabel: art ? (art[1].startsWith("pasal") ? "Pasal" : "Art.") : null,
    row: row ? row[1].toUpperCase() : null
  };
}

export function unitMatchesCitation(u, parsed){
  const req = parsed.article ? norm(parsed.article) : parsed.row ? norm(parsed.row) : null;
  if(!req) return false;
  if(norm(u.short) === req) return true;
  const escReq = req.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = parsed.article
    ? new RegExp("(?:^|[^0-9a-z])(?:pasal|art(?:icle)?\\.?)\\s*" + escReq + "(?![0-9a-z])")
    : new RegExp("(?:^|[^0-9a-z])kbli\\s*" + escReq + "(?![0-9a-z])");
  return re.test(norm(u.ref));
}

export function matchEntry(entry, q){
  if(!q) return { score:0, unit:null, hit:"" };
  const qq = norm(q).trim();
  if(!qq) return { score:0, unit:null, hit:"" };
  let score = 0;
  const ref = norm(entry.ref);

  if(ref === qq) score += 140;
  else if(ref.includes(qq)) score += 70;
  if(norm(entry.title).includes(qq)) score += 26;
  if(norm(entry.titleId).includes(qq)) score += 20;
  if(norm(entry.subject).includes(qq)) score += 16;

  /* number/year form, e.g. 25/2007 or uu 25 2007 */
  const m = qq.match(/(\d{1,3})\s*[\/ ]\s*((?:19|20)\d{2})/);
  if(m && ref.includes(m[1] + "/" + m[2])) score += 90;

  // A combined query such as "UU 25/2007 Pasal 32" must select the
  // requested provision, not silently fall back to the first provision.
  const parsed = parseCitation(qq);
  let unit = (parsed.article || parsed.row)
    ? (entry.units || []).find(u => unitMatchesCitation(u, parsed)) || null
    : null;
  if(unit) score += 120;

  const unitsHay = entry._unitsHay || (entry.units || []).map(u => ({
    u,
    hay: norm([u.ref, u.short, u.gloss, u.note, (u.text || []).join(" ")].join(" "))
  }));
  for(const x of unitsHay){
    const uRef = norm(x.u.ref);
    if(uRef === qq || uRef.replace(/\s+/g,"") === qq.replace(/\s+/g,"")){ score += 120; unit = unit || x.u; }
    else if(hasTerm(x.hay, qq)){ score += 34; unit = unit || x.u; }
  }

  const hay = entry._hay || norm([
    entry.ref, entry.title, entry.titleId, entry.subject, entry.summary,
    (entry.events || []).map(x => x.label + " " + x.what).join(" "),
    unitsHay.map(x => x.hay).join(" ")
  ].join(" "));
  const words = qq.split(/\s+/).filter(w => w.length > 2);
  for(const w of words) if(hay.includes(w)) score += 4;

  let hit = "";
  if(unit) hit = unit.ref;
  else {
    const x = unitsHay.find(x => x.hay.includes(qq));
    if(x) hit = x.u.ref;
  }
  return { score, unit, hit };
}

export function filterResults(index, { q = "", filter = "all", asof = TODAY } = {}){
  const trimmed = String(q).trim();
  const rows = index.map(e => {
    const mm = matchEntry(e, trimmed);
    return { e, score: mm.score, unit: mm.unit, hit: mm.hit };
  });
  return rows
    .filter(r => {
      if(trimmed && r.score <= 0) return false;
      if(filter === "all") return true;
      const st = statusOf(r.e, asof);
      if(filter === "ended")  return st.tone === "bad";
      if(filter === "amended") return st.word.includes("amended");
      if(filter === "clean")  return !st.word.includes("amended") && st.tone === "ok";
      return true;
    })
    .sort((a, b) => trimmed ? b.score - a.score : index.indexOf(a.e) - index.indexOf(b.e));
}

export function resolveBootState(hash, index, defaults = { id:"uu-25-2007", unit:"Pasal 7", asof:TODAY, compare:false }){
  const next = { ...defaults };
  const raw = String(hash || "").replace(/^#/, "");
  if(!raw) return next;

  const qIdx = raw.indexOf("?");
  const pathPart = qIdx >= 0 ? raw.slice(0, qIdx) : raw;
  const qs = qIdx >= 0 ? raw.slice(qIdx + 1) : "";
  const m = pathPart.match(/^([\w-]+)(?:\/([^?]*))?$/);
  if(m){
    const e = index.find(x => x.id === m[1]);
    if(e){
      next.id = e.id;
      const fallbackUnit = ((e.units || [])[0] || {}).ref || null;
      if(m[2]){
        try {
          next.unit = decodeURIComponent(m[2]);
        } catch(_) {
          next.unit = fallbackUnit;
        }
      } else {
        next.unit = fallbackUnit;
      }
    }
  }
  const asof = (qs.match(/(?:^|&)asof=([\d-]+)/) || [])[1];
  if(asof === PAST || asof === TODAY) next.asof = asof;
  next.compare = /(?:^|&)cmp=1(?:&|$)/.test(qs);
  return next;
}
