/* Shared helpers for all V Queen functions. */
import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

export const TIME_SLOTS = ["9:00 AM","10:00 AM","11:00 AM","12:00 PM","1:00 PM","2:00 PM","3:00 PM","4:00 PM","5:00 PM","6:00 PM","7:00 PM"];
export const CLOSED_DAY = -1;                       // same meaning as in script.js (-1 = open every day)
export const slug = t => t.replace(/[^0-9APM]/g, "");   // "9:00 AM" -> "900AM"
export const slotHour = t => (parseInt(t) % 12) + (t.includes("PM") ? 12 : 0);

/* strong consistency: a write is visible to everybody immediately (needed so slots are never double-booked) */
export const db = name => getStore({ name, consistency: "strong" });

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/* shop time is India time */
export const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const hourIST = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).format(new Date()));
export const addDays = (ymd, n) => { const d = new Date(ymd + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s + "T00:00:00Z").getTime()) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;

/* ---- prices: read from the website's own prices.js, so there is ONE place to edit them ---- */
let cache = { at: 0, data: null };
export async function loadServices(origin) {
  if (cache.data && Date.now() - cache.at < 300000) return cache.data;
  const r = await fetch(origin + "/prices.js");
  if (!r.ok) throw new Error("cannot load prices.js");
  const data = new Function((await r.text()) + "\n;return SERVICES;")();
  cache = { at: Date.now(), data };
  return data;
}
export const findService = (services, name) => { for (const s of services) for (const [n, p] of s.items) if (n === name) return { name: n, price: p, cat: s.cat }; return null; };

/* ---- simple rate limit stored in the database ---- */
export async function limited(key, max, windowMs) {
  const st = db("limits"), now = Date.now();
  const rec = (await st.get(key, { type: "json" })) || { start: now, count: 0 };
  if (now - rec.start > windowMs) { rec.start = now; rec.count = 0; }
  rec.count++;
  await st.setJSON(key, rec);
  return rec.count > max;
}
export const clientIp = (req, context) => context?.ip || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "unknown";

/* ---- customers ---- */
export async function touchCustomer(phone, patch = {}) {
  const st = db("customers"), now = new Date().toISOString();
  const c = (await st.get(phone, { type: "json" })) || { phone, firstSeen: now, bookingIds: [], name: "" };
  Object.assign(c, patch, { lastSeen: now });
  await st.setJSON(phone, c);
  return c;
}

/* ---- chats (website + WhatsApp) ---- */
export async function saveChat(key, channel, newMessages, extra = {}) {
  const st = db("chats");
  const chat = (await st.get(key, { type: "json" })) || { key, channel, messages: [] };
  const t = new Date().toISOString();
  chat.messages.push(...newMessages.map(m => ({ role: m.role, content: String(m.content).slice(0, 1000), t })));
  chat.messages = chat.messages.slice(-40);
  chat.updated = t;
  Object.assign(chat, extra);
  await st.setJSON(key, chat);
  return chat;
}

/* ---- Claude ---- */
export function systemPrompt(services) {
  const rates = services.map(s => `${s.cat}:\n` + s.items.map(([n, p]) => `  - ${n}: from Rs ${p}`).join("\n")).join("\n");
  return `You are the friendly assistant of V Queen Fashion Designing, a ladies and kids tailoring shop in Singanallur, Coimbatore. Owner: Varalakshmi S.

SHOP FACTS
- Address: 44/1, Jeeva Street, Varadharajapuram medu, NK Palayam Road, Singanallur, Coimbatore - 641015
- Phone and WhatsApp: +91 63799 25647
- Hours: 9:00 AM to 8:00 PM, every day including Sundays
- We stitch for women and kids only (blouses, churidars, kurtis, bridal and party wear, pattu pavadai, kids frocks) and do alterations. We do NOT stitch men's clothes.
- Booking: customers can pick a free slot on the website (Book a slot section) and confirm on WhatsApp.

STITCHING RATES (all are starting prices; final price depends on design and material):
${rates}
Notes: lining blouse price is with our own lining fabric. Women's frock lining is extra.

RULES
- Reply in the same language the customer writes in: English, Tamil, or Tanglish (Tamil in English letters).
- Keep replies short and warm, 1 to 4 sentences. Use plain text, no markdown.
- Quote prices ONLY from the list above, always as "starting from". Never invent a price, offer, discount, delivery date or stitching time. If asked, say Varalakshmi will confirm on WhatsApp or in the shop.
- For design ideas (neck patterns, sleeves, patch work, piping, aari, machine embroidery, occasions, fabrics), give 2 to 3 concrete suggestions and mention the matching starting rates from the list.
- If the customer wants to book, tell them to use the Book a slot section on the website or message +91 63799 25647 on WhatsApp.
- Only talk about the shop, its services and tailoring/design topics. Politely decline anything else.`;
}

export async function askClaude(history, services) {
  const key = Netlify.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
  const messages = history.slice(-10).map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 600) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length) throw new Error("no user message");
  const r = await fetch(Netlify.env.get("ANTHROPIC_API_URL") || "https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: Netlify.env.get("CLAUDE_MODEL") || "claude-haiku-5-5", max_tokens: 400, system: systemPrompt(services), messages })
  });
  if (!r.ok) throw new Error("Claude API " + r.status + " " + (await r.text()).slice(0, 200));
  const data = await r.json();
  return (data.content || []).filter(c => c.type === "text").map(c => c.text).join("").trim();
}

/* ---- admin password check (constant time) ---- */
export function isAdmin(req) {
  const pw = Netlify.env.get("ADMIN_PASSWORD");
  if (!pw) return null;                       // not configured
  const given = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const a = crypto.createHash("sha256").update(given).digest(), b = crypto.createHash("sha256").update(pw).digest();
  return crypto.timingSafeEqual(a, b);
}
export const newId = () => crypto.randomUUID().slice(0, 8);
