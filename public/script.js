/* ========= SETTINGS (maathikalam) ========= */
const SHOP = { name: "V Queen Fashion Designing", whatsapp: "916379925647", openHour: 9, closeHour: 20 };
/* AI assistant + booking database live in Netlify Functions (/api/...). Leave AI_ENDPOINT "" to use only the built-in answers. */
const AI_ENDPOINT = "/api/chat";
const CLOSED_DAY = -1;   // -1 = leave illa. Sunday leave na 0
const TIME_SLOTS = ["9:00 AM","10:00 AM","11:00 AM","12:00 PM","1:00 PM","2:00 PM","3:00 PM","4:00 PM","5:00 PM","6:00 PM","7:00 PM"];

/* ========================================== */

const $ = id => document.getElementById(id);
let activeCat = "All", selectedSlot = "";

const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const prettyDate = s => new Date(s + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const slotHour = t => (parseInt(t) % 12) + (t.includes("PM") ? 12 : 0);
const getPrice = name => { for (const s of SERVICES) for (const [n, p] of s.items) if (n === name) return p; return null; };
/* taken slots come from the shared database (/api/slots), so every customer sees the same free times */
let taken = new Set();
async function loadTaken() {
  try { const r = await fetch("/api/slots", { cache: "no-store" }); if (r.ok) taken = new Set((await r.json()).taken); } catch (e) { /* keep the last known list */ }
}

function isFree(dateStr, t) {
  if (new Date(dateStr + "T00:00:00").getDay() === CLOSED_DAY) return false;
  if (taken.has(dateStr + "|" + t)) return false;
  if (dateStr === ymd(new Date()) && slotHour(t) <= new Date().getHours()) return false;
  return true;
}

/* ---- open / closed badge ---- */
function renderStatus() {
  const h = new Date().getHours(), open = h >= SHOP.openHour && h < SHOP.closeHour;
  $("status").className = "status" + (open ? "" : " closed");
  $("status").lastElementChild.textContent = open ? "Open now, till 8 PM" : "Closed now, opens at 9 AM";
}

/* ---- rate card ---- */
function renderTabs() {
  $("tabs").innerHTML = ["All", ...SERVICES.map(s => s.cat)].map(c =>
    `<button type="button" class="tab" aria-pressed="${c === activeCat}" data-cat="${c}">${c}</button>`).join("");
}
function renderRates() {
  const list = SERVICES.filter(s => activeCat === "All" || s.cat === activeCat);
  $("rateGroups").className = "rate-groups" + (list.length === 1 ? " single" : "");
  $("rateGroups").innerHTML = list.map(s => `
    <div class="rate-group"><h3>${s.cat}</h3>
    ${s.items.map(([n, p]) => `
      <div class="rate-row"><span class="rate-name">${n}</span><span class="rate-dots"></span>
      <span class="rate-price"><small>from</small>₹${p}</span>
      <button type="button" class="rate-book" data-service="${n}">Book</button></div>`).join("")}
    </div>`).join("");
}
$("tabs").addEventListener("click", e => {
  const b = e.target.closest(".tab"); if (!b) return;
  activeCat = b.dataset.cat; renderTabs(); renderRates();
});
$("rateGroups").addEventListener("click", e => {
  const b = e.target.closest(".rate-book"); if (!b) return;
  $("service").value = b.dataset.service; updateSummary();
  $("book").scrollIntoView({ behavior: "smooth" });
});

/* ---- booking form ---- */
function fillServices() {
  $("service").innerHTML = `<option value="">Select a service</option>` + SERVICES.map(s =>
    `<optgroup label="${s.cat}">${s.items.map(([n, p]) => `<option value="${n}">${n} (from ₹${p})</option>`).join("")}</optgroup>`).join("");
}
function updateSummary() {
  const sv = $("service").value, d = $("date").value, box = $("summary");
  if (!sv && !d && !selectedSlot) { box.hidden = true; return; }
  const parts = [sv && `${sv} (from ₹${getPrice(sv)})`, d && prettyDate(d), selectedSlot].filter(Boolean);
  box.textContent = "Your booking: " + parts.join(", ");
  box.hidden = false;
}
function renderSlots() {
  selectedSlot = "";
  const d = $("date").value, box = $("slots");
  if (!d) { box.innerHTML = `<p class="hint">Select a date to see free times.</p>`; updateSummary(); return; }
  if (new Date(d + "T00:00:00").getDay() === CLOSED_DAY) { box.innerHTML = `<p class="hint">Shop is closed that day. Please pick another date.</p>`; return; }
  box.innerHTML = TIME_SLOTS.map(t =>
    `<button type="button" class="slot" aria-pressed="false" data-time="${t}" ${isFree(d, t) ? "" : "disabled"}>${t}</button>`).join("");
  updateSummary();
}
$("slots").addEventListener("click", e => {
  const b = e.target.closest(".slot"); if (!b || b.disabled) return;
  document.querySelectorAll(".slot").forEach(s => s.setAttribute("aria-pressed", "false"));
  b.setAttribute("aria-pressed", "true");
  selectedSlot = b.dataset.time; updateSummary();
});

/* ---- next free slots (hero card) ---- */
function renderNextFree() {
  const found = [];
  for (let i = 0; i < 14 && found.length < 4; i++) {
    const day = new Date(); day.setDate(day.getDate() + i);
    const ds = ymd(day);
    for (const t of TIME_SLOTS) {
      if (found.length < 4 && isFree(ds, t)) {
        const label = i === 0 ? "Today" : i === 1 ? "Tomorrow" : day.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
        found.push({ ds, t, label });
      }
    }
  }
  $("nextFree").innerHTML = found.length
    ? found.map(f => `<button type="button" data-date="${f.ds}" data-time="${f.t}"><span>${f.label}</span><b>${f.t}</b></button>`).join("")
    : `<p>No free slots in the next 2 weeks. Please call +91 63799 25647.</p>`;
}
$("nextFree").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  $("date").value = b.dataset.date; renderSlots();
  const slot = document.querySelector(`.slot[data-time="${b.dataset.time}"]`);
  if (slot) slot.click();
  $("book").scrollIntoView({ behavior: "smooth" });
});

/* ---- confirm booking (saved in the database) ---- */
$("bookForm").addEventListener("submit", async e => {
  e.preventDefault();
  const service = $("service").value, date = $("date").value;
  const name = $("name").value.trim(), phone = $("phone").value.trim(), notes = $("notes").value.trim();
  const out = $("result"), btn = e.target.querySelector("button[type=submit]");
  if (!service || !date || !selectedSlot || !name) { out.innerHTML = `<p class="err">Please choose a service, date and time, and enter your name.</p>`; return; }
  if (!/^[6-9]\d{9}$/.test(phone)) { out.innerHTML = `<p class="err">Enter a valid 10-digit mobile number.</p>`; return; }

  const time = selectedSlot;
  btn.disabled = true; out.innerHTML = `<p class="hint">Saving your booking...</p>`;
  let res, data = {};
  try {
    res = await fetch("/api/book", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ service, date, time, name, phone, notes }) });
    data = await res.json();
  } catch (err) { res = null; }
  btn.disabled = false;

  if (!res || (!res.ok && res.status >= 500)) {
    const fb = `Hello ${SHOP.name}, I want to book a slot.\nService: ${service}\nDate: ${prettyDate(date)}\nTime: ${time}\nName: ${name}\nPhone: ${phone}`;
    out.innerHTML = `<p class="err">We could not reach the booking system. Please send your request on WhatsApp instead.</p><div class="ok"><a target="_blank" rel="noopener" href="https://wa.me/${SHOP.whatsapp}?text=${encodeURIComponent(fb)}">Send on WhatsApp</a></div>`;
    return;
  }
  if (!res.ok) {
    out.innerHTML = "";
    const p = document.createElement("p"); p.className = "err"; p.textContent = data.error || "Something went wrong."; out.appendChild(p);
    if (res.status === 409) { await loadTaken(); renderSlots(); renderNextFree(); }
    return;
  }

  const msg = `Hello ${SHOP.name}, I booked a slot.\nBooking ID: ${data.id}\nService: ${service} (from ₹${getPrice(service)})\nDate: ${prettyDate(date)}\nTime: ${time}\nName: ${name}\nPhone: ${phone}\nNotes: ${notes || "-"}`;
  out.innerHTML = "";
  const ok = document.createElement("div"); ok.className = "ok";
  const b1 = document.createElement("b"); b1.textContent = `Slot reserved, ${name}.`;
  ok.append(b1, document.createElement("br"), `${service}, ${prettyDate(date)}, ${time}`, document.createElement("br"),
    `Booking ID: ${data.id}. Send the details on WhatsApp to confirm.`, document.createElement("br"));
  const a = document.createElement("a"); a.target = "_blank"; a.rel = "noopener"; a.textContent = "Confirm on WhatsApp";
  a.href = `https://wa.me/${SHOP.whatsapp}?text=${encodeURIComponent(msg)}`;
  ok.appendChild(a); out.appendChild(ok);
  ["name", "phone", "notes"].forEach(id => $(id).value = "");
  await loadTaken(); renderSlots(); renderNextFree();
});

/* ---- tape measure numbers ---- */
function drawTapes() {
  document.querySelectorAll(".tape").forEach(t => {
    t.innerHTML = "";
    for (let x = 60, i = 1; x < t.clientWidth; x += 60, i++) {
      const s = document.createElement("span"); s.textContent = i; s.style.left = x + "px"; t.appendChild(s);
    }
  });
}

/* ---- init ---- */
$("date").min = ymd(new Date());
$("service").addEventListener("change", updateSummary);
$("date").addEventListener("change", async () => { renderSlots(); await loadTaken(); renderSlots(); });
$("year").textContent = new Date().getFullYear();
renderStatus(); renderTabs(); renderRates(); fillServices(); renderSlots(); renderNextFree(); drawTapes();
loadTaken().then(() => { renderNextFree(); if ($("date").value) renderSlots(); });
window.addEventListener("resize", drawTapes);

/* ========= COLLECTIONS (pictures) =========
   Real photos: put them in an images folder (.jpg):
   blouse.jpg, churidar.jpg, kurti.jpg, bridal.jpg, kids.jpg, alterations.jpg
   If a photo exists it is shown inside the arch; otherwise the gold-foil drawing below is shown. */
const gl = inner => `<svg viewBox="0 0 200 260" fill="none" stroke="url(#gold)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const hanger = `<path d="M100 20a6 6 0 1 1 6 6c-4 1-6 3-6 7v5M100 38L38 70h124z"/>`;
const beads = (pts, r = 1.7) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#gold)" stroke="none"/>`).join("");
const S = `fill="url(#silk)"`;
const ART = {
  "Blouse": gl(`${hanger}
    <path d="M72 74Q100 112 128 74L158 88 176 134 150 144 144 124V206Q100 220 56 206V124L50 144 24 134 42 88Z" ${S}/>
    <path d="M76 82Q100 116 124 82" stroke-dasharray="2 3"/>
    <path d="M64 150Q76 168 70 188M136 150Q124 168 130 188"/>
    <path d="M58 196Q100 208 142 196"/>
    ${beads([[70,199],[85,203],[100,204],[115,203],[130,199],[92,100],[100,104],[108,100]])}
    <path d="M100 118v14M94 122l6 6 6-6" opacity=".7"/>`),
  "Churidar & Salwar": gl(`${hanger}
    <path d="M74 74Q100 96 126 74L152 86 164 122 144 128 140 112 142 168H58L60 112 56 128 36 122 48 86Z" ${S}/>
    <path d="M100 90V122M92 100l8 8 8-8"/>
    <path d="M58 158H142" stroke-dasharray="1 4"/>
    <path d="M64 168L60 244H88L98 168ZM136 168L140 244H112L102 168Z" ${S}/>
    <path d="M61 232H88M61 237H88M112 232H139M112 237H139" opacity=".8"/>
    <path d="M126 76C176 122 118 170 156 240" opacity=".75"/>
    ${beads([[82,140],[100,146],[118,140]])}`),
  "Kurti": gl(`${hanger}
    <path d="M74 74Q100 94 126 74L150 86 158 116 140 120 148 232Q100 246 52 232L60 120 42 116 50 86Z" ${S}/>
    <path d="M100 86V168"/>
    <path d="M84 84Q100 102 116 84" stroke-dasharray="1 3"/>
    <path d="M54 222Q100 236 146 222"/>
    <path d="M62 206L57 232M138 206L143 232" opacity=".7"/>
    ${beads([[100,102],[100,118],[100,134],[100,150],[100,166]],2)}
    <path d="M74 150q8-8 16 0M110 150q8-8 16 0" opacity=".7"/>`),
  "Bridal & Party": gl(`${hanger}
    <path d="M80 72Q100 88 120 72L136 80 142 104 128 106V120H72V106L58 104 64 80Z" ${S}/>
    <path d="M76 120H124L172 236Q100 252 28 236Z" ${S}/>
    <path d="M72 118H128" stroke-width="3"/>
    <path d="M100 120V248M88 120L62 242M112 120L138 242" opacity=".35"/>
    <path d="M56 180Q100 194 144 180M40 214Q100 230 160 214"/>
    <path d="M64 80C28 120 40 190 28 232" opacity=".75"/>
    <path d="M100 150l7 8-7 8-7-8zM76 196l6 7-6 7-6-7zM124 196l6 7-6 7-6-7zM100 224l6 7-6 7-6-7z" opacity=".9"/>
    ${beads([[50,232],[80,240],[120,240],[150,232],[92,96],[100,100],[108,96]])}`),
  "Kids": gl(`
    <path d="M46 66Q62 78 78 66L92 72 96 92 82 94V104H42V94L28 92 32 72Z" ${S}/>
    <path d="M42 104H82L108 224Q62 238 16 224Z" ${S}/>
    <path d="M22 208Q62 222 102 208M30 176Q62 188 94 176"/>
    <path d="M62 120l6 8-6 8-6-8zM62 150l6 8-6 8-6-8z" opacity=".9"/>
    <path d="M42 104H82" stroke-width="3"/>
    ${beads([[50,200],[62,204],[74,200],[56,170],[68,170],[62,84]],1.5)}
    <path d="M136 118Q152 130 168 118L176 124 172 138H132L128 124Z" ${S}/>
    <path d="M134 138H170L190 224Q152 236 114 224Z" ${S}/>
    <path d="M120 212Q152 224 184 212M152 138V226" opacity=".7"/>
    ${beads([[138,190],[152,196],[166,190],[152,150]],1.5)}`),
  "Alterations": gl(`
    <path d="M22 62Q100 130 178 62" stroke-width="14" opacity=".95"/>
    <path d="M22 62Q100 130 178 62" stroke="#1b0714" stroke-width="14" stroke-dasharray="1 7" opacity=".55"/>
    <circle cx="68" cy="206" r="16" stroke-width="3"/><circle cx="132" cy="206" r="16" stroke-width="3"/>
    <path d="M80 194L138 118M120 194L62 118" stroke-width="3"/>
    <path d="M100 150l0 0" stroke-width="5"/>
    <path d="M176 128L182 238M182 128c-24-14 14-30-12-44" opacity=".85"/>
    <ellipse cx="179" cy="132" rx="2.4" ry="5" fill="none"/>`)
};
const TINT = { "Blouse": "#7a1b4b", "Churidar & Salwar": "#7a5416", "Kurti": "#243a86", "Bridal & Party": "#8c1c33", "Kids": "#12564f", "Alterations": "#52307a" };
const SLUG = { "Blouse": "blouse", "Churidar & Salwar": "churidar", "Kurti": "kurti", "Bridal & Party": "bridal", "Kids": "kids", "Alterations": "alterations" };
/* headline "From" price on each card (so add-ons like patch work do not look like the blouse price) */
const FROM = { "Blouse": 200, "Churidar & Salwar": 400 };
const TAG = {
  "Blouse": "Cuts and necklines made for you",
  "Churidar & Salwar": "Sets stitched to your measurements",
  "Kurti": "Everyday and festive kurtis",
  "Bridal & Party": "Lehengas and frocks for your occasion",
  "Kids": "Pattu pavadai and frocks for little ones",
  "Alterations": "Hemming, resizing and repairs"
};

function renderCollections() {
  $("tiles").innerHTML = SERVICES.map(s => `
    <article class="tile">
      <div class="art" style="--tint:${TINT[s.cat] || "#5a1243"}" data-slug="${SLUG[s.cat] || ""}">${ART[s.cat] || ""}</div>
      <div class="tile-body"><h3>${s.cat}</h3><p>${TAG[s.cat] || ""}</p>
        <div class="tile-foot"><span>From ₹${FROM[s.cat] || Math.min(...s.items.map(i => i[1]))}</span>
        <button type="button" class="rate-book" data-cat="${s.cat}">See rates</button></div></div>
    </article>`).join("");
  document.querySelectorAll(".art").forEach(a => {
    if (!a.dataset.slug) return;
    const img = new Image();
    img.alt = a.nextElementSibling.querySelector("h3").textContent + " stitched by V Queen";
    img.onload = () => { a.classList.add("photo"); a.appendChild(img); };
    img.src = `images/${a.dataset.slug}.jpg`;
  });
}
$("tiles").addEventListener("click", e => {
  const b = e.target.closest("[data-cat]"); if (!b) return;
  activeCat = b.dataset.cat; renderTabs(); renderRates();
  $("rates").scrollIntoView({ behavior: "smooth" });
});
renderCollections(); drawTapes();

/* ========= WELCOME INTRO ========= */
(function () {
  const sp = $("splash");
  let seen = false;
  try { seen = sessionStorage.getItem("vq_seen"); } catch (e) {}
  if (seen) { sp.remove(); return; }
  document.body.style.overflow = "hidden";
  const pet = $("petals");
  for (let i = 0; i < 16; i++) {
    const p = document.createElement("span"); p.className = "petal";
    p.style.cssText = `left:${Math.random() * 100}%;--s:${8 + Math.random() * 10}px;--d:${5 + Math.random() * 5}s;--dl:${-Math.random() * 8}s;--x:${Math.random() * 120 - 60}px`;
    pet.appendChild(p);
  }
  const close = () => {
    try { sessionStorage.setItem("vq_seen", "1"); } catch (e) {}
    sp.classList.add("hide"); document.body.style.overflow = "";
    setTimeout(() => sp.remove(), 1100);
  };
  $("enter").addEventListener("click", close);
  $("skip").addEventListener("click", close);
  setTimeout(close, 9000);
})();

/* ========= AI ASSISTANT (chat + design ideas) =========
   Talks to server.js (/api/chat), which calls Claude with the API key kept on the server.
   If the server is not reachable, simple built-in answers from the rate card are used instead. */
(function () {
  const panel = $("aiPanel"), open = $("aiOpen"), log = $("aiLog"), input = $("aiInput");
  const history = [];
  let aiDown = false;
  let sid = ""; try { sid = localStorage.getItem("vq_sid") || ""; if (!sid) { sid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).slice(0, 36); localStorage.setItem("vq_sid", sid); } } catch (e) { sid = "anon-" + Date.now(); }

  const say = (text, who) => {
    const d = document.createElement("div");
    d.className = "ai-msg " + who; d.textContent = text;
    log.appendChild(d); log.scrollTop = log.scrollHeight; return d;
  };

  function localAnswer(q) {
    const t = q.toLowerCase();
    if (/time|open|hour|timing|sunday|நேரம்/.test(t)) return "We are open 9:00 AM to 8:00 PM, every day including Sundays.";
    if (/where|address|location|map|route|இடம்|முகவரி/.test(t)) return "44/1, Jeeva Street, Varadharajapuram medu, NK Palayam Road, Singanallur, Coimbatore - 641015. Phone: +91 63799 25647.";
    if (/book|slot|appointment/.test(t)) { $("book").scrollIntoView({ behavior: "smooth" }); return "Pick a service, day and free time in the Book a slot section below, then confirm on WhatsApp."; }
    const hits = [];
    SERVICES.forEach(s => s.items.forEach(([n, p]) => { if (t.includes(n.toLowerCase().split(" (")[0]) || (t.includes(s.cat.toLowerCase().split(" ")[0]) && /rate|price|cost|how much|விலை/.test(t))) hits.push(`${n}: from ₹${p}`); }));
    if (hits.length) return hits.slice(0, 8).join("\n") + "\nThe final price depends on the design and material.";
    if (/design|idea|neck|sleeve|pattern|suggest|style/.test(t)) return "For blouses we do front neck designs (from ₹200), back neck designs (from ₹300), sleeve designs (from ₹200), patch work (from ₹100), piping (extra ₹150), Aari (from ₹1000) and machine embroidery (from ₹900). Tell us the occasion and Varalakshmi will suggest.";
    return "I can help with stitching rates, timings, the address and design ideas. You can also call or WhatsApp +91 63799 25647.";
  }

  async function ask(q) {
    history.push({ role: "user", content: q });
    const typing = say("Typing...", "bot typing");
    let reply = "";
    if (AI_ENDPOINT && !aiDown) {
      try {
        const r = await fetch(AI_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history.slice(-10), sessionId: sid }) });
        const data = await r.json();
        if (!r.ok || !data.reply) throw new Error(data.error || "bad reply");
        reply = data.reply;
      } catch (e) { aiDown = !e.message.includes("Too many"); reply = e.message.includes("Too many") ? e.message : ""; }
    }
    if (!reply) reply = localAnswer(q);
    typing.remove(); say(reply, "bot");
    history.push({ role: "assistant", content: reply });
  }

  const CHIPS = ["Stitching rates", "Blouse design ideas", "Timings", "Where are you?"];
  $("aiChips").innerHTML = CHIPS.map(c => `<button type="button">${c}</button>`).join("");
  $("aiChips").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { say(b.textContent, "me"); ask(b.textContent); } });
  $("aiForm").addEventListener("submit", e => {
    e.preventDefault(); const q = input.value.trim(); if (!q) return;
    input.value = ""; say(q, "me"); ask(q);
  });

  function toggle(show) {
    panel.hidden = !show; open.hidden = show; open.setAttribute("aria-expanded", show);
    if (show) {
      if (!log.children.length) say("Vanakkam! I am the V Queen assistant. Ask me about stitching rates, timings, or tell me the occasion and I will suggest blouse and dress designs. You can write in English or தமிழ்.", "bot");
      input.focus();
    }
  }
  open.addEventListener("click", () => toggle(true));
  $("aiClose").addEventListener("click", () => toggle(false));
})();
