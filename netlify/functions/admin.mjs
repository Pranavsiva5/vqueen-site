/* Owner API (password in the ADMIN_PASSWORD setting).
   GET  /api/admin?view=bookings|customers|chats   POST /api/admin {action:"status", ref, status} */
import { db, json, isAdmin, limited, clientIp, todayIST, addDays, slug } from "./lib/shared.mjs";

const STATUSES = ["pending", "confirmed", "done", "cancelled"];

async function loadAll(store, keys) {
  const out = [];
  for (let i = 0; i < keys.length; i += 20)
    out.push(...(await Promise.all(keys.slice(i, i + 20).map(k => store.get(k, { type: "json" })))));
  return out.filter(Boolean);
}

export default async (req, context) => {
  const auth = isAdmin(req);
  if (auth === null) return json({ error: "ADMIN_PASSWORD is not set on the server." }, 503);
  const ip = clientIp(req, context), tries = await db("limits").get("admin:" + ip, { type: "json" });
  if (tries && Date.now() - tries.start < 900000 && tries.count >= 10) return json({ error: "Too many wrong tries. Wait 15 minutes." }, 429);
  if (!auth) { await limited("admin:" + ip, 1e9, 900000); return json({ error: "Wrong password." }, 401); }

  if (req.method === "POST") {
    let b; try { b = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }
    if (b.action !== "status" || !STATUSES.includes(b.status) || !/^\d{4}-\d{2}-\d{2}\/[a-z0-9-]+$/.test(b.ref || "")) return json({ error: "Invalid request." }, 400);
    const bookings = db("bookings"), rec = await bookings.get(b.ref, { type: "json" });
    if (!rec) return json({ error: "Booking not found." }, 404);
    rec.status = b.status; rec.updated = new Date().toISOString();
    await bookings.setJSON(b.ref, rec);
    if (b.status === "cancelled") await db("slots").delete(`slot/${rec.date}/${slug(rec.time)}`);   // free the slot again
    return json({ ok: true, booking: rec });
  }

  const view = new URL(req.url).searchParams.get("view") || "bookings";
  if (view === "bookings") {
    const from = addDays(todayIST(), -30);
    const { blobs } = await db("bookings").list();
    const keys = blobs.map(b => b.key).filter(k => k.slice(0, 10) >= from);
    const list = await loadAll(db("bookings"), keys);
    list.sort((a, b) => (a.date + slug(a.time).padStart(6, "0")).localeCompare(b.date + slug(b.time).padStart(6, "0")));
    return json({ bookings: list, today: todayIST() });
  }
  if (view === "customers") {
    const { blobs } = await db("customers").list();
    const list = await loadAll(db("customers"), blobs.map(b => b.key));
    list.sort((a, b) => (b.lastSeen || "").localeCompare(a.lastSeen || ""));
    return json({ customers: list.map(c => ({ phone: c.phone, name: c.name, firstSeen: c.firstSeen, lastSeen: c.lastSeen, bookings: (c.bookingIds || []).length })) });
  }
  if (view === "chats") {
    const { blobs } = await db("chats").list();
    const list = await loadAll(db("chats"), blobs.map(b => b.key));
    list.sort((a, b) => (b.updated || "").localeCompare(a.updated || ""));
    return json({ chats: list.slice(0, 60).map(c => ({ key: c.key, channel: c.channel, phone: c.phone, updated: c.updated, messages: c.messages })) });
  }
  return json({ error: "Unknown view." }, 400);
};
export const config = { path: "/api/admin" };
