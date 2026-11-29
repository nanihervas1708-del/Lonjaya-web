/**
 * Avisos al administrador de LonjaYa (pedidos nuevos, intentos de pago con
 * tarjeta, solicitudes de vendedor, mensajes de contacto).
 *
 * El destinatario NUNCA viene del navegador: sale de la variable ADMIN_EMAIL,
 * configurada solo en Netlify. El texto de cada aviso lo construye el servidor
 * (lib/email-templates.js); lo único libre es el formulario de contacto, que se
 * limpia, se limita de tamaño y tiene tope de mensajes por hora.
 */
import { createClient } from "@supabase/supabase-js";
import * as core from "./lib/email-core.js";

const json = (status, body) => ({ statusCode: status, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
  try {
    if ((event.body || "").length > 8000) return json(413, { error: "Petición demasiado grande" });
    const body = JSON.parse(event.body || "{}");
    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const out = await core.sendToAdmin({ sb, fetchImpl: fetch, env: process.env, body });
    return json(out.status, out.body);
  } catch (err) {
    return json(500, { error: "No se pudo enviar el aviso" });
  }
};
