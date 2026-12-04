// FC Rebordões · Gestão — envia notificações para os telemóveis com a app instalada.
// Supabase -> Edge Functions -> Deploy a new function -> Via Editor -> nome "notificar" -> colar este ficheiro.
// Secrets precisos (Edge Functions -> Secrets): VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT, CRON_SECRET.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem por defeito.
import webpush from "npm:web-push@3.6.7";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ORIGINS = ["https://twixziris.github.io"];
const APP = "https://twixziris.github.io/rebordoes/";

webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT") || "mailto:admin@example.com",
  Deno.env.get("VAPID_PUBLIC")!,
  Deno.env.get("VAPID_PRIVATE")!,
);

const cors = (o: string | null) => ({
  "Access-Control-Allow-Origin": o && ORIGINS.includes(o) ? o : ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const db = (path: string, init: RequestInit = {}) =>
  fetch(URL_ + "/rest/v1" + path, {
    ...init,
    // chaves novas (sb_secret_...) vão só no apikey; as antigas (JWT) também no Authorization
    headers: { apikey: SRK, ...(SRK.startsWith("eyJ") ? { Authorization: "Bearer " + SRK } : {}), "Content-Type": "application/json", ...(init.headers || {}) },
  });
const clean = (s: unknown, n: number) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

async function sendAll(msg: { title: string; body: string; url: string; tag: string }, soUser?: string) {
  // soUser: só os telemóveis dessa conta (notificação de teste)
  const r = await db("/push_subs?select=endpoint,sub" + (soUser ? "&user_id=eq." + encodeURIComponent(soUser) : ""));
  const subs: { endpoint: string; sub: webpush.PushSubscription }[] = r.ok ? await r.json() : [];
  const erroBd = r.ok ? null : r.status + " " + (await r.text()).slice(0, 160);
  let ok = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(s.sub, JSON.stringify(msg), { TTL: 60 * 60 * 12, urgency: "high" });
      ok++;
    } catch (e) {
      const st = (e as { statusCode?: number }).statusCode;
      if (st === 404 || st === 410) await db("/push_subs?endpoint=eq." + encodeURIComponent(s.endpoint), { method: "DELETE" });
    }
  }));
  return erroBd ? { enviados: ok, total: subs.length, erro_bd: erroBd } : { enviados: ok, total: subs.length };
}

// dia de hoje em Portugal (AAAA-MM-DD); dias = 1 dá o dia de amanhã
function hoje(dias = 0) {
  const t = new Date(Date.now() + dias * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}
const hora = (e: Record<string, unknown>) =>
  e.time ? clean(e.time, 5) + (e.end ? "–" + clean(e.end, 5) : "") : "";

Deno.serve(async (req) => {
  const o = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(o) });
  const out = (b: unknown, st = 200) => new Response(JSON.stringify(b), { status: st, headers: { ...cors(o), "Content-Type": "application/json" } });
  if (req.method !== "POST") return out({ erro: "método" }, 405);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* vazio */ }

  // lembrete no dia do jogo: chamado pelo agendamento diário (pg_cron) com o segredo
  if (body.tipo === "lembrete") {
    const sec = Deno.env.get("CRON_SECRET");
    if (!sec || req.headers.get("x-cron-secret") !== sec) return out({ erro: "sem acesso" }, 403);
    const r = await db("/docs?path=eq.app%2Fstate&select=data");
    const st = r.ok ? (await r.json())[0]?.data : null;
    const d = hoje();
    const jogos = ((st && st.games) || []).filter((g: Record<string, unknown>) => g.date === d && g.status !== "done");
    const res = [];
    for (const g of jogos) {
      const casa = g.where === "Fora" ? clean(g.opp, 40) + " vs FC Rebordões" : "FC Rebordões vs " + clean(g.opp, 40);
      res.push(await sendAll({
        title: "Hoje há jogo! 🔴🔵",
        body: casa + (g.time ? " · " + clean(g.time, 5) : "") + (g.venue ? " · " + clean(g.venue, 60) : ""),
        url: APP + "?votar=" + encodeURIComponent(clean(g.id, 60)) + "#jogos", tag: "jogo-" + clean(g.id, 60),
      }));
    }
    // jogos de amanhã: pedido para responder se vão
    const amanha = hoje(1);
    const jogosAm = ((st && st.games) || []).filter((g: Record<string, unknown>) => g.date === amanha && g.status !== "done");
    for (const g of jogosAm) {
      const casa = g.where === "Fora" ? clean(g.opp, 40) + " vs FC Rebordões" : "FC Rebordões vs " + clean(g.opp, 40);
      res.push(await sendAll({
        title: "Amanhã há jogo: vais? 🗳️",
        body: casa + (g.time ? " · " + clean(g.time, 5) : "") + " — responde na app se vais ou não vais.",
        url: APP + "?votar=" + encodeURIComponent(clean(g.id, 60)) + "#jogos", tag: "votar-" + clean(g.id, 60),
      }));
    }
    // todos os eventos da agenda (treino, jantar, reunião, outro): aviso no próprio dia e na véspera
    const agenda = ((st && st.agenda) || []).filter((e: Record<string, unknown>) => e && e.date);
    const hojeE = agenda.filter((e: Record<string, unknown>) => e.date === d);
    const amanhaE = agenda.filter((e: Record<string, unknown>) => e.date === amanha);
    const nome = (e: Record<string, unknown>) => e.type === "Treino" ? "treino" : (clean(e.title, 50) || clean(e.type, 20) || "evento");
    const onde = (e: Record<string, unknown>) => [hora(e), clean(e.place, 60)].filter(Boolean).join(" · ");
    const link = (e: Record<string, unknown>) => e.type === "Treino" ? APP + "?votar=" + encodeURIComponent(clean(e.id, 60)) + "#jogos" : APP + "#jogos";
    for (const e of hojeE) {
      res.push(await sendAll({
        title: e.type === "Treino" ? "Hoje há treino! ⚽" : "Hoje: " + nome(e) + " 📅",
        body: onde(e) || "Vê os detalhes na app.",
        url: link(e), tag: "ev-hoje-" + clean(e.id, 60),
      }));
    }
    for (const e of amanhaE) {
      res.push(await sendAll({
        title: e.type === "Treino" ? "Amanhã há treino: vais? 🗳️" : "Amanhã: " + nome(e) + " 📅",
        body: onde(e) + (e.type === "Treino" ? " — responde na app se vais ou não vais." : ""),
        url: link(e), tag: "ev-amanha-" + clean(e.id, 60),
      }));
    }
    return out({ jogos: jogos.length, jogosAmanha: jogosAm.length, eventosHoje: hojeE.length, eventosAmanha: amanhaE.length, res });
  }

  // avisos da equipa técnica: só contas admin ou equipa técnica
  const auth = req.headers.get("authorization") || "";
  const u = await fetch(URL_ + "/auth/v1/user", { headers: { apikey: SRK, Authorization: auth } });
  if (!u.ok) return out({ erro: "sem sessão" }, 401);
  const uid = (await u.json()).id;
  // papel lido com a sessão da própria pessoa (pode ler a sua linha); se falhar, com a chave de serviço
  let m = await fetch(URL_ + "/rest/v1/members?select=role&user_id=eq." + encodeURIComponent(uid), { headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") || SRK, Authorization: auth } });
  if (!m.ok) m = await db("/members?select=role&user_id=eq." + encodeURIComponent(uid));
  const role = m.ok ? (await m.json())[0]?.role : null;
  if (role !== "admin" && role !== "tecnica") return out({ erro: "sem acesso" }, 403);
  if (body.teste === true) {
    return out(await sendAll({ title: "Notificação de teste 🔔", body: "Está tudo a funcionar! Toca aqui para abrir a app.", url: APP + "#inicio", tag: "teste" }, uid));
  }
  const title = clean(body.titulo, 80), text = clean(body.corpo, 240);
  if (!title) return out({ erro: "falta o título" }, 400);
  const hash = /^#[a-z]{1,20}$/.test(String(body.vista || "")) ? String(body.vista) : "#inicio";
  // ?votar=<id> abre a votação desse jogo ou treino ao tocar na notificação
  const votar = /^[A-Za-z0-9_-]{1,60}$/.test(String(body.votar || "")) ? "?votar=" + String(body.votar) : "";
  return out(await sendAll({ title, body: text, url: APP + votar + (votar ? "#jogos" : hash), tag: clean(body.tag, 80) || "aviso" }));
});
