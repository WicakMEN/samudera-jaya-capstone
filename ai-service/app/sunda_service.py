"""Layanan opsional penerjemahan/normalisasi Bahasa Sunda -> Bahasa Indonesia
menggunakan checkpoint fine-tuned IndoBART (`indobenchmark/indobart-v2`) via HTTP endpoint.
"""

import os
import re
from typing import Any, Dict, Optional

import httpx

# ponytail: deteksi leksikal Bahasa Sunda agar pesan Bahasa Indonesia murni 0ms tanpa request jaringan;
# jika butuh deteksi kalimat pendek/campur yang tidak tercakup kamus ini, upgrade ke fastText/langid.
SUNDANESE_CUES_RE = re.compile(
    r"\b(?:"
    r"m[eé]s[eé]r|meser|mesen|ngagaleuh|sareng|abdi|sim\s+kuring|pun\s+biang|"
    r"aya|naon|wa[eé]|nu|anu|dinten|ieu|ayeuna|nemb[eé]|atos|tos|kantun|"
    r"s[eé][eé]p|b[eé]ak|kirang|robih|janten|damelkeun|pangdamelkeun|pangseratkeun|"
    r"pangnyarioskeun|gentos|na[eé]kkeun|tambihan|lebetkeun|catetkeun|tingalikeun|"
    r"nyuhunkeun|pasihan|siki|beungkeut|sarak|satengah|saliter|sakilo|salosin|"
    r"tilu|opat|genep|dalapan|salapan|hiji|endog|hayam|uyah|tipung|tarigu|cengek|"
    r"bodas|beureum|h[eé]jo|cai|kumaha|saha|sabaraha|naha|punten|hoyong|bad[eé]|"
    r"anteurkeun|dianteurkeun|atanapi|pajeng|kakar[eé]k|dongkap|jalmi|nganggo|"
    r"kanggo|pikeun|teu|henteu|sapatu|b[eé]nsin|sem[eé]n|keusik|antepkeun|sam[eé]m[eé]hna|"
    r"pameseran|dumasar|ngaliwatan|wates|cekap|[eé]njing|[eé]nggal|aktipkeun|"
    r"turunkeun|heula|keur|pilem|sateuacanna|ngeunaan|dong[eé]ng|kulem|kariting|"
    r"kon[eé]ng|goréng|sal[eé]dri|peres|daptar|kécap|m[eé]ja"
    r")\b",
    re.IGNORECASE,
)


def looks_sundanese(text: str) -> bool:
    """Mengembalikan True jika teks mengandung kosakata khas Bahasa Sunda."""
    clean = (text or "").strip()
    return bool(clean and SUNDANESE_CUES_RE.search(clean))


def get_indobart_api_url() -> str:
    """URL endpoint eksternal (mis. Hugging Face Spaces POST /translate) untuk IndoBART Sunda."""
    return os.getenv("INDOBART_API_URL", "").strip()


async def maybe_translate_sunda(text: str) -> Dict[str, Any]:
    """Menerjemahkan input Bahasa Sunda ke Bahasa Indonesia jika terdeteksi dan INDOBART_API_URL aktif."""
    clean = (text or "").strip()
    detected = looks_sundanese(clean)
    url = get_indobart_api_url()
    if not clean or not detected or not url:
        return {
            "text": clean,
            "original_text": clean,
            "translated": False,
            "detected_sunda": detected,
            "provider": None,
            "warning": None,
        }

    timeout_sec = max(1.0, min(30.0, float(os.getenv("INDOBART_TIMEOUT_SEC", "6.0") or "6.0")))
    headers = {"Content-Type": "application/json"}
    token = os.getenv("INDOBART_API_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"

    try:
        async with httpx.AsyncClient(timeout=timeout_sec) as client:
            resp = await client.post(url, headers=headers, json={"text": clean})
        if resp.status_code >= 400:
            return {
                "text": clean,
                "original_text": clean,
                "translated": False,
                "detected_sunda": True,
                "provider": None,
                "warning": f"Layanan penerjemah Bahasa Sunda merespons HTTP {resp.status_code}; teks diproses langsung.",
            }
        data = resp.json() or {}
        translated_text = str(
            data.get("translated_text") or data.get("translation") or data.get("text") or ""
        ).strip()
        if not translated_text:
            return {
                "text": clean,
                "original_text": clean,
                "translated": False,
                "detected_sunda": True,
                "provider": None,
                "warning": None,
            }
        return {
            "text": translated_text,
            "original_text": clean,
            "translated": True,
            "detected_sunda": True,
            "provider": str(data.get("model") or "indobart-v2-sunda"),
            "warning": None,
        }
    except Exception as exc:
        return {
            "text": clean,
            "original_text": clean,
            "translated": False,
            "detected_sunda": True,
            "provider": None,
            "warning": f"Layanan IndoBART Bahasa Sunda tidak terjangkau ({exc.__class__.__name__}); teks diproses langsung.",
        }
