---
title: Samudera Jaya IndoBART Sunda
emoji: 🍜
colorFrom: red
colorTo: yellow
sdk: docker
app_port: 7860
---

# IndoBART-v2 Sunda -> Indonesia Translator (UMKM Samudera Jaya)

Layanan inferensi ringan untuk checkpoint *fine-tuned* `indobenchmark/indobart-v2` (Tim A26-CS098).

## Cara Deploy ke Hugging Face Spaces (Gratis, 16 GB RAM)
1. Buat Space baru di Hugging Face dengan **SDK: Docker**.
2. Unggah seluruh file di folder `ai-service/hf-space-indobart/` (`app.py`, `requirements.txt`, `Dockerfile`, `README.md`).
3. Ekstrak hasil `indobart-v2-sunda-samudera-jaya.zip` dari Google Colab ke subfolder `model/` di Space tersebut (berisi `config.json`, `model.safetensors`, `generation_config.json`, `sentencepiece.bpe.model`), **atau** upload checkpoint ke Hugging Face Hub lalu atur Environment Variable Space `INDOBART_MODEL_ID=<username>/<repo-model>`.
4. Setelah Space berstatus *Running*, salin URL publik endpoint-nya dan isi di `ai-service/.env`:
   ```env
   INDOBART_API_URL=https://<username>-<space-name>.hf.space/translate
   ```
