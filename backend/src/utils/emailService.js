import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { saveEmailLog } from "../data/store.js";
import { STORE_INFO } from "../data/storeConfig.js";
import { getAdminIntegrationsConfig } from "./runtimeEnv.js";

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapEmailShell({ preheader, badge, headline, bodyHtml, footerNote }) {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>${escapeHtml(headline)}</title>
</head>
<body style="margin:0;padding:0;background:#F5F5F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#171717;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader || headline)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;background:#F5F5F5;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E5E5E5;">
          <tr>
            <td style="background:linear-gradient(135deg,#DC2626,#991B1B);padding:22px 24px;color:#FFFFFF;">
              <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,0.2);font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">
                ${escapeHtml(badge || "SAMUDERA JAYA")}
              </div>
              <h1 style="margin:10px 0 4px;font-size:20px;line-height:1.3;font-weight:700;color:#FFFFFF;">
                ${escapeHtml(headline)}
              </h1>
              <p style="margin:0;font-size:12px;color:rgba(255,255,255,0.88);">
                ${escapeHtml(STORE_INFO.name)} • ${escapeHtml(STORE_INFO.address)}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;font-size:14px;line-height:1.6;color:#262626;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px;background:#FAFAFA;border-top:1px solid #F0F0F0;font-size:12px;color:#737373;">
              <p style="margin:0 0 6px;">
                📍 <a href="${escapeHtml(STORE_INFO.google_maps_url)}" style="color:#DC2626;text-decoration:none;font-weight:600;">Lihat Lokasi Warung di Google Maps</a>
                • Buka ${escapeHtml(STORE_INFO.open_time)}–${escapeHtml(STORE_INFO.close_time)} WIB
              </p>
              <p style="margin:0;">${escapeHtml(footerNote || "Email otomatis sistem UMKM Bakso & Mie Ayam Samudera Jaya.")}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function dispatchEmail({ toEmail, toName = "", category, subject, htmlBody, textBody }) {
  const cleanTo = String(toEmail || "").trim().toLowerCase();
  const previewToken = crypto.randomBytes(16).toString("hex");
  const cfg = getAdminIntegrationsConfig();
  let deliveryStatus = "preview_only";
  let provider = "local_preview";
  let errorMessage = "";

  if (cfg.smtp_configured && cleanTo) {
    try {
      const transporter = nodemailer.createTransport({
        host: cfg.smtp_host,
        port: cfg.smtp_port,
        secure: cfg.smtp_port === 465,
        auth: {
          user: cfg.smtp_user,
          pass: process.env.SMTP_PASS
        },
        connectionTimeout: 8000,
        greetingTimeout: 8000
      });
      await transporter.sendMail({
        from: `"${cfg.smtp_from_name}" <${cfg.smtp_from_email}>`,
        to: toName ? `"${toName}" <${cleanTo}>` : cleanTo,
        subject,
        text: textBody,
        html: htmlBody
      });
      deliveryStatus = "sent_smtp";
      provider = cfg.smtp_host.includes("gmail") ? "gmail_smtp" : "custom_smtp";
    } catch (err) {
      deliveryStatus = "smtp_error";
      provider = cfg.smtp_host;
      errorMessage = String(err?.message || "SMTP error");
    }
  }

  const saved = await saveEmailLog({
    preview_token: previewToken,
    recipient_email: cleanTo,
    recipient_name: toName,
    category,
    subject,
    html_body: htmlBody,
    text_body: textBody,
    delivery_status: deliveryStatus,
    provider,
    error_message: errorMessage
  });

  return {
    id: saved.id,
    preview_token: previewToken,
    preview_path: `/api/v1/emails/preview/${previewToken}`,
    delivery_status: deliveryStatus,
    provider,
    error_message: errorMessage
  };
}

export async function sendWelcomeEmail({ toEmail, toName, authMethod = "email" }) {
  const cfg = getAdminIntegrationsConfig();
  const appUrl = cfg.public_app_url || "http://localhost:5173";
  const methodLabel = authMethod === "google" ? "Akun Google" : "Email & Password";
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(toName || "Pelanggan")}</strong>,</p>
    <p style="margin:0 0 14px;">
      Akun opsional Anda di <strong>Samudera Jaya</strong> berhasil aktif melalui <strong>${escapeHtml(methodLabel)}</strong>.
    </p>
    <div style="background:#FAFAFA;border:1px solid #E5E5E5;border-radius:12px;padding:14px 16px;margin:0 0 16px;">
      <p style="margin:0 0 6px;font-weight:700;color:#171717;">Keuntungan Akun Anda:</p>
      <ul style="margin:0;padding-left:18px;color:#525252;">
        <li>Riwayat Nota Pembelian &amp; PIN tersimpan lintas perangkat</li>
        <li>Profil WhatsApp &amp; alamat pengantaran terisi otomatis</li>
        <li>Notifikasi email otomatis setiap pesanan dikonfirmasi atau lunas</li>
      </ul>
    </div>
    <p style="margin:0 0 18px;">
      Tanpa login pun Anda tetap bebas memesan kapan saja langsung dari katalog kami.
    </p>
    <a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#DC2626;color:#FFFFFF;font-weight:700;text-decoration:none;">
      Buka Katalog Samudera Jaya
    </a>
  `;
  const textBody = `Halo ${toName || "Pelanggan"}, akun Anda di Samudera Jaya telah aktif via ${methodLabel}. Kunjungi ${appUrl} untuk memesan menu favorit.`;
  return dispatchEmail({
    toEmail,
    toName,
    category: "welcome",
    subject: "Selamat Datang di Bakso & Mie Ayam Samudera Jaya",
    htmlBody: wrapEmailShell({
      preheader: "Akun Samudera Jaya Anda siap digunakan.",
      badge: "SELAMAT DATANG",
      headline: "Akun Anda Berhasil Terhubung",
      bodyHtml
    }),
    textBody
  });
}

export async function sendPasswordResetEmail({ toEmail, toName, otpCode, resetToken, expiresMinutes = 15 }) {
  const cfg = getAdminIntegrationsConfig();
  const appUrl = (cfg.public_app_url || "http://localhost:5173").replace(/\/$/, "");
  const resetUrl = `${appUrl}/login?mode=reset&email=${encodeURIComponent(toEmail)}&token=${encodeURIComponent(resetToken)}`;

  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(toName || toEmail)}</strong>,</p>
    <p style="margin:0 0 14px;">
      Kami menerima permintaan untuk mengatur ulang password akun Samudera Jaya Anda. Gunakan kode OTP di bawah ini atau klik tombol reset:
    </p>
    <div style="background:#FEF2F2;border:2px dashed #DC2626;border-radius:12px;padding:16px;text-align:center;margin:0 0 16px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#991B1B;letter-spacing:0.6px;">Kode Reset Password</div>
      <div style="font-family:'Courier New',monospace;font-size:30px;font-weight:800;letter-spacing:6px;color:#DC2626;margin-top:6px;">
        ${escapeHtml(otpCode)}
      </div>
      <div style="font-size:12px;color:#7F1D1D;margin-top:6px;">Berlaku ${expiresMinutes} menit</div>
    </div>
    <p style="text-align:center;margin:0 0 18px;">
      <a href="${escapeHtml(resetUrl)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#DC2626;color:#FFFFFF;font-weight:700;text-decoration:none;">
        Atur Ulang Password Sekarang
      </a>
    </p>
    <p style="margin:0;font-size:12px;color:#737373;">
      Jika Anda tidak meminta reset password, abaikan email ini. Password lama Anda tetap aman.
    </p>
  `;
  const textBody = `Halo ${toName || toEmail}, kode OTP reset password Samudera Jaya Anda adalah: ${otpCode} (berlaku ${expiresMinutes} menit). Atau buka tautan: ${resetUrl}`;

  return dispatchEmail({
    toEmail,
    toName,
    category: "password_reset",
    subject: `[${otpCode}] Reset Password Akun Samudera Jaya`,
    htmlBody: wrapEmailShell({
      preheader: `Kode OTP reset password Anda: ${otpCode}`,
      badge: "KEAMANAN AKUN",
      headline: "Permintaan Reset Password",
      bodyHtml
    }),
    textBody
  });
}

export async function sendOrderReceiptEmail({ toEmail, order, whatsappUrl = "" }) {
  if (!toEmail) return null;
  const rowsHtml = (order.items || [])
    .map(
      (it) =>
        `<tr>
          <td style="padding:8px 0;border-bottom:1px solid #F0F0F0;">${escapeHtml(it.menu_name)} <span style="color:#737373;">x${Number(it.quantity)}</span></td>
          <td style="padding:8px 0;border-bottom:1px solid #F0F0F0;text-align:right;font-family:'Courier New',monospace;font-weight:600;">Rp${Number(it.subtotal).toLocaleString("id-ID")}</td>
        </tr>`
    )
    .join("");

  const modeLabel =
    order.fulfillment_type === "delivery"
      ? `Diantar ke Lokasi${order.distance_km !== null ? ` (${order.distance_km} km)` : ""}`
      : order.fulfillment_type === "scheduled_pickup"
        ? "Ambil Sendiri Terjadwal"
        : "Ambil Langsung di Warung";

  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(order.customer_name || "Pelanggan")}</strong>, terima kasih telah memesan!</p>
    <div style="background:#F0FDF4;border:1px solid #86EFAC;border-radius:12px;padding:14px 16px;margin:0 0 16px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;">
        <tr>
          <td style="color:#166534;">Kode Pesanan</td>
          <td style="text-align:right;font-family:'Courier New',monospace;font-weight:700;color:#14532D;">${escapeHtml(order.order_code)}</td>
        </tr>
        ${
          order.pickup_pin
            ? `<tr>
                <td style="padding-top:6px;color:#166534;font-weight:700;">PIN Pengaman</td>
                <td style="padding-top:6px;text-align:right;font-family:'Courier New',monospace;font-size:17px;font-weight:800;color:#15803D;">${escapeHtml(order.pickup_pin)}</td>
              </tr>`
            : ""
        }
        <tr>
          <td style="padding-top:6px;color:#166534;">Mode &amp; Status</td>
          <td style="padding-top:6px;text-align:right;color:#14532D;">${escapeHtml(modeLabel)} • <strong>${escapeHtml(order.payment_status)}</strong></td>
        </tr>
        ${order.scheduled_at ? `<tr><td style="padding-top:6px;color:#166534;">Jadwal</td><td style="padding-top:6px;text-align:right;font-weight:700;">${escapeHtml(order.scheduled_at)}</td></tr>` : ""}
      </table>
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;margin:0 0 14px;">
      ${rowsHtml}
      ${
        Number(order.delivery_fee) > 0
          ? `<tr><td style="padding:8px 0;color:#525252;">Ongkir Estimasi</td><td style="padding:8px 0;text-align:right;font-family:'Courier New',monospace;">Rp${Number(order.delivery_fee).toLocaleString("id-ID")}</td></tr>`
          : ""
      }
      <tr>
        <td style="padding:12px 0 0;font-size:15px;font-weight:700;">Total Tagihan</td>
        <td style="padding:12px 0 0;text-align:right;font-size:16px;font-weight:800;color:#DC2626;">Rp${Number(order.total_amount).toLocaleString("id-ID")}</td>
      </tr>
    </table>
    ${order.delivery_address ? `<p style="margin:0 0 14px;font-size:12px;color:#525252;"><strong>Alamat antar:</strong> ${escapeHtml(order.delivery_address)}</p>` : ""}
    ${
      whatsappUrl
        ? `<p style="margin:0 0 8px;"><a href="${escapeHtml(whatsappUrl)}" style="display:inline-block;padding:11px 20px;border-radius:999px;background:#15803D;color:#FFFFFF;font-weight:700;text-decoration:none;">Hubungi WhatsApp Kasir</a></p>`
        : ""
    }
  `;
  const textBody = `Nota Pesanan ${order.order_code} (PIN: ${order.pickup_pin || "-"}). Mode: ${modeLabel}. Total: Rp${Number(order.total_amount).toLocaleString("id-ID")}. Status bayar: ${order.payment_status}.`;

  return dispatchEmail({
    toEmail,
    toName: order.customer_name,
    category: "order_receipt",
    subject: `Nota Pesanan ${order.order_code} • Samudera Jaya`,
    htmlBody: wrapEmailShell({
      preheader: `Nota pesanan ${order.order_code} (PIN ${order.pickup_pin || ""}) telah dicatat.`,
      badge: "NOTA PEMBELIAN",
      headline: `Pesanan ${order.order_code} Diterima`,
      bodyHtml
    }),
    textBody
  });
}

export async function sendPaymentStatusEmail({ toEmail, order, statusLabel }) {
  if (!toEmail) return null;
  const isApproved = statusLabel === "Lunas" || statusLabel === "Selesai";
  const badge = isApproved ? "STATUS PEMBAYARAN" : "INFO PESANAN";
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(order.customer_name || "Pelanggan")}</strong>,</p>
    <p style="margin:0 0 14px;">
      Pesanan Anda <strong>${escapeHtml(order.order_code)}</strong> saat ini berstatus:
      <strong style="color:${isApproved ? "#15803D" : "#B91C1C"};">${escapeHtml(statusLabel)}</strong>.
    </p>
    <div style="background:#FAFAFA;border:1px solid #E5E5E5;border-radius:12px;padding:14px 16px;font-size:13px;">
      <div><strong>PIN Pengaman:</strong> <span style="font-family:'Courier New',monospace;font-weight:700;">${escapeHtml(order.pickup_pin || "-")}</span></div>
      ${order.scheduled_at ? `<div style="margin-top:4px;"><strong>Jadwal:</strong> ${escapeHtml(order.scheduled_at)}</div>` : ""}
      <div style="margin-top:4px;"><strong>Total:</strong> Rp${Number(order.total_amount).toLocaleString("id-ID")}</div>
    </div>
  `;
  const textBody = `Update pesanan ${order.order_code}: ${statusLabel}. PIN Pengaman: ${order.pickup_pin || "-"}.`;
  return dispatchEmail({
    toEmail,
    toName: order.customer_name,
    category: isApproved ? "payment_verified" : "order_completed",
    subject: `[${statusLabel}] Pesanan ${order.order_code} • Samudera Jaya`,
    htmlBody: wrapEmailShell({
      preheader: `Pesanan ${order.order_code}: ${statusLabel}`,
      badge,
      headline: `Pesanan ${order.order_code} — ${statusLabel}`,
      bodyHtml
    }),
    textBody
  });
}

export async function sendTestEmail({ toEmail }) {
  const cfg = getAdminIntegrationsConfig();
  const bodyHtml = `
    <p style="margin:0 0 12px;">Konfigurasi email sistem <strong>Bakso &amp; Mie Ayam Samudera Jaya</strong> aktif!</p>
    <p style="margin:0 0 12px;">Desain HTML email nota pembelian, selamat datang, dan reset password sudah siap dikirim kepada pengguna maupun pengelola toko.</p>
    <div style="background:#FAFAFA;border:1px solid #E5E5E5;border-radius:10px;padding:12px;font-size:12px;color:#525252;">
      Host: <strong>${escapeHtml(cfg.smtp_host)}:${cfg.smtp_port}</strong><br/>
      Mode: <strong>${cfg.smtp_configured ? "SMTP Nyata Aktif" : "Mode Preview Lokal Gratis"}</strong>
    </div>
  `;
  return dispatchEmail({
    toEmail,
    toName: "Pengelola Samudera Jaya",
    category: "test",
    subject: "Tes Desain Email • Samudera Jaya",
    htmlBody: wrapEmailShell({
      preheader: "Tes template email Samudera Jaya berhasil.",
      badge: "TES SISTEM EMAIL",
      headline: "Koneksi & Desain Email Siap",
      bodyHtml
    }),
    textBody: "Tes desain dan pengiriman email Samudera Jaya berhasil."
  });
}
