/* NEX1 opening intro: a crowded queue streams into one gold ticket, the ticket opens a window onto the page.
   About 3.5 s, once per browser session, skippable (button, tap, any key), off for reduced motion.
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
    ? { s: "خلّي الطابور يستناك", sub: "احجز دورك. تابعه مباشرةً. احضر في موعدك.", skip: "تخطي", dir: "rtl" }
    : { s: "Let the line wait for you", sub: "Book your turn. Follow it live. Arrive on time.", skip: "Skip", dir: "ltr" };

  var css = ""
    + "@property --nxh{syntax:'<length>';inherits:false;initial-value:0px}"
    + "#nx-intro{position:fixed;inset:0;z-index:2147483000;background:radial-gradient(120% 90% at 50% 45%,#0e4a37 0%,#06231a 55%,#020d09 100%);color:#fff;overflow:hidden;"
    + "font-family:'Readex Pro',Tahoma,Arial,sans-serif;-webkit-mask:radial-gradient(circle at 50% 46%,transparent var(--nxh),#000 calc(var(--nxh) + 1px));mask:radial-gradient(circle at 50% 46%,transparent var(--nxh),#000 calc(var(--nxh) + 1px));"
    + "cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none}"
    + "#nx-intro canvas{position:absolute;inset:0;width:100%;height:100%}"
    + "#nx-intro .nx-grain{position:absolute;inset:-50%;opacity:.07;pointer-events:none;background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\");animation:nxg .5s steps(4) infinite}"
    + "@keyframes nxg{0%{transform:translate(0,0)}25%{transform:translate(-3%,2%)}50%{transform:translate(2%,-3%)}75%{transform:translate(-2%,-1%)}100%{transform:translate(1%,3%)}}"
    + "#nx-intro .nx-bars:before,#nx-intro .nx-bars:after{content:'';position:absolute;left:0;right:0;height:9vh;background:#000;z-index:3;transition:transform .9s cubic-bezier(.7,0,.2,1)}"
    + "#nx-intro .nx-bars:before{top:0}#nx-intro .nx-bars:after{bottom:0}"
    + "#nx-intro.nx-open .nx-bars:before{transform:translateY(-100%)}#nx-intro.nx-open .nx-bars:after{transform:translateY(100%)}"
    + "#nx-intro .nx-stage{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:18px;text-align:center;width:min(92vw,560px);perspective:900px;z-index:2}"
    + "#nx-intro .nx-tk{width:clamp(96px,22vw,132px);opacity:0;transform:rotateY(100deg) scale(.4);filter:drop-shadow(0 0 0 rgba(201,169,97,0))}"
    + "#nx-intro.nx-t1 .nx-tk{animation:nxtk 1s cubic-bezier(.2,1.4,.35,1) forwards}"
    + "@keyframes nxtk{0%{opacity:0;transform:rotateY(100deg) scale(.4)}60%{opacity:1}100%{opacity:1;transform:rotateY(0) scale(1);filter:drop-shadow(0 10px 40px rgba(201,169,97,.55))}}"
    + "#nx-intro .nx-tk path{stroke-dasharray:60;stroke-dashoffset:60}"
    + "#nx-intro.nx-t1 .nx-tk path{animation:nxdraw .7s .35s cubic-bezier(.6,0,.2,1) forwards}"
    + "@keyframes nxdraw{to{stroke-dashoffset:0}}"
    + "#nx-intro .nx-word{direction:ltr;font-weight:700;font-size:clamp(44px,11vw,84px);letter-spacing:.02em;line-height:1;display:flex}"
    + "#nx-intro .nx-word span{display:inline-block;opacity:0;transform:translateY(40%);filter:blur(12px)}"
    + "#nx-intro.nx-t2 .nx-word span{animation:nxl .8s cubic-bezier(.2,.8,.2,1) forwards}"
    + "#nx-intro .nx-word span:nth-child(2){animation-delay:.07s!important}#nx-intro .nx-word span:nth-child(3){animation-delay:.14s!important}#nx-intro .nx-word span:nth-child(4){animation-delay:.21s!important;color:#c9a961}"
    + "@keyframes nxl{to{opacity:1;transform:none;filter:blur(0)}}"
    + "#nx-intro .nx-shine{position:relative;overflow:hidden}"
    + "#nx-intro .nx-shine:after{content:'';position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.55) 50%,transparent 70%);transform:translateX(-120%)}"
    + "#nx-intro.nx-t3 .nx-shine:after{animation:nxsh 1s .1s ease-in-out forwards}"
    + "@keyframes nxsh{to{transform:translateX(120%)}}"
    + "#nx-intro .nx-s{font-size:clamp(19px,4.6vw,28px);font-weight:600;color:#e9d7a8;opacity:0;transform:translateY(10px);letter-spacing:" + (lang === "ar" ? "0" : ".01em") + "}"
    + "#nx-intro .nx-sub{font-size:clamp(13px,3.3vw,15px);color:#a3c2b5;opacity:0;transform:translateY(8px);margin-top:-8px}"
    + "#nx-intro.nx-t3 .nx-s{transition:opacity .6s,transform .6s cubic-bezier(.2,.8,.2,1);opacity:1;transform:none}"
    + "#nx-intro.nx-t3 .nx-sub{transition:opacity .6s .25s,transform .6s .25s cubic-bezier(.2,.8,.2,1);opacity:1;transform:none}"
    + "#nx-intro .nx-line{width:0;height:1px;background:linear-gradient(90deg,transparent,#c9a961,transparent);margin:-4px 0}"
    + "#nx-intro.nx-t3 .nx-line{transition:width .9s cubic-bezier(.6,0,.2,1);width:min(70vw,320px)}"
    + "#nx-intro .nx-skip{position:absolute;z-index:4;bottom:calc(9vh + 14px);" + (lang === "ar" ? "left" : "right") + ":18px;font:600 14px/1 'Readex Pro',Tahoma,Arial,sans-serif;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.28);"
    + "border-radius:999px;padding:11px 18px;min-height:44px;cursor:pointer;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:0;transition:opacity .4s .3s,background .2s}"
    + "#nx-intro .nx-skip:hover,#nx-intro .nx-skip:focus-visible{background:rgba(255,255,255,.22);outline:2px solid #c9a961;outline-offset:2px}"
    + "#nx-intro.nx-on .nx-skip{opacity:1}"
    + "#nx-intro.nx-out{transition:--nxh 1s cubic-bezier(.7,0,.25,1),opacity .35s .75s;--nxh:150vmax;opacity:0;pointer-events:none}"
    + "#nx-intro.nx-out .nx-stage{transition:transform 1s cubic-bezier(.7,0,.25,1),opacity .5s;transform:translate(-50%,-50%) scale(1.6);opacity:0}"
    + "#nx-intro.nx-fast{transition:opacity .3s!important;opacity:0;pointer-events:none}"
    + "html.nx-lock,html.nx-lock body{overflow:hidden!important}";

  var st = d.createElement("style"); st.id = "nx-intro-css"; st.textContent = css;
  (d.head || root).appendChild(st);

  var el = d.createElement("div");
  el.id = "nx-intro"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "NEX1"); el.dir = T.dir; el.lang = lang;
  el.innerHTML = '<canvas aria-hidden="true"></canvas><div class="nx-grain" aria-hidden="true"></div><div class="nx-bars" aria-hidden="true"></div>'
    + '<div class="nx-stage"><svg class="nx-tk" viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="5" width="28" height="22" rx="5" fill="#c9a961"/><circle cx="2" cy="16" r="3.5" fill="#06231a"/><circle cx="30" cy="16" r="3.5" fill="#06231a"/><path d="M10 22V10l12 12V10" stroke="#0b3d2e" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    + '<div class="nx-word nx-shine" aria-hidden="true"><span>N</span><span>E</span><span>X</span><span>1</span></div>'
    + '<div class="nx-line" aria-hidden="true"></div><div class="nx-s">' + T.s + '</div><div class="nx-sub">' + T.sub + '</div></div>'
    + '<button type="button" class="nx-skip">' + T.skip + '</button>';

  function mount() {
    if (!d.body) return setTimeout(mount, 0);
    d.body.appendChild(el); root.classList.add("nx-lock");
    run();
  }

  var done = false, raf = 0, timers = [];
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  function finish(fast) {
    if (done) return; done = true;
    timers.forEach(clearTimeout);
    root.classList.remove("nx-lock");
    el.classList.add(fast ? "nx-fast" : "nx-out");
    setTimeout(function () { cancelAnimationFrame(raf); el.remove(); st.remove(); }, fast ? 350 : 1150);
    d.removeEventListener("keydown", onKey, true);
  }
  function onKey(e) { if (e.key === "Tab") return; finish(true); }

  function run() {
    var btn = el.querySelector(".nx-skip");
    btn.addEventListener("click", function (e) { e.stopPropagation(); finish(true); });
    el.addEventListener("click", function () { finish(true); });
    d.addEventListener("keydown", onKey, true);
    requestAnimationFrame(function () { el.classList.add("nx-on"); });
    try { btn.focus({ preventScroll: true }); } catch (e) {}

    // ---- canvas: the queue ----
    var cv = el.querySelector("canvas"), cx = cv.getContext("2d");
    var dpr = Math.min(w.devicePixelRatio || 1, 2), W = 0, H = 0;
    function size() { W = w.innerWidth; H = w.innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    size(); w.addEventListener("resize", size);

    // serpentine queue path (like the rope barriers in a waiting hall), 4 rows
    var rows = W < 600 ? 5 : 4;
    function pathPoint(u) { // u 0..1 along the snake, returns {x,y}
      var mx = W * 0.12, my = H * 0.22, rw = W - 2 * mx, rh = (H * 0.56) / (rows - 1);
      var seg = u * rows, r = Math.min(rows - 1, Math.floor(seg)), f = seg - r;
      var dir = r % 2 === 0 ? 1 : -1, x = dir > 0 ? mx + f * rw : mx + rw - f * rw;
      // round the turns a little
      var y = my + r * rh;
      if (f > 0.92 && r < rows - 1) { var k = (f - 0.92) / 0.08; y += Math.sin(k * Math.PI / 2) * rh * 0.5; }
      if (f < 0.08 && r > 0) { var k2 = 1 - f / 0.08; y -= Math.sin(k2 * Math.PI / 2) * rh * 0.5; }
      return { x: x, y: y };
    }
    var N = W < 600 ? 46 : 70, P = [];
    for (var i = 0; i < N; i++) {
      P.push({ u: i / N, r: 2.2 + Math.random() * 2.6, j: Math.random() * 6.28, delay: Math.random() * 0.35, x: 0, y: 0, gold: Math.random() < 0.22 });
    }
    var t0 = performance.now(), cxT = W / 2, cyT = H / 2, tk = el.querySelector(".nx-tk");
    function aim() { var r = tk.getBoundingClientRect(); if (r.width) { cxT = r.left + r.width / 2; cyT = r.top + r.height / 2; } }
    var GATHER = 1000, BURST = 1550;
    function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function frame(now) {
      var t = now - t0; aim();
      cx.globalCompositeOperation = "destination-out";
      cx.fillStyle = "rgba(0,0,0,0.3)"; cx.fillRect(0, 0, W, H); // fade = motion trails
      cx.globalCompositeOperation = "lighter";
      var cam = 1.08 - 0.08 * Math.min(1, t / 1800);
      for (var i = 0; i < N; i++) {
        var p = P[i];
        var march = Math.min(t, GATHER) / 9000; // the line shuffles forward
        var pt = pathPoint((p.u + march) % 1);
        var bob = Math.sin(t / 220 + p.j) * 1.6;
        var hx = (pt.x - W / 2) * cam + W / 2, hy = (pt.y + bob - H / 2) * cam + H / 2;
        var g = Math.max(0, Math.min(1, (t - GATHER + 450 - p.delay * 900) / 650));
        g = ease(g);
        p.x = hx + (cxT - hx) * g; p.y = hy + (cyT - hy) * g;
        if (t > BURST) continue;
        var a = 0.9 * (1 - Math.max(0, (g - 0.85) / 0.15));
        var rr = p.r * (1 - g * 0.6);
        cx.fillStyle = p.gold ? "rgba(233,205,140," + a + ")" : "rgba(160,220,196," + (a * 0.75) + ")";
        cx.beginPath(); cx.arc(p.x, p.y, rr, 0, 6.283); cx.fill();
      }
      // gathering glow, then the burst ring
      if (t > GATHER - 300 && t < BURST + 900) {
        var k = Math.max(0, Math.min(1, (t - (GATHER - 300)) / 700));
        var gr = cx.createRadialGradient(cxT, cyT, 0, cxT, cyT, 30 + 90 * k);
        gr.addColorStop(0, "rgba(255,230,170," + (0.55 * k) + ")"); gr.addColorStop(1, "rgba(201,169,97,0)");
        cx.fillStyle = gr; cx.beginPath(); cx.arc(cxT, cyT, 30 + 90 * k, 0, 6.283); cx.fill();
      }
      if (t > BURST - 120) {
        var b = (t - (BURST - 120)) / 900;
        if (b < 1) {
          cx.strokeStyle = "rgba(233,205,140," + (0.8 * (1 - b)) + ")"; cx.lineWidth = 2 * (1 - b) + 0.5;
          cx.beginPath(); cx.arc(cxT, cyT, 20 + b * Math.max(W, H) * 0.7, 0, 6.283); cx.stroke();
        }
      }
      if (!done || t < 4500) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    later(function () { el.classList.add("nx-t1"); }, BURST - 250);
    later(function () { el.classList.add("nx-t2"); }, BURST + 250);
    later(function () { el.classList.add("nx-t3"); }, BURST + 750);
    later(function () { el.classList.add("nx-open"); }, BURST + 1650);
    later(function () { finish(false); }, BURST + 1800);
    // safety net: never block the page
    setTimeout(function () { if (!done) finish(true); }, 7000);
  }
  mount();
})();
