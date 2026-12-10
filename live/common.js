// Shared helpers for the live NEX1 pages.
window.NX = (() => {
  const cfg = window.NEX1 || {};
  const ready = !!(cfg.url && cfg.anonKey && window.supabase);
  const sb = ready ? window.supabase.createClient(cfg.url, cfg.anonKey) : null;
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
      let h = document.getElementById("sr-h1"); if (!m.querySelector("h1:not(#sr-h1)")) { if (!h) { m.insertAdjacentHTML("afterbegin", '<h1 class="sr" id="sr-h1"></h1>'); h = document.getElementById("sr-h1"); } if (h.textContent !== document.title) h.textContent = document.title; } else if (h) h.remove(); };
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
  function setupNotice(el) { el.innerHTML = `<div class="warn">${L("الصفحة دي لسه مش متوصلة بقاعدة البيانات. لازم نحط عنوان Supabase والمفتاح العام في config.js.", "This page is not connected to the database yet. The Supabase address and public key go in config.js.")}</div>`; }
  function errText(e) { return (e && (e.message || e.error_description)) || String(e); }
  async function notify(ticketId, extra) {
    try { const { data } = await sb.auth.getSession(); const tok = data.session?.access_token; if (!tok) return;
      await fetch(`${cfg.url}/functions/v1/${cfg.fn || "whatsapp"}/notify`, { method: "POST", headers: { Authorization: `Bearer ${tok}`, apikey: cfg.anonKey, "Content-Type": "application/json" }, body: JSON.stringify(extra || { ticket_id: ticketId }) });
    } catch (e) { console.warn("notify failed", e); }
  }
  let ac = null; function beep() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(.25, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .7); o.start(); o.stop(ac.currentTime + .7); } catch (e) {} }
  return { cfg, ready, sb, L, esc, hm, today, ls, setLang, get lang() { return lang; }, toast, places, queue, order, doctors, lvlName, setupNotice, errText, notify, beep };
})();
