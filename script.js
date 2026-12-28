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
  /* each link keeps its own subject and prefilled text; only the address comes from the facts */
  d.querySelectorAll("[data-mail]").forEach(function (e) { e.href = e.getAttribute("href").replace(/^mailto:[^?]*/, "mailto:" + F.email); });

  /* Copy email buttons (hidden without JS). One shared live region, so "Copied" is announced. */
  var said = d.createElement("p");
  said.className = "sr";
  said.setAttribute("role", "status");
  var saidT = 0;
  d.body.appendChild(said);
  function oldCopy(text) {
    var t = d.createElement("textarea"), back = d.activeElement, ok = false;
    t.value = text; t.className = "sr"; d.body.appendChild(t); t.select();
    try { ok = d.execCommand("copy"); } catch (e) {}
    t.remove(); if (back) back.focus();
    return ok;
  }
  d.querySelectorAll("[data-copy]").forEach(function (b) {
    var label = b.textContent, t = 0;
    function done(ok) {
      /* if copying is blocked, show the address so it can be copied by hand */
      b.textContent = said.textContent = ok ? "Copied" : F.email;
      clearTimeout(t); clearTimeout(saidT);
      t = setTimeout(function () { b.textContent = label; }, ok ? 2000 : 8000);
      saidT = setTimeout(function () { said.textContent = ""; }, ok ? 2000 : 8000);
    }
    b.addEventListener("click", function () {
      if (navigator.clipboard) navigator.clipboard.writeText(F.email).then(function () { done(true); }, function () { done(oldCopy(F.email)); });
      else done(oldCopy(F.email));
    });
  });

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
    var finalTxt = num.textContent;
    if (reduce) return;               /* static final state: first caption line, full number */

    var monCap = new Cap(mon, C.a.ev, { flat: true });
    var shCap = new Cap(sh, C.a.ev);
    var n = parseInt(finalTxt.replace(/\D/g, ""), 10), plus = /\+\s*$/.test(finalTxt);
    num.setAttribute("data-final", finalTxt); /* holds the width while it counts */
    num.textContent = "0";
    num.setAttribute("aria-hidden", "true");   /* the ticking number is not announced; the final one is */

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
        else { num.textContent = finalTxt; num.removeAttribute("aria-hidden"); }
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

  /* ---------- One frame scheduler. Scroll effects and the cursor write together, once per frame,
     and nothing in it reads layout: geometry is cached below and refreshed when sizes change ---------- */
  var pendF = { s: false, c: false }, qF = false;
  function tick() {
    qF = false;
    if (pendF.s) { pendF.s = false; update(); }
    if (pendF.c) { pendF.c = false; moveCursor(); }
  }
  function sched(k) { pendF[k] = true; if (!qF) { qF = true; requestAnimationFrame(tick); } }

  /* ---------- Section reveals: a wipe like an edit cut. IntersectionObserver, so no rect reads on scroll.
     A zero-size rect means the section is still skipped (content-visibility): wait for it ---------- */
  (function () {
    if (reduce) return;
    var rvs = d.querySelectorAll(".rv");
    if (!("IntersectionObserver" in window)) { [].forEach.call(rvs, function (e) { e.classList.add("in"); }); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var r = e.boundingClientRect;
        if (!r.width && !r.height) return;
        if (e.isIntersecting || r.top < (e.rootBounds ? e.rootBounds.bottom : innerHeight * .9)) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -10% 0px" });
    [].forEach.call(rvs, function (e) { io.observe(e); });
  })();

  /* ---------- Scroll: playhead, pinned story, stacked mobile steps ---------- */
  var ph = d.querySelector(".playhead");
  var story = d.querySelector("[data-story]");
  var mvs = [].slice.call(d.querySelectorAll("[data-mv]"));
  var wide = matchMedia("(min-width: 900px)");
  var lastStep = 0, lastP = -1, lastS = -1;
  var G = { vh: innerHeight, doc: 0, top: 0, h: 0, mv: [] };   /* cached geometry, in page coordinates */

  function pos(el, rootEl) {
    var x = 0, y = 0;
    while (el && el !== rootEl) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; }
    return { x: x, y: y };
  }
  function measure() {              /* where each card flies in from: only on resize / layout change */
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
  /* The only place scroll geometry is read. Runs on resize, after load, and from ResizeObserver
     (which fires after layout, so the reads are free). The stacked mini visuals only have boxes once
     the story is rendered, so they are read only while it is near the viewport. */
  function geo() {
    G.vh = innerHeight; G.doc = root.scrollHeight;
    var r = story.getBoundingClientRect(); G.top = r.top + scrollY; G.h = r.height;
    if (!wide.matches && r.bottom > -G.vh * .6 && r.top < G.vh * 1.6) {
      G.mv = mvs.map(function (m) { var q = m.getBoundingClientRect(); return { el: m, top: q.top + scrollY, h: q.height, p: -1 }; });
    }
    sched("s");
  }

  function update() {
    var y = scrollY, vh = G.vh, max = G.doc - vh;
    var s = max > 0 ? Math.round(clamp(y / max, 0, 1) * 10000) / 10000 : 0;
    if (s !== lastS) { lastS = s; ph.style.setProperty("--s", s.toFixed(4)); }
    if (!G.h) return;                               /* geometry not measured yet */
    if (wide.matches) {
      var p = Math.round(clamp((y - G.top) / Math.max(1, G.h - vh), 0, 1) * 10000) / 10000;
      if (p === lastP) return;                      /* off-screen or still: nothing to write */
      lastP = p;
      story.style.setProperty("--p", p.toFixed(4));
      var step = p < .02 ? 0 : p < .26 ? 1 : p < .52 ? 2 : p < .76 ? 3 : 4;
      if (step !== lastStep) { lastStep = step; story.setAttribute("data-step", step); }
    } else {
      if (y + vh < G.top - vh * .3 || y > G.top + G.h + vh * .3) return;
      G.mv.forEach(function (m) {
        var top = m.top - y;
        if (top + m.h < -50 || top > vh + 50) return;
        var v = Math.round(clamp((vh * .92 - top) / (m.h + vh * .4), 0, 1) * 10000) / 10000;
        if (v !== m.p) { m.p = v; m.el.style.setProperty("--p", v.toFixed(4)); }
      });
    }
  }

  function onScroll() { sched("s"); }

  function layout() {
    if (reduce) { story.removeAttribute("data-mo"); return; }
    lastP = -1;
    if (wide.matches) { story.setAttribute("data-mo", ""); if (!story.style.getPropertyValue("--p")) story.style.setProperty("--p", "0"); }
    else { story.removeAttribute("data-mo"); story.style.removeProperty("--p"); }
    measure(); geo();
  }
  function idle(fn) { if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 1500 }); else setTimeout(fn, 300); }

  if (!reduce) {
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", layout);
    if (wide.addEventListener) wide.addEventListener("change", layout);
    /* no layout reads before the first paint is settled: set the starting state, then measure when idle */
    if (wide.matches) { story.setAttribute("data-mo", ""); story.style.setProperty("--p", "0"); }
    addEventListener("load", function () { idle(layout); });
    if ("ResizeObserver" in window) {
      var roFirst = true;                           /* the first callback only reports the initial sizes */
      var ro = new ResizeObserver(function () { if (roFirst) { roFirst = false; return; } geo(); });
      ro.observe(story); ro.observe(d.body);
    }
    if ("IntersectionObserver" in window) {
      /* will-change only while the story is on screen; the stacked mini visuals are read once it is near */
      new IntersectionObserver(function (es) {
        var on = es[0].isIntersecting;
        story.classList.toggle("is-live", on);
        if (on && !wide.matches) geo();
      }, { rootMargin: "50% 0px" }).observe(story);
      /* pause the looping animations (chat, marquees, rig) while their section is off screen */
      var po = new IntersectionObserver(function (es) {
        es.forEach(function (e) { e.target.classList.toggle("off", !e.isIntersecting); });
      }, { rootMargin: "10% 0px" });
      d.querySelectorAll(".hero, .str, .marq").forEach(function (e) { po.observe(e); });
      /* Once the visitor starts scrolling, lay out the sections still skipped by content-visibility
         while the main thread is idle, 2.5 screens ahead, instead of all at once as each one arrives */
      addEventListener("scroll", function () {
        var wio = new IntersectionObserver(function (es) {
          es.forEach(function (e) {
            if (!e.isIntersecting) return;
            wio.unobserve(e.target);
            idle(function () { e.target.style.contentVisibility = "visible"; });
          });
        }, { rootMargin: "250% 0px" });
        d.querySelectorAll(".str, .proof, .band, .how, .final, .story").forEach(function (e) { wio.observe(e); });
      }, { once: true, passive: true });
    }
  } else {
    ph.style.display = "none";
  }

  /* ---------- Cursor: crop-corner crosshair over clip frames, desktop only ---------- */
  var cur = d.querySelector(".cur"), cx = 0, cy = 0;
  function moveCursor() { cur.style.transform = "translate3d(" + cx + "px," + cy + "px,0)"; }
  if (canHover) {
    d.addEventListener("pointermove", function (e) {
      cx = e.clientX; cy = e.clientY;
      var t = e.target.closest && e.target.closest("[data-cur]");
      cur.classList.toggle("on", !!t && !t.classList.contains("is-playing"));
      sched("c");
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
