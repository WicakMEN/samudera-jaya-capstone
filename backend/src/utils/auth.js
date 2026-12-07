import crypto from "node:crypto";

const DEFAULT_SECRET = "samudera-jaya-dev-secret-2026";
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 hari agar nyaman tanpa sering login ulang
const ADMIN_ROLES = new Set(["owner", "admin", "staff"]);

function getAuthSecret() {
  return process.env.AUTH_SECRET || DEFAULT_SECRET;
}

function toBase64Url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function fromBase64Url(str) {
  const padded = str.replaceAll("-", "+").replaceAll("_", "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64");
}

function sign(payloadB64) {
  return toBase64Url(
    crypto.createHmac("sha256", getAuthSecret()).update(payloadB64).digest()
  );
}

/**
 * Hash password memakai Node built-in scrypt (gratis & aman tanpa dependensi eksternal).
 */
export function hashPassword(password) {
  const clean = String(password || "");
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(clean, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!password || !storedHash || !String(storedHash).includes(":")) return false;
  const [salt, keyHex] = String(storedHash).split(":");
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derived = crypto.scryptSync(String(password), salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function sha256Hex(raw) {
  return crypto.createHash("sha256").update(String(raw || "")).digest("hex");
}

/**
 * Menerbitkan token sesi HMAC-SHA256 untuk Pemilik/Kasir maupun Pelanggan opsional.
 */
export function issueAdminToken(user, ttlSeconds = TOKEN_TTL_SECONDS) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    uid: user.id ? Number(user.id) : null,
    sub: user.username || user.email || String(user.id || "user"),
    email: user.email || "",
    name: user.name || user.username || "Pengguna",
    role: user.role || "owner",
    iat: nowSec,
    exp: nowSec + ttlSeconds
  };
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const signature = sign(payloadB64);
  return `${payloadB64}.${signature}`;
}

export const issueUserToken = issueAdminToken;

export function verifyAdminToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  const expectedSig = sign(payloadB64);

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(payloadB64).toString("utf8"));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp <= nowSec) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractToken(req) {
  const authHeader = String(req.headers.authorization || "");
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.query?.token === "string" && req.path === "/reports/sales/export") {
    return req.query.token.trim();
  }
  return "";
}

/**
 * Opsional: menyematkan req.authUser jika ada token valid, tetapi membiarkan tamu lewat.
 */
export function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  const verified = token ? verifyAdminToken(token) : null;
  if (verified) {
    req.authUser = {
      id: verified.uid || null,
      username: verified.sub,
      email: verified.email || "",
      name: verified.name || verified.sub,
      role: verified.role || "customer"
    };
  } else {
    req.authUser = null;
  }
  return next();
}

/**
 * Wajib login (Pemilik, Kasir, maupun Pembeli yang punya akun).
 */
export function requireAuth(req, res, next) {
  const token = extractToken(req);
  const verified = verifyAdminToken(token);
  if (!verified) {
    return res.status(401).json({
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Silakan masuk ke akun Anda terlebih dahulu.",
        details: []
      }
    });
  }
  req.authUser = {
    id: verified.uid || null,
    username: verified.sub,
    email: verified.email || "",
    name: verified.name || verified.sub,
    role: verified.role || "customer"
  };
  return next();
}

/**
 * Proteksi rute internal Dashboard/Kasir/Inventaris/Analitik (khusus owner/staff).
 */
export function requireAdminAuth(req, res, next) {
  const token = extractToken(req);
  const verified = verifyAdminToken(token);
  if (!verified) {
    return res.status(401).json({
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Sesi admin tidak valid atau sudah berakhir. Silakan login kembali.",
        details: []
      }
    });
  }
  if (!ADMIN_ROLES.has(String(verified.role || "").toLowerCase())) {
    return res.status(403).json({
      success: false,
      error: {
        code: "FORBIDDEN",
        message: "Akses khusus Pemilik / Kasir Samudera Jaya.",
        details: []
      }
    });
  }

  req.adminUser = {
    id: verified.uid || null,
    username: verified.sub,
    email: verified.email || "",
    role: verified.role
  };
  return next();
}
