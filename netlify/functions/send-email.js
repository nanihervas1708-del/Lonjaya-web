/**
 * Avisos por email a clientes y vendedores (confirmación de pedido, instrucciones
 * de pago, pedido nuevo para el vendedor). El navegador NO manda destinatario ni
 * texto: solo el tipo de aviso y el número de pedido. Todo lo demás se saca
 * de la base de datos en el servidor (ver lib/email-core.js).
 */
import { createClient } from "@supabase/supabase-js";
import * as core from "./lib/email-core.js";

const json = (status, body) => ({ statusCode: status, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
  try {
    if ((event.body || "").length > 5000) return json(413, { error: "Petición demasiado grande" });
    const body = JSON.parse(event.body || "{}");
    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const out = await core.sendToCustomers({ sb, fetchImpl: fetch, env: process.env, body });
    return json(out.status, out.body);
  } catch (err) {
    return json(500, { error: "No se pudo enviar el email" });
  }
};
