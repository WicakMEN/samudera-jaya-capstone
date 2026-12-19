"""Helper pool API key Google Gemini (mendukung 1 key via GEMINI_API_KEY
atau banyak key dipisah koma via GEMINI_API_KEYS untuk failover otomatis 429/503).
"""

import os
from typing import List


def _clean_key(raw: str) -> str:
    val = str(raw or "").strip().strip('"').strip("'").strip("`").strip()
    if "=" in val and val.upper().startswith("GEMINI_API_KEY"):
        val = val.split("=", 1)[1].strip().strip('"').strip("'").strip("`").strip()
    if not val or val.upper().startswith("KEY_"):
        return ""
    return val


def get_gemini_api_keys() -> List[str]:
    """Mengembalikan daftar API key Gemini unik (tanpa duplikat, urutan terjaga)."""
    raw_pool = os.getenv("GEMINI_API_KEYS", "")
    raw_single = os.getenv("GEMINI_API_KEY", "")
    candidates = [
        cleaned
        for chunk in (raw_single, raw_pool)
        for part in chunk.replace("\n", ",").replace(";", ",").split(",")
        if (cleaned := _clean_key(part))
    ]
    seen = set()
    keys: List[str] = []
    for k in candidates:
        if k not in seen:
            seen.add(k)
            keys.append(k)
    return keys


def get_primary_gemini_key() -> str:
    keys = get_gemini_api_keys()
    return keys[0] if keys else ""
