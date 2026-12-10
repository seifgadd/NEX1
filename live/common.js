// Shared helpers for the live NEX1 pages.
window.NX = (() => {
  const cfg = window.NEX1 || {};
  const ready = !!(cfg.url && cfg.anonKey && window.supabase);
  const sb = ready ? window.supabase.createClient(cfg.url, cfg.anonKey) : null;
  const hadLang = (() => { try { return localStorage.getItem("nx_lang") != null; } catch (e) { return false; } })();
  let lang = (() => { try { return String(localStorage.getItem("nx_lang") || "").replace(/"/g, "") === "en" ? "en" : "ar"; } catch (e) { return "ar"; } })();
  const L = (a, e) => (lang === "ar" ? a : e);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hm = (iso) => { if (!iso) return ""; const d = new Date(iso); return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" }); };
  const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  function setLang(l) { lang = l; try { localStorage.setItem("nx_lang", l); } catch (e) {} document.documentElement.lang = l; document.documentElement.dir = l === "ar" ? "rtl" : "ltr"; }
  setLang(lang);
  // shared look: logo, moving colour blobs, entrance animation on first paint
  const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="5" width="28" height="22" rx="5" fill="#c9a961"/><circle cx="2" cy="16" r="3.5" fill="#06231a"/><circle cx="30" cy="16" r="3.5" fill="#06231a"/><path d="M10 22V10l12 12V10" stroke="#0b3d2e" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function dress() {
    const lg = document.querySelector(".bar .logo"); if (lg && !lg.querySelector("svg")) lg.insertAdjacentHTML("afterbegin", LOGO);
    if (!document.querySelector(".liquid")) document.body.insertAdjacentHTML("afterbegin", '<div class="liquid" aria-hidden="true"><i></i><i></i><i></i></div>');
    const bar = document.querySelector(".bar"); if (bar) bar.setAttribute("role", "banner");
    const m = document.getElementById("main"); if (!m) return;
    if (m.tagName !== "MAIN") m.setAttribute("role", "main");
    const a11y = () => { m.querySelectorAll(".scroll,.heat").forEach(x => { if (!x.hasAttribute("tabindex")) { x.tabIndex = 0; x.setAttribute("role", "region"); x.setAttribute("aria-label", x.className); } });
      let h = document.getElementById("sr-h1"); if (!m.querySelector("h1:not(#sr-h1)")) { if (!h) { m.insertAdjacentHTML("afterbegin", '<h1 class="sr" id="sr-h1"></h1>'); h = document.getElementById("sr-h1"); } const tt = (document.getElementById("ttl") || {}).textContent || document.title; if (h.textContent !== tt) h.textContent = tt; } else if (h) h.remove(); };
    new MutationObserver(a11y).observe(m, { childList: true, subtree: true }); a11y();
    const go = () => { document.body.classList.add("nx-in"); setTimeout(() => document.body.classList.remove("nx-in"), 1400); };
    const has = () => m.querySelector(":scope > :not(#sr-h1)"); if (has()) go(); else { const mo = new MutationObserver(() => { if (has()) { mo.disconnect(); go(); } }); mo.observe(m, { childList: true }); }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", dress); else dress();
  let tt; function toast(m) { let el = document.getElementById("toast"); if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; document.body.appendChild(el); } el.textContent = m; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => (el.hidden = true), 4500); }
  async function places() {
    const [b, s] = await Promise.all([sb.from("branches").select("*").eq("active", true).order("id"), sb.from("services").select("*").order("code")]);
    if (b.error) throw b.error; if (s.error) throw s.error;
    return b.data.map((x) => ({ ...x, services: s.data.filter((y) => y.branch_id === x.id) }));
  }
  async function queue(branch) {
    const { data, error } = await sb.from("public_tickets").select("*").eq("branch_id", branch).order("seq");
    if (error) throw error; return data;
  }
  // line order: priority first, then arrival
  const order = (list) => list.filter((t) => t.status === "waiting").sort((a, b) => ((b.level || 0) - (a.level || 0)) || (Number(b.priority) - Number(a.priority)) || a.seq - b.seq);
  // doctor status per clinic, today only
  async function doctors(branch) { const { data } = await sb.from("service_status").select("*").eq("branch_id", branch); return (data || []).filter((x) => x.day === today()); }
  const lvlName = (n) => [L("عادي", "Normal"), L("أولوية", "Priority"), L("عاجل", "Urgent")][n || 0];
  function setupNotice(el) { el.innerHTML = `<div class="warn">${L("هذه الصفحة غير متصلة بقاعدة البيانات بعد. يجب إضافة عنوان Supabase والمفتاح العام في config.js.", "This page is not connected to the database yet. The Supabase address and public key go in config.js.")}</div>`; }
  function errText(e) { return (e && (e.message || e.error_description)) || String(e); }
  async function notify(ticketId, extra) {
    try { const { data } = await sb.auth.getSession(); const tok = data.session?.access_token; if (!tok) return;
      await fetch(`${cfg.url}/functions/v1/${cfg.fn || "whatsapp"}/notify`, { method: "POST", headers: { Authorization: `Bearer ${tok}`, apikey: cfg.anonKey, "Content-Type": "application/json" }, body: JSON.stringify(extra || { ticket_id: ticketId }) });
    } catch (e) { console.warn("notify failed", e); }
  }
  let ac = null; function beep() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(.25, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .7); o.start(); o.stop(ac.currentTime + .7); } catch (e) {} }
  const G_SVG = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  function gBtn() { return cfg.google ? '<button type="button" class="btn line gbtn" data-google>' + G_SVG + L("المتابعة بحساب Google", "Continue with Google") + '</button><div class="small mut" style="text-align:center">' + L("أو", "or") + '</div>' : ""; }
  document.addEventListener("click", async (e) => { if (!e.target.closest || !e.target.closest("[data-google]")) return; const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } }); if (error) toast(errText(error)); });
  return { hadLang, cfg, ready, sb, gBtn, L, esc, hm, today, ls, setLang, get lang() { return lang; }, toast, places, queue, order, doctors, lvlName, setupNotice, errText, notify, beep };
})();
