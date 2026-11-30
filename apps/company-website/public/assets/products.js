/* JD Web Studios: lists products from the JD Central product directory (public API). */
(function () {
  "use strict";
  var list = document.getElementById("productsList"), status = document.getElementById("productsStatus");
  if (!list) return;
  var meta = document.querySelector('meta[name="api-base"]');
  var base = ((meta && meta.content) || "").replace(/\/+$/, "");
  var LABEL = { concept: "Concept", in_development: "In development", beta: "Beta", live: "Available now" };
  function el(tag, text, cls) { var e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; }
  function safe(u) { return /^https?:\/\//i.test(u || ""); }
  function link(href, text, cls) { var a = el("a", text, cls); a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; }
  fetch(base + "/api/public/products").then(function (r) { if (!r.ok) throw new Error("bad"); return r.json(); }).then(function (d) {
    var items = (d && d.products) || [];
    if (!items.length) { status.textContent = "No products are listed yet. We add each product here when it is ready to show, with its real status and links."; return; }
    status.hidden = true;
    items.forEach(function (p) {
      var c = el("article", "", "card");
      c.appendChild(el("span", LABEL[p.status] || p.status, "tech-pill"));
      c.appendChild(el("h2", p.name));
      c.appendChild(el("p", (p.brand || p.name) + " by JD Web Studios" + (p.version ? " · v" + p.version : "")));
      if (p.description) c.appendChild(el("p", p.description));
      var row = el("div"); row.style.cssText = "display:flex;flex-wrap:wrap;gap:12px;margin-top:14px;";
      if (safe(p.websiteUrl)) row.appendChild(link(p.websiteUrl, "Visit website", "btn btn-ghost"));
      if (safe(p.appUrl)) row.appendChild(link(p.appUrl, "Open the app", "btn btn-primary"));
      c.appendChild(row); list.appendChild(c);
    });
  }).catch(function () { status.textContent = "We could not load the product list right now. Please try again later."; status.setAttribute("role", "alert"); });
})();
