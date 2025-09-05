import "dotenv/config";
import express from "express";
import { interpretMessage } from "./interpreter.mjs";

const app = express();
app.use(express.json());

// --- helpers ---
const handoff = "¿Nos das un momento por favor? Vamos a revisarlo y en breve un miembro del equipo continúa la conversación.";

async function getActiveMenu() {
  const url = process.env.MENU_API_URL || "http://localhost:3001/menu";
  try {
    const r = await fetch(url);
    const json = await r.json();
    return (json?.data ?? []).filter(d => d?.status === "ACTIVO");
  } catch {
    return []; // si falla, sin menú (hará handoff luego)
  }
}

function timeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "¡Buenos días!";
  if (h < 19) return "¡Buenas tardes!";
  return "¡Buenas noches!";
}

function formatMenuReply(active) {
  if (!active.length) return `${handoff}`;

  const entradas = active.filter(d => d.type === "ENTRADA");
  const principales = active.filter(d => d.type === "PLATO_PRINCIPAL");

  const fmt = (x) => `• ${x.name} — S/ ${x.price}`;
  const parts = [];
  if (principales.length) {
    parts.push("Platos principales:");
    parts.push(...principales.map(fmt));
  }
  if (entradas.length) {
    if (parts.length) parts.push("");
    parts.push("Entradas:");
    parts.push(...entradas.map(fmt));
  }

  // estimación simple con tus times
  const times = active.map(d => d.preparationTime).filter(Boolean);
  const minT = times.length ? Math.min(...times) : null;
  const maxT = times.length ? Math.max(...times) : null;
  const eta = (minT && maxT) ? ` (prep. aprox. ${minT}-${maxT} min)` : "";

  return `${timeGreeting()} Aquí tienes nuestra carta de hoy${eta}:\n\n${parts.join("\n")}\n\n¿Te reservo alguno?`;
}
// -----------

app.post("/interpret", async (req, res) => {
  try {
    const { message } = req.body ?? {};
    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "message requerido (string)" });
    }

    // 1) menú vivo desde tu API
    const activeDishes = await getActiveMenu();

    // 2) intención vía LLM (con menú ya filtrado)
    let parsed = await interpretMessage(message, activeDishes);
    const intent = parsed.intent || "otra";

    // 3) política determinística de respuesta
    if (intent === "saludo") {
      parsed.reply = `${timeGreeting()} Soy LucqaBot. ¿Deseas que te envíe la carta de hoy?`;
      parsed.items = [];
      parsed.needs_human = false;
    }

    const looksLikeMenuAsk = /men[uú]|carta|platos|disponible|entrada|principal|precio/i.test(message);
    if (looksLikeMenuAsk || intent === "consulta_menu") {
      parsed.items = activeDishes.map(d => ({ name: d.name, type: d.type, price: d.price }));
      parsed.reply = formatMenuReply(activeDishes);
      parsed.needs_human = activeDishes.length === 0;
    }

    // 4) fuera de guion → handoff (si el propio modelo no lo hizo)
    if (!parsed.reply && (intent === "otra" || intent === "consulta_general")) {
      parsed.reply = handoff;
      parsed.needs_human = true;
    }

    return res.json(parsed);
  } catch (err) {
    console.error("DeepSeek error:", err?.response?.status, err?.response?.data || err);
    res.status(500).json({ error: "Error interpretando el mensaje" });
  }
});

// (opcional) mock local
app.get("/menu", (_req, res) => {
  res.json({
    success: true,
    data: [
      { name: "Lomo de Gallina", type: "PLATO_PRINCIPAL", price: 12.5, status: "ACTIVO", preparationTime: 10 },
      { name: "Ají de Gallina",  type: "PLATO_PRINCIPAL", price: 12.5, status: "ACTIVO", preparationTime: 10 },
      { name: "Ensalada Cesar",  type: "ENTRADA",         price: 12.5, status: "ACTIVO", preparationTime: 10 },
      { name: "Ensalada Romana", type: "ENTRADA",         price: 12.5, status: "ACTIVO", preparationTime: 10 },
      { name: "Arroz con pato",  type: "PLATO_PRINCIPAL", price: 20,   status: "ACTIVO", preparationTime: 30 },
      { name: "Ensalada Tailandesa", type: "ENTRADA",     price: 12.5, status: "ACTIVO", preparationTime: 10 },
    ]
  });
});

app.get("/", (_req, res) => res.send("API OK. Usa POST /interpret"));

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`DeepSeek Interpreter API escuchando en http://localhost:${port}`);
});
