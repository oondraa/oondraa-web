// Jedna hlavní adresa webu: https://ondrejzajicek.cz
// www.ondrejzajicek.cz a oondraa.pages.dev se trvale (301) přesměrují sem,
// aby Google a Seznam neindexovaly duplicitní kopie.
// Preview buildy (<hash>.oondraa.pages.dev) a ověřovací soubory zůstávají bez přesměrování.
//
// Obsah z adminu (OZDIGITAL System → Všechny weby → Upravit obsah) leží v KV (binding OBSAH)
// a dosazuje se tady do hlavní stránky: české texty přímo do HTML, anglické jako JSON pro main.js.
// Bez KV nebo bez úprav se servíruje index.html beze změny.

import { loadObsah, SEO_KEYS } from "./_obsah.js";

const CANONICAL_HOST = "ondrejzajicek.cz";
const REDIRECT_HOSTS = new Set(["www.ondrejzajicek.cz", "oondraa.pages.dev"]);
const VERIFICATION_FILES = /^\/(google[0-9a-f]+(\.html)?|[0-9a-f]{32}\.txt)$/;
// soubory z repozitáře, které nemají být vidět na webu
const HIDDEN = /^\/(wrangler\.toml|functions\/|navrhy\/|\.)/;

export async function onRequest({ request, next, env }) {
  const url = new URL(request.url);

  if (REDIRECT_HOSTS.has(url.hostname) && !VERIFICATION_FILES.test(url.pathname)) {
    url.hostname = CANONICAL_HOST;
    url.protocol = "https:";
    url.port = "";
    return Response.redirect(url.toString(), 301);
  }

  if (HIDDEN.test(url.pathname)) return new Response("Not found", { status: 404 });

  const res = await next();
  const isHome = url.pathname === "/" || url.pathname === "/index.html";
  if (!isHome || request.method !== "GET" || !res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return res;

  const nahled = url.searchParams.get("nahled") === "1";
  let obsah = null;
  try { obsah = await loadObsah(env); } catch (e) { obsah = null; }
  if (!obsah && !nahled) return res;
  const cs = (obsah && obsah.cs) || {};
  const en = (obsah && obsah.en) || {};

  let rw = new HTMLRewriter()
    .on("[data-i18n]", {
      element(el) {
        const v = cs[el.getAttribute("data-i18n")];
        if (typeof v === "string" && v) el.setInnerContent(v); // bez html: true se text escapuje
      },
    })
    .on("title", { element(el) { if (cs[SEO_KEYS.title]) el.setInnerContent(cs[SEO_KEYS.title]); } })
    .on('meta[name="description"]', { element(el) { if (cs[SEO_KEYS.desc]) el.setAttribute("content", cs[SEO_KEYS.desc]); } })
    .on("script#i18n-en", {
      element(el) {
        if (Object.keys(en).length) {
          // < jako \u003c, ať text nemůže ukončit <script>
          el.after(`<script id="i18n-en-obsah" type="application/json">${JSON.stringify(en).replace(/</g, "\\u003c")}</script>`, { html: true });
        }
      },
    });

  // náhled v editoru adminu: skript, který přijímá rozpracované texty přes postMessage
  if (nahled) rw = rw.on("body", { element(el) { el.append('<script src="/nahled-obsah.js" defer></script>', { html: true }); } });

  const out = rw.transform(res);
  const r = new Response(out.body, out);
  r.headers.delete("content-length");
  r.headers.delete("etag");
  r.headers.set("cache-control", nahled ? "no-store" : "public, max-age=0, must-revalidate");
  if (nahled) r.headers.set("x-robots-tag", "noindex");
  return r;
}
