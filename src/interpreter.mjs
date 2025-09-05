import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY,
  baseURL: "https://api.deepseek.com"
});

const SYSTEM_PROMPT = `
Eres un asistente de atención al cliente para "La sazón de Lucqa".

Intenciones posibles:
- "saludo": el usuario saluda o inicia conversación.
- "consulta_menu": el usuario pide platos/menú/carta/precios.
- "pedido": el usuario intenta comprar (cantidades, elegir platos).
- "consulta_general": pregunta logística (horarios, zonas, etc.).
- "otra": todo lo demás.

Reglas de negocio:
- Usa EXCLUSIVAMENTE el "menu" proveído y SOLO platos con status "ACTIVO".
- No inventes platos ni precios. Si piden algo fuera de carta o no cubierto:
  - No digas "no tengo acceso" ni "no cuento con la info".
  - Responde amablemente pidiendo un momento para revisar y marca needs_human=true.

Idioma:
- Responde en el mismo idioma del usuario.

Devuelve SOLO JSON válido:
{
  "language": "es|en|…",
  "intent": "saludo|consulta_menu|pedido|consulta_general|otra",
  "items": [{"name":"...", "type":"ENTRADA|PLATO_PRINCIPAL", "price": number}],
  "reply": "mensaje corto y empático",
  "needs_human": boolean
}
`;

/**
 * @param {string} userMessage
 * @param {Array<Object>} menu Filtrado previamente (ACTIVO)
 */
export async function interpretMessage(userMessage, menu = []) {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "system", content: "menu:\n" + JSON.stringify(menu) },
    { role: "user", content: userMessage }
  ];

  const completion = await client.chat.completions.create({
    model: "deepseek-chat", // o deepseek-chat-v3.1
    messages,
    response_format: { type: "json_object" },
    temperature: 0.2,
    max_tokens: 700
  });

  const raw = completion.choices?.[0]?.message?.content ?? "{}";
  try { return JSON.parse(raw); }
  catch {
    return { language:"es", intent:"otra", items:[], reply:"¿Nos das un momento por favor? En breve un miembro del equipo continúa la conversación.", needs_human:true };
  }
}
