/* ==========================================================
   JD WEB STUDIOS — main.js
   Site-wide behavior: nav, cookie consent, estimate calculator,
   WhatsApp links, scroll reveal.
   CONFIG is intentionally global (not wrapped) so emailjs-form.js
   can read it too — keep this file loaded BEFORE emailjs-form.js.
   ========================================================== */

var CONFIG = {
  whatsappNumber: "918058408940",
  email: "jdwebstudios@gmail.com",
  businessName: "JD Web Studios"
};

(function(){
  "use strict";

  document.addEventListener('click', function(e){
    var a = e.target.closest && e.target.closest('a[data-placeholder]');
    if(a) e.preventDefault();
  });

  var yearEls = document.querySelectorAll('.js-year');
  yearEls.forEach(function(el){ el.textContent = new Date().getFullYear(); });

  /* ==========================================================
     COOKIE CONSENT
     ========================================================== */
  (function(){
    var KEY = 'jdws-cookie-consent'; // 'accepted' | 'declined'
    var banner = document.getElementById('cookieBanner');
    var wa = document.querySelector('.float-wa');
    if(!banner) return;

    var GA_MEASUREMENT_ID = 'G-1TNSMMZQ70';

    // Analytics runs only on the real website addresses, so staging, preview and local copies never add visits to the real numbers.
    var ANALYTICS_HOSTS = ['jdwebstudios.com', 'www.jdwebstudios.com'];

    function loadAnalyticsIfConsented(){
      if(ANALYTICS_HOSTS.indexOf(location.hostname) === -1) return;
      if(localStorage.getItem(KEY) !== 'accepted') return;
      if(window.__gaLoaded) return; // don't load twice on the same page
      window.__gaLoaded = true;

      window.dataLayer = window.dataLayer || [];
      window.gtag = function(){ dataLayer.push(arguments); };
      gtag('js', new Date());
      gtag('config', GA_MEASUREMENT_ID);

      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_MEASUREMENT_ID;
      document.head.appendChild(s);
    }

    var existing = localStorage.getItem(KEY);

    function positionWaButton(){
      if(!wa) return;
      // measure the actual banner height (varies with text wrap/screen size)
      // instead of guessing a fixed offset — prevents the button being hidden behind a tall banner
      var h = banner.offsetHeight;
      wa.style.bottom = (h + 18) + 'px';
    }
    function resetWaButton(){
      if(!wa) return;
      wa.style.bottom = '';
    }

    if(!existing){
      banner.classList.add('show');
      positionWaButton();
      window.addEventListener('resize', positionWaButton);
    } else {
      loadAnalyticsIfConsented();
    }

    function respond(value){
      localStorage.setItem(KEY, value);
      banner.classList.remove('show');
      resetWaButton();
      window.removeEventListener('resize', positionWaButton);
      if(value === 'accepted'){ loadAnalyticsIfConsented(); }
    }
    var acceptBtn = document.getElementById('cookieAccept');
    var declineBtn = document.getElementById('cookieDecline');
    if(acceptBtn) acceptBtn.addEventListener('click', function(){ respond('accepted'); });
    if(declineBtn) declineBtn.addEventListener('click', function(){ respond('declined'); });
  })();

  /* mobile nav toggle */
  var navToggle = document.getElementById('navToggle');
  var navlinks = document.getElementById('navlinks');
  if(navToggle && navlinks){
    navToggle.addEventListener('click', function(){
      var open = navlinks.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', open);
    });
    navlinks.querySelectorAll(':scope > li > a').forEach(function(a){
      a.addEventListener('click', function(){
        navlinks.classList.remove('open');
        navToggle.setAttribute('aria-expanded', 'false');
      });
    });
    navlinks.querySelectorAll('.has-drop > a').forEach(function(a){
      a.addEventListener('click', function(e){
        if(window.innerWidth <= 920){
          e.preventDefault();
          a.parentElement.classList.toggle('open');
        }
      });
    });
  }

  /* scroll reveal */
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!reduceMotion && 'IntersectionObserver' in window){
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(e){
        if(e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    document.querySelectorAll('.reveal').forEach(function(el){ io.observe(el); });
  } else {
    document.querySelectorAll('.reveal').forEach(function(el){ el.classList.add('in'); });
  }

  /* ==========================================================
     INSTANT ESTIMATE CALCULATOR (on the Pricing page)
     ========================================================== */
  var pagesRange = document.getElementById('pagesRange');
  if(pagesRange){
    var PRICING_TABLE = {
      base: { starter: 12000, business: 28000, ecommerce: 32000, custom: 45000 },
      includedPages: 5,
      perExtraPage: 800,
      features: { payment: 4000, whatsapp: 1500, admin: 8000, multilang: 5000, seo: 3500 },
      labels: {
        starter: 'Starter website', business: 'Business website', ecommerce: 'E-commerce store', custom: 'Web app / SaaS',
        payment: 'Payment gateway', whatsapp: 'WhatsApp integration', admin: 'Admin panel', multilang: 'Multi-language', seo: 'SEO starter package'
      }
    };
    var pagesVal = document.getElementById('pagesVal');
    var siteTypeRow = document.getElementById('siteTypeRow');
    var featuresList = document.getElementById('featuresList');

    function formatINR(n){ return '₹' + Math.round(n).toLocaleString('en-IN'); }
    function currentSiteType(){
      var checked = siteTypeRow.querySelector('input[name="siteType"]:checked');
      return checked ? checked.value : 'starter';
    }
    function currentFeatures(){
      return Array.from(featuresList.querySelectorAll('input[type="checkbox"]:checked')).map(function(cb){ return cb.value; });
    }
    function computeEstimate(){
      var type = currentSiteType();
      var pages = parseInt(pagesRange.value, 10);
      var base = PRICING_TABLE.base[type];
      var extraPages = Math.max(0, pages - PRICING_TABLE.includedPages);
      var pagesCost = extraPages * PRICING_TABLE.perExtraPage;
      var features = currentFeatures();
      var addonsCost = features.reduce(function(sum, f){ return sum + (PRICING_TABLE.features[f] || 0); }, 0);
      var total = base + pagesCost + addonsCost;
      var high = total * 1.25;
      var timeline = '5–7 days';
      if(total >= 25000 && total < 45000) timeline = '10–14 days';
      if(total >= 45000) timeline = '3–5 weeks';
      return { type: type, pages: pages, base: base, pagesCost: pagesCost, addonsCost: addonsCost, features: features, total: total, high: high, timeline: timeline };
    }
    function renderEstimate(){
      var r = computeEstimate();
      document.getElementById('resultFigure').textContent = formatINR(r.total) + ' – ' + formatINR(r.high);
      document.getElementById('resultTimeline').textContent = 'Typical turnaround: ' + r.timeline;
      document.getElementById('lineBase').textContent = formatINR(r.base);
      document.getElementById('linePages').textContent = r.pagesCost > 0 ? '+' + formatINR(r.pagesCost) : '₹0';
      document.getElementById('lineAddons').textContent = r.addonsCost > 0 ? '+' + formatINR(r.addonsCost) : '₹0';
      var summary = 'Hi! I used the instant estimate on your site.%0A%0A' +
        'Project: ' + PRICING_TABLE.labels[r.type] + '%0A' +
        'Pages: ' + r.pages + '%0A' +
        (r.features.length ? 'Add-ons: ' + r.features.map(function(f){ return PRICING_TABLE.labels[f]; }).join(', ') + '%0A' : '') +
        'Estimated range: ' + formatINR(r.total) + ' - ' + formatINR(r.high) + '%0A%0A' +
        'Can we talk about the details?';
      document.getElementById('waEstimateBtn').href = 'https://wa.me/' + CONFIG.whatsappNumber + '?text=' + summary;
    }
    pagesRange.addEventListener('input', function(){ pagesVal.textContent = pagesRange.value; renderEstimate(); });
    siteTypeRow.addEventListener('change', renderEstimate);
    featuresList.addEventListener('change', renderEstimate);
    renderEstimate();

    document.querySelectorAll('.chip').forEach(function(chip){
      var input = chip.querySelector('input');
      function sync(){ chip.classList.toggle('checked', input.checked); }
      input.addEventListener('change', function(){
        if(input.type === 'radio'){
          document.querySelectorAll('#siteTypeRow .chip').forEach(function(c){ c.classList.remove('checked'); });
        }
        sync();
      });
      sync();
    });
  }

  /* whatsapp links */
  var waDefaultMsg = "Hi, I found your site and would like to talk about a project.";
  document.querySelectorAll('[data-wa]').forEach(function(el){
    var msg = el.getAttribute('data-wa') || waDefaultMsg;
    el.href = 'https://wa.me/' + CONFIG.whatsappNumber + '?text=' + encodeURIComponent(msg);
  });

})();

/* ==========================================================
   JDWS conversion events (GA4). Fires only when analytics was
   loaded after cookie consent (window.gtag exists). No personal
   data is ever sent: only the event name and where on the site.
   ========================================================== */
(function(){
  "use strict";
  function send(name, params){
    if(typeof window.gtag !== 'function') return;
    try { window.gtag('event', name, params); } catch(e){}
  }
  document.addEventListener('click', function(e){
    var a = e.target.closest && e.target.closest('a[href]');
    if(!a) return;
    var href = a.getAttribute('href') || '';
    var where = { page_path: location.pathname, link_location: a.closest('footer') ? 'footer' : a.classList.contains('float-wa') ? 'floating_button' : 'page' };
    if(href.indexOf('wa.me/') !== -1) send('whatsapp_click', where);
    else if(href.indexOf('mailto:') === 0) send('email_click', where);
    else if(href.indexOf('tel:') === 0) send('phone_click', where);
    else if(/(^|\/)contact\.html(#|$)/.test(href) && a.classList.contains('btn')) send('contact_cta_click', where);
  });
})();
