(function () {
  "use strict";
  var d = document, root = d.documentElement;
  var F = JSON.parse(d.getElementById("facts").textContent);
  var C = JSON.parse(d.getElementById("caps").textContent);

  function get(o, path) {
    return path.split(".").reduce(function (a, k) { return a && a[k]; }, o);
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  /* run fn once, when el is within `margin` of the viewport (or at once without IntersectionObserver) */
  function near(el, fn, margin) {
    if (!el) return;
    if (!("IntersectionObserver" in window)) { fn(); return; }
    var io = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) { io.disconnect(); fn(); }
    }, { rootMargin: margin || "150% 0px" });
    io.observe(el);
  }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

  /* Facts block -> page */
  d.querySelectorAll("[data-fact]").forEach(function (e) {
    var v = get(F, e.getAttribute("data-fact"));
    if (v != null) e.textContent = v;
  });
  d.querySelectorAll("[data-fact-href]").forEach(function (e) {
    var v = get(F, e.getAttribute("data-fact-href"));
    if (v) e.href = v;
  });
  var mail = "mailto:" + F.email + "?subject=" + encodeURIComponent(F.subject);
  d.querySelectorAll("[data-mail]").forEach(function (e) { e.href = mail; });

  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var canHover = matchMedia("(hover: hover) and (pointer: fine)").matches;
  root.classList.add("js-on");

  /* ---------- Caption engine: word-timed captions from the clips' own timing ---------- */
  function Cap(el, ev, o) {
    o = o || {};
    var idle = el.innerHTML, timers = [], loopT = 0, live = false;
    function rest() { el.className = el.className.replace(/\b(hide|static)\b/g, "").replace(/\s+/g, " ").trim(); el.innerHTML = idle; }
    function show(words, act) {
      el.textContent = "";
      words.forEach(function (w, i) {
        var s = d.createElement("span");
        s.className = "w" + (i === act ? " on" : "");
        if (w.charAt(0) === "^") { if (!o.flat) el.appendChild(d.createElement("br")); else if (i) el.appendChild(d.createTextNode(" ")); w = w.slice(1); }
        else if (i) el.appendChild(d.createTextNode(" "));
        s.textContent = w;
        el.appendChild(s);
      });
      el.classList.remove("hide");
    }
    function clear() { timers.forEach(clearTimeout); timers = []; clearTimeout(loopT); }
    this.stop = function () { clear(); live = false; rest(); };
    this.halt = function () { clear(); live = false; };           /* stop without resetting the text */
    this.hide = function () { el.classList.add("hide"); };
    this.running = function () { return live; };
    this.phrases = function () {
      var out = [], last = "";
      ev.forEach(function (e) { if (e[2] !== last) { out.push(e[2].split("|").join(" ").replace(/\^/g, "")); last = e[2]; } });
      return out.join(" ");
    };
    /* play events between `from` and `to` (ms), then call done */
    this.play = function (from, to, done, delay) {
      clear(); live = true;
      from = from || 0; delay = delay || 0;
      ev.forEach(function (e) {
        if (e[1] <= from || e[0] >= to) return;
        timers.push(setTimeout(function () { show(e[2].split("|"), e[3]); }, delay + Math.max(0, e[0] - from)));
        timers.push(setTimeout(function () { el.classList.add("hide"); }, delay + Math.min(e[1], to) - from));
      });
      timers.push(setTimeout(function () { live = false; if (done) done(); }, delay + to - from + 300));
    };
    this.loop = function (from, to, delay) {
      var self = this;
      this.play(from, to, function () { rest(); loopT = setTimeout(function () { self.loop(0, to, 0); }, 900); }, delay);
    };
    this.static = function () { el.className += " static"; el.textContent = this.phrases(); };
  }

  /* ---------- Hero: cut, drop, counter, timecode ---------- */
  var hero = d.querySelector(".hero");
  var CUT = 1000;                     /* ms after the run starts: the crop box cuts */
  var HEND = 7000;                    /* hero captions stop here, before the last two lines */
  (function () {
    var mon = hero.querySelector('[data-hero-cap="mon"]');
    var sh = hero.querySelector('[data-hero-cap="short"]');
    var num = hero.querySelector("[data-count]");
    var tc = hero.querySelector("[data-tc]");
    var finalTxt = hero.querySelector(".l3 .sr").textContent;
    num.textContent = finalTxt;
    if (reduce) return;               /* static final state: first caption line, full number */

    var monCap = new Cap(mon, C.a.ev, { flat: true });
    var shCap = new Cap(sh, C.a.ev);
    var n = parseInt(finalTxt.replace(/\D/g, ""), 10), plus = /\+\s*$/.test(finalTxt);
    num.textContent = "0";

    function started() {
      var late = Math.max(0, performance.now() - (window.__run || performance.now()));
      monCap.play(0, CUT, function () { monCap.hide(); }, Math.max(0, 300 - late));
      shCap.loop(CUT, HEND, Math.max(0, CUT + 150 - late));
      setTimeout(count, Math.max(0, 1800 - late));
    }
    function count() {
      var t = performance.now(), dur = 1700;
      (function step(now) {
        var k = clamp((now - t) / dur, 0, 1), e = 1 - Math.pow(1 - k, 3);
        num.textContent = fmt(Math.round(n * e)) + (k >= 1 && plus ? "+" : "");
        if (k < 1) requestAnimationFrame(step);
        else num.textContent = finalTxt;
      })(t);
    }
    started();

    /* running timecode on the source monitor, only while it is on screen */
    var sec = 4 * 3600 + 12 * 60 + 8, tick = 0;
    function pad(x) { return (x < 10 ? "0" : "") + x; }
    function paint() { tc.textContent = pad(Math.floor(sec / 3600)) + ":" + pad(Math.floor(sec / 60) % 60) + ":" + pad(sec % 60); }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) {
        clearInterval(tick);
        if (es[0].isIntersecting) tick = setInterval(function () { sec++; paint(); }, 1000);
      }).observe(hero);
    }
  })();

  /* ---------- Streamers: the chat loop is built when the section is close (the HTML holds one copy) ---------- */
  near(d.querySelector(".chat"), function () {
    var ch = d.querySelector(".chat"), ul = ch.querySelector(".chat__list");
    [].slice.call(ul.children).forEach(function (li) { ul.appendChild(li.cloneNode(true)); });
    ch.classList.add("live");
  });

  /* ---------- Streamers: viewer count ticks ---------- */
  (function () {
    var v = d.querySelector("[data-viewers]");
    if (!v || reduce || !("IntersectionObserver" in window)) return;
    var n = 12408, t = 0;
    new IntersectionObserver(function (es) {
      clearInterval(t);
      if (es[0].isIntersecting) t = setInterval(function () {
        n = clamp(n + Math.round((Math.random() - .42) * 70), 11900, 13400);
        v.textContent = fmt(n);
      }, 1300);
    }).observe(d.querySelector("#streamers"));
  })();

  /* ---------- Section reveals: wipe like an edit cut. Checked on scroll, and only inside sections
     near the viewport: reading a rect inside a content-visibility section would force its layout ---------- */
  var pend = reduce ? [] : [].slice.call(d.querySelectorAll(".rv")).map(function (e) { return { e: e, s: e.closest("section") || d.body }; });
  function reveal(vh) {
    if (!pend.length) return;
    var near = new Map();
    pend.forEach(function (o) { if (!near.has(o.s)) near.set(o.s, o.s.getBoundingClientRect().top < vh * 1.3 && o.s.getBoundingClientRect().bottom > -vh * .3); });
    var live = pend.filter(function (o) { return near.get(o.s); });
    if (!live.length) return;
    var tops = live.map(function (o) { return o.e.getBoundingClientRect().top; });
    live.forEach(function (o, i) { if (tops[i] < vh * .9) o.e.classList.add("in"); });
    pend = pend.filter(function (o) { return !o.e.classList.contains("in"); });
  }

  /* ---------- Scroll: playhead, pinned story, stacked mobile steps ---------- */
  var ph = d.querySelector(".playhead");
  var story = d.querySelector("[data-story]");
  var mvs = [].slice.call(d.querySelectorAll("[data-mv]"));
  var wide = matchMedia("(min-width: 900px)");
  var lastStep = 0;

  function pos(el, rootEl) {
    var x = 0, y = 0;
    while (el && el !== rootEl) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; }
    return { x: x, y: y };
  }
  function measure() {
    var sd = story.querySelector(".sd");
    if (!wide.matches || !sd) return;
    var slots = sd.querySelectorAll(".slot"), segs = sd.querySelectorAll(".seg");
    slots.forEach(function (s, i) {
      var g = segs[i]; if (!g) return;
      var a = pos(s, sd), b = pos(g, sd);
      s.style.setProperty("--dx", (b.x + g.offsetWidth / 2 - a.x - s.offsetWidth / 2).toFixed(1) + "px");
      s.style.setProperty("--dy", (b.y + g.offsetHeight / 2 - a.y - s.offsetHeight / 2).toFixed(1) + "px");
      s.style.setProperty("--s0", (g.offsetWidth / s.offsetWidth).toFixed(4));
    });
  }

  function update() {
    var vh = innerHeight;
    reveal(vh);
    var max = root.scrollHeight - vh;
    ph.style.setProperty("--s", max > 0 ? clamp(scrollY / max, 0, 1).toFixed(4) : "0");
    if (wide.matches) {
      var r = story.getBoundingClientRect();
      var p = clamp(-r.top / Math.max(1, r.height - vh), 0, 1);
      story.style.setProperty("--p", p.toFixed(4));
      var step = p < .02 ? 0 : p < .26 ? 1 : p < .52 ? 2 : p < .76 ? 3 : 4;
      if (step !== lastStep) { lastStep = step; story.setAttribute("data-step", step); }
    } else {
      var sr = story.getBoundingClientRect();
      if (sr.top > vh * 1.3 || sr.bottom < -vh * .3) return;
      var rects = mvs.map(function (m) { return m.getBoundingClientRect(); });
      mvs.forEach(function (m, i) {
        var q = rects[i];
        if (q.bottom < -50 || q.top > vh + 50) return;
        m.style.setProperty("--p", clamp((vh * .92 - q.top) / (q.height + vh * .4), 0, 1).toFixed(4));
      });
    }
  }

  var queued = false;
  function onScroll() { if (!queued) { queued = true; requestAnimationFrame(function () { queued = false; update(); }); } }

  function layout() {
    if (reduce) { story.removeAttribute("data-mo"); return; }
    if (wide.matches) { story.setAttribute("data-mo", ""); if (!story.style.getPropertyValue("--p")) story.style.setProperty("--p", "0"); }
    else { story.removeAttribute("data-mo"); story.style.removeProperty("--p"); }
    measure(); update();
  }
  function idle(fn) { if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 1500 }); else setTimeout(fn, 300); }

  if (!reduce) {
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", layout);
    if (wide.addEventListener) wide.addEventListener("change", layout);
    /* no layout reads before the first paint is settled: set the starting state, then measure when idle */
    if (wide.matches) { story.setAttribute("data-mo", ""); story.style.setProperty("--p", "0"); }
    addEventListener("load", function () { idle(layout); });
  } else {
    ph.style.display = "none";
  }

  /* ---------- Cursor: crop-corner crosshair over clip frames, desktop only ---------- */
  if (canHover) {
    var cur = d.querySelector(".cur"), cx = 0, cy = 0, cq = false;
    d.addEventListener("pointermove", function (e) {
      cx = e.clientX; cy = e.clientY;
      var t = e.target.closest && e.target.closest("[data-cur]");
      cur.classList.toggle("on", !!t && !t.classList.contains("is-playing"));
      if (!cq) { cq = true; requestAnimationFrame(function () { cq = false; cur.style.transform = "translate3d(" + cx + "px," + cy + "px,0)"; }); }
    }, { passive: true });
    d.addEventListener("pointerleave", function () { cur.classList.remove("on"); });
  }

  /* ---------- Exhibit clips: hover caption preview, click to play (nothing loads before a click) ---------- */
  near(d.querySelector(".proof"), function () { d.querySelectorAll(".stage").forEach(function (st) {
    var key = st.getAttribute("data-cap");
    if (!key || !C[key]) return;
    var cap = st.querySelector(".cap");
    var v = st.querySelector("video");
    var btn = st.querySelector(".play");
    var engine = new Cap(cap, C[key].ev);
    var len = C[key].len;
    var started = false, wantLoop = false;

    cap.setAttribute("aria-hidden", "true");
    v.controls = false;

    function preview(loop) {
      if (started || engine.running()) return;
      wantLoop = !!loop;
      if (reduce) { engine.static(); return; }
      if (loop) engine.loop(0, len, 0); else engine.play(0, len, function () { engine.stop(); }, 0);
    }
    function stopPreview() { wantLoop = false; engine.stop(); }

    function begin() {
      started = true;
      stopPreview();
      st.classList.add("is-playing", "is-loading");
      v.controls = true;
    }
    function startVideo() {
      if (started) return;
      begin();
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    }

    v.addEventListener("play", function () {
      d.querySelectorAll(".stage video").forEach(function (o) { if (o !== v) o.pause(); });
      if (!started) begin();
    });
    v.addEventListener("waiting", function () { st.classList.add("is-loading"); });
    v.addEventListener("playing", function () { st.classList.remove("is-loading"); });
    v.addEventListener("canplay", function () { st.classList.remove("is-loading"); });

    btn.addEventListener("click", startVideo);
    btn.addEventListener("focus", function () { preview(false); });
    btn.addEventListener("blur", function () { if (!wantLoop) stopPreview(); });

    if (canHover) {
      st.addEventListener("pointerenter", function () { preview(true); });
      st.addEventListener("pointerleave", stopPreview);
      st.addEventListener("click", function (e) { if (!e.target.closest(".play")) startVideo(); });
    } else {
      st.addEventListener("click", function (e) {
        if (e.target.closest(".play")) return;
        if (engine.running()) stopPreview(); else preview(false);
      });
    }
  }); }, "200% 0px");
})();
