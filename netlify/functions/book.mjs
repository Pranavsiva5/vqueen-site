/* POST /api/book  { service, date, time, name, phone, notes }
   The slot is claimed with an atomic "only if new" write, so two customers can never book the same time. */
import { db, json, todayIST, hourIST, addDays, validDate, loadServices, findService, TIME_SLOTS, CLOSED_DAY, slug, slotHour, limited, clientIp, touchCustomer, newId } from "./lib/shared.mjs";

const MAX_UPCOMING_PER_PHONE = 3;

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }

  const name = String(b.name || "").trim().slice(0, 60);
  const phone = String(b.phone || "").trim();
  const notes = String(b.notes || "").trim().slice(0, 300);
  const date = String(b.date || ""), time = String(b.time || "");

  if (!name) return json({ error: "Please enter your name." }, 400);
  if (!/^[6-9]\d{9}$/.test(phone)) return json({ error: "Enter a valid 10-digit mobile number." }, 400);
  if (!validDate(date) || !TIME_SLOTS.includes(time)) return json({ error: "Please choose a valid date and time." }, 400);

  const today = todayIST();
  if (date < today || date > addDays(today, 90)) return json({ error: "Please choose a date within the next 90 days." }, 400);
  if (new Date(date + "T00:00:00Z").getUTCDay() === CLOSED_DAY) return json({ error: "The shop is closed that day." }, 400);
  if (date === today && slotHour(time) <= hourIST()) return json({ error: "That time has already passed." }, 400);

  const services = await loadServices(new URL(req.url).origin);
  const svc = findService(services, String(b.service || ""));
  if (!svc) return json({ error: "Please choose a service." }, 400);

  if (await limited("book:" + clientIp(req, context), 15, 3600000)) return json({ error: "Too many attempts. Please try again later or call us." }, 429);

  /* limit how many upcoming bookings one phone number can hold */
  const customers = db("customers"), bookings = db("bookings");
  const existing = (await customers.get(phone, { type: "json" }))?.bookingIds || [];
  let upcoming = 0;
  for (const ref of existing.slice(-20)) {
    const r = await bookings.get(ref, { type: "json" });
    if (r && r.date >= today && (r.status === "pending" || r.status === "confirmed")) upcoming++;
  }
  if (upcoming >= MAX_UPCOMING_PER_PHONE) return json({ error: "You already have 3 upcoming bookings. Please call +91 63799 25647 for more." }, 429);

  /* claim the slot atomically */
  const id = newId();
  const slotKey = `slot/${date}/${slug(time)}`;
  const claim = await db("slots").setJSON(slotKey, { id, phone }, { onlyIfNew: true });
  if (!claim.modified) return json({ error: "Sorry, that time was just booked by someone else. Please pick another time." }, 409);

  const ref = `${date}/${id}`;
  const record = { id, ref, service: svc.name, price: svc.price, date, time, name, phone, notes, status: "pending", created: new Date().toISOString() };
  try {
    await bookings.setJSON(ref, record);
    const c = await customers.get(phone, { type: "json" });
    await touchCustomer(phone, { name, bookingIds: [...(c?.bookingIds || []), ref].slice(-50) });
  } catch (e) {
    await db("slots").delete(slotKey);          // give the slot back if saving failed
    console.error("book failed:", e.message);
    return json({ error: "Could not save your booking. Please try again or call us." }, 500);
  }
  return json({ ok: true, id, service: svc.name, price: svc.price, date, time });
};
export const config = { path: "/api/book" };
