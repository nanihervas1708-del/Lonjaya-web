/**
 * Plantillas de email. Se construyen SIEMPRE en el servidor, con datos que
 * salen de la base de datos, y todo texto que viene de una persona se escapa
 * para que no se pueda colar HTML ni enlaces falsos.
 */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (n) => Number(n || 0).toFixed(2);
const short = (o) => esc(String(o.id).slice(-6));
const dateEs = (d, time) => { const x = new Date(d); if (isNaN(x)) return ""; return time ? x.toLocaleString("es-ES", { timeZone: "Europe/Madrid" }) : x.toLocaleDateString("es-ES", { timeZone: "Europe/Madrid" }); };

const FOOTER = `<p style="color:#5C6B6E;font-size:12px;margin-top:24px;border-top:1px solid #E4D9C4;padding-top:12px">LonjaYa — pescado y marisco de lonja a mesa.</p>`;
const wrap = (inner, width = 480) => `<div style="font-family:sans-serif;max-width:${width}px;margin:auto">${inner}${FOOTER}</div>`;
const moneyRow = (label, value) => `<tr><td style="padding:4px 8px">${esc(label)}</td><td style="padding:4px 8px;text-align:right">${eur(value)} €</td></tr>`;
const lineRow = (l) => `<tr><td style="padding:4px 8px">${esc(l.qty)} ${esc(l.unit || "")} × ${esc(l.name)}</td><td style="padding:4px 8px;text-align:right">${eur(l.price * l.qty)} €</td></tr>`;
const box = (inner, pad = 14) => `<div style="background:#F6F8F7;border-radius:8px;padding:${pad}px;margin:16px 0">${inner}</div>`;
const addrOf = (o) => o.shippingAddress || {};

function orderConfirmation(o) {
  const a = addrOf(o);
  return {
    subject: `Tu pedido en LonjaYa #${String(o.id).slice(-6)} está confirmado`,
    html: wrap(`
      <h2 style="color:#0E3A45">¡Gracias por tu pedido, ${esc(a.name)}!</h2>
      <p>Tu pedido <strong>#${short(o)}</strong> ha sido confirmado y se está preparando en cadena de frío.</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0">${(o.lines || []).map(lineRow).join("")}${moneyRow("Envío", o.shippingCost)}</table>
      <p style="font-size:18px"><strong>Total: ${eur(o.total)} €</strong></p>
      <p>Dirección de entrega: ${esc(a.address)}, ${esc(a.city)} (${esc(a.postal)})</p>`),
  };
}

function pendingPayment(o, pay) {
  const a = addrOf(o);
  const isBizum = o.payment?.provider === "bizum";
  return {
    subject: `Completa el pago de tu pedido #${String(o.id).slice(-6)} en LonjaYa`,
    html: wrap(`
      <h2 style="color:#0E3A45">Ya casi está, ${esc(a.name)}</h2>
      <p>Tu pedido <strong>#${short(o)}</strong> está reservado. Para confirmarlo, completa el pago de <strong>${eur(o.total)} €</strong> por ${isBizum ? "Bizum" : "transferencia bancaria"}:</p>
      ${box(`${isBizum
        ? `<p style="margin:4px 0"><strong>Teléfono Bizum:</strong> ${esc(pay.bizumPhone)}</p>`
        : `<p style="margin:4px 0"><strong>IBAN:</strong> ${esc(pay.iban)}</p><p style="margin:4px 0"><strong>Titular:</strong> ${esc(pay.holder)}</p>`}
        <p style="margin:4px 0"><strong>Importe exacto:</strong> ${eur(o.total)} €</p>
        <p style="margin:4px 0"><strong>Concepto (importante, inclúyelo):</strong> LONJAYA-${short(o)}</p>`, 16)}
      <p>En cuanto se confirme la recepción del pago, te llegará un email con la confirmación definitiva y empezará a prepararse tu pedido.</p>`),
  };
}

function vendorNewOrder(o, vendorLines, vendorName) {
  const a = addrOf(o);
  const net = vendorLines.reduce((s, l) => s + (l.vendorPayout ?? l.price * l.qty), 0);
  return {
    subject: `Nuevo pedido en LonjaYa para ${String(vendorName || "").slice(0, 80)}`,
    html: wrap(`
      <h2 style="color:#0E3A45">¡Tienes un pedido nuevo!</h2>
      <p>Pedido <strong>#${short(o)}</strong>, del ${dateEs(o.date)}.</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0">${vendorLines.map(lineRow).join("")}</table>
      <p style="font-size:16px"><strong>Tu ingreso neto (tras comisión LonjaYa): ${eur(net)} €</strong></p>
      ${box(`<p style="margin:2px 0"><strong>Entregar a:</strong> ${esc(a.name)}</p><p style="margin:2px 0">${esc(a.address)}, ${esc(a.city)} (${esc(a.postal)})</p><p style="margin:2px 0">Tel: ${esc(a.phone || "—")}</p>`)}
      <p>Entra en tu panel de vendedor en lonjaya.com para ver el pedido completo.</p>`),
  };
}

function adminOrder(o, missing = []) {
  const a = addrOf(o);
  const names = missing.map(esc).join(", ");
  const manual = missing.length > 0;
  return {
    subject: manual ? `⚠️ Pedido #${String(o.id).slice(-6)} — avisa tú a ${missing.join(", ").slice(0, 120)} (sin email)` : `📦 Nuevo pedido #${String(o.id).slice(-6)} — ${eur(o.total)} €`,
    html: wrap(`
      <h2 style="color:#0E3A45">Nuevo pedido en LonjaYa</h2>
      ${manual ? `<div style="background:#FDECEA;border:1px solid #B04A2F;border-radius:8px;padding:12px;margin-bottom:16px"><p style="margin:0;color:#B04A2F"><strong>⚠️ Acción tuya requerida:</strong> ${names} no ${missing.length > 1 ? "tienen" : "tiene"} email registrado en LonjaYa, así que no ${missing.length > 1 ? "les" : "le"} ha llegado este pedido. Reenvíaselo tú a mano.</p></div>` : ""}
      <p>Pedido <strong>#${short(o)}</strong> · ${dateEs(o.date, true)} · Pago: ${esc(o.payment?.provider || "—")} · Estado: ${esc(o.status || "confirmado")}</p>
      ${o.reviewNote ? `<div style="background:#FFF4D6;border:1px solid #C9A227;border-radius:8px;padding:12px;margin:12px 0"><strong>Revisar:</strong> ${esc(o.reviewNote)}</div>` : ""}
      <table style="width:100%;border-collapse:collapse;margin:16px 0">${(o.lines || []).map(lineRow).join("")}${moneyRow("Envío", o.shippingCost)}</table>
      <p style="font-size:18px"><strong>Total: ${eur(o.total)} €</strong></p>
      ${box(`<p style="margin:2px 0"><strong>Comprador:</strong> ${esc(a.name)}</p><p style="margin:2px 0"><strong>Email:</strong> ${esc(a.email)}</p><p style="margin:2px 0"><strong>Teléfono:</strong> ${esc(a.phone || "—")}</p><p style="margin:2px 0"><strong>Dirección:</strong> ${esc(a.address)}, ${esc(a.city)} (${esc(a.postal)})</p>`)}`),
  };
}

function buyerClaimsPaid(o) {
  const a = addrOf(o);
  const isBizum = o.payment?.provider === "bizum";
  return {
    subject: `🔔 ${String(a.name || "Un comprador").slice(0, 80)} dice que ya ha pagado el pedido #${String(o.id).slice(-6)}`,
    html: wrap(`
      <h2 style="color:#0E3A45">Aviso de pago del comprador</h2>
      <p><strong>${esc(a.name)}</strong> ha marcado como pagado su pedido <strong>#${short(o)}</strong> por ${isBizum ? "Bizum" : "transferencia"}.</p>
      ${box(`<p style="margin:2px 0"><strong>Importe a comprobar:</strong> ${eur(o.total)} €</p><p style="margin:2px 0"><strong>Concepto a buscar:</strong> LONJAYA-${short(o)}</p>`)}
      <p>Revisa tu cuenta y, si lo ves llegado, confírmalo en el panel de admin (sección "Pedidos pendientes de pago").</p>`),
  };
}

function cardAttempt(o, errorMessage = "") {
  const a = addrOf(o);
  const failed = !!errorMessage;
  const items = (o.lines || []).map((l) => `<li>${esc(l.name)} — ${esc(l.qty)} ${esc(l.unit)} × ${eur(l.price)} €</li>`).join("");
  return {
    subject: `${failed ? "⚠️ Pago con tarjeta FALLIDO" : "🛒 Intento de pago con tarjeta"} — pedido #${String(o.id).slice(-6)} (${eur(o.total)} €)`,
    html: wrap(`
      <h2 style="color:#0E3A45">${failed ? "El pago con tarjeta no se pudo iniciar" : "Un cliente ha ido a pagar con tarjeta"}</h2>
      <p>Pedido <strong>#${short(o)}</strong> · <strong>${eur(o.total)} €</strong> · estado: <strong>pendiente de pago</strong>.</p>
      ${failed ? `<p style="color:#B91C1C"><strong>Error de la pasarela:</strong> ${esc(String(errorMessage).slice(0, 200))}</p><p>Contacta con el cliente para ofrecerle otra forma de pago.</p>` : "<p>Todavía NO está pagado. Si el pago se completa, recibirás el aviso normal de pedido confirmado.</p>"}
      <ul>${items}</ul>
      ${box(`<p style="margin:2px 0"><strong>Cliente:</strong> ${esc(a.name || "—")}</p><p style="margin:2px 0"><strong>Email:</strong> ${esc(a.email || "—")}</p><p style="margin:2px 0"><strong>Teléfono:</strong> ${esc(a.phone || "—")}</p><p style="margin:2px 0"><strong>Dirección:</strong> ${esc(a.address)}, ${esc(a.city)} (${esc(a.postal)})</p>`)}`, 520),
  };
}

function newVendor(v) {
  return {
    subject: `Nueva solicitud de vendedor: ${String(v.name || "").slice(0, 100)}`,
    html: wrap(`
      <h2 style="color:#0E3A45">Nueva solicitud para vender en LonjaYa</h2>
      <p><strong>${esc(v.name)}</strong> (contacto: ${esc(v.owner_name || "—")}) quiere unirse como ${esc(v.vendor_type || "vendedor")}.</p>
      <p><strong>Ubicación:</strong> ${esc(v.location || "—")}</p>
      <p><strong>Email:</strong> ${esc(v.email || "—")}</p>
      <p>${esc(v.bio || "")}</p>
      <p>Revísala y apruébala desde el panel de administración en lonjaya.com.</p>`),
  };
}

function contact(c) {
  return {
    subject: `Contacto/reclamación: ${c.subject || "sin asunto"} — ${c.name}`.replace(/[\r\n]+/g, " ").slice(0, 200),
    html: wrap(`
      <h2 style="color:#0E3A45">Nuevo mensaje desde el formulario de contacto</h2>
      <p><strong>De:</strong> ${esc(c.name)} (${esc(c.email)})</p>
      ${c.orderId ? `<p><strong>Nº de pedido:</strong> ${esc(c.orderId)}</p>` : ""}
      <p><strong>Asunto:</strong> ${esc(c.subject || "—")}</p>
      <p style="white-space:pre-wrap">${esc(c.message)}</p>`),
  };
}

function horeca(h) {
  return {
    subject: `Nueva solicitud de hostelería: ${h.business}`.replace(/[\r\n]+/g, " ").slice(0, 200),
    html: wrap(`
      <h2 style="color:#0E3A45">Nueva solicitud de bar/restaurante</h2>
      <p><strong>Negocio:</strong> ${esc(h.business)}</p>
      <p><strong>Contacto:</strong> ${esc(h.contactName)} — ${esc(h.email)} — ${esc(h.phone)}</p>
      <p><strong>Volumen estimado:</strong> ${esc(h.volume || "—")}</p>
      <p style="white-space:pre-wrap">${esc(h.message)}</p>`),
  };
}

module.exports = { horeca, esc, orderConfirmation, pendingPayment, vendorNewOrder, adminOrder, buyerClaimsPaid, cardAttempt, newVendor, contact };
