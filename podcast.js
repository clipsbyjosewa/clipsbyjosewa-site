/* Copy email buttons on /podcast-clips (script.js is homepage-only). Hidden without JS. */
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
})();
