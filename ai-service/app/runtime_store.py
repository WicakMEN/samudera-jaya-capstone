"""Penyimpanan runtime untuk Pengaturan AI (.env), Log Aktivitas AI, & Memori Percakapan."""

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Any, Dict, List, Optional

from app.gemini_keys import get_gemini_api_keys

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"
DATA_DIR = Path("/tmp/samudera-jaya-ai-data") if os.getenv("VERCEL") else (BASE_DIR / "data")
LOGS_PATH = DATA_DIR / "ai_logs.json"
SESSIONS_PATH = DATA_DIR / "chat_sessions.json"

_io_lock = Lock()

GEMINI_MODEL_OPTIONS = [
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite",
]
GROQ_VISION_MODEL_OPTIONS = [
    "meta-llama/llama-4-scout-17b-16e-instruct",
]
GROQ_TEXT_MODEL_OPTIONS = [
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
]
PROVIDER_PREFERENCES = ["auto", "gemini", "groq", "local_only"]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _mask_key(raw: str) -> str:
    val = (raw or "").strip()
    if not val:
        return ""
    if len(val) <= 8:
        return "••••" + val[-2:]
    return f"{val[:4]}••••{val[-4:]}"


def get_ai_settings() -> Dict[str, Any]:
    gemini_keys = get_gemini_api_keys()
    gemini_key = gemini_keys[0] if gemini_keys else ""
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    pref = os.getenv("AI_PROVIDER_PREFERENCE", "auto").strip().lower()
    if pref not in PROVIDER_PREFERENCES:
        pref = "auto"

    return {
        "provider_preference": pref,
        "gemini_model": os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite",
        "groq_vision_model": os.getenv("GROQ_VISION_MODEL", GROQ_VISION_MODEL_OPTIONS[0]).strip()
        or GROQ_VISION_MODEL_OPTIONS[0],
        "groq_text_model": os.getenv("GROQ_TEXT_MODEL", GROQ_TEXT_MODEL_OPTIONS[0]).strip()
        or GROQ_TEXT_MODEL_OPTIONS[0],
        "ocr_min_interval_seconds": float(os.getenv("OCR_MIN_INTERVAL_SECONDS", "0.5") or "0.5"),
        "has_gemini_key": bool(gemini_key),
        "gemini_keys_count": len(gemini_keys),
        "has_groq_key": bool(groq_key),
        "gemini_key_masked": _mask_key(gemini_key),
        "groq_key_masked": _mask_key(groq_key),
        "indobart_api_url": os.getenv("INDOBART_API_URL", "").strip(),
        "has_indobart_url": bool(os.getenv("INDOBART_API_URL", "").strip()),
        "available_models": {
            "provider_preferences": PROVIDER_PREFERENCES,
            "gemini": GEMINI_MODEL_OPTIONS,
            "groq_vision": GROQ_VISION_MODEL_OPTIONS,
            "groq_text": GROQ_TEXT_MODEL_OPTIONS,
        },
    }


def _persist_env_updates(updates: Dict[str, str]) -> None:
    if not updates:
        return
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    lines: List[str] = []
    if ENV_PATH.exists():
        lines = ENV_PATH.read_text(encoding="utf-8").splitlines()

    remaining = dict(updates)
    new_lines: List[str] = []
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in line:
            new_lines.append(line)
            continue
        key = line.split("=", 1)[0].strip()
        if key in remaining:
            new_lines.append(f"{key}={remaining.pop(key)}")
        else:
            new_lines.append(line)

    for key, val in remaining.items():
        new_lines.append(f"{key}={val}")

    ENV_PATH.write_text("\n".join(new_lines) + "\n", encoding="utf-8")


def update_ai_settings(payload: Dict[str, Any], persist: bool = True) -> Dict[str, Any]:
    env_updates: Dict[str, str] = {}

    if "provider_preference" in payload and payload["provider_preference"]:
        pref = str(payload["provider_preference"]).strip().lower()
        if pref in PROVIDER_PREFERENCES:
            os.environ["AI_PROVIDER_PREFERENCE"] = pref
            env_updates["AI_PROVIDER_PREFERENCE"] = pref

    if "gemini_model" in payload and str(payload["gemini_model"] or "").strip():
        val = str(payload["gemini_model"]).strip()
        os.environ["GEMINI_MODEL"] = val
        env_updates["GEMINI_MODEL"] = val

    if "groq_vision_model" in payload and str(payload["groq_vision_model"] or "").strip():
        val = str(payload["groq_vision_model"]).strip()
        os.environ["GROQ_VISION_MODEL"] = val
        env_updates["GROQ_VISION_MODEL"] = val

    if "groq_text_model" in payload and str(payload["groq_text_model"] or "").strip():
        val = str(payload["groq_text_model"]).strip()
        os.environ["GROQ_TEXT_MODEL"] = val
        env_updates["GROQ_TEXT_MODEL"] = val

    if "ocr_min_interval_seconds" in payload and payload["ocr_min_interval_seconds"] is not None:
        try:
            sec = max(0.0, min(10.0, float(payload["ocr_min_interval_seconds"])))
            os.environ["OCR_MIN_INTERVAL_SECONDS"] = str(sec)
            env_updates["OCR_MIN_INTERVAL_SECONDS"] = str(sec)
        except (TypeError, ValueError):
            pass

    if payload.get("clear_gemini_key"):
        os.environ.pop("GEMINI_API_KEY", None)
        env_updates["GEMINI_API_KEY"] = ""
    elif "gemini_api_key" in payload and str(payload["gemini_api_key"] or "").strip():
        key = str(payload["gemini_api_key"]).strip()
        os.environ["GEMINI_API_KEY"] = key
        env_updates["GEMINI_API_KEY"] = key

    if payload.get("clear_groq_key"):
        os.environ.pop("GROQ_API_KEY", None)
        env_updates["GROQ_API_KEY"] = ""
    elif "groq_api_key" in payload and str(payload["groq_api_key"] or "").strip():
        key = str(payload["groq_api_key"]).strip()
        os.environ["GROQ_API_KEY"] = key
        env_updates["GROQ_API_KEY"] = key

    if "indobart_api_url" in payload:
        url_val = str(payload["indobart_api_url"] or "").strip()
        if url_val:
            os.environ["INDOBART_API_URL"] = url_val
        else:
            os.environ.pop("INDOBART_API_URL", None)
        env_updates["INDOBART_API_URL"] = url_val

    if persist:
        with _io_lock:
            _persist_env_updates(env_updates)

    return get_ai_settings()


def _read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _write_json(path: Path, data: Any) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def append_ai_log(
    action: str,
    status: str,
    input_preview: str = "",
    intent: str = "",
    model_used: str = "",
    latency_ms: float = 0.0,
    items_count: int = 0,
    summary: str = "",
) -> Dict[str, Any]:
    entry = {
        "id": f"log-{int(datetime.now(timezone.utc).timestamp() * 1000)}",
        "timestamp": _now_iso(),
        "action": action,
        "status": status,
        "input_preview": (input_preview or "")[:160],
        "intent": intent,
        "model_used": model_used,
        "latency_ms": round(float(latency_ms), 2),
        "items_count": int(items_count),
        "summary": (summary or "")[:240],
    }
    with _io_lock:
        logs: List[Dict[str, Any]] = _read_json(LOGS_PATH, [])
        logs.insert(0, entry)
        _write_json(LOGS_PATH, logs[:200])
    return entry


def get_ai_logs(limit: int = 50) -> List[Dict[str, Any]]:
    safe_limit = max(1, min(200, int(limit)))
    with _io_lock:
        logs: List[Dict[str, Any]] = _read_json(LOGS_PATH, [])
    return logs[:safe_limit]


def clear_ai_logs() -> None:
    with _io_lock:
        _write_json(LOGS_PATH, [])


def get_chat_session(session_id: str = "default") -> Dict[str, Any]:
    sid = (session_id or "default").strip()[:64] or "default"
    with _io_lock:
        all_sessions: Dict[str, Any] = _read_json(SESSIONS_PATH, {})
        sess = all_sessions.get(sid)
        if not isinstance(sess, dict):
            sess = {"session_id": sid, "messages": [], "pending_items": [], "updated_at": _now_iso()}
    return sess


def save_chat_session(session_id: str, session_data: Dict[str, Any]) -> Dict[str, Any]:
    sid = (session_id or "default").strip()[:64] or "default"
    session_data["session_id"] = sid
    session_data["messages"] = (session_data.get("messages") or [])[-40:]
    session_data["updated_at"] = _now_iso()
    with _io_lock:
        all_sessions: Dict[str, Any] = _read_json(SESSIONS_PATH, {})
        all_sessions[sid] = session_data
        if len(all_sessions) > 30:
            oldest = sorted(all_sessions.keys(), key=lambda k: all_sessions[k].get("updated_at", ""))[: len(all_sessions) - 30]
            for k in oldest:
                all_sessions.pop(k, None)
        _write_json(SESSIONS_PATH, all_sessions)
    return session_data


def clear_chat_session(session_id: str = "default") -> Dict[str, Any]:
    sid = (session_id or "default").strip()[:64] or "default"
    fresh = {"session_id": sid, "messages": [], "pending_items": [], "updated_at": _now_iso()}
    return save_chat_session(sid, fresh)


def clear_chat_pending_draft(session_id: str = "default") -> Dict[str, Any]:
    sid = (session_id or "default").strip()[:64] or "default"
    existing = get_chat_session(sid)
    updated = {
        "session_id": sid,
        "messages": list(existing.get("messages") or []),
        "pending_items": [],
        "pending_action": None,
        "updated_at": _now_iso(),
    }
    return save_chat_session(sid, updated)
