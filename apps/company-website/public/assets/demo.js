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

