import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import apiRouter from "./routes/api.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_UPLOADS_DIR = path.resolve(__dirname, "../uploads");
export const UPLOADS_DIR = process.env.VERCEL
  ? path.resolve("/tmp/samudera-jaya-uploads")
  : REPO_UPLOADS_DIR;

function parseAllowedOrigins() {
  const raw = process.env.CORS_ORIGIN || "http://localhost:5173,http://127.0.0.1:5173";
  const list = raw
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  const pubUrl = (process.env.PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  if (pubUrl && !list.includes(pubUrl)) {
    list.push(pubUrl);
  }
  return list;
}

function isOriginAllowed(origin, allowedOrigins) {
  if (!origin) return true;
  const clean = origin.replace(/\/+$/, "");
  if (allowedOrigins.includes("*") || allowedOrigins.includes(clean)) return true;
  if (process.env.VERCEL && /^https:\/\/samudera-jaya-capstone(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(clean)) {
    return true;
  }
  return false;
}

/**
 * Membangun instance Express app tanpa langsung mengikat port HTTP
 * agar mudah dipakai baik oleh server produksi maupun suite pengujian otomatis.
 */
export function createApp() {
  const app = express();
  const allowedOrigins = parseAllowedOrigins();

  app.use(
    cors({
      origin(origin, callback) {
        if (isOriginAllowed(origin, allowedOrigins)) {
          return callback(null, true);
        }
        return callback(null, false);
      }
    })
  );

  // Catat durasi eksekusi setiap request di header X-Response-Time untuk observabilitas performa
  app.use((_req, res, next) => {
    const startNs = process.hrtime.bigint();
    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = (...args) => {
      if (!res.headersSent) {
        const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        res.setHeader("X-Response-Time", `${elapsedMs.toFixed(2)}ms`);
      }
      return origWriteHead(...args);
    };
    next();
  });

  fs.mkdirSync(path.join(UPLOADS_DIR, "menus"), { recursive: true });
  app.use(express.json({ limit: "2mb" }));
  app.use("/uploads", express.static(UPLOADS_DIR, { maxAge: "1d" }));
  app.use("/api/v1", apiRouter);
  return app;
}
