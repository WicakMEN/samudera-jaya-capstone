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
    r"m[eé]s[eé]r|meser|mesen|ngagaleuh|sareng|jeung|abdi|sim\s+kuring|pun\s+biang|"
    r"aya|naon|wa[eé]|nu|anu|dinten|ieu|ayeuna|nemb[eé]|atos|tos|kantun|"
    r"s[eé][eé]p|b[eé]ak|kirang|robih|janten|damelkeun|pangdamelkeun|pangseratkeun|"
    r"pangnyarioskeun|gentos|na[eé]kkeun|tambihan|lebetkeun|catetkeun|tingalikeun|"
    r"nyuhunkeun|pasihan|siki|beungkeut|sarak|satengah|saliter|sakilo|salosin|"
    r"tilu|opat|genep|tujuh|dalapan|salapan|sapuluh|hiji|endog|hayam|uyah|tipung|tarigu|cengek|c[eé]ng[eé]k|"
    r"bodas|beureum|h[eé]jo|cai|kumaha|saha|sabaraha|naha|punten|hoyong|bad[eé]|"
    r"anteurkeun|dianteurkeun|atanapi|pajeng|kakar[eé]k|dongkap|jalmi|nganggo|"
    r"kanggo|pikeun|teu|henteu|sapatu|b[eé]nsin|sem[eé]n|keusik|antepkeun|sam[eé]m[eé]hna|"
    r"pameseran|dumasar|ngaliwatan|wates|cekap|[eé]njing|[eé]nggal|aktipkeun|"
    r"turunkeun|heula|keur|pilem|sateuacanna|ngeunaan|dong[eé]ng|kulem|kariting|"
    r"kon[eé]ng|goréng|sal[eé]dri|peres|daptar|kécap|m[eé]ja|"
    r"tiasa|nyari+o+s|basa\s+sunda|sampurasun|wilujeng|mangga"
    r")\b",
    re.IGNORECASE,
)

_SUNDA_PHRASES = [
    (re.compile(r"\bsim\s+kuring\b", re.IGNORECASE), "saya"),
    (re.compile(r"\bpun\s+biang\b", re.IGNORECASE), "ibu"),
    (re.compile(r"\baya\s+(?:nu|anu)\s+mesen\b", re.IGNORECASE), "ada yang pesan"),
    (re.compile(r"\bbawang\s+bodas\b", re.IGNORECASE), "bawang putih"),
    (re.compile(r"\bbawang\s+beureum\b", re.IGNORECASE), "bawang merah"),
    (re.compile(r"\bgula\s+bodas\b", re.IGNORECASE), "gula pasir"),
    (re.compile(r"\bgula\s+beureum\b", re.IGNORECASE), "gula merah"),
    (re.compile(r"\bbasa\s+sunda\b", re.IGNORECASE), "bahasa sunda"),
    (re.compile(r"\bdinten\s+ieu\b", re.IGNORECASE), "hari ini"),
    (re.compile(r"\bnaon\s+wa[eé]\b", re.IGNORECASE), "apa saja"),
    (re.compile(r"\bstok\s+naon\b", re.IGNORECASE), "stok apa"),
]

_SUNDA_WORD_MAP = {
    "meser": "beli",
    "méser": "beli",
    "mesér": "beli",
    "mésér": "beli",
    "ngagaleuh": "beli",
    "mesen": "pesan",
    "tipung": "tepung terigu",
    "tarigu": "tepung terigu",
    "endog": "telur ayam",
    "hayam": "daging ayam",
    "uyah": "garam",
    "cengek": "cabai",
    "céngék": "cabai",
    "kecap": "kecap",
    "kécap": "kecap",
    "saledri": "seledri",
    "salédri": "seledri",
    "cai": "air",
    "goréng": "goreng",
    "sakilo": "1 kg",
    "saliter": "1 liter",
    "satengah": "setengah",
    "salosin": "1 lusin",
    "sarak": "1 rak",
    "hiji": "1",
    "tilu": "3",
    "opat": "4",
    "genep": "6",
    "dalapan": "8",
    "salapan": "9",
    "sapuluh": "10",
    "siki": "butir",
    "beungkeut": "ikat",
    "sareng": "dan",
    "jeung": "dan",
    "atanapi": "atau",
    "abdi": "saya",
    "punten": "permisi",
    "mangga": "silakan",
    "kirang": "kurang",
    "seep": "habis",
    "séép": "habis",
    "beak": "habis",
    "béak": "habis",
    "pajeng": "laku",
    "hoyong": "mau",
    "bade": "mau",
    "badé": "mau",
    "tos": "sudah",
    "atos": "sudah",
    "nembe": "baru saja",
    "nembé": "baru saja",
    "ayeuna": "sekarang",
    "robih": "ubah",
    "gentos": "ubah",
    "janten": "jadi",
    "damelkeun": "buatkan",
    "pangdamelkeun": "buatkan",
    "naekkeun": "naikkan",
    "naékkeun": "naikkan",
    "turunkeun": "turunkan",
    "tambihan": "tambahkan",
    "catetkeun": "catatkan",
    "tingalikeun": "tampilkan",
    "kumaha": "bagaimana",
    "naha": "kenapa",
    "sabaraha": "berapa",
    "tiasa": "bisa",
    "nu": "yang",
    "anu": "yang",
    "naon": "apa",
    "ieu": "ini",
    "teu": "tidak",
    "henteu": "tidak",
}


def translate_sundanese_local(text: str) -> Optional[str]:
    """Terjemahan leksikal Bahasa Sunda -> Bahasa Indonesia saat endpoint IndoBART eksternal tidak aktif."""
    updated = (text or "").strip()
    if not updated:
        return None
    updated = re.sub(r"\bnyari+o+s\b", "bicara", updated, flags=re.IGNORECASE)
    for pat, repl in _SUNDA_PHRASES:
        updated = pat.sub(repl, updated)
    for src, dst in _SUNDA_WORD_MAP.items():
        updated = re.sub(rf"\b{re.escape(src)}\b", dst, updated, flags=re.IGNORECASE)
    updated = re.sub(r"\s+", " ", updated).strip()
    if updated.lower() == (text or "").strip().lower():
        return None
    return updated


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
    if not clean or not detected:
        return {
            "text": clean,
            "original_text": clean,
            "translated": False,
            "detected_sunda": detected,
            "provider": None,
            "warning": None,
        }

    def _local_fallback(warn_msg: Optional[str] = None) -> Dict[str, Any]:
        local_tx = translate_sundanese_local(clean)
        if local_tx:
            return {
                "text": local_tx,
                "original_text": clean,
                "translated": True,
                "detected_sunda": True,
                "provider": "sunda-lexical-fallback",
                "warning": warn_msg,
            }
        return {
            "text": clean,
            "original_text": clean,
            "translated": False,
            "detected_sunda": True,
            "provider": None,
            "warning": warn_msg,
        }

    if not url:
        return _local_fallback()

    timeout_sec = max(1.0, min(30.0, float(os.getenv("INDOBART_TIMEOUT_SEC", "6.0") or "6.0")))
    headers = {"Content-Type": "application/json"}
    token = os.getenv("INDOBART_API_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"

    try:
        async with httpx.AsyncClient(timeout=timeout_sec) as client:
            resp = await client.post(url, headers=headers, json={"text": clean})
        if resp.status_code >= 400:
            return _local_fallback(f"Layanan penerjemah Bahasa Sunda merespons HTTP {resp.status_code}; memakai normalisasi lokal.")
        data = resp.json() or {}
        translated_text = str(
            data.get("translated_text") or data.get("translation") or data.get("text") or ""
        ).strip()
        if not translated_text:
            return _local_fallback()
        return {
            "text": translated_text,
            "original_text": clean,
            "translated": True,
            "detected_sunda": True,
            "provider": str(data.get("model") or "indobart-v2-sunda"),
            "warning": None,
        }
    except Exception as exc:
        return _local_fallback(f"Layanan IndoBART Bahasa Sunda tidak terjangkau ({exc.__class__.__name__}); memakai normalisasi lokal.")
