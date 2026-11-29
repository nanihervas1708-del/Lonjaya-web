/**
 * Avisos por email. El navegador solo pide "envía el aviso X del pedido Y":
 * el destinatario, el asunto y el texto los decide el servidor
 * (netlify/functions/send-email.js y notify-admin.js), así nadie puede usar
 * la web para mandar correos a su antojo desde el dominio de LonjaYa.
 * Un fallo al enviar nunca debe romper la compra ni el registro.
 */
async function post(fn, payload) {
  try {
    await fetch(`/.netlify/functions/${fn}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // se ignora a propósito
  }
}

/* Al comprador y a los vendedores */
export const emailOrderConfirmation = (orderId) => post("send-email", { kind: "order-confirmation", orderId });
export const emailPendingPayment = (orderId) => post("send-email", { kind: "pending-payment", orderId });
export const emailVendorNewOrder = (orderId) => post("send-email", { kind: "vendor-new-order", orderId });

/* Al administrador */
export const notifyAdminOrder = (orderId) => post("notify-admin", { kind: "admin-order", orderId });
export const notifyAdminCardAttempt = (orderId, error = "") => post("notify-admin", { kind: "card-attempt", orderId, error });
export const notifyAdminClaimedPaid = (orderId) => post("notify-admin", { kind: "buyer-claims-paid", orderId });
export const notifyAdminNewVendor = (vendorId) => post("notify-admin", { kind: "new-vendor", vendorId });

/** Formulario de contacto: devuelve true si el servidor lo aceptó. */
export async function sendContactMessage({ name, email, orderId, subject, message }) {
  const res = await fetch("/.netlify/functions/notify-admin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "contact", name, email, orderId, subject, message }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "No se pudo enviar el mensaje");
  }
  return true;
}

/** Solicitud de bares y restaurantes (hostelería). */
export async function sendHosteleriaRequest(fields) {
  const res = await fetch("/.netlify/functions/notify-admin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "horeca", ...fields }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "No se pudo enviar la solicitud");
  }
  return true;
}
