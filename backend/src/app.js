import express from "express";
import cors from "cors";
import apiRouter from "./routes/api.js";

/**
 * Membangun instance Express app tanpa langsung mengikat port HTTP
 * agar mudah dipakai baik oleh server produksi maupun suite pengujian otomatis.
 */
export function createApp() {
  const app = express();
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN || "http://localhost:5173"
    })
  );
  app.use(express.json());
  app.use("/api/v1", apiRouter);
  return app;
}
