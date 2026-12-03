// Runs before first paint (classic script, same origin, so CSP script-src 'self' allows it) to apply a saved
// light or dark choice without a flash. Keep in step with src/components/theme.ts (storage key, colors).
(function () {
  try {
    var t = localStorage.getItem("pb-theme");
    if (t !== "light" && t !== "dark") return;
    document.documentElement.setAttribute("data-theme", t);
    var c = t === "dark" ? "#0b1424" : "#f4f8fd";
    var m = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < m.length; i++) {
      m[i].removeAttribute("media");
      m[i].setAttribute("content", c);
    }
  } catch (e) {
    /* storage blocked: follow the system */
  }
})();
