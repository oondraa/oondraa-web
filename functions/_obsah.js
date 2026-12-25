// Sdílené pro _middleware.js a api/obsah.js: obsah z KV, seznam upravitelných polí a kontrola úprav.
// (Soubor nic neexportuje jako onRequest, takže z něj Pages nedělá adresu.)
//
// KV klíč "obsah" = { cs: { klíč: text }, en: { klíč: text }, updated_at }
// Ukládají se jen texty, které se liší od výchozích v index.html; prázdný = výchozí.

export const KV_KEY = "obsah";
export const SEO_KEYS = { title: "seoTitle", desc: "seoDesc" };
const MAX_LEN = 600;
const MAX_SEO = 300;

// hezčí názvy polí pro admin (co tu není, ukáže se klíč)
const LABELS = {
  navWork: "Menu: Práce", navAbout: "Menu: O mně", navTalk: "Tlačítko v menu",
  heroName: "Jméno", heroLede: "Podtitul", heroScroll: "Výzva ke scrollu",
  statement: "Úvodní věta (rozsvěcí se po slovech)",
  forkTeamKicker: "OZDIGITAL karta: nadpisek", forkTeamSub: "OZDIGITAL karta: popis",
  forkMeKicker: "Moje karta: nadpisek", forkMeTitle: "Moje karta: nadpis", forkMeSub: "Moje karta: popis",
  workTitle: "Nadpis sekce",
  kindWeb: "Druh: webová appka", kindDesktop: "Druh: desktopová appka", kindWebWin: "Druh: web + Windows",
  sisName: "OpenSISAKHK: název", sisDesc: "OpenSISAKHK: popis", sisOpen: "Odkaz „Otevřít appku“", sisNote: "OpenSISAKHK: poznámka",
  ozbName: "OZBEAT: název", ozbDesc: "OZBEAT: popis", ozbDownload: "OZBEAT: odkaz ke stažení", ozbNext: "OZBEAT: co se chystá",
  linkProject: "Odkaz „Web projektu“",
  hudName: "ClaudeHUD: název", hudDesc: "ClaudeHUD: popis",
  sosacName: "OpenSosacTV: název", sosacDesc: "OpenSosacTV: popis", sosacNote: "OpenSosacTV: poznámka",
  soonTitle: "Nadpis sekce", soonLede: "Podnadpis sekce",
  soonTagHw: "Štítek: hardware", soonTagWeb: "Štítek: webová appka", soonTagDesktop: "Štítek: desktopová appka",
  espName: "1. název", espDesc: "1. popis", stuName: "2. název", stuDesc: "2. popis",
  vakName: "3. název", vakDesc: "3. popis", fmName: "4. název", fmDesc: "4. popis",
  supKicker: "Nadpisek", supTitle: "Nadpis", supText: "Text", supBtn: "Tlačítko",
  contactKicker: "Nadpisek", contactBig: "Velký nápis",
  seoTitle: "Titulek stránky (záložka, Google)", seoDesc: "Popis pro Google",
};

const SECTIONS = [
  { sel: "header", name: "Menu" },
  { sel: "section.hero", name: "Úvod" },
  { sel: "section.statement", name: "O mně" },
  { sel: "section.work", name: "Vybraná práce" },
  { sel: "section.soon", name: "Na cestě" },
  { sel: "section.support", name: "Podpora (Ko-fi)" },
  { sel: "footer", name: "Kontakt" },
];

export async function loadObsah(env) {
  if (!env.OBSAH) return null;
  const v = await env.OBSAH.get(KV_KEY, { type: "json" });
  return v && typeof v === "object" ? v : null;
}

const decode = (s) => s
  .replace(/&nbsp;/g, "\u00a0").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&");

/** Pole z originálního index.html (ze statických souborů, bez úprav z KV) v pořadí na stránce. */
export async function buildSchema(env, origin) {
  const res = await env.ASSETS.fetch(new Request(new URL("/", origin)));
  const fields = new Map();
  let section = "";
  let current = null;
  let title = "";
  let desc = "";
  let enJson = "";
  let rw = new HTMLRewriter()
    .on("title", { text(t) { title += t.text; } })
    .on('meta[name="description"]', { element(el) { desc = el.getAttribute("content") || ""; } })
    .on("script#i18n-en", { text(t) { enJson += t.text; } })
    .on("[data-i18n]", {
      element(el) {
        const key = el.getAttribute("data-i18n");
        if (fields.has(key)) { fields.get(key).count++; current = null; return; }
        current = { key, section, label: LABELS[key] || key, cs: "", en: null, count: 1 };
        fields.set(key, current);
        const mine = current;
        el.onEndTag(() => { if (current === mine) current = null; });
      },
      text(t) { if (current) current.cs += t.text; },
    });
  for (const s of SECTIONS) {
    rw = rw.on(s.sel, { element(el) { section = s.name; el.onEndTag(() => { section = ""; }); } });
  }
  await rw.transform(res).arrayBuffer();

  let en = {};
  try { en = JSON.parse(enJson); } catch (e) { en = {}; }
  const list = [...fields.values()].map((f) => {
    const cs = decode(f.cs).replace(/\s+/g, " ").trim();
    return { key: f.key, section: f.section || "Ostatní", label: f.label, cs, en: typeof en[f.key] === "string" ? decode(en[f.key]) : null, places: f.count, long: cs.length > 70 };
  });
  list.push(
    { key: SEO_KEYS.title, section: "SEO", label: LABELS.seoTitle, cs: decode(title).trim(), en: null, places: 1, long: false, seo: true },
    { key: SEO_KEYS.desc, section: "SEO", label: LABELS.seoDesc, cs: decode(desc).trim(), en: null, places: 1, long: true, seo: true },
  );
  return list;
}

/** Zkontroluje úpravy z adminu: jen známé klíče, text bez řídicích znaků, rozumná délka. */
export function cleanObsah(input, schema) {
  const errors = [];
  const out = { cs: {}, en: {} };
  const byKey = new Map(schema.map((f) => [f.key, f]));
  for (const lang of ["cs", "en"]) {
    const src = input && typeof input[lang] === "object" && input[lang] ? input[lang] : {};
    for (const [key, raw] of Object.entries(src)) {
      const f = byKey.get(key);
      if (!f) { errors.push(`neznámé pole ${key}`); continue; }
      if (lang === "en" && f.en === null) { errors.push(`pole ${key} nemá anglickou verzi`); continue; }
      if (typeof raw !== "string") { errors.push(`pole ${key} není text`); continue; }
      const v = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
      const max = f.seo ? MAX_SEO : MAX_LEN;
      if (v.length > max) { errors.push(`${f.label}: max ${max} znaků`); continue; }
      const def = lang === "cs" ? f.cs : f.en;
      if (v && v !== def) out[lang][key] = v;
    }
  }
  return { obsah: out, errors };
}

/** Porovnání tajného klíče v konstantním čase (přes SHA-256, ať nezáleží na délce). */
export async function tokenOk(sent, expected) {
  if (!sent || !expected) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(sent)), crypto.subtle.digest("SHA-256", enc.encode(expected))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
