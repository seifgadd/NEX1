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

async function send(to: string, body: string) {
  const r = await fetch(`${API}/${env("WA_PHONE_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body } }),
  });
  if (!r.ok) console.error("send failed", r.status, await r.text());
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

async function branches(): Promise<Branch[]> {
  const { data } = await sb.from("branches").select("id,name_ar,name_en,counters").eq("active", true).order("id");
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
async function activeTicket(wa: string) {
  const { data } = await sb.from("ticket_contacts").select("ticket_id, tickets!inner(id,branch_id,service_code,label,status,seq,priority,counter,day,code)").eq("wa_id", wa).in("tickets.status", ["waiting", "called"]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  // deno-lint-ignore no-explicit-any
  const rows = (data ?? []).map((r: any) => r.tickets).filter((t: any) => t.day === today);
  return rows[0] ?? null;
}
// deno-lint-ignore no-explicit-any
async function position(t: any) {
  const q = await waiting(t.branch_id, t.day);
  return q.findIndex((x) => x.id === t.id);
}
// waiting line in call order: urgent, then priority, then arrival
async function waiting(branch: string, day: string) {
  const { data } = await sb.from("tickets").select("id,label,service_code,level,priority,seq,near_sent").eq("branch_id", branch).eq("day", day).eq("status", "waiting");
  return (data ?? []).sort((a, b) => ((b.level ?? 0) - (a.level ?? 0)) || (Number(b.priority) - Number(a.priority)) || a.seq - b.seq);
}
async function doctorLine(branch: string, svc: string, en: boolean) {
  const { data: b } = await sb.from("branches").select("sector").eq("id", branch).maybeSingle();
  if (b?.sector !== "hosp") return "";
  const { data } = await sb.from("service_status").select("doctor_in,changed_at,day").eq("branch_id", branch).eq("service_code", svc).maybeSingle();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  const isIn = data?.doctor_in && data.day === today;
  const at = isIn ? new Date(data.changed_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" }) : "";
  return isIn ? (en ? `Doctor arrived at ${at}.` : `الدكتور وصل الساعة ${at}.`) : (en ? "The doctor has not arrived yet. We'll message you when they do." : "الدكتور لسه ماوصلش. هنبعتلك أول ما يوصل.");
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
      await send(c.wa_id, `🚶 انزل من البيت دلوقتي: ${t.label}\nقدامك ${i}، حوالي ${eta} دقيقة، والمشوار ${c.travel_min} دقيقة.\n\nLeave home now: ${i} ahead, about ${eta} min; your trip is ${c.travel_min} min.`);
    }
  }
}
// deno-lint-ignore no-explicit-any
async function lastTicket(wa: string): Promise<any> {
  const { data } = await sb.from("ticket_contacts").select("tickets!inner(id,branch_id,service_code,label,status,created_at,code)").eq("wa_id", wa);
  // deno-lint-ignore no-explicit-any
  const rows = (data ?? []).map((r: any) => r.tickets).sort((a: any, b: any) => b.created_at.localeCompare(a.created_at));
  return rows[0] ?? null;
}
async function book(wa: string, s: Service, T: (a: string, e: string) => string, en: boolean, intro = "") {
  const { data, error } = await sb.rpc("take_ticket", { p_branch: s.branch_id, p_service: s.code, p_channel: "whatsapp", p_wa: wa });
  if (error || !data?.[0]) { console.error(error); await setState(wa, {}); return send(wa, T("حصلت مشكلة، جرّب تاني بعد شوية.", "Something went wrong, please try again shortly.")); }
  const t = data[0];
  const b = (await branches()).find((x) => x.id === s.branch_id);
  const mins = Math.max(1, Math.round((t.ahead + 1) * s.avg_min / (b?.counters ?? 1)));
  const docs = (s.docs ?? []).map((d) => "- " + T(d[0], d[1])).join("\n");
  const dr = await doctorLine(s.branch_id, s.code, en);
  await setState(wa, { step: "travel" });
  return send(wa, intro + T(
    `تم حجز دورك ${t.label}\n${b?.name_ar} – ${s.name_ar}\nقدامك ${t.ahead}، حوالي ${mins} دقيقة.` + (dr ? `\n${dr}` : "") + `\nهنبعتلك لما يقرب دورك.\nكود المتابعة: ${t.code}` + (docs ? `\n\nالورق المطلوب:\n${docs}` : "") + `\n\n🏠 المشوار من البيت بياخد كام دقيقة؟ ابعت الرقم (مثلاً 30) وهنقولك امتى تنزل.\n\nابعت "فين" تعرف مكانك، "تاني" لو اتأخرت وعايز دور جديد، أو "إلغاء".`,
    `Your ticket is ${t.label}\n${b?.name_en} – ${s.name_en}\n${t.ahead} ahead, about ${mins} min.` + (dr ? `\n${dr}` : "") + `\nWe'll message you when your turn is close.\nFollow code: ${t.code}` + (docs ? `\n\nPapers to bring:\n${docs}` : "") + `\n\n🏠 How many minutes is your trip from home? Send the number (e.g. 30) and we'll tell you when to leave.\n\nSend "status" to check, "rebook" if you're late, or "cancel".`,
  ));
}

async function handle(wa: string, raw: string) {
  const en = isEn(raw);
  const T = (ar: string, e: string) => (en ? e : ar);
  const txt = digits(raw.trim()).toLowerCase();
  const n = parseInt(txt, 10);
  const st = await getState(wa);

  // minutes from home: "30" right after booking, or "بعيد 30" / "away 30" any time
  const away = txt.match(/(?:بعيد|مشوار|away|trip)\s*(\d+)/);
  if (away || (st.step === "travel" && n >= 1 && /^\d+$/.test(txt))) {
    const m = Math.min(240, away ? parseInt(away[1], 10) : n);
    const t = await activeTicket(wa);
    await setState(wa, {});
    if (!t || t.status !== "waiting") return send(wa, T('معندكش دور مستني. ابعت "دور".', 'You have no waiting ticket. Send "ticket".'));
    await sb.from("ticket_contacts").update({ travel_min: m, leave_sent: false }).eq("ticket_id", t.id);
    await send(wa, T(`تمام. المشوار ${m} دقيقة، وهنبعتلك وقت ما لازم تنزل من البيت.`, `Got it: a ${m}-minute trip. We'll tell you when to leave home.`));
    return leaveCheck(t.branch_id, t.day);
  }
  if (/ورق|اوراق|أوراق|مستندات|papers|documents|docs/.test(txt)) {
    const t = (await activeTicket(wa)) ?? (await lastTicket(wa));
    if (!t) return send(wa, T('ابعت "دور" واختار الخدمة، وهنبعتلك الورق المطلوب.', 'Send "ticket" and pick a service, and we will send the papers you need.'));
    const s = (await services(t.branch_id)).find((x) => x.code === t.service_code);
    const docs = (s?.docs ?? []).map((d) => "- " + T(d[0], d[1])).join("\n");
    return send(wa, T(`الورق المطلوب لـ ${s?.name_ar}:\n${docs}\n\nخد أصل وصورة من كل ورقة.`, `Papers for ${s?.name_en}:\n${docs}\n\nBring the original and a copy of each.`));
  }
  if (/^(تاني|تانى|اعادة|إعادة|غير الميعاد|rebook|again)$/.test(txt)) {
    const act = await activeTicket(wa);
    if (act?.status === "called") return send(wa, T(`دورك جه بالفعل! اتفضل على شباك ${act.counter}.`, `It's already your turn! Counter ${act.counter}.`));
    const last = act ?? (await lastTicket(wa));
    if (!last) return send(wa, T('معندكش دور قبل كده. ابعت "دور".', 'You have no earlier ticket. Send "ticket".'));
    const s = (await services(last.branch_id)).find((x) => x.code === last.service_code);
    if (!s) return send(wa, T('الخدمة دي مش متاحة دلوقتي. ابعت "دور".', 'That service is not available now. Send "ticket".'));
    if (act) await sb.rpc("cancel_ticket", { p_ticket: act.id, p_code: act.code });
    return book(wa, s, T, en, act ? T(`ألغينا ${act.label} وحجزنالك دور جديد في آخر الطابور.\n\n`, `We cancelled ${act.label} and booked you a new place at the end of the line.\n\n`) : "");
  }
  if (/الغاء|إلغاء|cancel/.test(txt)) {
    const t = await activeTicket(wa);
    await setState(wa, {});
    if (!t || t.status !== "waiting") return send(wa, T("مفيش دور مستني عشان نلغيه.", "You have no waiting ticket to cancel."));
    await sb.rpc("cancel_ticket", { p_ticket: t.id, p_code: t.code });
    return send(wa, T(`تم إلغاء دورك ${t.label}. ابعت "دور" لو عايز تحجز تاني.`, `Ticket ${t.label} is cancelled. Send "ticket" to book again.`));
  }
  if (/فين|حالة|status|where/.test(txt)) {
    const t = await activeTicket(wa);
    if (!t) return send(wa, T('معندكش دور دلوقتي. ابعت "دور".', 'You have no ticket now. Send "ticket".'));
    if (t.status === "called") return send(wa, T(`دورك جه! ${t.label}\nاتفضل على شباك ${t.counter}.`, `It's your turn! ${t.label}\nPlease go to counter ${t.counter}.`));
    const ahead = await position(t);
    const sv = (await services(t.branch_id)).find((s) => s.code === t.service_code);
    const b = (await branches()).find((x) => x.id === t.branch_id);
    const mins = Math.max(1, Math.round((ahead + 1) * (sv?.avg_min ?? 8) / (b?.counters ?? 1)));
    const dr = await doctorLine(t.branch_id, t.service_code, en);
    return send(wa, T(`${t.label}\nقدامك ${ahead}، حوالي ${mins} دقيقة.`, `${t.label}\n${ahead} ahead of you, about ${mins} min.`) + (dr ? `\n${dr}` : ""));
  }
  if (st.step === "place" && n >= 1) {
    const bs = await branches();
    const b = bs[n - 1];
    if (b) {
      const ss = await services(b.id);
      await setState(wa, { step: "svc", b: b.id });
      return send(wa, T(`${b.name_ar}\nاختار الخدمة (ابعت الرقم):\n`, `${b.name_en}\nPick the service (send the number):\n`) + ss.map((s, i) => `${i + 1}. ${T(s.name_ar, s.name_en)}`).join("\n"));
    }
  }
  if (st.step === "svc" && n >= 1) {
    const ss = await services(String(st.b));
    const s = ss[n - 1];
    if (s) {
      if (await activeTicket(wa)) { await setState(wa, {}); return send(wa, T('عندك دور شغال بالفعل. ابعت "فين".', 'You already have a ticket. Send "status".')); }
      return book(wa, s, T, en);
    }
  }
  if (/دور|حجز|احجز|ticket|book|^hi|^hello|اهلا|السلام/.test(txt) || st.step) {
    if (await activeTicket(wa)) return send(wa, T('عندك دور شغال بالفعل. ابعت "فين" تعرف مكانك.', 'You already have a ticket. Send "status" to see your place.'));
    const bs = await branches();
    await setState(wa, { step: "place" });
    return send(wa, T("أهلاً بيك في NEX1.\nاختار المكان (ابعت الرقم):\n", "Welcome to NEX1.\nPick the place (send the number):\n") + bs.map((b, i) => `${i + 1}. ${T(b.name_ar, b.name_en)}`).join("\n"));
  }
  return send(wa, T('أهلاً بيك في NEX1. ابعت "دور" تحجز، "فين" تعرف دورك، "ورق" للمستندات المطلوبة، "تاني" تحجز من جديد، أو "إلغاء".', 'Welcome to NEX1. Send "ticket" to book, "status" to check, "papers" for documents, "rebook" to book again, or "cancel".'));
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
  const contact = async (id: string) => (await sb.from("ticket_contacts").select("wa_id").eq("ticket_id", id).maybeSingle()).data?.wa_id as string | undefined;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

  if (body.doctor) {
    const { branch, service } = body.doctor;
    if (!allowed(branch)) return new Response("forbidden", { status: 403, headers: CORS });
    const { data: st } = await sb.from("service_status").select("doctor_in").eq("branch_id", branch).eq("service_code", service).maybeSingle();
    if (!st?.doctor_in) return new Response("ok", { headers: CORS });
    const s = (await services(branch)).find((x) => x.code === service);
    const q = (await waiting(branch, today)).filter((x) => x.service_code === service);
    for (let i = 0; i < q.length; i++) {
      const w = await contact(q[i].id);
      if (w) await send(w, `👨‍⚕️ الدكتور وصل ${s?.name_ar ?? ""}.\nدورك ${q[i].label}، قدامك ${i} في العيادة.\n\nThe doctor has arrived at ${s?.name_en ?? "the clinic"}. ${i} ahead of you.`);
    }
    return new Response("ok", { headers: CORS });
  }

  const { data: t } = await sb.from("tickets").select("*").eq("id", body.ticket_id).maybeSingle();
  if (!t) return new Response("not found", { status: 404, headers: CORS });
  if (!allowed(t.branch_id)) return new Response("forbidden", { status: 403, headers: CORS });
  const c = await contact(t.id);
  if (c && t.status === "called") await send(c, `دورك جه! ${t.label}\nاتفضل على شباك ${t.counter}.\n\nIt's your turn! ${t.label}, counter ${t.counter}.`);
  const q = await waiting(t.branch_id, t.day);
  for (let i = 0; i < Math.min(3, q.length); i++) {
    if (q[i].near_sent) continue;
    const w = await contact(q[i].id);
    await sb.from("tickets").update({ near_sent: true }).eq("id", q[i].id);
    if (w) await send(w, `قرّب دورك: ${q[i].label}\nفاضل ${i} قدامك. ابدأ اتحرك على المكان.\n\nYour turn is close: ${i} ahead of you. Start heading over.`);
  }
  await leaveCheck(t.branch_id, t.day);
  return new Response("ok", { headers: CORS });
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
      const text = m.type === "text" ? m.text?.body : m.type === "button" ? m.button?.text : m.type === "interactive" ? (m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title) : "";
      if (m.type === "audio") { await send(m.from, "الحجز بالرسائل الصوتية جاي قريب. اكتب \"دور\" دلوقتي.\nVoice booking is coming soon. Please type \"ticket\" for now."); continue; }
      if (text) await handle(m.from, text);
    }
  } catch (err) { console.error(err); }
  return new Response("ok"); // always 200 so Meta does not retry
});
