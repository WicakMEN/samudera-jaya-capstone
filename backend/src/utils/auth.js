import crypto from "node:crypto";

const DEFAULT_SECRET = "samudera-jaya-dev-secret-2026";
const TOKEN_TTL_SECONDS = 60 * 60 * 24; // 24 jam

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
 * Menerbitkan token sesi admin bertanda tangan HMAC-SHA256 dengan masa berlaku 24 jam.
 */
export function issueAdminToken(user, ttlSeconds = TOKEN_TTL_SECONDS) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: user.username,
    role: user.role || "owner",
    iat: nowSec,
    exp: nowSec + ttlSeconds
  };
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const signature = sign(payloadB64);
  return `${payloadB64}.${signature}`;
}

/**
 * Memverifikasi tanda tangan HMAC dan masa berlaku token admin.
 */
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

/**
 * Middleware proteksi rute internal Dashboard/Kasir/Inventaris/Analitik.
 */
export function requireAdminAuth(req, res, next) {
  const authHeader = String(req.headers.authorization || "");
  let token = "";
  if (authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  } else if (typeof req.query?.token === "string" && req.path === "/reports/sales/export") {
    token = req.query.token.trim();
  }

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

  req.adminUser = { username: verified.sub, role: verified.role };
  return next();
}
