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
  let tt; function toast(m) { let el = document.getElementById("toast"); if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; el.setAttribute("role", "status"); const box = document.createElement("aside"); box.setAttribute("aria-label", "NEX1"); box.appendChild(el); document.body.appendChild(box); } el.textContent = m; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => (el.hidden = true), 4500); }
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

  // ---------- signed-in state in the top bar (every live page) ----------
  // Shows avatar + @username with a menu (My turns, Profile, Settings, Log out), a welcome toast once per sign-in,
  // and caches {n,u} in localStorage "nx_me" so the homepage can show it too.
  async function me() {
    if (!sb) return null;
    const { data } = await sb.auth.getSession(); const s = data.session; if (!s) return null;
    const { data: p } = await sb.from("profiles").select("full_name,username").eq("id", s.user.id).maybeSingle();
    const md = s.user.user_metadata || {};
    return { s, name: (p && p.full_name) || md.full_name || md.name || s.user.email.split("@")[0], un: p && p.username };
  }
  const initials = (n) => String(n || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  async function chip() {
    const sp = document.querySelector(".bar .sp"); if (!sp) return;
    let m = null; try { m = await me(); } catch (e) {}
    document.getElementById("nx-me")?.remove();
    const acct = document.getElementById("acct");
    const onAccount = /account\.html$/.test(location.pathname);
    if (!m) { try { localStorage.removeItem("nx_me"); } catch (e) {} if (acct) acct.hidden = false; return; }
    if (acct) acct.hidden = true;
    try { localStorage.setItem("nx_me", JSON.stringify({ n: m.name, u: m.un || "" })); } catch (e) {}
    const base = onAccount ? "" : "account.html";
    sp.insertAdjacentHTML("beforeend", `<details class="me-menu" id="nx-me"><summary aria-label="${esc(L("حسابي", "My account"))}"><span class="av">${esc(initials(m.name))}</span><span class="un" dir="ltr">${m.un ? "@" + esc(m.un) : esc(m.name)}</span></summary><div class="me-sheet" role="menu">
      <div class="me-hd"><b>${esc(m.name)}</b><span dir="ltr">${esc(m.s.user.email)}</span></div>
      <a role="menuitem" href="${base}#turns">🎫 ${L("حجوزاتي", "My bookings")}</a>
      <a role="menuitem" href="${base}#profile">👤 ${L("بياناتي", "My details")}</a>
      <a role="menuitem" href="${base}#settings">⚙️ ${L("الإعدادات", "Settings")}</a>
      <a role="menuitem" href="./">➕ ${L("حجز جديد", "New booking")}</a>
      <button type="button" role="menuitem" data-logout>↩️ ${L("تسجيل الخروج", "Log out")}</button></div></details>`);
    const el = document.getElementById("nx-me");
    el.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => { el.open = false; }));
    el.querySelector("[data-logout]").onclick = async () => { await sb.auth.signOut(); try { localStorage.removeItem("nx_me"); } catch (e) {} location.href = onAccount ? location.pathname : "account.html"; };
    // welcome once per sign-in
    const k = m.s.user.id + "|" + (m.s.user.last_sign_in_at || "");
    let seen = ""; try { seen = localStorage.getItem("nx_hi") || ""; } catch (e) {}
    if (seen !== k) {
      try { localStorage.setItem("nx_hi", k); } catch (e) {}
      const fresh = m.s.user.created_at && m.s.user.last_sign_in_at && Math.abs(new Date(m.s.user.last_sign_in_at) - new Date(m.s.user.created_at)) < 120000;
      toast(fresh ? L(`🎉 تم إنشاء حسابك. أهلًا ${m.name}!`, `🎉 Account created. Welcome, ${m.name}!`) : L(`👋 تم تسجيل الدخول. أهلًا ${m.name}`, `👋 Logged in. Welcome back, ${m.name}`));
    }
  }
  document.addEventListener("click", (e) => { const d = document.getElementById("nx-me"); if (d && d.open && !d.contains(e.target)) d.open = false; });
  if (sb) { sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_IN" || ev === "SIGNED_OUT" || ev === "USER_UPDATED") setTimeout(chip, 0); }); setTimeout(chip, 0); }
  // WhatsApp confirmation for a website booking: {booked: ticketId} or {reserved: reservationId}
  async function confirmWA(body) {
    try { const { data } = await sb.auth.getSession(); const tok = data.session?.access_token; if (!tok) return { sent: false, reason: "login" };
      const r = await fetch(`${cfg.url}/functions/v1/${cfg.fn || "whatsapp"}/notify`, { method: "POST", headers: { Authorization: `Bearer ${tok}`, apikey: cfg.anonKey, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return await r.json();
    } catch (e) { return { sent: false, reason: "failed" }; }
  }
  // one line under a booking that says what happened with the WhatsApp confirmation
  function waNote(res, code) {
    const bot = cfg.waNumber ? `https://wa.me/${cfg.waNumber}?text=${encodeURIComponent(code || "")}` : "";
    if (res.sent) return `<p class="wa-note ok">✅ ${L("أرسلنا التأكيد إلى واتساب.", "Confirmation sent to your WhatsApp.")}</p>`;
    if (res.reason === "no_phone") return `<p class="wa-note">📱 ${L("أضف رقم واتساب في", "Add your WhatsApp number in")} <a href="account.html#profile">${L("بياناتي", "My details")}</a> ${L("لتصلك رسالة التأكيد والتنبيهات.", "to get the confirmation and alerts.")}</p>`;
    if (res.reason === "alerts_off") return `<p class="wa-note">🔕 ${L("تنبيهات واتساب متوقفة من", "WhatsApp alerts are off in")} <a href="account.html#settings">${L("الإعدادات", "Settings")}</a>.</p>`;
    if (res.reason === "window" || res.reason === "test_limit") return `<p class="wa-note">💬 ${L("لم نتمكن من مراسلتك على واتساب بعد.", "We couldn't message you on WhatsApp yet.")}${bot ? ` <a target="_blank" rel="noopener" href="${bot}">${L("أرسل الرمز إلى NEX1 على واتساب", "Send your code to NEX1 on WhatsApp")}</a> ${L("وستصلك التفاصيل.", "to get the details.")}` : ""}</p>`;
    return `<p class="wa-note">⚠️ ${L("تعذّر إرسال رسالة واتساب الآن.", "Couldn't send the WhatsApp message right now.")}</p>`;
  }

  // ---------- date + time picker for future bookings ----------
  // slotPicker(el, branch, serviceCode, onPick(slotIso)) draws day chips (next 14 open days) and the free times of the chosen day.
  const fmtDay = (d, o) => new Date(d).toLocaleDateString(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { timeZone: "Africa/Cairo", ...o });
  const fmtTime = (d) => new Date(d).toLocaleTimeString(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit" });
  function slotPicker(el, b, svc, onPick, cta) {
    const open = b.open_days || [0, 1, 2, 3, 4], days = [];
    for (let i = 0; i <= 14; i++) { const d = new Date(Date.now() + i * 864e5); const iso = d.toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }); const dow = new Date(iso + "T12:00:00Z").getUTCDay(); if (open.includes(dow)) days.push(iso); }
    let day = null, slot = null;
    el.innerHTML = `<div class="sp-days" role="listbox" aria-label="${esc(L("اختر اليوم", "Pick a day"))}">${days.map((d) => `<button type="button" role="option" class="sp-day" data-day="${d}" aria-selected="false"><span>${esc(fmtDay(d + "T12:00:00Z", { weekday: "short" }))}</span><b>${esc(fmtDay(d + "T12:00:00Z", { day: "numeric" }))}</b><span>${esc(fmtDay(d + "T12:00:00Z", { month: "short" }))}</span></button>`).join("") || `<p class="mut">${L("لا توجد أيام متاحة.", "No open days.")}</p>`}</div><div class="sp-times" aria-live="polite"><p class="mut small" style="margin:0">${L("اختر يومًا لعرض المواعيد المتاحة.", "Pick a day to see free times.")}</p></div><button type="button" class="btn gold sp-go" disabled>${esc(cta || L("تأكيد الموعد", "Confirm time"))}</button>`;
    const times = el.querySelector(".sp-times"), go = el.querySelector(".sp-go");
    el.querySelectorAll("[data-day]").forEach((x) => x.onclick = async () => {
      day = x.dataset.day; slot = null; go.disabled = true;
      el.querySelectorAll("[data-day]").forEach((y) => y.setAttribute("aria-selected", y === x));
      times.innerHTML = `<p class="mut small" style="margin:0">${L("جارٍ التحميل…", "Loading…")}</p>`;
      const { data, error } = await sb.rpc("available_slots", { p_branch: b.id, p_service: svc, p_day: day });
      if (error) { times.innerHTML = `<p class="bad small">${esc(errText(error))}</p>`; return; }
      const free = (data || []);
      if (!free.length) { times.innerHTML = `<p class="mut small" style="margin:0">${L("لا توجد مواعيد متبقية في هذا اليوم.", "No times left on this day.")}</p>`; return; }
      times.innerHTML = `<div class="sp-grid">${free.map((t) => `<button type="button" class="sp-t" data-at="${esc(t.slot_at)}" ${t.left_count > 0 ? "" : "disabled"} aria-pressed="false">${esc(fmtTime(t.slot_at))}${t.left_count > 0 ? "" : `<small>${L("محجوز", "Full")}</small>`}</button>`).join("")}</div>`;
      times.querySelectorAll("[data-at]").forEach((y) => y.onclick = () => { slot = y.dataset.at; times.querySelectorAll("[data-at]").forEach((z) => z.setAttribute("aria-pressed", z === y)); go.disabled = false; go.textContent = (cta || L("تأكيد الموعد", "Confirm time")) + " · " + fmtDay(slot, { weekday: "short", day: "numeric", month: "short" }) + " " + fmtTime(slot); });
    });
    go.onclick = async () => { if (!slot) return; go.disabled = true; await onPick(slot); go.disabled = false; };
  }
  const resStatus = (r) => ({ booked: L("محجوز", "Booked"), cancelled: L("أُلغي", "Cancelled"), checked_in: L("تم الحضور", "Checked in"), missed: L("فات الموعد", "Missed") }[r] || r);
  const resErr = (e) => { const m = (e && e.message) || ""; return /full/.test(m) ? L("هذا الموعد امتلأ. اختر وقتًا آخر.", "That time just filled up. Pick another.") : /not available/.test(m) ? L("هذا الموعد غير متاح.", "That time isn't available.") : /too many/.test(m) ? L("لديك 3 حجوزات قادمة بالفعل.", "You already have 3 upcoming bookings.") : /already booked/.test(m) ? L("لديك حجز في هذا المكان في اليوم نفسه.", "You already have a booking here that day.") : /not open yet/.test(m) ? L("يبدأ تسجيل الحضور قبل الموعد بـ 30 دقيقة.", "Check-in opens 30 minutes before your time.") : /missed/.test(m) ? L("فات موعد تسجيل الحضور. يمكنك أخذ دور عادي.", "Check-in time has passed. You can take a normal turn.") : errText(e); };
  let ac = null; function beep() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(.25, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .7); o.start(); o.stop(ac.currentTime + .7); } catch (e) {} }
  const G_SVG = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  function gBtn() { return cfg.google ? '<button type="button" class="btn line gbtn" data-google>' + G_SVG + L("المتابعة بحساب Google", "Continue with Google") + '</button><div class="small mut" style="text-align:center">' + L("أو", "or") + '</div>' : ""; }
  document.addEventListener("click", async (e) => { if (!e.target.closest || !e.target.closest("[data-google]")) return; const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } }); if (error) toast(errText(error)); });
  return { slotPicker, fmtDay, fmtTime, resStatus, resErr, confirmWA, waNote, initials, me, chip, hadLang, cfg, ready, sb, gBtn, L, esc, hm, today, ls, setLang, get lang() { return lang; }, toast, places, queue, order, doctors, lvlName, setupNotice, errText, notify, beep };
})();
