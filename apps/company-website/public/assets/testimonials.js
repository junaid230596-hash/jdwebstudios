/* JD Web Studios: shows client testimonials that have been approved in JD Central. The section stays hidden if there are none. */
(function () {
  "use strict";
  var box = document.getElementById("testimonialsList"), section = document.getElementById("testimonials");
  if (!box || !section) return;
  var meta = document.querySelector('meta[name="api-base"]');
  var base = ((meta && meta.content) || "").replace(/\/+$/, "");
  function el(tag, text, cls) { var e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; }
  fetch(base + "/api/public/testimonials").then(function (r) { if (!r.ok) throw new Error("bad"); return r.json(); }).then(function (d) {
    var items = (d && d.testimonials) || [];
    // If some are marked as featured, the home page shows those; otherwise it shows all approved ones.
    var featured = items.filter(function (t) { return t.featured; });
    if (featured.length) items = featured;
    if (!items.length) return;
    items.forEach(function (t) {
      var c = el("figure", "", "card");
      if (t.logo) { var img = el("img"); img.src = t.logo; img.alt = ""; img.loading = "lazy"; img.style.cssText = "max-height:40px;max-width:140px;margin-bottom:8px;"; c.appendChild(img); }
      if (t.rating >= 1 && t.rating <= 5) { var st = el("div", "\u2605".repeat(t.rating) + "\u2606".repeat(5 - t.rating)); st.setAttribute("role", "img"); st.setAttribute("aria-label", t.rating + " out of 5 stars"); c.appendChild(st); }
      c.appendChild(el("blockquote", t.body));
      c.appendChild(el("figcaption", t.author + (t.role ? ", " + t.role : "")));
      box.appendChild(c);
    });
    section.hidden = false;
  }).catch(function () { /* leave the section hidden */ });
})();
