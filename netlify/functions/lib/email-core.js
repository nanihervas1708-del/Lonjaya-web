/**
 * Reglas de envío de emails. El navegador solo dice QUÉ aviso quiere
 * ("confirmación del pedido X"); el servidor decide a quién va, qué dice,
 * y si toca enviarlo (una sola vez por pedido y con límites de frecuencia).
 */
const T = require("./email-templates");

const str = (v, max) => String(v ?? "").trim().slice(0, max);
const parseJson = (v) => { if (typeof v !== "string") return v ?? null; try { return JSON.parse(v); } catch { return null; } };

async function resendSend({ fetchImpl, env, to, subject, html }) {
  if (!env.RESEND_API_KEY) throw new Error("RESEND_API_KEY no configurada");
  const from = env.RESEND_FROM_EMAIL || "LonjaYa <onboarding@resend.dev>";
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: Array.isArray(to) ? to : [to], subject, html }),
  });
  if (!res.ok) throw new Error("Resend rechazó el envío");
}

/** Cuenta envíos recientes de este tipo/clave y, si no se pasa el límite, anota uno nuevo. */
async function allow(sb, kind, key, max, windowMinutes) {
  const since = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
  const { data, error } = await sb.from("email_log").select("id").eq("kind", kind).eq("key", key).gte("created_at", since);
  if (error) return false;
  if ((data || []).length >= max) return false;
  const ins = await sb.from("email_log").insert({ kind, key });
  return !ins.error;
}

async function getOrder(sb, orderId) {
  const id = str(orderId, 60);
  if (!id) return null;
  const { data } = await sb.from("orders").select("id,status,data").eq("id", id).maybeSingle();
  return data ? { ...data.data, id: data.id, status: data.status } : null;
}

async function siteSettings(sb) {
  const { data } = await sb.from("app_storage").select("value").eq("key", "lonja:site_settings").eq("shared", true).maybeSingle();
  return parseJson(data?.value) || {};
}

const ok = (body = {}) => ({ status: 200, body });
const no = (status, error) => ({ status, body: { error } });

/** send-email: avisos a clientes y vendedores. */
async function sendToCustomers({ sb, fetchImpl, env, body }) {
  const kind = str(body.kind, 40);
  const order = await getOrder(sb, body.orderId);
  if (!order) return no(404, "Pedido no encontrado");
  const buyer = str(order.shippingAddress?.email, 200).toLowerCase();

  if (kind === "order-confirmation") {
    if (order.status !== "confirmado" || !buyer) return no(409, "El pedido no está confirmado");
    if (!(await allow(sb, "order-confirmation", order.id, 1, 60 * 24 * 30))) return ok({ skipped: true });
    await resendSend({ fetchImpl, env, to: buyer, ...T.orderConfirmation(order) });
    return ok({ sent: 1 });
  }

  if (kind === "pending-payment") {
    if (order.status !== "pendiente_pago" || !buyer) return no(409, "El pedido no está pendiente de pago");
    if (!(await allow(sb, "pending-payment", order.id, 1, 60 * 24 * 30))) return ok({ skipped: true });
    const s = await siteSettings(sb);
    const pay = { iban: s.bankTransferIban || "", holder: s.bankTransferHolder || "", bizumPhone: s.bizumPhone || "" };
    await resendSend({ fetchImpl, env, to: buyer, ...T.pendingPayment(order, pay) });
    return ok({ sent: 1 });
  }

  if (kind === "vendor-new-order") {
    if (order.status !== "confirmado") return no(409, "El pedido no está confirmado");
    if (!(await allow(sb, "vendor-new-order", order.id, 1, 60 * 24 * 30))) return ok({ skipped: true });
    const ids = [...new Set((order.lines || []).map((l) => l.vendorId))];
    const { data: vendors } = await sb.from("vendors").select("id,name,email").in("id", ids);
    let sent = 0;
    for (const v of vendors || []) {
      if (!v.email) continue;
      const lines = order.lines.filter((l) => l.vendorId === v.id);
      await resendSend({ fetchImpl, env, to: v.email, ...T.vendorNewOrder(order, lines, v.name) });
      sent++;
    }
    return ok({ sent });
  }
  return no(400, "Tipo de aviso no válido");
}

/** notify-admin: avisos al administrador (el destinatario sale solo de ADMIN_EMAIL). */
async function sendToAdmin({ sb, fetchImpl, env, body }) {
  const kind = str(body.kind, 40);
  const to = env.ADMIN_EMAIL;
  if (!to) return no(500, "ADMIN_EMAIL no está configurado en el servidor");
  let mail = null;

  if (["admin-order", "card-attempt", "buyer-claims-paid"].includes(kind)) {
    const order = await getOrder(sb, body.orderId);
    if (!order) return no(404, "Pedido no encontrado");
    if (kind === "admin-order") {
      if (!(await allow(sb, "admin-order:" + order.status, order.id, 1, 60 * 24 * 30))) return ok({ skipped: true });
      const ids = [...new Set((order.lines || []).map((l) => l.vendorId))];
      const { data: vendors } = await sb.from("vendors").select("id,name,email").in("id", ids);
      const missing = (vendors || []).filter((v) => !v.email).map((v) => v.name);
      mail = T.adminOrder(order, missing);
    } else if (kind === "card-attempt") {
      if (order.status !== "pendiente_pago") return no(409, "El pedido no está pendiente de pago");
      if (!(await allow(sb, "card-attempt", order.id, 3, 60 * 24))) return ok({ skipped: true });
      mail = T.cardAttempt(order, str(body.error, 200));
    } else {
      if (order.status !== "pendiente_pago") return no(409, "El pedido no está pendiente de pago");
      if (!(await allow(sb, "buyer-claims-paid", order.id, 3, 60 * 24))) return ok({ skipped: true });
      mail = T.buyerClaimsPaid(order);
    }
  } else if (kind === "new-vendor") {
    const vid = str(body.vendorId, 80);
    const { data: v } = await sb.from("vendors").select("id,name,owner_name,vendor_type,location,email,bio,status").eq("id", vid).maybeSingle();
    if (!v) return no(404, "Vendedor no encontrado");
    if (!(await allow(sb, "new-vendor", v.id, 1, 60 * 24 * 30))) return ok({ skipped: true });
    mail = T.newVendor(v);
  } else if (kind === "contact") {
    const c = { name: str(body.name, 80), email: str(body.email, 120).toLowerCase(), orderId: str(body.orderId, 40), subject: str(body.subject, 120), message: str(body.message, 2000) };
    if (!c.name || !c.email.includes("@") || c.message.length < 5) return no(400, "Faltan datos del mensaje");
    if (!(await allow(sb, "contact-global", "all", 20, 60))) return no(429, "Demasiados mensajes, inténtalo más tarde");
    if (!(await allow(sb, "contact", c.email, 3, 60))) return no(429, "Demasiados mensajes, inténtalo más tarde");
    mail = T.contact(c);
  } else if (kind === "horeca") {
    const h = { business: str(body.business, 120), contactName: str(body.contactName, 80), email: str(body.email, 120).toLowerCase(), phone: str(body.phone, 30), volume: str(body.volume, 80), message: str(body.message, 2000) };
    if (!h.business || !h.contactName || !h.email.includes("@") || !h.phone) return no(400, "Faltan datos de la solicitud");
    if (!(await allow(sb, "horeca-global", "all", 20, 60))) return no(429, "Demasiadas solicitudes, inténtalo más tarde");
    if (!(await allow(sb, "horeca", h.email, 3, 60))) return no(429, "Demasiadas solicitudes, inténtalo más tarde");
    mail = T.horeca(h);
  } else {
    return no(400, "Tipo de aviso no válido");
  }

  await resendSend({ fetchImpl, env, to, ...mail });
  return ok({ sent: 1 });
}

module.exports = { sendToCustomers, sendToAdmin, allow };
