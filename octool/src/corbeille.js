// Animation « boule de papier → corbeille » (prototype design/corbeille.html)
/* ===== CORBEILLE: JS (paste into app). API: window.crumpleToTrash(li) -> Promise ===== */
(function () {
  var NS = 'http://www.w3.org/2000/svg', INK = '#1B1A22', PAPER = '#F4EFE6', PAPER2 = '#ECE5D7';
  var bin, inFlight = 0, hideTimer;
  var reduced = function () { return matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var done = function (a) { return a.finished.catch(function () {}); };

  function getBin() {
    if (bin) return bin;
    // la corbeille reste affichée : c'est un vrai bouton qui ouvre son interface (app.js)
    bin = document.createElement('button');
    bin.className = 'ct-bin'; bin.id = 'ct-bin'; bin.type = 'button';
    // hand-drawn wastebasket: slightly off-true lines
    bin.innerHTML = '<svg viewBox="0 0 42 48" fill="none" stroke="' + INK + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M7 14 L10.5 44 Q21 46.5 31.5 44 L35.2 13.6 Z" fill="' + PAPER2 + '"/>' +
      '<path d="M4.5 12.8 Q21 10.2 37.6 13.2"/>' +
      '<path d="M15 19 L16.4 39 M21.3 19.5 L21.1 40 M27.6 19 L26.2 39" stroke-width="1.3"/>' +
      '<path d="M6 15.5 L8.2 41" stroke="' + INK + '" stroke-width=".8" opacity=".5"/></svg>';
    document.body.appendChild(bin);
    return bin;
  }
  window.ctBin = getBin;

  function ballSvg() {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('class', 'ct-ball'); s.setAttribute('viewBox', '0 0 38 38');
    // lumpy crushed ball: irregular outline, shaded facets, crease lines (ink style)
    s.innerHTML = '<path d="M6 14 L9 8.5 L14.5 5 L19 6.5 L24 3.8 L29.5 7 L33.5 12.5 L32.2 17 L35 22.5 L31 29 L26 31 L22 35 L16 32.5 L10.5 33 L6.5 27 L4 21.5 L6.5 18 Z" fill="' + PAPER + '" stroke="' + INK + '" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M9 8.5 L14.5 5 L19 6.5 L17 15 L8 14 Z M33.5 12.5 L32.2 17 L35 22.5 L31 29 L24 22 L26 14 Z M10.5 33 L6.5 27 L12 22 L18 25 L16 32.5 Z" fill="' + INK + '" opacity=".15"/>' +
      '<path d="M8 14 L17 15 L26 14 M17 15 L19 6.5 M26 14 L24 3.8 M17 15 L12 22 L18 25 L24 22 L26 14 M24 22 L31 29 M12 22 L6.5 18 M18 25 L22 35" fill="none" stroke="' + INK + '" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>' +
      '<path d="M20.5 9 L22.5 12.5" stroke="#D2381F" stroke-width="1.6" stroke-linecap="round"/>';
    return s;
  }

  function showBin() {
    var b = getBin(); clearTimeout(hideTimer); inFlight++;
    b.classList.add('ct-on');
    return b;
  }
  function landed(b) {
    b.firstChild.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(5deg)' }, { transform: 'rotate(-2.5deg)' }, { transform: 'rotate(0)' }], { duration: 380, easing: 'ease-out' });
    var r = b.getBoundingClientRect();
    for (var i = 0; i < 5; i++) {
      var d = document.createElement('i'); d.className = 'ct-dust';
      d.style.left = (r.left + r.width / 2) + 'px'; d.style.top = (r.top + 8) + 'px';
      document.body.appendChild(d);
      var a = -Math.PI * (0.15 + 0.7 * Math.random()), v = 14 + Math.random() * 16;
      d.animate([{ transform: 'translate(0,0)', opacity: .7 }, { transform: 'translate(' + Math.cos(a) * v + 'px,' + Math.sin(a) * v + 'px) scale(.3)', opacity: 0 }], { duration: 450, easing: 'ease-out' }).onfinish = d.remove.bind(d);
    }
    if (--inFlight === 0) hideTimer = setTimeout(function () { b.classList.remove('ct-on'); }, 1000);
  }

  window.crumpleToTrash = function (li) {
    var rect = li.getBoundingClientRect(), h = rect.height;
    if (reduced()) return done(li.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }));

    var cs = getComputedStyle(li), b = showBin();
    var cx = rect.left + rect.width / 2, cy = rect.top + h / 2;
    var br = b.getBoundingClientRect();
    var dx = br.left + br.width / 2 - cx, dy = br.top + 14 - cy;

    // clone of the row (no ancestor-scoped styles: font is copied from the live row)
    var fly = document.createElement('div'); fly.className = 'ct-fly'; fly.setAttribute('aria-hidden', 'true');
    fly.style.transform = 'translate(' + cx + 'px,' + cy + 'px)';
    // sheet = K vertical slices (same clone), each folding/rotating/skewing on its own so the
    // text buckles like crushed paper; fold shading + creases fade in progressively
    var K = 7, sw = rect.width / K, sheet = document.createElement('div'), slices = [], DUR = 440;
    for (var i = 0; i < K; i++) {
      var sl = document.createElement('div'); sl.className = 'ct-card';
      sl.style.cssText = 'width:' + rect.width + 'px;height:' + h + 'px;left:' + (-rect.width / 2) + 'px;top:' + (-h / 2) + 'px;font-size:' + cs.fontSize +
        ';clip-path:inset(0 ' + ((K - 1 - i) * sw - .5) + 'px 0 ' + (i * sw - .5) + 'px)';
      Array.prototype.forEach.call(li.childNodes, function (n) { sl.appendChild(n.cloneNode(true)); });
      sl.querySelectorAll('[id]').forEach(function (e) { e.removeAttribute('id'); });
      var sh = document.createElement('div');
      sh.style.cssText = 'position:absolute;top:0;height:100%;opacity:0;left:' + (i * sw) + 'px;width:' + sw + 'px;border-left:1.5px solid #1B1A22;' +
        'background:linear-gradient(90deg,rgba(27,26,34,.32),transparent 60%),linear-gradient(' + (150 + Math.random() * 60) + 'deg,transparent 46%,rgba(27,26,34,.55) 48%,transparent 51%)';
      sl.appendChild(sh); sheet.appendChild(sl); slices.push([sl, sh]);
    }
    var ball = ballSvg();
    fly.appendChild(sheet); fly.appendChild(ball); document.body.appendChild(fly);
    Array.prototype.forEach.call(li.children, function (k) { k.style.visibility = 'hidden'; });
    li.style.borderColor = 'transparent';
    var T = function (p, ox, g, sx, sy, rot, sk, ty) { return 'translate(' + (p - ox * sx) + 'px,' + ty + 'px) rotate(' + rot + 'deg) skewY(' + sk + 'deg) scale(' + sx + ',' + sy + ')'; };
    var anims = slices.map(function (p, i) {
      var ox = (i + .5) * sw - rect.width / 2, sg = i % 2 ? 1 : -1, r = Math.random(), r2 = Math.random();
      var f = (i - (K - 1) / 2) * 3.4, sy3 = 36 / h * (.85 + .35 * r2);
      p[1].animate([{ opacity: 0 }, { opacity: .5 + .5 * r, offset: .45 }, { opacity: 1 }], { duration: DUR, fill: 'forwards' });
      return p[0].animate([
        { transform: 'none', opacity: 1 },
        { transform: T(ox * .64, ox, 0, .76 - .1 * r, .9 - .06 * r2, sg * (4 + 8 * r), sg * (5 + 9 * r2), sg * 3 * r), offset: .3 },
        { transform: T(ox * .3 + f * .4, ox, 0, .38 + .1 * r2, .66 - .08 * r, sg * (14 + 14 * r2), -sg * (8 + 12 * r), -sg * 5 * r2), opacity: 1, offset: .65 },
        { transform: T(f, ox, 0, .15 + .05 * r, sy3, sg * (30 + 25 * r), sg * 25 * (r2 - .5), sg * 2), opacity: 1, offset: .9 },
        { transform: T(f, ox, 0, .15 + .05 * r, sy3, sg * (35 + 25 * r), 0, 0), opacity: 0 }
      ], { duration: DUR, easing: 'cubic-bezier(.45,0,.75,.55)', fill: 'forwards' });
    });
    ball.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 0, transform: 'scale(.7)', offset: .6 }, { opacity: 1, transform: 'scale(1)' }], { duration: DUR, fill: 'forwards' });
    var crumple = Promise.all(anims.map(done)).then(function () {
      // squash-and-stretch squeeze before the throw
      return done(ball.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.24,.74)' }, { transform: 'scale(.84,1.2)' }, { transform: 'scale(1)' }], { duration: 120, fill: 'forwards' }));
    });

    li.style.overflow = 'hidden';
    var collapse = li.animate([
      { height: h + 'px', paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom },
      { height: '0px', paddingTop: '0px', paddingBottom: '0px' }
    ], { duration: 380, delay: 300, easing: 'cubic-bezier(.3,0,.2,1)', fill: 'forwards' });

    return crumple.then(function () {
      var N = 18, arc = 90 + Math.abs(dx) * .12, spin = 520 + Math.random() * 200, fr = [];
      for (var i = 0; i <= N; i++) {
        var t = i / N, y = dy * t - arc * 4 * t * (1 - t);
        fr.push({ transform: 'translate(' + (cx + dx * t) + 'px,' + (cy + y) + 'px) rotate(' + (spin * t) + 'deg) scale(' + (1 - .15 * t) + ')' });
      }
      return done(fly.animate(fr, { duration: 560, easing: 'linear', fill: 'forwards' }));
    }).then(function () {
      landed(b); // ball drops behind the basket front
      return done(ball.animate([{ transform: 'translateY(0) scale(1)', opacity: 1 }, { transform: 'translateY(16px) scale(.7)', opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' }));
    }).then(function () { return done(collapse); }).then(function () {
      fly.remove(); // li stays collapsed; caller removes it from data/DOM
    });
  };
})();
