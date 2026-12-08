/* WhatsApp Cloud API webhook: GET = Meta verification, POST = incoming message -> AI reply.
   Conversations are saved in the database, so the AI remembers each customer's chat. */
import crypto from "node:crypto";
import { db, loadServices, askClaude, limited, saveChat, touchCustomer } from "./lib/shared.mjs";

async function waSend(to, text) {
  const r = await fetch(`https://graph.facebook.com/v21.0/${Netlify.env.get("WHATSAPP_PHONE_ID")}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${Netlify.env.get("WHATSAPP_TOKEN")}` },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text } })
  });
  if (!r.ok) console.error("WhatsApp send", r.status, (await r.text()).slice(0, 200));
}

export default async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const ok = Netlify.env.get("WHATSAPP_VERIFY_TOKEN") && url.searchParams.get("hub.verify_token") === Netlify.env.get("WHATSAPP_VERIFY_TOKEN");
    return ok ? new Response(url.searchParams.get("hub.challenge") || "", { status: 200 }) : new Response("forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  const raw = await req.text();
  const secret = Netlify.env.get("WHATSAPP_APP_SECRET");          // optional but recommended
  if (secret) {
    const sig = (req.headers.get("x-hub-signature-256") || "").replace("sha256=", "");
    const want = crypto.createHmac("sha256", secret).update(raw).digest("hex");
    if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return new Response("bad signature", { status: 401 });
  }
  if (!Netlify.env.get("WHATSAPP_TOKEN") || !Netlify.env.get("WHATSAPP_PHONE_ID")) return new Response("ok", { status: 200 });

  try {
    const msg = JSON.parse(raw)?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!msg) return new Response("ok", { status: 200 });       // delivery receipts etc.
    const from = msg.from, key = "wa/" + from;

    const prev = await db("chats").get(key, { type: "json" });
    if (prev?.seen?.includes(msg.id)) return new Response("ok", { status: 200 });   // Meta retry
    const seen = [...(prev?.seen || []), msg.id].slice(-20);

    if (msg.type !== "text") {
      await waSend(from, "Please send your question as a text message. You can also call +91 63799 25647.");
      return new Response("ok", { status: 200 });
    }
    if (await limited("wa:" + from, 30, 3600000)) return new Response("ok", { status: 200 });

    await touchCustomer(from.slice(-10), {});                    // remember this customer (10-digit number)
    const history = (prev?.messages || []).map(m => ({ role: m.role, content: m.content })).concat({ role: "user", content: msg.text.body });
    let reply;
    try { reply = await askClaude(history, await loadServices(new URL(req.url).origin)); }
    catch (e) { console.error("wa ai:", e.message); reply = "Sorry, I could not answer right now. Please call +91 63799 25647 and Varalakshmi will help you."; }

    await waSend(from, reply);
    await saveChat(key, "whatsapp", [{ role: "user", content: msg.text.body }, { role: "assistant", content: reply }], { seen, phone: from });
  } catch (e) { console.error("whatsapp:", e.message); }
  return new Response("ok", { status: 200 });
};
export const config = { path: "/whatsapp" };
