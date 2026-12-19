"""FastAPI AI Restock Service — UMKM Samudera Jaya (Tim A26-CS098).
Menyajikan endpoint /api/v1/ai/health dan /api/v1/ai/restock-parse sesuai docs/API_CONTRACT.md.
"""

import os
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import json
import time

import httpx
from app.chat_service import process_chat_turn
from app.gemini_keys import get_gemini_api_keys
from app.guardrails import (
    has_non_restock_pattern,
    is_model_loaded,
    load_intent_model,
    validate_restock_request,
)
from app.nlp_extractor import (
    INGREDIENT_ALIASES,
    extract_restock_with_warnings,
    get_known_ingredients_summary,
    normalize_item,
    sanitize_restock_item_name,
)
from app.ocr_service import (
    ImageValidationError,
    OCRNotConfiguredError,
    OCRRateLimitError,
    OCRUpstreamError,
    parse_receipt_image,
    parse_restock_text_with_llm,
)
from app.runtime_store import (
    append_ai_log,
    clear_ai_logs,
    clear_chat_pending_draft,
    clear_chat_session,
    get_ai_logs,
    get_ai_settings,
    get_chat_session,
    update_ai_settings,
)
from app.speech_service import (
    AudioValidationError,
    STTNotConfiguredError,
    STTUpstreamError,
    transcribe_audio,
)
from app.sunda_service import get_indobart_api_url, maybe_translate_sunda

load_dotenv()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Preload model NLP saat startup agar request pertama bebas cold-start latency
    load_intent_model()
    yield


app = FastAPI(
    title="Samudera Jaya AI Restock Service",
    version="0.2.0",
    description="Layanan NLP Ekstraksi Entitas, OCR Nota Belanja (Vision + Fallback), & Guardrails (Tim A26-CS098)",
    lifespan=lifespan,
    redirect_slashes=False,
)

origins = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _error_response(
    status_code: int,
    code: str,
    message: str,
    details: Optional[Dict[str, Any]] = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"success": False, "error": {"code": code, "message": message, "details": details or {}}},
    )


def _detect_llm_provider() -> str:
    has_gemini = bool(get_gemini_api_keys())
    has_groq = bool(os.getenv("GROQ_API_KEY", "").strip())
    if has_gemini and has_groq:
        return "gemini+groq"
    if has_gemini:
        return "gemini"
    if has_groq:
        return "groq"
    return "local_nlp_only"


def _merge_warnings(*warning_lists: List[str]) -> List[str]:
    merged: List[str] = []
    for warn_list in warning_lists:
        for warn in warn_list:
            if warn and warn not in merged:
                merged.append(warn)
    return merged


@app.get("/")
@app.get("/api/v1/ai/health")
def health_check():
    settings = get_ai_settings()
    gkeys = get_gemini_api_keys()
    return {
        "success": True,
        "message": "FastAPI AI Restock Service is running",
        "data": {
            "status": "ok",
            "nlp_model_loaded": is_model_loaded(),
            "llm_provider": _detect_llm_provider(),
            "provider_preference": settings.get("provider_preference", "auto"),
            "gemini_model": settings.get("gemini_model", ""),
            "has_gemini_key": bool(gkeys),
            "gemini_keys_count": len(gkeys),
            "has_groq_key": settings.get("has_groq_key", False),
            "has_indobart_url": bool(get_indobart_api_url()),
            "supported_ingredients_count": len(get_known_ingredients_summary()),
        },
    }


@app.post("/api/v1/ai/restock-parse")
async def restock_parse(request: Request):
    t0 = time.perf_counter()
    is_multipart = "multipart/form-data" in (request.headers.get("content-type") or "")
    result = await _restock_parse_core(request)
    latency_ms = (time.perf_counter() - t0) * 1000.0
    if isinstance(result, JSONResponse):
        try:
            body = json.loads(result.body.decode("utf-8"))
        except Exception:
            body = {}
        err = body.get("error") or {}
        code = str(err.get("code") or "ERROR")
        status = "guardrail_blocked" if code == "OUT_OF_CONTEXT_OR_INVALID" else "error"
        append_ai_log(
            action="ocr_receipt" if is_multipart else "restock_parse",
            status=status,
            intent=str((err.get("details") or {}).get("intent") or ""),
            latency_ms=latency_ms,
            summary=str(err.get("message") or code)[:180],
        )
        return result

    data = result.get("data") or {}
    items = data.get("items") or []
    raw_preview = str(data.get("raw_extracted_text") or "")
    append_ai_log(
        action="ocr_receipt" if is_multipart else "restock_parse",
        status="success",
        input_preview=raw_preview[:120],
        intent=str(data.get("intent") or "restock_record"),
        model_used=str(data.get("model_used") or ""),
        latency_ms=latency_ms,
        items_count=len(items),
        summary=f"Berhasil mengekstrak {len(items)} item belanja.",
    )
    return result


async def _restock_parse_core(request: Request):
    content_type = request.headers.get("content-type", "")
    raw_text = ""
    validation_text = ""
    source = "text"
    model_used = "custom_nlp_v2"
    extracted_items: List[Dict[str, Any]] = []
    extraction_warnings: List[str] = []

    if "multipart/form-data" in content_type:
        form = await request.form()
        note_text = str(form.get("text") or "").strip()
        image = form.get("image")

        image_bytes = b""
        if image is not None and hasattr(image, "read"):
            image_bytes = await image.read()

        if image_bytes:
            image_mime = getattr(image, "content_type", "image/jpeg") or "image/jpeg"
            try:
                ocr_result = await parse_receipt_image(image_bytes, image_mime)
            except ImageValidationError as exc:
                return _error_response(
                    422,
                    "INVALID_IMAGE",
                    str(exc),
                    {"is_valid_context": False, "requires_manual_fallback": True},
                )
            except OCRNotConfiguredError as exc:
                return _error_response(
                    422,
                    "OCR_NOT_CONFIGURED",
                    str(exc),
                    {"requires_manual_fallback": True},
                )
            except OCRRateLimitError as exc:
                return _error_response(
                    429,
                    "OCR_RATE_LIMITED",
                    f"{exc} Gunakan input teks lokal atau formulir restock manual.",
                    {"requires_manual_fallback": True},
                )
            except OCRUpstreamError as exc:
                return _error_response(
                    502,
                    "OCR_UPSTREAM_ERROR",
                    f"Gagal memproses foto nota via Vision API: {exc}",
                    {"requires_manual_fallback": True},
                )

            if not ocr_result.get("is_receipt"):
                reason = ocr_result.get("reason") or "Foto yang diunggah tidak terdeteksi sebagai nota belanja bahan baku kuliner."
                return _error_response(
                    422,
                    "OUT_OF_CONTEXT_OR_INVALID",
                    reason,
                    {"is_valid_context": False, "intent": "out_of_scope", "requires_manual_fallback": True},
                )

            extraction_warnings.extend(ocr_result.get("warnings") or [])
            for raw_item in ocr_result.get("items") or []:
                norm_item, item_warns = normalize_item(
                    raw_name=raw_item["raw_name"],
                    raw_qty=raw_item["quantity"],
                    raw_unit=raw_item["unit"],
                    confidence=raw_item.get("confidence", 0.9),
                )
                extracted_items.append(norm_item)
                extraction_warnings.extend(item_warns)

            source = "ocr"
            raw_text = ocr_result.get("raw_text") or ", ".join(
                f"{it['raw_name']} {it['quantity']} {it['unit']}" for it in extracted_items
            )
            model_used = f"custom_nlp_v2+{ocr_result['provider']}"

            if note_text:
                if has_non_restock_pattern(note_text):
                    return _error_response(
                        422,
                        "OUT_OF_CONTEXT_OR_INVALID",
                        "Catatan tambahan di luar konteks pencatatan stok/belanja bahan baku kuliner.",
                        {"is_valid_context": False, "intent": "out_of_scope", "requires_manual_fallback": True},
                    )
                source = "hybrid"
                validation_text = note_text
                note_items, note_warns = extract_restock_with_warnings(note_text)
                existing_keys = {
                    (it["matched_ingredient_name"], it["normalized_quantity"], it["normalized_unit"])
                    for it in extracted_items
                }
                for item in note_items:
                    key = (item["matched_ingredient_name"], item["normalized_quantity"], item["normalized_unit"])
                    if key not in existing_keys:
                        extracted_items.append(item)
                        existing_keys.add(key)
                extraction_warnings.extend(note_warns)
                raw_text = f"{raw_text} | Catatan: {note_text}".strip(" |")
        else:
            raw_text = note_text
            validation_text = note_text
            extracted_items, extraction_warnings = extract_restock_with_warnings(raw_text)
    else:
        try:
            body: Optional[dict] = await request.json()
        except Exception:
            body = {}
        raw_text = str((body or {}).get("text") or "").strip()
        if raw_text:
            sunda_res = await maybe_translate_sunda(raw_text)
            if sunda_res["translated"]:
                raw_text = sunda_res["text"]
                model_used = f"{model_used}+{sunda_res['provider']}"
        validation_text = raw_text
        extracted_items, extraction_warnings = extract_restock_with_warnings(raw_text)

    # Jika regex lokal belum menemukan item, namun input lolos guardrails awal (bukan pola out-of-context & bukan out_of_scope),
    # gunakan LLM text fallback (jika API key tersedia) untuk kalimat percakapan/STT yang bebas.
    if source == "text" and raw_text and not extracted_items and not has_non_restock_pattern(raw_text):
        model = load_intent_model()
        predicted = str(model.predict([raw_text])[0]) if model is not None else "restock_inventaris"
        if predicted != "out_of_scope":
            llm_text_result = await parse_restock_text_with_llm(raw_text)
            if llm_text_result and llm_text_result.get("is_receipt") and llm_text_result.get("items"):
                for raw_item in llm_text_result["items"]:
                    raw_item_name = str(raw_item.get("raw_name") or "").strip()
                    if not raw_item_name:
                        continue
                    if raw_item_name.lower() not in INGREDIENT_ALIASES:
                        raw_item_name = sanitize_restock_item_name(raw_item_name)
                        if not raw_item_name:
                            continue
                    norm_item, item_warns = normalize_item(
                        raw_name=raw_item_name,
                        raw_qty=raw_item["quantity"],
                        raw_unit=raw_item["unit"],
                        confidence=raw_item.get("confidence", 0.9),
                    )
                    extracted_items.append(norm_item)
                    extraction_warnings.extend(item_warns)
                extraction_warnings.extend(llm_text_result.get("warnings") or [])
                model_used = f"custom_nlp_v2+{llm_text_result['provider']}"

    is_valid, intent, error_message, guardrail_warnings = validate_restock_request(
        validation_text, extracted_items, source=source
    )

    if not is_valid:
        return _error_response(
            422,
            "OUT_OF_CONTEXT_OR_INVALID",
            error_message or "Input di luar konteks pencatatan stok bahan baku.",
            {
                "is_valid_context": False,
                "intent": intent,
                "requires_manual_fallback": source != "text",
            },
        )

    return {
        "success": True,
        "message": "Ekstraksi restock berhasil",
        "data": {
            "is_valid_context": True,
            "intent": intent,
            "requires_confirmation": True,
            "raw_extracted_text": raw_text,
            "items": extracted_items,
            "warnings": _merge_warnings(extraction_warnings, guardrail_warnings),
            "model_used": model_used,
        },
    }


@app.post("/api/v1/ai/transcribe")
async def transcribe_voice(request: Request):
    t0 = time.perf_counter()
    content_type = request.headers.get("content-type", "")
    if "multipart/form-data" not in content_type:
        append_ai_log(
            action="voice_stt",
            status="error",
            latency_ms=(time.perf_counter() - t0) * 1000.0,
            summary="Request tanpa multipart/form-data",
        )
        return _error_response(400, "INVALID_REQUEST", "Gunakan multipart/form-data dengan field 'audio'.")

    form = await request.form()
    audio = form.get("audio")
    audio_bytes = await audio.read() if audio is not None and hasattr(audio, "read") else b""
    audio_mime = getattr(audio, "content_type", "audio/webm") or "audio/webm"

    try:
        result = await transcribe_audio(audio_bytes, audio_mime)
    except AudioValidationError as exc:
        append_ai_log(
            action="voice_stt",
            status="error",
            latency_ms=(time.perf_counter() - t0) * 1000.0,
            summary=str(exc)[:180],
        )
        return _error_response(422, "INVALID_AUDIO", str(exc))
    except STTNotConfiguredError as exc:
        append_ai_log(
            action="voice_stt",
            status="error",
            latency_ms=(time.perf_counter() - t0) * 1000.0,
            summary=str(exc)[:180],
        )
        return _error_response(422, "STT_NOT_CONFIGURED", str(exc), {"requires_manual_fallback": True})
    except STTUpstreamError as exc:
        append_ai_log(
            action="voice_stt",
            status="error",
            latency_ms=(time.perf_counter() - t0) * 1000.0,
            summary=str(exc)[:180],
        )
        return _error_response(502, "STT_UPSTREAM_ERROR", str(exc))

    latency_ms = (time.perf_counter() - t0) * 1000.0
    append_ai_log(
        action="voice_stt",
        status="success",
        input_preview=str(result.get("text") or "")[:120],
        intent="voice_transcription",
        model_used=str(result.get("provider") or "stt"),
        latency_ms=latency_ms,
        summary="Transkripsi suara ke teks berhasil.",
    )
    return {
        "success": True,
        "message": "Transkripsi suara berhasil",
        "data": result,
    }


@app.post("/api/v1/ai/chat")
async def ai_chat(request: Request):
    t0 = time.perf_counter()
    content_type = request.headers.get("content-type", "")
    session_id = "default"
    message = ""
    inventory_context: Dict[str, Any] = {}
    image_bytes = b""
    image_mime = "image/jpeg"

    if "multipart/form-data" in content_type:
        form = await request.form()
        session_id = str(form.get("session_id") or "default").strip() or "default"
        message = str(form.get("message") or "").strip()
        raw_ctx = str(form.get("inventory_context") or "").strip()
        if raw_ctx:
            try:
                parsed_ctx = json.loads(raw_ctx)
                if isinstance(parsed_ctx, dict):
                    inventory_context = parsed_ctx
            except Exception:
                inventory_context = {}
        image = form.get("image")
        if image is not None and hasattr(image, "read"):
            image_bytes = await image.read()
            image_mime = getattr(image, "content_type", "image/jpeg") or "image/jpeg"
    else:
        try:
            body = await request.json()
        except Exception:
            return _error_response(400, "INVALID_JSON", "Body request harus berformat JSON atau multipart/form-data.")
        if not isinstance(body, dict):
            return _error_response(400, "INVALID_REQUEST", "Payload JSON harus berupa object.")
        session_id = str(body.get("session_id") or "default").strip() or "default"
        message = str(body.get("message") or "").strip()
        raw_ctx = body.get("inventory_context")
        if isinstance(raw_ctx, dict):
            inventory_context = raw_ctx

    outcome = await process_chat_turn(
        session_id=session_id,
        message=message,
        inventory_context=inventory_context,
        image_bytes=image_bytes,
        image_mime=image_mime,
    )

    if outcome.get("status_code") != 200:
        err = outcome.get("error") or {}
        code = str(err.get("code") or "CHAT_ERROR")
        return _error_response(
            int(outcome.get("status_code") or 422),
            code,
            str(err.get("message") or "Gagal memproses pesan AI."),
            err.get("details") or {},
        )

    return {
        "success": True,
        "message": "Chat AI berhasil diproses",
        "data": outcome["data"],
    }


@app.get("/api/v1/ai/chat/{session_id}")
def get_chat_session_state(session_id: str):
    return {
        "success": True,
        "data": get_chat_session(session_id),
    }


@app.delete("/api/v1/ai/chat/{session_id}")
def delete_chat_session_state(session_id: str):
    session = clear_chat_session(session_id)
    append_ai_log(
        action="chat",
        status="success",
        intent="reset_session",
        summary=f"Reset sesi dan memori chat '{session_id}'.",
    )
    return {
        "success": True,
        "message": "Riwayat dan memori chat berhasil direset",
        "data": session,
    }


@app.delete("/api/v1/ai/chat/{session_id}/draft")
def delete_chat_pending_draft_state(session_id: str):
    session = clear_chat_pending_draft(session_id)
    append_ai_log(
        action="chat",
        status="success",
        intent="clear_draft",
        summary=f"Draf pending sesi '{session_id}' dikosongkan.",
    )
    return {
        "success": True,
        "message": "Draf tertunda berhasil dikosongkan",
        "data": session,
    }


@app.get("/api/v1/ai/logs")
def list_ai_logs(limit: int = 50):
    bounded = max(1, min(int(limit or 50), 200))
    return {
        "success": True,
        "data": {
            "logs": get_ai_logs(limit=bounded),
        },
    }


@app.delete("/api/v1/ai/logs")
def reset_ai_logs():
    clear_ai_logs()
    return {
        "success": True,
        "message": "Log aktivitas AI berhasil dibersihkan",
        "data": {"cleared": True},
    }


@app.get("/api/v1/ai/settings")
def read_ai_settings():
    return {
        "success": True,
        "data": get_ai_settings(),
    }


@app.patch("/api/v1/ai/settings")
async def save_ai_settings(request: Request):
    try:
        payload = await request.json()
    except Exception:
        return _error_response(400, "INVALID_JSON", "Payload pengaturan harus berupa JSON object.")

    if not isinstance(payload, dict):
        return _error_response(400, "INVALID_REQUEST", "Payload pengaturan harus berupa JSON object.")

    updated = update_ai_settings(payload, persist=True)
    append_ai_log(
        action="settings_update",
        status="success",
        intent="settings_update",
        model_used=str(updated.get("gemini_model") or ""),
        summary=f"Pengaturan AI diperbarui (provider={updated.get('provider_preference')}, gemini={updated.get('gemini_model')}).",
    )
    return {
        "success": True,
        "message": "Pengaturan AI berhasil disimpan",
        "data": updated,
    }


@app.post("/api/v1/ai/settings/test")
async def test_ai_connection():
    t0 = time.perf_counter()
    settings = get_ai_settings()
    preference = str(settings.get("provider_preference") or "auto").lower()
    gemini_keys = get_gemini_api_keys()
    gemini_key = gemini_keys[0] if gemini_keys else ""
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    gemini_model = str(settings.get("gemini_model") or "gemini-3.5-flash-lite").strip()
    groq_model = str(settings.get("groq_text_model") or "llama-3.3-70b-versatile").strip()

    results: List[Dict[str, Any]] = []

    if preference == "local_only":
        return {
            "success": True,
            "data": {
                "ok": True,
                "provider_preference": preference,
                "results": [
                    {
                        "provider": "local_nlp",
                        "model": "custom_nlp_v2",
                        "ok": True,
                        "status_code": 200,
                        "message": "Mode Lokal Saja aktif (NLP lokal siap tanpa API eksternal).",
                    }
                ],
            },
        }

    test_gemini = preference == "gemini" or (preference == "auto" and bool(gemini_key))
    test_groq = preference == "groq" or (preference == "auto" and bool(groq_key))

    async with httpx.AsyncClient(timeout=12.0) as client:
        if preference == "gemini" and not gemini_key:
            results.append({
                "provider": "gemini",
                "model": gemini_model,
                "ok": False,
                "status_code": 400,
                "message": "GEMINI_API_KEY / GEMINI_API_KEYS belum diisi.",
            })
        elif test_gemini and gemini_key:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{gemini_model}:generateContent"
            try:
                resp = await client.post(
                    url,
                    headers={"x-goog-api-key": gemini_key, "Content-Type": "application/json"},
                    json={
                        "contents": [{"parts": [{"text": "Balas singkat: OK"}]}],
                        "generationConfig": {"maxOutputTokens": 8, "temperature": 0},
                    },
                )
                ok = resp.status_code == 200
                msg = "Terhubung dan siap digunakan." if ok else f"HTTP {resp.status_code}: gagal menghubungi model {gemini_model}."
                results.append({
                    "provider": "gemini",
                    "model": gemini_model,
                    "ok": ok,
                    "status_code": resp.status_code,
                    "message": msg,
                })
            except Exception as exc:
                results.append({
                    "provider": "gemini",
                    "model": gemini_model,
                    "ok": False,
                    "status_code": 502,
                    "message": f"Gagal terhubung: {exc}",
                })

        if preference == "groq" and not groq_key:
            results.append({
                "provider": "groq",
                "model": groq_model,
                "ok": False,
                "status_code": 400,
                "message": "GROQ_API_KEY belum diisi.",
            })
        elif test_groq and groq_key:
            try:
                resp = await client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {groq_key}", "Content-Type": "application/json"},
                    json={
                        "model": groq_model,
                        "messages": [{"role": "user", "content": "OK"}],
                        "max_tokens": 8,
                        "temperature": 0,
                    },
                )
                ok = resp.status_code == 200
                msg = "Terhubung dan siap digunakan." if ok else f"HTTP {resp.status_code}: gagal menghubungi model {groq_model}."
                results.append({
                    "provider": "groq",
                    "model": groq_model,
                    "ok": ok,
                    "status_code": resp.status_code,
                    "message": msg,
                })
            except Exception as exc:
                results.append({
                    "provider": "groq",
                    "model": groq_model,
                    "ok": False,
                    "status_code": 502,
                    "message": f"Gagal terhubung: {exc}",
                })

    if not results:
        results.append({
            "provider": "local_nlp",
            "model": "custom_nlp_v2",
            "ok": False,
            "status_code": 400,
            "message": "Belum ada API key Gemini atau Groq yang diisi; saat ini fallback ke NLP lokal.",
        })

    overall_ok = any(item["ok"] for item in results)
    latency_ms = (time.perf_counter() - t0) * 1000.0
    append_ai_log(
        action="settings_test",
        status="success" if overall_ok else "error",
        intent="connection_test",
        model_used=", ".join(item["model"] for item in results if item.get("model")),
        latency_ms=latency_ms,
        summary="; ".join(f"{item['provider']}: {item['message']}" for item in results)[:180],
    )
    return {
        "success": True,
        "data": {
            "ok": overall_ok,
            "provider_preference": preference,
            "results": results,
        },
    }
