/* GET /api/slots  ->  { taken: ["2026-12-09|10:00 AM", ...] }  (today and later) */
import { db, json, todayIST, TIME_SLOTS, slug } from "./lib/shared.mjs";

export default async () => {
  const today = todayIST();
  const { blobs } = await db("slots").list({ prefix: "slot/" });
  const taken = [];
  for (const { key } of blobs) {                // key = slot/2026-12-09/1000AM
    const [, date, s] = key.split("/");
    if (date < today) continue;
    const t = TIME_SLOTS.find(x => slug(x) === s);
    if (t) taken.push(`${date}|${t}`);
  }
  return json({ taken });
};
export const config = { path: "/api/slots" };
