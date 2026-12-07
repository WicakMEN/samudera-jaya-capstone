import dotenv from "dotenv";
import { createApp } from "./app.js";
import { initDb } from "./db/index.js";

dotenv.config();

const app = createApp();
const PORT = process.env.PORT || 3000;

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
