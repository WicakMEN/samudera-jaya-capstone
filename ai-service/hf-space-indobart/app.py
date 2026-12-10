"""Microservice FastAPI khusus hosting model IndoBART-v2 (Sunda -> Indonesia) di Hugging Face Spaces."""

import os
from pathlib import Path
from typing import Optional

import sentencepiece as spm
import torch
from fastapi import FastAPI, HTTPException
from huggingface_hub import hf_hub_download
from pydantic import BaseModel
from transformers import MBartForConditionalGeneration

SUN_ID = 40001
IND_ID = 40002
BOS_ID = 0
PAD_ID = 1
EOS_ID = 2
MAX_SRC_LEN = 128

SPECIAL_IDS = {0, 1, 2, 3, 40000, 40001, 40002, 40003}


class IndoBARTSentencePieceTokenizer:
    """Wrapper SentencePiece murni kompatibel dengan transformers 5.x tanpa indobenchmark-toolkit."""

    def __init__(self, vocab_file: str):
        self.sp = spm.SentencePieceProcessor(model_file=str(vocab_file))

    def encode_src(self, text: str):
        ids = self.sp.encode(str(text).lower(), out_type=int)[: MAX_SRC_LEN - 3]
        return [BOS_ID] + ids + [EOS_ID, SUN_ID]

    def decode(self, token_ids) -> str:
        limit = self.sp.get_piece_size()
        clean = [int(t) for t in token_ids if 0 <= int(t) < limit and int(t) not in SPECIAL_IDS]
        return self.sp.decode(clean).strip()


def _resolve_model_source() -> str:
    env_path = os.getenv("INDOBART_MODEL_PATH", "").strip()
    if env_path and Path(env_path).exists():
        return env_path
    if Path("./model/config.json").exists():
        return "./model"
    return os.getenv("INDOBART_MODEL_ID", "indobenchmark/indobart-v2").strip() or "indobenchmark/indobart-v2"


MODEL_SOURCE = _resolve_model_source()
VOCAB_FILE = (
    str(Path(MODEL_SOURCE) / "sentencepiece.bpe.model")
    if (Path(MODEL_SOURCE) / "sentencepiece.bpe.model").exists()
    else hf_hub_download(repo_id="indobenchmark/indobart-v2", filename="sentencepiece.bpe.model")
)

tokenizer = IndoBARTSentencePieceTokenizer(VOCAB_FILE)
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
model = MBartForConditionalGeneration.from_pretrained(MODEL_SOURCE).to(device)
model.eval()
model.config.decoder_start_token_id = IND_ID
if hasattr(model.config, "_get_generation_parameters"):
    for key in list(model.config._get_generation_parameters().keys()):
        setattr(model.config, key, None)
model.generation_config.decoder_start_token_id = IND_ID
model.generation_config.forced_bos_token_id = None
model.generation_config.max_length = None
model.generation_config.bos_token_id = BOS_ID
model.generation_config.eos_token_id = EOS_ID
model.generation_config.pad_token_id = PAD_ID

app = FastAPI(title="Samudera Jaya IndoBART Sunda Translator", version="1.0.0")


class TranslateRequest(BaseModel):
    text: str
    max_new_tokens: Optional[int] = 96


@app.get("/health")
def health():
    return {"status": "ok", "model": MODEL_SOURCE, "device": str(device)}


@app.post("/translate")
def translate(payload: TranslateRequest):
    clean = (payload.text or "").strip()
    if not clean:
        raise HTTPException(status_code=422, detail="Parameter 'text' tidak boleh kosong.")
    if len(clean) > 512:
        raise HTTPException(status_code=422, detail="Panjang teks maksimal 512 karakter.")

    encoded = tokenizer.encode_src(clean)
    input_ids = torch.tensor([encoded], dtype=torch.long, device=device)
    attention_mask = torch.ones_like(input_ids)
    max_tokens = max(16, min(128, int(payload.max_new_tokens or 96)))

    with torch.no_grad():
        gen_ids = model.generate(
            input_ids=input_ids,
            attention_mask=attention_mask,
            decoder_start_token_id=IND_ID,
            forced_bos_token_id=None,
            eos_token_id=EOS_ID,
            max_new_tokens=max_tokens,
            num_beams=4,
            early_stopping=True,
        )
    return {"translated_text": tokenizer.decode(gen_ids[0]), "model": MODEL_SOURCE}
