/* JD Web Studios: sends the contact form to the JD Central lead API (replaces EmailJS). */
(function () {
  "use strict";
  var form = document.getElementById("contactForm");
  if (!form) return;
  var status = document.getElementById("formStatus");
  var meta = document.querySelector('meta[name="api-base"]');
  var base = ((meta && meta.content) || "").replace(/\/+$/, "");
  var SERVICE = {
    "Website": "Business website", "E-commerce": "E-commerce website", "Web Application": "Custom web application",
    "SaaS": "Custom web application", "SEO": "SEO and marketing", "Redesign": "Website redesign",
    "Maintenance": "Website maintenance", "Other": "Other"
  };
  function say(text, ok) {
    if (!status) return;
    status.textContent = text;
    status.style.color = ok ? "var(--success)" : "var(--error)";
    status.setAttribute("role", ok ? "status" : "alert");
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = form.elements, btn = form.querySelector('button[type="submit"]');
    var lines = [(f.message.value || "").trim()];
    if (f.business && f.business.value.trim()) lines.push("Business: " + f.business.value.trim());
    if (f.budget && f.budget.value) lines.push("Budget: " + f.budget.value);
    if (f.timeline && f.timeline.value.trim()) lines.push("Timeline: " + f.timeline.value.trim());
    var payload = {
      name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim() || undefined,
      service: SERVICE[f.projectType.value] || "Other", message: lines.join("\n"),
      website: f.company_website ? f.company_website.value : "", consent: !!(f.consent && f.consent.checked), source: "website-contact"
    };
    if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = "Sending…"; }
    say("", true);
    fetch(base + "/api/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (r) {
        if (r.ok) { if (typeof window.gtag === "function") { try { window.gtag("event", "generate_lead", { form_id: "contactForm", service: payload.service, page_path: location.pathname }); } catch (_) {} } form.reset(); say("Thanks, we have your message. We usually reply within 48 hours.", true); }
        else say((r.d && r.d.error) || "Something went wrong. Please try again or email jdwebstudios@gmail.com.", false);
      })
      .catch(function () { say("Could not reach the server. Please try again or email jdwebstudios@gmail.com.", false); })
      .then(function () { if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || "Start My Project"; } });
  });
})();
