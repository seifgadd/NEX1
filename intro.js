/* NEX1 opening: "the hall board".
   The screen is the wall of a waiting hall. A split-flap board races through the queue (B001 ... B047)
   while you are not there, stops on your number, says "your turn", flips to NEX1, and then the wall
   itself flips away tile by tile, from the board outward, to reveal the page.
   About 3.6 s, once per browser session, skippable (button, tap, any key), off for reduced motion.
   Force it again with ?intro=1 . Turn it off with ?intro=0 . */
(function () {
  var d = document, w = window, root = d.documentElement;
  var q = location.search;
  var force = /[?&]intro=1\b/.test(q), off = /[?&]intro=0\b/.test(q);
  var seen = false; try { seen = sessionStorage.getItem("nx_intro") === "1"; } catch (e) {}
  var reduce = w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!force && (off || seen || reduce || (location.hash && location.hash.length > 1))) return;
  try { sessionStorage.setItem("nx_intro", "1"); } catch (e) {}

  var lang = "ar"; try { lang = String(localStorage.getItem("nx_lang") || "").replace(/"/g, "") === "en" ? "en" : "ar"; } catch (e) {}
  var T = lang === "ar"
    ? { now: "الآن", hall: "الشباك 3", you: "دورك الآن", home: "وأنت في منزلك", s: "خلّي الطابور يستناك", skip: "تخطي", dir: "rtl" }
    : { now: "Now serving", hall: "Counter 3", you: "Your turn", home: "and you were home", s: "Let the line wait for you", skip: "Skip", dir: "ltr" };

  var E = "cubic-bezier(.2,.7,.2,1)";
  var css = ""
    + "#nx-intro{position:fixed;inset:0;z-index:2147483000;overflow:hidden;color:#fff;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;"
    + "font-family:'Readex Pro',Tahoma,Arial,sans-serif;perspective:1400px}"
    + "#nx-intro .nx-wall{position:absolute;inset:0;display:grid;grid-template-columns:repeat(var(--cols),1fr);grid-template-rows:repeat(var(--rows),1fr)}"
    + "#nx-intro .nx-wall i{display:block;background:#082b20;box-shadow:inset 0 0 0 .5px rgba(201,169,97,.07);transform-origin:50% 0;backface-visibility:hidden;"
    + "transition:transform .62s cubic-bezier(.6,0,.3,1),opacity .62s ease;transition-delay:var(--dl)}"
    + "#nx-intro.nx-out .nx-wall i{transform:rotateX(-92deg);opacity:0}"
    + "#nx-intro .nx-glow{position:absolute;left:50%;top:46%;width:110vmin;height:110vmin;margin:-55vmin 0 0 -55vmin;border-radius:50%;pointer-events:none;"
    + "background:radial-gradient(circle,rgba(31,138,100,.55),rgba(11,61,46,.25) 40%,transparent 66%);transition:opacity .5s ease,transform 1.2s " + E + "}"
    + "#nx-intro.nx-turn .nx-glow{background:radial-gradient(circle,rgba(232,207,143,.45),rgba(31,138,100,.3) 38%,transparent 66%);transform:scale(1.15)}"
    + "#nx-intro.nx-out .nx-glow{opacity:0}"
    + "#nx-intro .nx-board{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);display:grid;justify-items:center;gap:clamp(12px,2.4vmin,22px);"
    + "transition:transform .55s cubic-bezier(.6,0,.3,1),opacity .4s ease;animation:nxBi .5s " + E + " both}"
    + "@keyframes nxBi{from{opacity:0;transform:translate(-50%,-44%) scale(.96)}}"
    + "#nx-intro.nx-out .nx-board{opacity:0;transform:translate(-50%,-50%) scale(1.08)}"
    + "#nx-intro .nx-lb{height:1.5em;position:relative;font-size:clamp(15px,2.6vmin,22px);font-weight:600;color:#a9cbbd;min-width:12em;text-align:center}"
    + "#nx-intro .nx-lb span{position:absolute;inset:0;transition:opacity .35s ease,transform .45s " + E + "}"
    + "#nx-intro .nx-lb .nx-l2{opacity:0;transform:translateY(10px);color:#e8cf8f}"
    + "#nx-intro.nx-turn .nx-lb .nx-l1{opacity:0;transform:translateY(-10px)}#nx-intro.nx-turn .nx-lb .nx-l2{opacity:1;transform:none}"
    + "#nx-intro .nx-row{display:flex;gap:clamp(6px,1.4vmin,12px);direction:ltr;padding:clamp(10px,2vmin,16px);border-radius:clamp(16px,3vmin,24px);"
    + "background:linear-gradient(180deg,#0f3a2c,#061f17);box-shadow:0 30px 80px rgba(0,0,0,.55),inset 0 0 0 1px rgba(201,169,97,.25),inset 0 1px 0 rgba(255,255,255,.08);transition:box-shadow .5s ease}"
    + "#nx-intro.nx-turn .nx-row{box-shadow:0 30px 80px rgba(0,0,0,.55),inset 0 0 0 1px rgba(232,207,143,.7),0 0 0 6px rgba(201,169,97,.12),0 0 60px rgba(201,169,97,.35)}"
    + "#nx-intro .nx-c{--cw:clamp(52px,15vmin,120px);position:relative;width:var(--cw);height:calc(var(--cw)*1.32);perspective:500px;font-weight:700;font-size:calc(var(--cw)*.92);line-height:1;color:#e8cf8f}"
    + "#nx-intro .nx-h{position:absolute;left:0;right:0;height:50%;overflow:hidden;background:linear-gradient(180deg,#17493a,#0f3a2c);backface-visibility:hidden}"
    + "#nx-intro .nx-ht,#nx-intro .nx-f1{top:0;border-radius:10px 10px 0 0;transform-origin:50% 100%}"
    + "#nx-intro .nx-hb,#nx-intro .nx-f2{bottom:0;border-radius:0 0 10px 10px;transform-origin:50% 0;background:linear-gradient(180deg,#0d3328,#0a2a20)}"
    + "#nx-intro .nx-h span{position:absolute;left:0;right:0;height:200%;display:flex;align-items:center;justify-content:center}"
    + "#nx-intro .nx-ht span,#nx-intro .nx-f1 span{top:0}#nx-intro .nx-hb span,#nx-intro .nx-f2 span{bottom:0}"
    + "#nx-intro .nx-c::after{content:'';position:absolute;left:0;right:0;top:50%;height:2px;margin-top:-1px;background:#04140e;z-index:3}"
    + "#nx-intro .nx-f1{z-index:2;transform:rotateX(0)}#nx-intro .nx-f2{z-index:2;transform:rotateX(90deg)}"
    + "#nx-intro .nx-c.go .nx-f1{animation:nxF1 var(--fd) ease-in forwards}#nx-intro .nx-c.go .nx-f2{animation:nxF2 var(--fd) ease-out var(--fd) forwards}"
    + "@keyframes nxF1{from{transform:rotateX(0)}to{transform:rotateX(-90deg)}}@keyframes nxF2{from{transform:rotateX(90deg)}to{transform:rotateX(0)}}"
    + "#nx-intro.nx-brand .nx-c{color:#0b3d2e}#nx-intro.nx-brand .nx-h{background:linear-gradient(180deg,#e2c784,#c9a961)}#nx-intro.nx-brand .nx-hb,#nx-intro.nx-brand .nx-f2{background:linear-gradient(180deg,#c9a961,#b08d45)}"
    + "#nx-intro .nx-s{font-size:clamp(16px,3vmin,24px);font-weight:600;color:#fff;opacity:0;transform:translateY(10px);transition:opacity .5s ease,transform .6s " + E + ";text-align:center}"
    + "#nx-intro .nx-s small{display:block;font-size:.72em;color:#a9cbbd;font-weight:500;margin-top:4px}"
    + "#nx-intro.nx-brand .nx-s{opacity:1;transform:none}"
    + "#nx-intro .nx-skip{position:absolute;bottom:max(22px,env(safe-area-inset-bottom));inset-inline-end:22px;background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:9px 18px;font:inherit;font-size:14px;cursor:pointer;transition:opacity .3s}"
    + "#nx-intro.nx-out .nx-skip{opacity:0}"
    + "#nx-intro .nx-skip:focus-visible{outline:3px solid #e8cf8f;outline-offset:3px}";

  var el, done = false, timers = [], cells = [];
  function later(f, ms) { timers.push(setTimeout(f, ms)); }

  function makeCell(ch) {
    var c = d.createElement("div"); c.className = "nx-c"; c.cur = ch;
    c.innerHTML = '<div class="nx-h nx-ht"><span>' + ch + '</span></div><div class="nx-h nx-hb"><span>' + ch + '</span></div><div class="nx-h nx-f1"><span>' + ch + '</span></div><div class="nx-h nx-f2"><span>' + ch + '</span></div>';
    c.p = c.querySelectorAll("span"); return c;
  }
  function flip(c, ch, ms) {
    if (c.cur === ch) return;
    var old = c.cur; c.cur = ch;
    c.p[0].innerHTML = ch; c.p[1].innerHTML = old; c.p[2].innerHTML = old; c.p[3].innerHTML = ch;
    c.style.setProperty("--fd", Math.max(30, ms / 2) + "ms");
    c.classList.remove("go"); void c.offsetWidth; c.classList.add("go");
    clearTimeout(c.tm); c.tm = setTimeout(function () { c.p[1].innerHTML = ch; c.p[2].innerHTML = ch; c.classList.remove("go"); }, ms);
  }
  function show(str, ms, stagger) { for (var i = 0; i < cells.length; i++) (function (i) { var f = function () { flip(cells[i], str[i], ms); }; stagger ? later(f, i * stagger) : f(); })(i); }
  function pad(n) { return "B" + ("00" + n).slice(-3); }

  function exit(fast) {
    if (!el || el.classList.contains("nx-out")) return;
    timers.forEach(clearTimeout); timers = [];
    if (fast) el.querySelectorAll(".nx-wall i").forEach(function (t) { t.style.setProperty("--dl", (Math.random() * 120 | 0) + "ms"); });
    el.classList.add("nx-out");
    root.classList.remove("nx-intro-on");
    setTimeout(function () { if (el && el.parentNode) el.remove(); done = true; }, fast ? 900 : 1500);
  }

  function mount() {
    root.classList.add("nx-intro-on");
    var st = d.createElement("style"); st.textContent = css; (d.head || root).appendChild(st);
    el = d.createElement("div"); el.id = "nx-intro"; el.dir = T.dir;
    var W = w.innerWidth, H = w.innerHeight, sz = W < 600 ? 64 : 96;
    var cols = Math.ceil(W / sz), rows = Math.ceil(H / sz);
    el.style.setProperty("--cols", cols); el.style.setProperty("--rows", rows);
    var tiles = "", cxT = (cols - 1) / 2, cyT = rows * 0.46 - 0.5, maxD = Math.hypot(cols, rows) / 2;
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var dd = Math.hypot(c - cxT, r - cyT) / maxD;
      tiles += '<i style="--dl:' + Math.round(dd * 620 + Math.random() * 90) + 'ms"></i>';
    }
    el.innerHTML = '<div class="nx-wall" aria-hidden="true">' + tiles + '</div><div class="nx-glow" aria-hidden="true"></div>'
      + '<div class="nx-board" aria-hidden="true"><div class="nx-lb"><span class="nx-l1">' + T.now + ' · ' + T.hall + '</span><span class="nx-l2">' + T.you + '</span></div>'
      + '<div class="nx-row"></div><div class="nx-s">' + T.s + '<small>' + T.home + '</small></div></div>'
      + '<button class="nx-skip" type="button">' + T.skip + '</button>';
    var row = el.querySelector(".nx-row");
    "B001".split("").forEach(function (ch) { var c = makeCell(ch); cells.push(c); row.appendChild(c); });
    (d.body || root).appendChild(el);
    el.addEventListener("click", function () { exit(true); });
    d.addEventListener("keydown", function k() { d.removeEventListener("keydown", k); exit(true); });

    // the queue races forward, slowing as it reaches your number
    var seq = [3, 7, 12, 18, 24, 30, 35, 39, 42, 44, 45, 46, 47], t = 380;
    seq.forEach(function (n, i) {
      var gap = 55 + i * i * 1.1;
      later(function () { show(pad(n), Math.min(gap * 0.95, 220)); }, t);
      t += gap;
    });
    later(function () { el.classList.add("nx-turn"); }, t + 120);                       // your turn
    later(function () { el.classList.add("nx-brand"); show("NEX1", 260, 90); }, t + 700); // flips to the brand
    later(function () { exit(false); }, t + 1700);                                      // the wall flips away
    setTimeout(function () { if (!done && el && el.parentNode) { el.remove(); root.classList.remove("nx-intro-on"); } }, 9000);
  }
  mount();
})();
