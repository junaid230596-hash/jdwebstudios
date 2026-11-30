(function(){
  "use strict";
  var navToggle = document.getElementById('navToggle');
  var navlinks = document.getElementById('navlinks');
  if(navToggle && navlinks){
    navToggle.addEventListener('click', function(){
      var open = navlinks.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', open);
    });
    navlinks.querySelectorAll('a').forEach(function(a){
      a.addEventListener('click', function(){ navlinks.classList.remove('open'); });
    });
  }
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!reduceMotion && 'IntersectionObserver' in window){
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(e){ if(e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    document.querySelectorAll('.reveal').forEach(function(el){ io.observe(el); });
  } else {
    document.querySelectorAll('.reveal').forEach(function(el){ el.classList.add('in'); });
  }
  var form = document.getElementById('demoForm');
  if(form){
    var status = document.getElementById('formStatus');
    form.addEventListener('submit', function(e){
      e.preventDefault();
      status.textContent = 'This is a concept demo — form submission is not connected. Contact JD Web Studios to make this live.';
    });
  }
  document.querySelectorAll('.appt-days').forEach(function(group){
    group.querySelectorAll('.day-pill').forEach(function(pill){
      pill.addEventListener('click', function(){
        group.querySelectorAll('.day-pill').forEach(function(p){ p.classList.remove('active'); });
        pill.classList.add('active');
      });
    });
  });
  document.querySelectorAll('.appt-slots').forEach(function(group){
    group.querySelectorAll('.time-slot').forEach(function(slot){
      slot.addEventListener('click', function(){
        group.querySelectorAll('.time-slot').forEach(function(s){ s.classList.remove('active'); });
        slot.classList.add('active');
      });
    });
  });
})();


(function(){
  var rows = document.querySelectorAll('.tier-row');
  var totalEl = document.getElementById('ticketTotal');
  function recalc(){
    var total = 0;
    rows.forEach(function(r){
      var price = parseInt(r.getAttribute('data-price'), 10);
      var qty = parseInt(r.querySelector('.qtyval').textContent, 10);
      total += price * qty;
    });
    totalEl.textContent = '₹' + total.toLocaleString('en-IN');
  }
  rows.forEach(function(r){
    var val = r.querySelector('.qtyval');
    r.querySelector('.plus').addEventListener('click', function(){
      val.textContent = parseInt(val.textContent,10) + 1; recalc();
    });
    r.querySelector('.minus').addEventListener('click', function(){
      val.textContent = Math.max(0, parseInt(val.textContent,10) - 1); recalc();
    });
  });
  var btn = document.getElementById('checkoutBtn');
  var status = document.getElementById('formStatus');
  if(btn){ btn.addEventListener('click', function(){ status.textContent = 'This is a concept demo — checkout is not connected to a real payment flow.'; }); }
})();
