// Jedna hlavní adresa webu: https://ondrejzajicek.cz
// www.ondrejzajicek.cz a oondraa.pages.dev se trvale (301) přesměrují sem,
// aby Google a Seznam neindexovaly duplicitní kopie.
// Preview buildy (<hash>.oondraa.pages.dev) a ověřovací soubory zůstávají bez přesměrování.

const CANONICAL_HOST = "ondrejzajicek.cz";
const REDIRECT_HOSTS = new Set(["www.ondrejzajicek.cz", "oondraa.pages.dev"]);
const VERIFICATION_FILES = /^\/(google[0-9a-f]+(\.html)?|[0-9a-f]{32}\.txt)$/;

export async function onRequest({ request, next }) {
  const url = new URL(request.url);

  if (REDIRECT_HOSTS.has(url.hostname) && !VERIFICATION_FILES.test(url.pathname)) {
    url.hostname = CANONICAL_HOST;
    url.protocol = "https:";
    url.port = "";
    return Response.redirect(url.toString(), 301);
  }

  return next();
}
