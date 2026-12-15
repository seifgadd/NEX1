/* NEX1 opening: black screen, the ticket mark draws itself as an outline, fills with the ember gradient,
   an orange glow blooms behind it, the wordmark lands, then the page opens through the mark.
   About 2.4 s, once per browser session, skippable (button, tap, any key), off for reduced motion.
   Force it again with ?intro=1 . Turn it off with ?intro=0 . */
(function () {
  var d = document, w = window;
  var q = location.search;
  var force = /[?&]intro=1\b/.test(q), off = /[?&]intro=0\b/.test(q);
  var seen = false; try { seen = sessionStorage.getItem("nx_intro") === "1"; } catch (e) {}
  var reduce = w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!force && (off || seen || reduce || (location.hash && location.hash.length > 1))) return;
  try { sessionStorage.setItem("nx_intro", "1"); } catch (e) {}

  var lang = "ar"; try { lang = String(localStorage.getItem("nx_lang") || "").replace(/"/g, "") === "en" ? "en" : "ar"; } catch (e) {}
  var T = lang === "ar"
    ? { s: "خلّي الطابور يستناك", skip: "تخطي", dir: "rtl" }
    : { s: "Let the line wait for you", skip: "Skip", dir: "ltr" };

  var E = "cubic-bezier(.2,.7,.2,1)";
  var css = ""
    + "@property --nxh{syntax:'<length>';inherits:false;initial-value:0px}"
    + "#nx-intro{position:fixed;inset:0;z-index:2147483000;background:#000;color:#fff;overflow:hidden;display:grid;place-items:center;"
    + "font-family:'Readex Pro',Tahoma,Arial,sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;"
    + "-webkit-mask:radial-gradient(circle at 50% 44%,transparent var(--nxh),#000 calc(var(--nxh) + 1px));mask:radial-gradient(circle at 50% 44%,transparent var(--nxh),#000 calc(var(--nxh) + 1px));"
    + "transition:--nxh .75s cubic-bezier(.7,0,.25,1),opacity .5s ease .25s}"
    + "#nx-intro.nx-open{--nxh:150vmax;opacity:0}"
    + "#nx-intro .nx-grain{position:absolute;inset:-50%;opacity:.08;pointer-events:none;background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\");animation:nxg .5s steps(4) infinite}"
    + "@keyframes nxg{0%{transform:translate(0,0)}25%{transform:translate(-3%,2%)}50%{transform:translate(2%,-3%)}75%{transform:translate(-2%,-1%)}100%{transform:translate(1%,3%)}}"
    + "#nx-intro .nx-bloom{position:absolute;left:50%;top:44%;width:120vmin;height:120vmin;margin:-60vmin 0 0 -60vmin;border-radius:50%;"
    + "background:radial-gradient(circle,rgba(255,91,20,.85) 0%,rgba(255,138,31,.45) 28%,rgba(255,210,63,.12) 48%,transparent 66%);opacity:0;transform:scale(.25);transition:opacity .9s ease,transform 1.4s " + E + "}"
    + "#nx-intro.nx-t2 .nx-bloom{opacity:1;transform:scale(1)}"
    + "#nx-intro .nx-stage{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);display:grid;justify-items:center;gap:22px;transition:transform .8s cubic-bezier(.7,0,.25,1)}"
    + "#nx-intro.nx-open .nx-stage{transform:translate(-50%,-50%) scale(1.6)}"
    + "#nx-intro svg.nx-mark{width:min(34vmin,180px);height:auto;overflow:visible}"
    + "#nx-intro .nx-o{fill:none;stroke:url(#nxIg);stroke-width:.9;stroke-linejoin:round;stroke-dasharray:120;stroke-dashoffset:120;transition:stroke-dashoffset .9s " + E + ",opacity .4s ease .5s}"
    + "#nx-intro .nx-f{fill:url(#nxIg);opacity:0;transition:opacity .45s ease}"
    + "#nx-intro .nx-n{fill:none;stroke:#fff;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:44;stroke-dashoffset:44;transition:stroke-dashoffset .6s " + E + " .35s,stroke .45s ease}"
    + "#nx-intro.nx-t1 .nx-o{stroke-dashoffset:0}#nx-intro.nx-t1 .nx-n{stroke-dashoffset:0}"
    + "#nx-intro.nx-t2 .nx-f{opacity:1}#nx-intro.nx-t2 .nx-o{opacity:0}#nx-intro.nx-t2 .nx-n{stroke:#000}"
    + "#nx-intro.nx-t2 svg.nx-mark{filter:drop-shadow(0 0 28px rgba(255,138,31,.7))}"
    + "#nx-intro .nx-wm{direction:ltr;font-weight:700;font-size:min(13vmin,72px);line-height:1;letter-spacing:-.04em;display:flex;align-items:flex-start;gap:.02em}"
    + "#nx-intro .nx-wm span{display:inline-block;opacity:0;transform:translateY(.35em);transition:opacity .5s ease,transform .6s " + E + "}"
    + "#nx-intro .nx-wm sup{font-size:.48em;line-height:1;color:#FF8A1F;margin-top:-.05em}"
    + "#nx-intro.nx-t3 .nx-wm span{opacity:1;transform:none}"
    + "#nx-intro .nx-wm span:nth-child(2){transition-delay:.06s}#nx-intro .nx-wm span:nth-child(3){transition-delay:.12s}#nx-intro .nx-wm span:nth-child(4){transition-delay:.2s}"
    + "#nx-intro .nx-s{font-size:min(4.6vmin,20px);color:#FFD23F;font-weight:600;opacity:0;transform:translateY(8px);transition:opacity .5s ease .25s,transform .6s " + E + " .25s;margin-top:-8px}"
    + "#nx-intro.nx-t3 .nx-s{opacity:1;transform:none}"
    + "#nx-intro .nx-skip{position:absolute;bottom:max(22px,env(safe-area-inset-bottom));inset-inline-end:22px;background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:9px 18px;font:inherit;font-size:14px;cursor:pointer}"
    + "#nx-intro .nx-skip:focus-visible{outline:3px solid #FFD23F;outline-offset:3px}";

  var el, done = false, timers = [];
  function later(f, ms) { timers.push(setTimeout(f, ms)); }
  function finish(now) {
    if (done) return; done = true;
    timers.forEach(clearTimeout);
    d.documentElement.classList.remove("nx-intro-on");
    if (!el) return;
    if (now) { el.remove(); return; }
    el.classList.add("nx-t1", "nx-t2", "nx-t3", "nx-open");
    setTimeout(function () { if (el && el.parentNode) el.remove(); }, 900);
  }

  function mount() {
    d.documentElement.classList.add("nx-intro-on");
    var st = d.createElement("style"); st.textContent = css; (d.head || d.documentElement).appendChild(st);
    el = d.createElement("div"); el.id = "nx-intro"; el.dir = T.dir;
    el.innerHTML = '<div class="nx-bloom" aria-hidden="true"></div><div class="nx-grain" aria-hidden="true"></div>'
      + '<div class="nx-stage" aria-hidden="true">'
      + '<svg class="nx-mark" viewBox="0 0 32 32"><defs><linearGradient id="nxIg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFD23F"/><stop offset=".55" stop-color="#FF8A1F"/><stop offset="1" stop-color="#FF5B14"/></linearGradient></defs>'
      + '<path class="nx-f" d="M7 5H25A5 5 0 0 1 30 10V12.5A3.5 3.5 0 0 0 30 19.5V22A5 5 0 0 1 25 27H7A5 5 0 0 1 2 22V19.5A3.5 3.5 0 0 0 2 12.5V10A5 5 0 0 1 7 5Z"/>'
      + '<path class="nx-o" pathLength="120" d="M7 5H25A5 5 0 0 1 30 10V12.5A3.5 3.5 0 0 0 30 19.5V22A5 5 0 0 1 25 27H7A5 5 0 0 1 2 22V19.5A3.5 3.5 0 0 0 2 12.5V10A5 5 0 0 1 7 5Z"/>'
      + '<path class="nx-n" pathLength="44" d="M10 22V10l12 12V10"/></svg>'
      + '<div class="nx-wm"><span>N</span><span>E</span><span>X</span><span><sup>1</sup></span></div>'
      + '<div class="nx-s">' + T.s + '</div></div>'
      + '<button class="nx-skip" type="button">' + T.skip + '</button>';
    (d.body || d.documentElement).appendChild(el);
    el.addEventListener("click", function () { finish(false); });
    d.addEventListener("keydown", function k() { d.removeEventListener("keydown", k); finish(false); });

    void el.offsetWidth;
    later(function () { el.classList.add("nx-t1"); }, 80);    // outline draws
    later(function () { el.classList.add("nx-t2"); }, 950);   // fill + glow bloom
    later(function () { el.classList.add("nx-t3"); }, 1250);  // wordmark + slogan
    later(function () { el.classList.add("nx-open"); d.documentElement.classList.remove("nx-intro-on"); }, 2050); // open onto the page
    later(function () { if (el && el.parentNode) el.remove(); done = true; }, 2900);
    setTimeout(function () { if (!done) finish(true); }, 6000); // never block the page
  }
  mount();
})();
