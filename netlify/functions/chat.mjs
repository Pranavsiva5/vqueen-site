/* POST /api/chat  { messages:[{role,content}], sessionId }  ->  { reply }   (also saves the conversation) */
import { json, loadServices, askClaude, limited, clientIp, saveChat, todayIST } from "./lib/shared.mjs";

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }
  if (!Array.isArray(b.messages) || !b.messages.length) return json({ error: "messages required" }, 400);

  if (await limited("chat:" + clientIp(req, context), 20, 600000)) return json({ error: "Too many messages. Please try again in a few minutes." }, 429);
  const daily = Number(Netlify.env.get("DAILY_AI_LIMIT") || 500);      // protects your API bill
  if (await limited("chat-day:" + todayIST(), daily, 86400000)) return json({ error: "The assistant is busy today. Please call or WhatsApp +91 63799 25647." }, 429);

  try {
    const services = await loadServices(new URL(req.url).origin);
    const reply = await askClaude(b.messages, services);
    const sid = /^[a-z0-9-]{8,40}$/.test(b.sessionId || "") ? b.sessionId : null;
    if (sid) {
      const last = b.messages[b.messages.length - 1];
      await saveChat("web/" + sid, "website", [{ role: "user", content: last.content }, { role: "assistant", content: reply }]);
    }
    return json({ reply });
  } catch (e) {
    console.error("chat:", e.message);
    return json({ error: "AI is not available right now." }, 502);
  }
};
export const config = { path: "/api/chat" };
