// API pro OZDIGITAL System (admin na domácím serveru): GET = pole + uložené texty, PUT = uložit texty.
// Volá ho jen server adminu s tajným klíčem v hlavičce Authorization: Bearer <OBSAH_TOKEN>
// (secret v Cloudflare Pages: wrangler pages secret put OBSAH_TOKEN --project-name oondraa).

import { buildSchema, cleanObsah, KV_KEY, loadObsah, tokenOk } from "../_obsah.js";

const MAX_BODY = 64 * 1024;
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });

async function authorized(request, env) {
  const h = request.headers.get("authorization") || "";
  const sent = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  return tokenOk(sent, env.OBSAH_TOKEN);
}

export async function onRequest({ request, env }) {
  if (!env.OBSAH_TOKEN || !env.OBSAH) return json({ error: "Úpravy obsahu nejsou na webu nastavené (OBSAH_TOKEN / KV)." }, 503);
  if (!(await authorized(request, env))) {
    await new Promise((r) => setTimeout(r, 300));
    return json({ error: "Špatný klíč." }, 401);
  }
  const origin = new URL(request.url).origin;

  if (request.method === "GET") {
    const [fields, obsah] = await Promise.all([buildSchema(env, origin), loadObsah(env)]);
    return json({ fields, obsah: { cs: (obsah && obsah.cs) || {}, en: (obsah && obsah.en) || {} }, updated_at: (obsah && obsah.updated_at) || null });
  }

  if (request.method === "PUT") {
    const len = Number(request.headers.get("content-length") || "0");
    if (len > MAX_BODY) return json({ error: "Moc velké." }, 413);
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: "Moc velké." }, 413);
    let body;
    try { body = JSON.parse(text); } catch (e) { return json({ error: "Neplatný JSON." }, 400); }
    const fields = await buildSchema(env, origin);
    const { obsah, errors } = cleanObsah(body, fields);
    if (errors.length) return json({ error: "Některá pole nejdou uložit.", errors }, 422);
    const saved = { ...obsah, updated_at: new Date().toISOString() };
    await env.OBSAH.put(KV_KEY, JSON.stringify(saved));
    return json({ ok: true, obsah: { cs: saved.cs, en: saved.en }, updated_at: saved.updated_at });
  }

  return json({ error: "Metoda není povolená." }, 405);
}
