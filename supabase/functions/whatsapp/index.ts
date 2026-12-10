// NEX1 WhatsApp bot (Supabase Edge Function). Paste into Supabase > Edge Functions > whatsapp.
// Turn OFF "Verify JWT" for this function: Meta does not send Supabase tokens.
// Secrets it reads (set them in Supabase > Edge Functions > Secrets, never in code):
//   WA_TOKEN        permanent access token from Meta
//   WA_PHONE_ID     phone number ID from Meta (WhatsApp > API setup)
//   WA_VERIFY_TOKEN any word you choose, typed again in Meta's webhook settings
//   WA_APP_SECRET   app secret from Meta (App settings > Basic), used to check messages really come from Meta
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from "jsr:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const API = `https://graph.facebook.com/${env("WA_API_VERSION") || "v23.0"}`;
const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" };

type Branch = { id: string; name_ar: string; name_en: string; counters: number };
type Service = { branch_id: string; code: string; name_ar: string; name_en: string; avg_min: number; docs: [string, string][] };

// ---------- WhatsApp senders ----------
const cut = (s: string, n: number) => { const a = Array.from(s ?? ""); return a.length <= n ? s : a.slice(0, n - 1).join("") + "…"; };
let lastOk = true, lastErr = 0; // result of the last WhatsApp send (used to tell the website if a confirmation went out)
async function post(to: string, payload: Record<string, unknown>) {
  const r = await fetch(`${API}/${env("WA_PHONE_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...payload }),
  });
  if (!r.ok) { const txt = await r.text(); console.error("send failed", r.status, txt); lastOk = false; try { lastErr = JSON.parse(txt)?.error?.code ?? r.status; } catch { lastErr = r.status; } return false; }
  lastOk = true; lastErr = 0;
  return true;
}
const send = (to: string, body: string) => post(to, { type: "text", text: { body, preview_url: false } });
type Btn = { id: string; title: string };
type Opt = { header?: string; footer?: string };
async function buttons(to: string, body: string, btns: Btn[], o: Opt = {}) {
  const ok = await post(to, { type: "interactive", interactive: {
    type: "button",
    ...(o.header ? { header: { type: "text", text: cut(o.header, 60) } } : {}),
    body: { text: cut(body, 1024) },
    ...(o.footer ? { footer: { text: cut(o.footer, 60) } } : {}),
    action: { buttons: btns.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: cut(b.title, 20) } })) },
  } });
  if (!ok) await send(to, body); // plain fallback
}
type Row = { id: string; title: string; description?: string };
async function list(to: string, body: string, label: string, sections: { title: string; rows: Row[] }[], o: Opt = {}) {
  const ok = await post(to, { type: "interactive", interactive: {
    type: "list",
    ...(o.header ? { header: { type: "text", text: cut(o.header, 60) } } : {}),
    body: { text: cut(body, 1024) },
    ...(o.footer ? { footer: { text: cut(o.footer, 60) } } : {}),
    action: { button: cut(label, 20), sections: sections.map((s) => ({ title: cut(s.title, 24), rows: s.rows.slice(0, 10).map((r) => ({ id: r.id.slice(0, 200), title: cut(r.title, 24), ...(r.description ? { description: cut(r.description, 72) } : {}) })) })) },
  } });
  if (!ok) await send(to, body + "\n\n" + sections.flatMap((s) => s.rows).map((r, i) => `${i + 1}. ${r.title}`).join("\n"));
}

async function validSignature(raw: string, header: string | null) {
  const secret = env("WA_APP_SECRET");
  if (!secret) return true; // not configured yet (testing)
  if (!header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === header.slice(7);
}

const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
const isEn = (s: string) => /[a-z]/i.test(s) && !/[؀-ۿ]/.test(s);
const isAr = (s: string) => /[؀-ۿ]/.test(s);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const clock = (d: string) => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" });
const SITE = "https://seifgadd.github.io/NEX1/";
const LINE = "━━━━━━━━━━━━━━";
const SLOGAN = { ar: "NEX1 · خلّي الطابور يستناك", en: "NEX1 · Let the line wait for you" };
const SECTOR: Record<string, [string, string, string]> = {
  hosp: ["🏥", "مستشفى", "Hospital"], traffic: ["🚗", "مرور", "Traffic"], bank: ["🏦", "بنك", "Bank"],
  ins: ["🧾", "تأمينات", "Insurance"], reg: ["📜", "شهر عقاري", "Registry"], other: ["🏢", "مكان", "Place"],
};

// ---------- data ----------
type BranchX = Branch & { sector: string };
async function branches(): Promise<BranchX[]> {
  const { data } = await sb.from("branches").select("id,name_ar,name_en,counters,sector").eq("active", true).order("id");
  return data ?? [];
}
async function services(b: string): Promise<Service[]> {
  const { data } = await sb.from("services").select("*").eq("branch_id", b).order("code");
  return data ?? [];
}
async function getState(wa: string) {
  const { data } = await sb.from("wa_sessions").select("state").eq("wa_id", wa).maybeSingle();
  return (data?.state ?? {}) as Record<string, unknown>;
}
async function setState(wa: string, state: Record<string, unknown>) {
  await sb.from("wa_sessions").upsert({ wa_id: wa, state, updated_at: new Date().toISOString() });
}
async function langOf(wa: string) { return (await getState(wa)).lang === "en"; }
async function activeTicket(wa: string) {
  const { data } = await sb.from("ticket_contacts").select("ticket_id, tickets!inner(id,branch_id,service_code,label,status,seq,priority,counter,day,code)").eq("wa_id", wa).in("tickets.status", ["waiting", "called"]);
  // deno-lint-ignore no-explicit-any
  const rows = (data ?? []).map((r: any) => r.tickets).filter((t: any) => t.day === today());
  return rows[0] ?? null;
}
// waiting line in call order: urgent, then priority, then arrival
async function waiting(branch: string, day: string) {
  const { data } = await sb.from("tickets").select("id,label,service_code,level,priority,seq,near_sent").eq("branch_id", branch).eq("day", day).eq("status", "waiting");
  return (data ?? []).sort((a, b) => ((b.level ?? 0) - (a.level ?? 0)) || (Number(b.priority) - Number(a.priority)) || a.seq - b.seq);
}
async function waitingCounts() {
  const { data } = await sb.from("tickets").select("branch_id,service_code").eq("day", today()).eq("status", "waiting");
  const m: Record<string, number> = {};
  for (const t of data ?? []) { m[t.branch_id] = (m[t.branch_id] ?? 0) + 1; m[t.branch_id + ":" + t.service_code] = (m[t.branch_id + ":" + t.service_code] ?? 0) + 1; }
  return m;
}
// "🏥 مستشفى · المعادي" from sector + the part of the name after the dash
function placeTitle(b: BranchX, en: boolean) {
  const s = SECTOR[b.sector] ?? SECTOR.other;
  const name = en ? b.name_en : b.name_ar;
  const loc = (name.split(/[–-]/)[1] ?? "").split(/[:：]/)[0].trim();
  return `${s[0]} ${en ? s[2] : s[1]}${loc ? " · " + loc : ""}`;
}
async function doctor(branch: string, svc: string, en: boolean) {
  const { data: b } = await sb.from("branches").select("sector").eq("id", branch).maybeSingle();
  if (b?.sector !== "hosp") return "";
  const { data } = await sb.from("service_status").select("doctor_in,changed_at,day").eq("branch_id", branch).eq("service_code", svc).maybeSingle();
  const isIn = data?.doctor_in && data.day === today();
  return isIn ? (en ? `✅ Arrived ${clock(data.changed_at)}` : `✅ وصل ${clock(data.changed_at)}`) : (en ? "⏳ Not yet" : "⏳ لم يصل بعد");
}
const docsList = (s: Service | undefined, en: boolean) => (s?.docs ?? []).map((d) => `▫️ ${en ? d[1] : d[0]}`).join("\n");
// deno-lint-ignore no-explicit-any
async function lastTicket(wa: string): Promise<any> {
  const { data } = await sb.from("ticket_contacts").select("tickets!inner(id,branch_id,service_code,label,status,created_at,code)").eq("wa_id", wa);
  // deno-lint-ignore no-explicit-any
  const rows = (data ?? []).map((r: any) => r.tickets).sort((a: any, b: any) => b.created_at.localeCompare(a.created_at));
  return rows[0] ?? null;
}

// ---------- screens ----------
const B = (en: boolean) => ({
  book: { id: "book", title: en ? "🎫 Book a turn" : "🎫 احجز دور" },
  status: { id: "status", title: en ? "🔄 Refresh" : "🔄 تحديث" },
  papers: { id: "papers", title: en ? "📋 Papers" : "📋 الأوراق" },
  more: { id: "more", title: en ? "⚙️ Options" : "⚙️ خيارات" },
  rebook: { id: "rebook", title: en ? "🔁 New turn" : "🔁 دور جديد" },
  cancel: { id: "cancel", title: en ? "✖️ Cancel" : "✖️ إلغاء" },
  trip: { id: "trip", title: en ? "🏠 Leave-home alert" : "🏠 تنبيه الخروج" },
  yes: { id: "cancel_yes", title: en ? "✔️ Yes, cancel" : "✔️ نعم، إلغاء" },
  back: { id: "status", title: en ? "↩️ Back" : "↩️ رجوع" },
  menu: { id: "menu", title: en ? "🏠 Menu" : "🏠 القائمة" },
  check: { id: "status", title: en ? "🔍 Check my turn" : "🔍 اعرف دوري" },
  lang: { id: "lang", title: en ? "🌐 عربي" : "🌐 English" },
});

async function menu(wa: string, en: boolean) {
  const b = B(en);
  const t = await activeTicket(wa);
  const btns = t
    ? [{ id: "status", title: en ? `🔍 My turn ${t.label}` : `🔍 دوري ${t.label}` }, b.more, b.lang]
    : [b.book, b.check, b.lang];
  return buttons(wa, en
    ? `👋 *Welcome to NEX1*\n\nBook your turn from home.\nWe'll tell you when to come.\n${LINE}\n1️⃣ Pick place and service\n2️⃣ Get your number\n3️⃣ Come when we message you\n\n🌐 ${SITE}`
    : `👋 *مرحباً بك في NEX1*\n\nاحجز دورك من المنزل.\nوسنخبرك بموعد الحضور.\n${LINE}\n1️⃣ اختر المكان والخدمة\n2️⃣ احصل على رقمك\n3️⃣ احضر عند وصول التنبيه\n\n🌐 ${SITE}`, btns, { footer: en ? SLOGAN.en : SLOGAN.ar });
}

async function how(wa: string, en: boolean) {
  return buttons(wa, en
    ? `❓ *How it works*\n${LINE}\n1️⃣ Pick the place and service\n2️⃣ Get your number\n3️⃣ Come when we message you`
    : `❓ *طريقة الاستخدام*\n${LINE}\n1️⃣ اختر المكان والخدمة\n2️⃣ احصل على رقمك\n3️⃣ احضر عند وصول التنبيه`, [B(en).book, B(en).menu], { footer: en ? SLOGAN.en : SLOGAN.ar });
}

async function pickPlace(wa: string, en: boolean) {
  const [bs, cnt] = await Promise.all([branches(), waitingCounts()]);
  return list(wa, en ? "📍 *Where are you going?*\n\nLive crowd shown under each place." : "📍 *إلى أين تذهب؟*\n\nعدد المنتظرين الآن تحت كل مكان.", en ? "Choose a place" : "اختر المكان",
    [{ title: en ? "Places" : "الأماكن", rows: bs.map((b) => ({ id: "b:" + b.id, title: placeTitle(b, en), description: en ? `👥 ${cnt[b.id] ?? 0} waiting now` : `👥 ${cnt[b.id] ?? 0} في الانتظار الآن` })) }],
    { header: en ? "Book a turn" : "احجز دور", footer: en ? SLOGAN.en : SLOGAN.ar });
}

async function pickService(wa: string, branchId: string, en: boolean) {
  const [bs, ss, cnt] = await Promise.all([branches(), services(branchId), waitingCounts()]);
  const b = bs.find((x) => x.id === branchId);
  if (!b) return pickPlace(wa, en);
  return list(wa, (en ? "🗂️ *Choose the service*\n\n" : "🗂️ *اختر الخدمة*\n\n") + (en ? b.name_en : b.name_ar), en ? "Choose a service" : "اختر الخدمة",
    [{ title: en ? "Services" : "الخدمات", rows: ss.map((s) => {
      const n = cnt[b.id + ":" + s.code] ?? 0;
      const mins = Math.max(1, Math.round((n + 1) * s.avg_min / (b.counters || 1)));
      return { id: `s:${b.id}:${s.code}`, title: en ? s.name_en : s.name_ar, description: en ? `👥 ${n} ahead · ⏱️ ~${mins} min · 📋 ${s.docs?.length ?? 0} papers` : `👥 ${n} قبلك · ⏱️ ~${mins} دقيقة · 📋 ${s.docs?.length ?? 0} ورق` };
    }) }],
    { header: placeTitle(b, en) });
}

// deno-lint-ignore no-explicit-any
async function card(wa: string, t: any, en: boolean, title?: string) {
  const b = B(en);
  if (t.status === "called") {
    return buttons(wa, en ? `🔔 *It's your turn!*\n${LINE}\n🎫 Ticket  *${t.label}*\n🪟 Counter  *${t.counter}*\n${LINE}\nPlease go in now.` : `🔔 *حان دورك!*\n${LINE}\n🎫 رقمك  *${t.label}*\n🪟 الشباك  *${t.counter}*\n${LINE}\nتفضل بالدخول الآن.`, [b.papers, b.menu]);
  }
  const [bs, ss, q] = await Promise.all([branches(), services(t.branch_id), waiting(t.branch_id, t.day)]);
  const br = bs.find((x) => x.id === t.branch_id);
  const s = ss.find((x) => x.code === t.service_code);
  const ahead = Math.max(0, q.findIndex((x) => x.id === t.id));
  const mins = Math.max(1, Math.round((ahead + 1) * (s?.avg_min ?? 8) / (br?.counters || 1)));
  const dr = await doctor(t.branch_id, t.service_code, en);
  const head = title ?? (en ? "🎫 *Your ticket*" : "🎫 *دورك*");
  const body = en
    ? `${head}\n${LINE}\n🔢 Number  *${t.label}*\n📍 ${br ? placeTitle(br, true) : ""}\n🗂️ ${s?.name_en ?? ""}\n👥 Ahead  *${ahead}*\n⏱️ Wait  *~${mins} min*` + (dr ? `\n👨‍⚕️ Doctor  ${dr}` : "") + `\n${LINE}\n🔑 Code  ${t.code}`
    : `${head}\n${LINE}\n🔢 رقمك  *${t.label}*\n📍 ${br ? placeTitle(br, false) : ""}\n🗂️ ${s?.name_ar ?? ""}\n👥 قبلك  *${ahead}*\n⏱️ الانتظار  *~${mins} دقيقة*` + (dr ? `\n👨‍⚕️ الطبيب  ${dr}` : "") + `\n${LINE}\n🔑 الرمز  ${t.code}`;
  return buttons(wa, body, [b.status, b.papers, b.more], { footer: en ? "We'll message you before your turn" : "سنرسل لك قبل دورك" });
}

async function papers(wa: string, en: boolean) {
  const t = (await activeTicket(wa)) ?? (await lastTicket(wa));
  if (!t) return buttons(wa, en ? "📋 Book first, then we'll show the papers you need." : "📋 احجز أولاً، ثم نعرض لك الأوراق المطلوبة.", [B(en).book]);
  const s = (await services(t.branch_id)).find((x) => x.code === t.service_code);
  return buttons(wa, (en ? `📋 *Papers to bring*\n_${s?.name_en ?? ""}_\n${LINE}\n` : `📋 *الأوراق المطلوبة*\n_${s?.name_ar ?? ""}_\n${LINE}\n`) + docsList(s, en), [B(en).back], { footer: en ? "Original + one copy of each" : "أصل + صورة من كل ورقة" });
}

async function book(wa: string, s: Service, en: boolean, st: Record<string, unknown>, title?: string) {
  const { data, error } = await sb.rpc("take_ticket", { p_branch: s.branch_id, p_service: s.code, p_channel: "whatsapp", p_wa: wa });
  if (error || !data?.[0]) { console.error(error); await setState(wa, { lang: st.lang }); return buttons(wa, en ? "⚠️ Something went wrong. Please try again." : "⚠️ حدثت مشكلة. حاول مرة أخرى.", [B(en).book]); }
  await setState(wa, { lang: st.lang, step: "travel" });
  const t = await activeTicket(wa);
  if (t) await card(wa, t, en, title ?? (en ? "✅ *Booked!*" : "✅ *تم الحجز!*"));
  const docs = docsList(s, en);
  if (docs) await send(wa, (en ? `📋 *Bring with you*\n` : `📋 *أحضر معك*\n`) + docs);
  return askTrip(wa, en);
}

async function askTrip(wa: string, en: boolean) {
  return buttons(wa, en ? "🏠 *How far is your trip?*\nWe'll tell you when to leave home.\n\nOr type the minutes." : "🏠 *كم يستغرق مشوارك؟*\nسنخبرك بموعد الخروج من المنزل.\n\nأو اكتب عدد الدقائق.",
    [{ id: "trip_15", title: en ? "15 min" : "١٥ دقيقة" }, { id: "trip_30", title: en ? "30 min" : "٣٠ دقيقة" }, { id: "trip_60", title: en ? "1 hour" : "ساعة" }]);
}

// tells WhatsApp ticket holders when to leave home, from the minutes they said the trip takes
async function leaveCheck(branch: string, day: string) {
  const q = await waiting(branch, day);
  if (!q.length) return;
  const ids = q.map((x) => x.id);
  const { data: cs } = await sb.from("ticket_contacts").select("ticket_id,wa_id,travel_min,leave_sent").in("ticket_id", ids).not("travel_min", "is", null).eq("leave_sent", false);
  if (!cs?.length) return;
  const { data: b } = await sb.from("branches").select("counters").eq("id", branch).maybeSingle();
  const ss = await services(branch);
  for (const c of cs) {
    const i = ids.indexOf(c.ticket_id);
    const t = q[i];
    const avg = ss.find((s) => s.code === t.service_code)?.avg_min ?? 8;
    const eta = Math.round((i + 1) * avg / (b?.counters ?? 1));
    if (eta <= (c.travel_min ?? 0) + 5) {
      await sb.from("ticket_contacts").update({ leave_sent: true }).eq("ticket_id", c.ticket_id);
      const en = await langOf(c.wa_id);
      await send(c.wa_id, en
        ? `🚶 *Time to leave home*\n${LINE}\n🎫 ${t.label}\n👥 Ahead  *${i}*\n⏱️ Your turn  *~${eta} min*\n🏠 Your trip  ${c.travel_min} min`
        : `🚶 *وقت الخروج*\n${LINE}\n🎫 ${t.label}\n👥 قبلك  *${i}*\n⏱️ دورك بعد  *~${eta} دقيقة*\n🏠 مشوارك  ${c.travel_min} دقيقة`);
    }
  }
}

async function handle(wa: string, raw: string, id = "") {
  const st = await getState(wa);
  const looksCode = /^[a-f0-9]{6}$/i.test(raw.trim());
  // language: picked once (first message, the 🌐 button, or typing "english"/"عربي"), then it stays
  const t0 = digits(raw.trim()).toLowerCase();
  if (/^(english|en)$/.test(t0)) st.lang = "en";
  else if (/^(عربي|عربى|arabic)$/.test(t0)) st.lang = "ar";
  else if (!st.lang && !id && !looksCode) st.lang = isEn(raw) ? "en" : "ar";
  if (id === "lang") st.lang = st.lang === "en" ? "ar" : "en";
  const en = st.lang === "en";
  const save = (x: Record<string, unknown> = {}) => setState(wa, { lang: st.lang, ...x });
  const txt = digits(raw.trim()).toLowerCase();
  const n = parseInt(txt, 10);
  const b = B(en);

  // buttons and list rows
  if (id === "lang" || id === "menu") { await save(); return menu(wa, en); }
  if (id === "book") return startBooking();
  if (id === "how") return how(wa, en);
  if (id === "status") return status();
  if (id === "papers") return papers(wa, en);
  if (id === "more") {
    const t = await activeTicket(wa);
    if (!t) return menu(wa, en);
    return buttons(wa, en ? `⚙️ *Options for ${t.label}*\n\n🔁 Late? Get a new turn.\n🏠 Get a leave-home alert.\n✖️ Cancel your turn.` : `⚙️ *خيارات ${t.label}*\n\n🔁 ستتأخر؟ احصل على دور جديد.\n🏠 تنبيه وقت الخروج من المنزل.\n✖️ إلغاء الدور.`, [b.rebook, b.trip, b.cancel]);
  }
  if (id === "trip") { await save({ step: "travel" }); return askTrip(wa, en); }
  if (id.startsWith("trip_")) return setTrip(parseInt(id.slice(5), 10));
  if (id === "cancel") {
    const t = await activeTicket(wa);
    if (!t || t.status !== "waiting") return menu(wa, en);
    return buttons(wa, en ? `Cancel ticket *${t.label}*?` : `هل تريد إلغاء دور *${t.label}*؟`, [b.yes, b.back]);
  }
  if (id === "cancel_yes") return cancel();
  if (id === "rebook") return rebook();
  if (id.startsWith("b:")) { await save({ step: "svc", b: id.slice(2) }); return pickService(wa, id.slice(2), en); }
  if (id.startsWith("s:")) {
    const [, br, code] = id.split(":");
    const s = (await services(br)).find((x) => x.code === code);
    if (!s) return pickPlace(wa, en);
    const act = await activeTicket(wa);
    if (act) { await save(); return card(wa, act, en, en ? "ℹ️ *You already have a ticket*" : "ℹ️ *لديك دور بالفعل*"); }
    return book(wa, s, en, st);
  }

  // typed words (still work)
  if (st.step === "code" && /^[a-f0-9]{6}$/i.test(raw.trim())) {
    const { data: f } = await sb.rpc("find_ticket", { p_code: raw.trim() });
    await save();
    if (!f?.[0]) return buttons(wa, en ? "❌ No ticket with this code today." : "❌ لا يوجد دور بهذا الرمز اليوم.", [b.book, b.menu]);
    await sb.from("ticket_contacts").upsert({ ticket_id: f[0].id, wa_id: wa }, { onConflict: "ticket_id", ignoreDuplicates: true });
    const { data: t } = await sb.from("tickets").select("*").eq("id", f[0].id).maybeSingle();
    return card(wa, t, en, en ? "🔍 *Found your ticket*" : "🔍 *تم العثور على دورك*");
  }
  const away = txt.match(/(?:بعيد|مشوار|away|trip)\s*(\d+)/);
  if (away || (st.step === "travel" && n >= 1 && /^\d+$/.test(txt))) return setTrip(away ? parseInt(away[1], 10) : n);
  if (/ورق|اوراق|أوراق|مستندات|papers|documents|docs/.test(txt)) return papers(wa, en);
  if (/^(تاني|تانى|اعادة|إعادة|مرة أخرى|rebook|again)$/.test(txt)) return rebook();
  if (/الغاء|إلغاء|cancel/.test(txt)) return cancel();
  if (/فين|أين|اين|حالة|دوري|status|where/.test(txt)) return status();
  if (/^(english|en|arabic|عربي|عربى)$/.test(txt)) { await save(); return menu(wa, en); }
  if (st.step === "place" && n >= 1) { const bs = await branches(); if (bs[n - 1]) { await save({ step: "svc", b: bs[n - 1].id }); return pickService(wa, bs[n - 1].id, en); } }
  if (st.step === "svc" && n >= 1) { const s = (await services(String(st.b)))[n - 1]; if (s) return handle(wa, s.code, `s:${st.b}:${s.code}`); }
  if (/دور|حجز|احجز|ticket|book/.test(txt)) return startBooking();
  const t = await activeTicket(wa);
  if (t) { await save(); return card(wa, t, en); }
  await save();
  return menu(wa, en);

  async function startBooking() {
    const t = await activeTicket(wa);
    if (t) { await save(); return card(wa, t, en, en ? "ℹ️ *You already have a ticket*" : "ℹ️ *لديك دور بالفعل*"); }
    await save({ step: "place" });
    return pickPlace(wa, en);
  }
  async function status() {
    const t = await activeTicket(wa);
    if (!t) {
      await save({ step: "code" });
      return buttons(wa, en ? "🔍 *Check my turn*\n\nNo ticket on this number today.\nBooked on the website? Send your 🔑 code." : "🔍 *اعرف دوري*\n\nلا يوجد دور على هذا الرقم اليوم.\nحجزت من الموقع؟ أرسل 🔑 الرمز.", [b.book, b.menu]);
    }
    return card(wa, t, en);
  }
  async function setTrip(mins: number) {
    const m = Math.max(1, Math.min(240, mins || 0));
    const t = await activeTicket(wa);
    await save();
    if (!t || t.status !== "waiting") return buttons(wa, en ? "You have no waiting ticket." : "ليس لديك دور في الانتظار.", [b.book]);
    await sb.from("ticket_contacts").update({ travel_min: m, leave_sent: false }).eq("ticket_id", t.id);
    await buttons(wa, en ? `👍 *Done*\nTrip: ${m} min.\nWe'll tell you when to leave.` : `👍 *تم*\nالمشوار: ${m} دقيقة.\nسنخبرك بموعد الخروج.`, [b.status, b.papers]);
    return leaveCheck(t.branch_id, t.day);
  }
  async function cancel() {
    const t = await activeTicket(wa);
    await save();
    if (!t || t.status !== "waiting") return buttons(wa, en ? "No waiting ticket to cancel." : "لا يوجد دور لإلغائه.", [b.book]);
    await sb.rpc("cancel_ticket", { p_ticket: t.id, p_code: t.code });
    return buttons(wa, en ? `✖️ *Cancelled*\nTicket ${t.label} is cancelled.` : `✖️ *تم الإلغاء*\nتم إلغاء دور ${t.label}.`, [b.book, b.menu]);
  }
  async function rebook() {
    const act = await activeTicket(wa);
    if (act?.status === "called") return card(wa, act, en);
    const last = act ?? (await lastTicket(wa));
    if (!last) return startBooking();
    const s = (await services(last.branch_id)).find((x) => x.code === last.service_code);
    if (!s) return startBooking();
    if (act) await sb.rpc("cancel_ticket", { p_ticket: act.id, p_code: act.code });
    return book(wa, s, en, st, act ? (en ? `🔁 *New turn* (was ${act.label})` : `🔁 *دور جديد* (بدل ${act.label})`) : undefined);
  }
}

// Called by the staff page.
//  {ticket_id}: right after "Call next". Tells the called person, warns the next 3, and sends leave-home alerts.
//  {doctor:{branch,service,in}}: right after "Doctor arrived". Tells everyone waiting for that clinic.
async function notify(req: Request) {
  const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: u } = await sb.auth.getUser(jwt);
  if (!u?.user) return new Response("unauthorized", { status: 401, headers: CORS });
  const { data: staff } = await sb.from("staff").select("branch_id").eq("user_id", u.user.id).maybeSingle();
  const allowed = (b: string) => !!staff && (!staff.branch_id || staff.branch_id === b);
  const body = await req.json();
  if (body.booked || body.reserved) return confirmWeb(u.user.id, body);
  const contact = async (id: string) => (await sb.from("ticket_contacts").select("wa_id").eq("ticket_id", id).maybeSingle()).data?.wa_id as string | undefined;
  
  if (body.doctor) {
    const { branch, service } = body.doctor;
    if (!allowed(branch)) return new Response("forbidden", { status: 403, headers: CORS });
    const { data: st } = await sb.from("service_status").select("doctor_in").eq("branch_id", branch).eq("service_code", service).maybeSingle();
    if (!st?.doctor_in) return new Response("ok", { headers: CORS });
    const s = (await services(branch)).find((x) => x.code === service);
    const q = (await waiting(branch, today())).filter((x) => x.service_code === service);
    for (let i = 0; i < q.length; i++) {
      const w = await contact(q[i].id);
      if (!w) continue;
      const en = await langOf(w);
      await send(w, en ? `👨‍⚕️ *The doctor has arrived*\n${LINE}\n🗂️ ${s?.name_en ?? ""}\n🎫 ${q[i].label}\n👥 Ahead  *${i}*` : `👨‍⚕️ *وصل الطبيب*\n${LINE}\n🗂️ ${s?.name_ar ?? ""}\n🎫 ${q[i].label}\n👥 قبلك  *${i}*`);
    }
    return new Response("ok", { headers: CORS });
  }

  const { data: t } = await sb.from("tickets").select("*").eq("id", body.ticket_id).maybeSingle();
  if (!t) return new Response("not found", { status: 404, headers: CORS });
  if (!allowed(t.branch_id)) return new Response("forbidden", { status: 403, headers: CORS });
  const c = await contact(t.id);
  if (c && t.status === "called") await card(c, t, await langOf(c));
  const q = await waiting(t.branch_id, t.day);
  for (let i = 0; i < Math.min(3, q.length); i++) {
    if (q[i].near_sent) continue;
    const w = await contact(q[i].id);
    await sb.from("tickets").update({ near_sent: true }).eq("id", q[i].id);
    if (!w) continue;
    const en = await langOf(w);
    await send(w, en ? `⏰ *Your turn is close*\n${LINE}\n🎫 ${q[i].label}\n👥 Ahead  *${i}*\nStart heading over now.` : `⏰ *اقترب دورك*\n${LINE}\n🎫 ${q[i].label}\n👥 قبلك  *${i}*\nتحرك الآن.`);
  }
  await leaveCheck(t.branch_id, t.day);
  return new Response("ok", { headers: CORS });
}

// Website bookings: send a WhatsApp confirmation to the person's saved number.
// Answers {sent:true} or {sent:false, reason:"no_phone"|"alerts_off"|"window"|"failed"}.
// "window": WhatsApp only lets a business message someone who wrote to it in the last 24 hours (unless an approved template is used).
// deno-lint-ignore no-explicit-any
async function confirmWeb(uid: string, body: any) {
  const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  const { data: p } = await sb.from("profiles").select("phone,wa_alerts,lang").eq("id", uid).maybeSingle();
  if (!p?.phone) return J({ sent: false, reason: "no_phone" });
  if (p.wa_alerts === false) return J({ sent: false, reason: "alerts_off" });
  const en = p.lang === "en";
  if (body.booked) {
    const { data: t } = await sb.from("tickets").select("*").eq("id", body.booked).eq("user_id", uid).maybeSingle();
    if (!t) return J({ sent: false, reason: "not_found" }, 404);
    await sb.from("ticket_contacts").insert({ ticket_id: t.id, wa_id: p.phone }).then(() => {}, () => {});
    await card(p.phone, t, en, t.reservation_id ? (en ? "✅ *Checked in!*" : "✅ *تم تسجيل حضورك!*") : (en ? "✅ *Booked on the website*" : "✅ *تم الحجز من الموقع*"));
  } else {
    const { data: r } = await sb.from("reservations").select("*").eq("id", body.reserved).eq("user_id", uid).maybeSingle();
    if (!r) return J({ sent: false, reason: "not_found" }, 404);
    const [bs, ss] = await Promise.all([branches(), services(r.branch_id)]);
    const br = bs.find((x) => x.id === r.branch_id), s = ss.find((x) => x.code === r.service_code);
    const d = new Date(r.slot_at);
    const day = d.toLocaleDateString(en ? "en-GB" : "ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", weekday: "long", day: "numeric", month: "long" });
    const time = d.toLocaleTimeString(en ? "en-GB" : "ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit" });
    const docs = docsList(s, en);
    const head = body.moved ? (en ? "🔁 *Reservation moved*" : "🔁 *تم تغيير الموعد*") : (en ? "📅 *Reservation confirmed*" : "📅 *تم تأكيد الحجز*");
    await send(p.phone, en
      ? `${head}\n${LINE}\n📍 ${br ? placeTitle(br, true) : ""}\n🗂️ ${s?.name_en ?? ""}\n📆 ${day}\n🕘 ${time}\n🔑 Code  ${r.code}\n${LINE}\nCheck in on the website from 30 minutes before your time.` + (docs ? `\n\n📋 *Bring with you*\n${docs}` : "") + `\n\n🌐 ${SITE}live/account.html`
      : `${head}\n${LINE}\n📍 ${br ? placeTitle(br, false) : ""}\n🗂️ ${s?.name_ar ?? ""}\n📆 ${day}\n🕘 ${time}\n🔑 الرمز  ${r.code}\n${LINE}\nسجّل حضورك من الموقع قبل موعدك بـ 30 دقيقة.` + (docs ? `\n\n📋 *أحضر معك*\n${docs}` : "") + `\n\n🌐 ${SITE}live/account.html`);
  }
  if (lastOk) return J({ sent: true });
  return J({ sent: false, reason: lastErr === 131030 ? "test_limit" : lastErr === 131047 || lastErr === 131026 ? "window" : "failed", code: lastErr });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET") {
    if (url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === env("WA_VERIFY_TOKEN")) {
      return new Response(url.searchParams.get("hub.challenge") ?? "");
    }
    return new Response("NEX1 WhatsApp bot is running.", { status: 200 });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  if (url.pathname.endsWith("/notify")) return notify(req);
  const raw = await req.text();
  if (!(await validSignature(raw, req.headers.get("x-hub-signature-256")))) return new Response("bad signature", { status: 401 });
  try {
    const body = JSON.parse(raw);
    for (const e of body.entry ?? []) for (const ch of e.changes ?? []) for (const m of ch.value?.messages ?? []) {
      const ir = m.interactive?.button_reply ?? m.interactive?.list_reply;
      const text = m.type === "text" ? m.text?.body : m.type === "button" ? m.button?.text : ir?.title ?? "";
      // every message gets an answer: buttons/lists by id, any text or other message (voice, photo, sticker) gets the menu or the ticket card
      await handle(m.from, text ?? "", ir?.id ?? "");
    }
  } catch (err) { console.error(err); }
  return new Response("ok"); // always 200 so Meta does not retry
});
