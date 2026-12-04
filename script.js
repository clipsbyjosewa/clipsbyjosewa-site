(function () {
  "use strict";
  var d = document;
  var F = JSON.parse(d.getElementById("facts").textContent);
  var C = JSON.parse(d.getElementById("caps").textContent);

  function get(o, path) {
    return path.split(".").reduce(function (a, k) { return a && a[k]; }, o);
  }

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

  d.querySelectorAll(".stage").forEach(function (st) {
    var data = C[st.getAttribute("data-cap")];
    var cap = st.querySelector(".cap");
    var v = st.querySelector("video");
    var btn = st.querySelector(".play");
    var idle = cap.innerHTML;          /* the clip's first caption line, from the markup */
    var timers = [];
    var loopTimer = 0;
    var running = false;
    var wantLoop = false;
    var started = false;
    var auto = st.hasAttribute("data-auto");   /* hero clip: the caption preview loops on load */

    cap.setAttribute("aria-hidden", "true");
    v.controls = false;

    function rest() {
      cap.className = "cap";
      cap.innerHTML = idle;
    }

    function stop() {
      timers.forEach(clearTimeout);
      timers = [];
      clearTimeout(loopTimer);
      running = false;
      rest();
    }

    function show(words, act) {
      cap.textContent = "";
      words.forEach(function (w, i) {
        var s = d.createElement("span");
        s.className = "w" + (i === act ? " on" : "");
        if (w.charAt(0) === "^") { cap.appendChild(d.createElement("br")); w = w.slice(1); }
        else if (i) cap.appendChild(d.createTextNode(" "));
        s.textContent = w;
        cap.appendChild(s);
      });
      cap.classList.remove("hide");
    }

    function phrases() {
      var out = [], last = "";
      data.ev.forEach(function (e) {
        if (e[2] !== last) { out.push(e[2].split("|").join(" ").replace(/\^/g, "")); last = e[2]; }
      });
      return out.join(" ");
    }

    function run(loop) {
      if (started || running) return;
      if (auto && reduce) return;       /* reduced motion: the static first line stays */
      running = true;
      wantLoop = !!loop;
      if (reduce) {
        cap.className = "cap static";
        cap.textContent = phrases();
        return;
      }
      data.ev.forEach(function (e) {
        timers.push(setTimeout(function () { show(e[2].split("|"), e[3]); }, e[0]));
        timers.push(setTimeout(function () { cap.classList.add("hide"); }, e[1]));
      });
      timers.push(setTimeout(function () {
        stop();
        if (wantLoop) loopTimer = setTimeout(function () { run(true); }, 900);
      }, data.len + 400));
    }

    function begin() {
      started = true;
      stop();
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
    btn.addEventListener("focus", function () { run(false); });
    btn.addEventListener("blur", function () { if (!wantLoop) stop(); });

    if (auto) {
      st.addEventListener("click", function (e) {
        if (!e.target.closest(".play")) startVideo();
      });
      run(true);
    } else if (canHover) {
      st.addEventListener("pointerenter", function () { run(true); });
      st.addEventListener("pointerleave", function () { wantLoop = false; stop(); });
      st.addEventListener("click", function (e) {
        if (!e.target.closest(".play")) startVideo();
      });
    } else {
      st.addEventListener("click", function (e) {
        if (e.target.closest(".play")) return;
        if (running) stop(); else run(false);
      });
    }
  });
})();
