/* /podcast-clips: Copy email buttons and click-to-play clips (script.js is homepage-only).
   Without JS the copy buttons are hidden and the videos keep their native controls. */
(function () {
  "use strict";
  var d = document, email = "josewa@clipsbyjosewa.com";
  d.documentElement.classList.add("js-on");

  var said = d.createElement("p"), saidT = 0;
  said.className = "sr";
  said.setAttribute("role", "status");
  d.body.appendChild(said);

  function oldCopy() {
    var t = d.createElement("textarea"), back = d.activeElement, ok = false;
    t.value = email; t.className = "sr"; d.body.appendChild(t); t.select();
    try { ok = d.execCommand("copy"); } catch (e) {}
    t.remove(); if (back) back.focus();
    return ok;
  }
  d.querySelectorAll("[data-copy]").forEach(function (b) {
    var label = b.textContent, t = 0;
    function done(ok) {
      /* if copying is blocked, show the address so it can be copied by hand */
      b.textContent = said.textContent = ok ? "Copied" : email;
      clearTimeout(t); clearTimeout(saidT);
      t = setTimeout(function () { b.textContent = label; }, ok ? 2000 : 8000);
      saidT = setTimeout(function () { said.textContent = ""; }, ok ? 2000 : 8000);
    }
    b.addEventListener("click", function () {
      if (navigator.clipboard) navigator.clipboard.writeText(email).then(function () { done(true); }, function () { done(oldCopy()); });
      else done(oldCopy());
    });
  });

  /* clips: one big play button, then native controls; nothing loads before the click */
  var videos = d.querySelectorAll(".phone video");
  videos.forEach(function (v) {
    var b = v.parentNode.querySelector(".phone__play");
    function begin() { b.hidden = true; v.controls = true; }
    v.controls = false;
    b.hidden = false;
    b.addEventListener("click", function () {
      begin();
      v.focus();
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    });
    v.addEventListener("play", function () {
      begin();
      videos.forEach(function (o) { if (o !== v) o.pause(); });
    });
  });
})();
