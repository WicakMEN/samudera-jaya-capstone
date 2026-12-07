import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ENV_PATH = path.resolve(__dirname, "../../.env");

function maskSecret(val) {
  const s = String(val || "").trim();
  if (!s) return "";
  if (s.length <= 8) return "••••" + s.slice(-2);
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

export function persistBackendEnv(updates = {}) {
  const keys = Object.keys(updates);
  if (keys.length === 0) return;

  let lines = [];
  if (fs.existsSync(BACKEND_ENV_PATH)) {
    lines = fs.readFileSync(BACKEND_ENV_PATH, "utf8").split(/\r?\n/);
  }

  const remaining = { ...updates };
  const nextLines = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !line.includes("=")) {
      if (line !== "" || nextLines.length > 0) nextLines.push(line);
      continue;
    }
    const idx = line.indexOf("=");
    const key = line.slice(0, idx).trim();
    if (Object.prototype.hasOwnProperty.call(remaining, key)) {
      const nextVal = String(remaining[key] ?? "").replace(/[\r\n]/g, "");
      nextLines.push(`${key}=${nextVal}`);
      process.env[key] = nextVal;
      delete remaining[key];
    } else {
      nextLines.push(line);
    }
  }

  for (const [key, val] of Object.entries(remaining)) {
    const nextVal = String(val ?? "").replace(/[\r\n]/g, "");
    nextLines.push(`${key}=${nextVal}`);
    process.env[key] = nextVal;
  }

  fs.writeFileSync(BACKEND_ENV_PATH, `${nextLines.join("\n").replace(/\n+$/, "")}\n`, "utf8");
}

export function getPublicAuthConfig() {
  const googleClientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  const smtpUser = String(process.env.SMTP_USER || "").trim();
  const smtpPass = String(process.env.SMTP_PASS || "").trim();
  const smtpHost = String(process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpConfigured = Boolean(smtpUser && smtpPass && smtpHost);

  return {
    auth_optional_for_buyers: true,
    google_enabled: Boolean(googleClientId),
    google_client_id: googleClientId,
    smtp_configured: smtpConfigured,
    smtp_host: smtpHost,
    smtp_port: Number.isFinite(smtpPort) ? smtpPort : 587,
    free_tier_note:
      "100% Gratis: Auth database memakai crypto.scrypt Node.js; Email gratis pakai Gmail App Password (500/hari) atau preview outbox lokal; Google Login gratis memakai Google Cloud OAuth Client ID."
  };
}

export function getAdminIntegrationsConfig() {
  const pub = getPublicAuthConfig();
  const smtpPass = String(process.env.SMTP_PASS || "").trim();
  return {
    ...pub,
    smtp_user: String(process.env.SMTP_USER || "").trim(),
    has_smtp_pass: Boolean(smtpPass),
    smtp_pass_masked: maskSecret(smtpPass),
    smtp_from_name: String(process.env.SMTP_FROM_NAME || "Bakso Samudera Jaya").trim(),
    smtp_from_email: String(process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || "noreply@samuderajaya.id").trim(),
    public_app_url: String(process.env.PUBLIC_APP_URL || "http://localhost:5173").trim(),
    admin_email: String(process.env.ADMIN_EMAIL || "admin@samuderajaya.id").trim()
  };
}
