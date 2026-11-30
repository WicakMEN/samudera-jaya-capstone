import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import apiRouter from "./routes/api.js";
import { initDb } from "./db/index.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:5173"
  })
);
app.use(express.json());

app.use("/api/v1", apiRouter);

initDb()
  .then((enabled) => {
    console.log(`[Samudera Jaya Backend] Database mode: ${enabled ? "PostgreSQL" : "in-memory mock"}`);
    app.listen(PORT, () => {
      console.log(`[Samudera Jaya Backend] berjalan di http://localhost:${PORT}/api/v1`);
    });
  })
  .catch((err) => {
    console.error("[Samudera Jaya Backend] Gagal inisialisasi database:", err);
    process.exit(1);
  });
