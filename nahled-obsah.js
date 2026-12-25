// Živý náhled pro editor obsahu v OZDIGITAL System. Načte se jen s ?nahled=1 (přidá ho _middleware.js).
// Editor posílá rozpracované texty přes postMessage, tady se jen přepíšou v DOM (textContent, žádné HTML).
// Nic neukládá: uložení jde z adminu na /api/obsah s tajným klíčem.
(function () {
  if (window.parent === window) return;
  var parent = window.parent;
  var style = document.createElement("style");
  style.textContent = ".loader{display:none!important}[data-oz-hl]{outline:2px solid #ff5a1f;outline-offset:4px;border-radius:4px}[data-i18n]{cursor:pointer}";
  document.head.appendChild(style);

  function setText(el, key, text) {
    if (key === "statement" && el.hasAttribute("data-words")) {
      el.textContent = "";
      text.trim().split(/\s+/).forEach(function (w, i) {
        if (i) el.appendChild(document.createTextNode(" "));
        var s = document.createElement("span");
        s.className = "w";
        s.style.opacity = "1";
        s.textContent = w;
        el.appendChild(s);
      });
    } else {
      el.textContent = text;
    }
  }

  window.addEventListener("message", function (e) {
    if (e.source !== parent || !e.data || typeof e.data !== "object") return;
    var d = e.data;
    if (d.type === "oz-obsah" && d.values && typeof d.values === "object") {
      if (d.lang === "cs" || d.lang === "en") document.documentElement.lang = d.lang;
      Object.keys(d.values).forEach(function (key) {
        var v = d.values[key];
        if (typeof v !== "string") return;
        if (key === "seoTitle") { document.title = v; return; }
        document.querySelectorAll('[data-i18n="' + CSS.escape(key) + '"]').forEach(function (el) { setText(el, key, v); });
      });
      var btn = document.querySelector(".lang");
      if (btn && (d.lang === "cs" || d.lang === "en")) btn.textContent = d.lang === "en" ? "CZ" : "EN";
    } else if (d.type === "oz-obsah-ukaz" && typeof d.key === "string") {
      document.querySelectorAll("[data-oz-hl]").forEach(function (el) { el.removeAttribute("data-oz-hl"); });
      var el = document.querySelector('[data-i18n="' + CSS.escape(d.key) + '"]');
      if (el) { el.setAttribute("data-oz-hl", ""); el.scrollIntoView({ block: "center", behavior: "smooth" }); }
    }
  });

  // klik na text v náhledu = skok na pole v editoru; odkazy v náhledu nikam nevedou
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-i18n]");
    if (e.target.closest && e.target.closest("a, button")) { e.preventDefault(); e.stopImmediatePropagation(); }
    if (t) parent.postMessage({ type: "oz-obsah-pole", key: t.getAttribute("data-i18n") }, "*");
  }, true);

  parent.postMessage({ type: "oz-obsah-pripraven" }, "*");
})();
