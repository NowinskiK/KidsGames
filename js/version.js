// Numer wersji na dole strony: dzień wdrożenia i skrót commita, np. "v. 2026-12-29 · f1c904c".
// Wartości wstawia GitHub Pages (Jekyll) do version.json przy każdej publikacji.
// Na własnym komputerze szablon nie jest wypełniony, więc widać "wersja lokalna".
(() => {
  const url = new URL("../version.json", document.currentScript.src);
  // Strona z linkami w stopce ma na wersję miejsce w tej samej linijce; w grach jest ona pod instrukcją.
  let el = document.getElementById("ver");
  if (!el) {
    el = document.createElement("p");
    el.style.cssText = "margin:0;text-align:center;font-size:12px;color:rgba(255,255,255,.75)";
    (document.querySelector(".wrap") || document.body).append(el);
  }
  fetch(url, { cache: "no-cache" }).then(r => r.json()).then(v => {
    const d = new Date(v.date), two = n => String(n).padStart(2, "0");
    if (isNaN(d)) throw new Error("brak daty");
    el.textContent = `v. ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}${v.commit ? ` · ${v.commit}` : ""}`;
  }).catch(() => { el.textContent = "wersja lokalna"; });
})();
