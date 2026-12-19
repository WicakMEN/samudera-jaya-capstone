"""Layanan Speech-to-Text (STT) server-side sebagai fallback jika browser/webview
tidak mendukung Web Speech API (mis. Electron/embedded browser atau Firefox/Safari).
Mendukung Groq Whisper API dan Google Gemini Multimodal Audio dengan failover multi-key.
"""

import base64
import os
from typing import Any, Dict

import httpx

from app.gemini_keys import get_gemini_api_keys

MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_AUDIO_MIMES = {
    "audio/webm",
    "audio/ogg",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/aac",
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
    "audio/flac",
    "video/webm",
    "video/mp4",
}

_SILENCE_MARKERS = {"", "kosong", "[kosong]", "(kosong)", "-", "...", "tidak ada suara", "hening"}


class AudioValidationError(ValueError):
    """Error validasi file audio yang diunggah."""


class STTNotConfiguredError(RuntimeError):
    """Tidak ada API key STT provider (GROQ_API_KEY / GEMINI_API_KEY) yang terkonfigurasi."""


class STTUpstreamError(RuntimeError):
    """Kegagalan memproses transkripsi audio di provider upstream."""


def validate_audio_upload(audio_bytes: bytes, mime_type: str = "audio/webm") -> str:
    if not audio_bytes:
        raise AudioValidationError("Rekaman suara kosong.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise AudioValidationError("Ukuran rekaman suara melebihi batas 10 MB.")
    clean_mime = (mime_type or "audio/webm").split(";")[0].strip().lower()
    if clean_mime not in ALLOWED_AUDIO_MIMES:
        raise AudioValidationError(
            "Format audio tidak didukung. Gunakan WebM, OGG, MP4, M4A, AAC, MP3, WAV, atau FLAC."
        )
    if clean_mime == "video/webm":
        return "audio/webm"
    if clean_mime in ("video/mp4", "audio/m4a", "audio/x-m4a"):
        return "audio/mp4"
    if clean_mime == "audio/x-wav":
        return "audio/wav"
    if clean_mime == "audio/mp3":
        return "audio/mpeg"
    return clean_mime


def _mime_to_ext(mime_type: str) -> str:
    mapping = {
        "audio/webm": "webm",
        "audio/ogg": "ogg",
        "audio/mp4": "mp4",
        "audio/aac": "aac",
        "audio/mpeg": "mp3",
        "audio/wav": "wav",
        "audio/flac": "flac",
    }
    return mapping.get(mime_type, "webm")


async def _transcribe_with_groq(audio_bytes: bytes, mime_type: str, api_key: str) -> Dict[str, Any]:
    model = os.getenv("GROQ_STT_MODEL", "whisper-large-v3-turbo").strip() or "whisper-large-v3-turbo"
    ext = _mime_to_ext(mime_type)
    url = "https://api.groq.com/openai/v1/audio/transcriptions"
    headers = {"Authorization": f"Bearer {api_key}"}

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            url,
            headers=headers,
            files={"file": (f"voice.{ext}", audio_bytes, mime_type)},
            data={"model": model, "language": "id", "response_format": "json"},
        )
    if resp.status_code >= 400:
        raise STTUpstreamError(f"Groq Whisper mengembalikan HTTP {resp.status_code}.")
    payload = resp.json()
    text = str(payload.get("text") or "").strip()
    if not text:
        raise STTUpstreamError("Rekaman suara tidak menghasilkan teks.")
    return {"text": text, "provider": "groq_whisper"}


async def _transcribe_with_gemini_key(audio_bytes: bytes, mime_type: str, api_key: str) -> Dict[str, Any]:
    model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    b64_data = base64.b64encode(audio_bytes).decode("utf-8")

    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "text": (
                            "Transkripsikan ucapan manusia di rekaman audio bahasa Indonesia/Sunda ini "
                            "secara persis menjadi teks satu baris tanpa komentar atau format tambahan. "
                            "JANGAN mengarang atau menebak kata. Jika rekaman hening, hanya suara bising, "
                            "atau tidak ada ucapan yang jelas, balas tepat satu kata: KOSONG"
                        )
                    },
                    {"inline_data": {"mime_type": mime_type, "data": b64_data}},
                ]
            }
        ],
        "generationConfig": {"temperature": 0.0},
    }
    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(url, headers=headers, json=payload)
    if resp.status_code >= 400:
        raise STTUpstreamError(f"Gemini Audio mengembalikan HTTP {resp.status_code}.")
    data = resp.json()
    parts = (data.get("candidates") or [{}])[0].get("content", {}).get("parts", [])
    raw_text = next(
        (p.get("text", "") for p in reversed(parts) if not p.get("thought") and p.get("text")),
        parts[0].get("text", "") if parts else "",
    )
    text = str(raw_text).strip()
    if text.lower().strip(".!,") in _SILENCE_MARKERS:
        raise AudioValidationError("Suara tidak terdengar jelas. Dekatkan mikrofon lalu coba ucapkan lagi.")
    return {"text": text, "provider": "gemini_audio"}


async def _transcribe_with_gemini(audio_bytes: bytes, mime_type: str, gemini_keys) -> Dict[str, Any]:
    last_exc: Exception | None = None
    for api_key in gemini_keys:
        try:
            return await _transcribe_with_gemini_key(audio_bytes, mime_type, api_key)
        except AudioValidationError:
            raise
        except (STTUpstreamError, httpx.HTTPError) as exc:
            last_exc = exc
            continue
    raise STTUpstreamError(str(last_exc) if last_exc else "Gagal mentranskripsikan suara via Gemini Audio.")


async def transcribe_audio(audio_bytes: bytes, mime_type: str = "audio/webm") -> Dict[str, Any]:
    clean_mime = validate_audio_upload(audio_bytes, mime_type)
    preference = os.getenv("AI_PROVIDER_PREFERENCE", "auto").strip().lower() or "auto"
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    gemini_keys = get_gemini_api_keys()

    if preference == "local_only":
        raise STTNotConfiguredError(
            "Mode AI disetel ke Lokal Saja (local_only). Ubah provider ke Auto, Gemini, atau Groq di Pengaturan AI."
        )

    if preference == "gemini":
        if not gemini_keys:
            raise STTNotConfiguredError("Provider STT disetel ke Gemini, namun GEMINI_API_KEY belum diisi.")
        return await _transcribe_with_gemini(audio_bytes, clean_mime, gemini_keys)

    if preference == "groq":
        if not groq_key:
            raise STTNotConfiguredError("Provider STT disetel ke Groq, namun GROQ_API_KEY belum diisi.")
        return await _transcribe_with_groq(audio_bytes, clean_mime, groq_key)

    if not groq_key and not gemini_keys:
        raise STTNotConfiguredError(
            "GROQ_API_KEY atau GEMINI_API_KEY belum diisi di ai-service/.env untuk transkripsi suara server-side."
        )

    if groq_key:
        try:
            return await _transcribe_with_groq(audio_bytes, clean_mime, groq_key)
        except STTUpstreamError:
            if gemini_keys:
                return await _transcribe_with_gemini(audio_bytes, clean_mime, gemini_keys)
            raise

    return await _transcribe_with_gemini(audio_bytes, clean_mime, gemini_keys)
