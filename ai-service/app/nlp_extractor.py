"""Ekstraktor entitas bahan baku, kuantitas, dan normalisasi satuan dari teks maupun output OCR."""

import re
from typing import Any, Dict, List, Optional, Tuple

# Seluruh 13 bahan baku kanonis sudah sinkron dengan backend/src/data/seedData.js & PostgreSQL schema.
BACKEND_REGISTERED_INGREDIENTS = {
    "Mie Basah",
    "Bakso",
    "Bumbu Yamin",
    "Kemasan Bowl",
    "Daging Ayam",
    "Ceker Ayam",
    "Telur",
    "Kulit Pangsit",
    "Sawi Hijau",
    "Minyak Bawang",
    "Kecap Manis",
    "Teh Botol Sosro",
    "Air Mineral",
}

# Kamus bahan baku standar UMKM Samudera Jaya (Mock Store + Dataset Dummy Drive + Menu Real UMKM)
INGREDIENT_CATALOG: Dict[str, Dict[str, Any]] = {
    "Mie Basah": {
        "standard_unit": "gram",
        "aliases": [
            "mie basah mentah",
            "mie basah",
            "mie basa",
            "mie mentah",
            "mie kuning",
            "mie keriting",
            "mi basah",
            "mi basa",
            "mi kuning",
            "mie",
            "mi",
        ],
    },
    "Bakso": {
        "standard_unit": "butir",
        "aliases": ["bakso halus sapi", "bakso sapi", "bakso halus", "pentol bakso", "baksoh", "bakso", "baso", "pentol"],
    },
    "Bumbu Yamin": {
        "standard_unit": "gram",
        "aliases": ["bumbu yamin", "bumbu yamn", "bumbu mie", "bumbu"],
    },
    "Kemasan Bowl": {
        "standard_unit": "pcs",
        "aliases": [
            "kantong & cup takeaway",
            "kantong dan cup takeaway",
            "cup takeaway",
            "kantong takeaway",
            "kantong plastik",
            "kemasan bowl",
            "kemasn bowl",
            "mangkok kemasan",
            "mangkuk kemasan",
            "mangkok plastik",
            "mangkuk plastik",
            "wadah bowl",
            "mangkok",
            "mangkuk",
            "bowl",
            "kemasan",
            "kemasn",
            "cup",
        ],
    },
    "Daging Ayam": {
        "standard_unit": "gram",
        "aliases": [
            "daging ayam olahan",
            "daging ayam",
            "ayam olahan",
            "ayam fillet",
            "fillet ayam",
            "dada ayam",
            "paha ayam",
            "ayam suwir",
            "ayam",
        ],
    },
    "Ceker Ayam": {
        "standard_unit": "gram",
        "aliases": ["ceker ayam", "cekr ayam", "ceker", "cekr"],
    },
    "Telur": {
        "standard_unit": "butir",
        "aliases": ["telur ayam", "telor ayam", "telur", "telor"],
    },
    "Kulit Pangsit": {
        "standard_unit": "lembar",
        "aliases": ["kulit pangsit", "kulit pangst", "pangsit mentah"],
    },
    "Sawi Hijau": {
        "standard_unit": "gram",
        "aliases": ["sawi hijau", "sawi ijo", "sayur sawi", "caisim", "cesim", "sawi"],
    },
    "Minyak Bawang": {
        "standard_unit": "ml",
        "aliases": ["minyak bawang & bumbu", "minyak bawang dan bumbu", "minyak bawang", "minyak ayam"],
    },
    "Kecap Manis": {
        "standard_unit": "botol",
        "aliases": ["kecap manis", "kecap mans", "kecap"],
    },
    "Teh Botol Sosro": {
        "standard_unit": "botol",
        "aliases": ["teh botol sosro", "teh botol", "teh btl", "teh sosro", "sosro"],
    },
    "Air Mineral": {
        "standard_unit": "botol",
        "aliases": ["air mineral 600ml", "air mineral botol", "air mineral", "air minral", "air aqua", "aqua", "akua"],
    },
}

INGREDIENT_ALIASES: Dict[str, Dict[str, str]] = {
    alias: {"canonical": canonical, "standard_unit": meta["standard_unit"]}
    for canonical, meta in INGREDIENT_CATALOG.items()
    for alias in meta["aliases"]
}

UNIT_CONVERSIONS: Dict[str, Tuple[str, float]] = {
    "kg": ("gram", 1000.0),
    "kilogram": ("gram", 1000.0),
    "kilo": ("gram", 1000.0),
    "kiloan": ("gram", 1000.0),
    "ons": ("gram", 100.0),
    "gram": ("gram", 1.0),
    "gr": ("gram", 1.0),
    "g": ("gram", 1.0),
    "liter": ("ml", 1000.0),
    "ltr": ("ml", 1000.0),
    "l": ("ml", 1000.0),
    "ml": ("ml", 1.0),
    "mililiter": ("ml", 1.0),
    "mili": ("ml", 1.0),
    "butir": ("butir", 1.0),
    "btr": ("butir", 1.0),
    "biji": ("butir", 1.0),
    "lembar": ("lembar", 1.0),
    "lbr": ("lembar", 1.0),
    "helai": ("lembar", 1.0),
    "botol": ("botol", 1.0),
    "btl": ("botol", 1.0),
    "pcs": ("pcs", 1.0),
    "pieces": ("pcs", 1.0),
    "piece": ("pcs", 1.0),
    "pc": ("pcs", 1.0),
    "buah": ("pcs", 1.0),
    "bh": ("pcs", 1.0),
    "unit": ("pcs", 1.0),
    "bungkus": ("pcs", 1.0),
    "bks": ("pcs", 1.0),
}

GENERIC_COUNT_UNITS = {"pcs", "pieces", "piece", "pc", "buah", "bh", "biji", "unit", "bungkus", "bks"}
COUNTABLE_STANDARD_UNITS = {"butir", "pcs", "lembar", "botol"}

SPECIAL_UNITS = {
    "lusin",
    "kodi",
    "porsi",
    "rak",
    "tray",
    "papan",
    "pak",
    "pack",
    "ikat",
    "dus",
    "kardus",
    "karton",
    "kotak",
    "bal",
    "ball",
    "plastik",
}
ALL_UNITS = sorted(set(UNIT_CONVERSIONS.keys()) | SPECIAL_UNITS, key=len, reverse=True)
UNITS_PATTERN = "|".join(re.escape(u) for u in ALL_UNITS)

# Guard agar kata 'mie'/'bakso'/'ayam' tidak menangkap nama menu pesanan pelanggan ('mie ayam', 'mie yamin', 'bakso kuah')
ALIAS_LOOKAHEADS = {
    "mie": r"mie(?!\s+(?:ayam|yamin|bakso|baso|kuah)\b)",
    "mi": r"mi(?!\s+(?:ayam|yamin|bakso|baso|kuah)\b)",
    "bakso": r"bakso(?!\s+kuah\b)",
    "baso": r"baso(?!\s+kuah\b)",
    "ayam": r"(?<!mie\s)(?<!mi\s)(?<!ceker\s)(?<!pangsit\s)ayam(?!\s+(?:bakso|baso|ceker|telor|telur|pangsit|original|spesial|goreng|rebus|kuah)\b)",
    "kecap": r"kecap(?!\s+(?:asin|ikan|inggris|wijen)\b)",
}


def _alias_to_regex(alias: str) -> str:
    return ALIAS_LOOKAHEADS.get(alias, re.escape(alias))


ALIASES_PATTERN = "|".join(_alias_to_regex(a) for a in sorted(INGREDIENT_ALIASES.keys(), key=len, reverse=True))

COUNTABLE_ALIASES_PATTERN = "|".join(
    _alias_to_regex(a)
    for a in sorted(
        [k for k, v in INGREDIENT_ALIASES.items() if v["standard_unit"] in COUNTABLE_STANDARD_UNITS],
        key=len,
        reverse=True,
    )
)

FILLER_BRIDGE = r"(?:\s*(?:nya|sebanyak|seberat|sejumlah|sekitar|kurang\s+lebih|total|ada))?"

NAME_FIRST_REGEX = re.compile(
    rf"\b(?P<name>{ALIASES_PATTERN}){FILLER_BRIDGE}(?:\s*[:=]\s*|\s+-\s+|\s+)(?P<qty>-?\d+(?:[.,]\d+)?)\s*(?P<unit>{UNITS_PATTERN})\b",
    re.IGNORECASE,
)

QTY_FIRST_REGEX = re.compile(
    rf"(?<!\w)(?P<qty>-?\d+(?:[.,]\d+)?)\s*(?P<unit>{UNITS_PATTERN})\s+(?:bahan\s+)?(?P<name>{ALIASES_PATTERN})\b",
    re.IGNORECASE,
)

# Fallback jika pembicara/pengetik menyebut item terhitung tanpa satuan (mis. "beli kemasan bowl 22" atau "beli 24 teh botol")
UNITLESS_NAME_FIRST_REGEX = re.compile(
    rf"\b(?P<name>{COUNTABLE_ALIASES_PATTERN}){FILLER_BRIDGE}(?:\s*[:=]\s*|\s+-\s+|\s+)(?P<qty>\d{{1,4}})\b",
    re.IGNORECASE,
)

UNITLESS_QTY_FIRST_REGEX = re.compile(
    rf"(?<!\w)(?P<qty>\d{{1,4}})\s+(?P<name>{COUNTABLE_ALIASES_PATTERN})\b",
    re.IGNORECASE,
)

# Regex terbuka untuk bahan baku dapur/kuliner baru di luar 13 bahan kanonis (mis. "bawang putih 2 kg", "5 ikat daun bawang")
_LEADING_FILLERS = {
    "beli", "membeli", "dibeli", "belinya", "restok", "restock", "restoknya", "stok", "stoknya",
    "masuk", "masukin", "tambah", "tambahkan", "tambahin", "nambah", "ditambah", "ambil", "ngambil",
    "belanja", "belanjaan", "tadi", "tadii", "barusan", "baru", "baruaja", "kemarin", "kemaren",
    "udah", "udahh", "udh", "sudah", "sdh", "telah", "habis", "abis", "ada", "dapat", "dapet",
    "iya", "ya", "yap", "yup", "oke", "ok", "sip", "siap", "betul", "bener", "benar",
    "ini", "itu", "tuh", "nih", "nya", "yg", "yang", "sekalian", "skalian", "langsung",
    "aja", "saja", "lah", "dong", "deh", "kan", "kok", "lagi", "juga", "dan", "sama",
    "terus", "lalu", "serta", "dengan", "di", "pasar", "warung", "toko", "untuk", "buat",
    "sebanyak", "seberat", "sejumlah", "sekitar", "total", "pesan", "mau", "tolong", "catat",
    "cuy", "bray", "min", "kak", "mas", "mba", "mbak", "bu", "pak",
}
_TRAILING_FILLERS = {
    "nya", "ini", "itu", "tuh", "nih", "tadi", "kemarin", "aja", "saja", "lagi", "ya", "oke", "ok",
    "dong", "deh", "lah", "kan", "kok", "yg", "yang", "beli", "dibeli", "udah", "sudah", "restock", "restok",
}
_BOUNDARY_STOPWORDS = {
    "dan", "sama", "terus", "lalu", "serta", "juga", "dengan", "di", "untuk", "buat",
    "harga", "seharga", "senilai", "total", "yang", "yg",
}
_GENERIC_NON_INGREDIENTS = {
    "bahan", "barang", "item", "stok", "belanja", "belanjaan", "produk", "pesanan", "menu",
    "udah", "sudah", "beli", "dibeli", "restok", "restock", "tadi", "barusan", "itu", "ini",
}
_NON_INGREDIENT_TOKENS = _LEADING_FILLERS | _GENERIC_NON_INGREDIENTS | _BOUNDARY_STOPWORDS | _TRAILING_FILLERS
_PRE_QTY_BRIDGES = {"nya", "sebanyak", "seberat", "sejumlah", "sekitar", "total", "kira", "aja", "saja"}
_ACTION_CLAUSE_VERBS = {
    "beli", "membeli", "dibeli", "beliin", "belikan", "belanja", "belanjaan", "pembelian",
    "pesan", "pesen", "pesanan", "pesenan", "order", "orderan",
    "tambah", "tambahkan", "tambahin", "tambahan", "nambah", "ditambah",
    "masuk", "masukin", "masukkan", "ambil", "ngambil", "diambil",
    "kirim", "dikirim", "kiriman", "datang", "dateng", "terima", "diterima", "antar", "diantar", "bawa", "dibawa",
    "catat", "catet", "catetin", "catatkan", "input", "rekam",
    "restok", "restock", "habis", "abis", "terjual", "jual", "laku", "keluar",
    "pakai", "kepakai", "dipakai", "minta", "kasih", "butuh", "perlu", "bungkusin",
}
_SUBJECT_AND_CLAUSE_TOKENS = {
    "saya", "sy", "aku", "ak", "gw", "gue", "gua", "kami", "kita", "anda", "kamu", "dia", "mereka",
    "orang", "pembeli", "pelanggan", "customer", "cust", "konsumen", "tamu",
    "driver", "ojol", "kurir", "supplier", "abang", "abangnya", "ibu", "bapak",
    "owner", "kasir", "admin", "pegawai", "karyawan", "teman", "temen", "tetangga", "meja",
    "tolong", "tlg", "tolongin", "mohon", "coba", "cek", "liat", "lihat",
    "hari", "pagi", "siang", "sore", "malam", "sekarang", "skrg",
    "ke", "dari", "sedang", "lg", "ingin", "pengen", "pingin", "bisa", "boleh", "stock",
}
_CLAUSE_BREAK_TOKENS = _NON_INGREDIENT_TOKENS | _ACTION_CLAUSE_VERBS | _SUBJECT_AND_CLAUSE_TOKENS
_MENU_PHRASES = {
    "mie ayam", "mie yamin", "bakso kuah", "es teh", "es teh manis", "teh manis",
    "mie ayam ceker", "mie ayam bakso", "mie ayam telor", "mie ayam telur", "mie ayam pangsit",
    "mie bakso", "mie bakso kuah", "mie yamin bakso", "mie yamin ceker",
    "pangsit goreng", "pangsit ayam", "pangsit rebus", "bakso urat", "bakso malang", "bakso spesial",
}
_OPEN_WORD = r"[a-zA-ZÀ-ÿ]+"
OPEN_NAME_FIRST_REGEX = re.compile(
    rf"\b(?P<name>{_OPEN_WORD}(?:\s+{_OPEN_WORD}){{0,3}})\s*(?P<qty>-?\d+(?:[.,]\d+)?)\s*(?P<unit>{UNITS_PATTERN})\b",
    re.IGNORECASE,
)
OPEN_QTY_FIRST_REGEX = re.compile(
    rf"(?<!\w)(?P<qty>-?\d+(?:[.,]\d+)?)\s*(?P<unit>{UNITS_PATTERN})\s+(?P<name>{_OPEN_WORD}(?:\s+{_OPEN_WORD}){{0,2}})\b",
    re.IGNORECASE,
)

PRICE_PATTERNS = [
    re.compile(r"\brp\.?\s*\d+(?:[.,]\d+)*", re.IGNORECASE),
    re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|rupiah)\b", re.IGNORECASE),
    re.compile(r"\b\d+(?:[.,]\d+)?k\b", re.IGNORECASE),
]

FRACTION_UNIT_LOOKAHEAD = rf"(?=\s*(?:{UNITS_PATTERN})\b)"
FRACTION_PATTERNS = [
    (re.compile(rf"\bsembilan\s+setengah{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "9.5"),
    (re.compile(rf"\bdelapan\s+setengah{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "8.5"),
    (re.compile(rf"\btujuh\s+setengah{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "7.5"),
    (re.compile(rf"\benam\s+setengah{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "6.5"),
    (re.compile(rf"\blima\s+setengah{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "5.5"),
    (re.compile(rf"\bempat\s+setengah{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "4.5"),
    (re.compile(rf"\btiga\s+setengah{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "3.5"),
    (re.compile(rf"\bdua\s+setengah{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "2.5"),
    (re.compile(rf"\bsatu\s+setengah{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "1.5"),
    (re.compile(rf"\btiga\s+perempat{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "0.75"),
    (re.compile(rf"\bsetengah{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "0.5"),
    (re.compile(rf"\bseperempat{FRACTION_UNIT_LOOKAHEAD}", re.IGNORECASE), "0.25"),
]

SE_PREFIX_PATTERNS = [
    (re.compile(r"\bsekilo(?:gram)?\b", re.IGNORECASE), "1 kilo"),
    (re.compile(r"\bseliter\b", re.IGNORECASE), "1 liter"),
    (re.compile(r"\bselusin\b", re.IGNORECASE), "1 lusin"),
    (re.compile(r"\bserak\b", re.IGNORECASE), "1 rak"),
    (re.compile(r"\bseikat\b", re.IGNORECASE), "1 ikat"),
    (re.compile(r"\bsebungkus\b", re.IGNORECASE), "1 bungkus"),
    (re.compile(r"\bsebotol\b", re.IGNORECASE), "1 botol"),
    (re.compile(r"\bsepak\b", re.IGNORECASE), "1 pak"),
    (re.compile(r"\bsedus\b", re.IGNORECASE), "1 dus"),
]

_ONES = {
    "nol": 0,
    "satu": 1,
    "dua": 2,
    "tiga": 3,
    "empat": 4,
    "lima": 5,
    "enam": 6,
    "tujuh": 7,
    "delapan": 8,
    "sembilan": 9,
}

_NUM_WORD_TOKEN = (
    r"(?:seribu|seratus|sepuluh|sebelas|nol|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|"
    r"belas|puluh|ratus|ribu)"
)
NUMBER_PHRASE_REGEX = re.compile(
    rf"\b(?P<phrase>{_NUM_WORD_TOKEN}(?:\s+{_NUM_WORD_TOKEN})*)\b(?=\s*(?:{UNITS_PATTERN}|{COUNTABLE_ALIASES_PATTERN})\b)",
    re.IGNORECASE,
)


def _words_to_int(phrase: str) -> Optional[int]:
    tokens = phrase.lower().split()
    if not tokens:
        return None
    total = 0
    current = 0
    for tok in tokens:
        if tok in _ONES:
            current += _ONES[tok]
        elif tok == "sepuluh":
            current += 10
        elif tok == "sebelas":
            current += 11
        elif tok == "belas":
            current = (current if current else 1) + 10
        elif tok == "puluh":
            current = (current if current else 1) * 10
        elif tok == "seratus":
            current += 100
        elif tok == "ratus":
            current = (current if current else 1) * 100
        elif tok == "seribu":
            total += 1000
        elif tok == "ribu":
            total += (current if current else 1) * 1000
            current = 0
        else:
            return None
    return total + current


def get_known_ingredients_summary() -> List[Dict[str, str]]:
    """Ringkasan bahan baku standar untuk diinjeksikan ke prompt OCR Vision."""
    return [
        {"name": canonical, "standard_unit": meta["standard_unit"]}
        for canonical, meta in INGREDIENT_CATALOG.items()
    ]


def _strip_prices(text: str) -> str:
    cleaned = text
    for pat in PRICE_PATTERNS:
        cleaned = pat.sub(" ", cleaned)
    return cleaned


def _normalize_fractions(text: str) -> str:
    cleaned = text
    for pat, replacement in SE_PREFIX_PATTERNS:
        cleaned = pat.sub(replacement, cleaned)
    for pat, replacement in FRACTION_PATTERNS:
        cleaned = pat.sub(replacement, cleaned)

    def _replace_num_phrase(match: re.Match) -> str:
        val = _words_to_int(match.group("phrase"))
        return str(val) if val is not None else match.group(0)

    cleaned = NUMBER_PHRASE_REGEX.sub(_replace_num_phrase, cleaned)
    return cleaned


def _resolve_alias(raw_name: str) -> Optional[Dict[str, str]]:
    lowered = raw_name.strip().lower()
    if lowered in INGREDIENT_ALIASES:
        return INGREDIENT_ALIASES[lowered]

    # Fallback untuk hasil OCR seperti "Bakso Sapi Halus Cap Bola"
    for alias in sorted(INGREDIENT_ALIASES.keys(), key=len, reverse=True):
        pattern = rf"\b{_alias_to_regex(alias)}\b"
        if re.search(pattern, lowered):
            return INGREDIENT_ALIASES[alias]
    return None


def _clean_number(val: float) -> float | int:
    return int(val) if float(val).is_integer() else round(float(val), 4)


def normalize_item(
    raw_name: str,
    raw_qty: float,
    raw_unit: str,
    confidence: float = 0.94,
) -> Tuple[Dict[str, Any], List[str]]:
    """Menormalisasi satu item bahan & kuantitas (dipakai bersama oleh jalur NLP teks dan OCR Vision)."""
    warnings: List[str] = []
    clean_name = " ".join((raw_name or "").strip().split())
    if clean_name.lower() not in INGREDIENT_ALIASES:
        cleaned = sanitize_restock_item_name(clean_name)
        if cleaned:
            clean_name = cleaned
    clean_unit = (raw_unit or "").strip().lower() or "pcs"

    alias_info = _resolve_alias(clean_name)
    if alias_info:
        canonical = alias_info["canonical"]
        standard_unit: Optional[str] = alias_info["standard_unit"]
        eff_conf = round(float(confidence), 2)
        is_known = True
    else:
        canonical = clean_name.title()
        standard_unit = None
        eff_conf = round(min(float(confidence), 0.86), 2)
        is_known = False
        warnings.append(
            f"Bahan '{canonical}' adalah bahan baru (belum ada di daftar awal); sistem akan menambahkannya otomatis saat Anda klik Simpan."
        )

    if standard_unit in COUNTABLE_STANDARD_UNITS and clean_unit in GENERIC_COUNT_UNITS:
        norm_unit, multiplier = (standard_unit, 1.0)
    elif clean_unit in UNIT_CONVERSIONS:
        norm_unit, multiplier = UNIT_CONVERSIONS[clean_unit]
    elif clean_unit == "lusin":
        norm_unit, multiplier = (standard_unit or "pcs", 12.0)
    elif clean_unit == "kodi":
        norm_unit, multiplier = (standard_unit or "pcs", 20.0)
    elif clean_unit == "porsi" and canonical == "Mie Basah":
        norm_unit, multiplier = ("gram", 150.0)
    elif clean_unit in {"rak", "tray", "papan"} and canonical == "Telur":
        norm_unit, multiplier = ("butir", 30.0)
    else:
        norm_unit, multiplier = (clean_unit, 1.0)

    if standard_unit and norm_unit != standard_unit:
        warnings.append(
            f"Satuan '{clean_unit}' untuk '{canonical}' belum dikonversi otomatis ke satuan standar '{standard_unit}'; periksa sebelum menyimpan."
        )

    if alias_info and canonical not in BACKEND_REGISTERED_INGREDIENTS:
        warnings.append(
            f"Bahan '{canonical}' belum terdaftar di backend; pastikan sudah ditambahkan di tabel ingredients sebelum disimpan."
        )

    norm_qty = float(raw_qty) * multiplier
    return (
        {
            "raw_name": clean_name.lower(),
            "matched_ingredient_name": canonical,
            "is_new_ingredient": not is_known,
            "quantity": _clean_number(float(raw_qty)),
            "unit": clean_unit,
            "normalized_quantity": _clean_number(norm_qty),
            "normalized_unit": norm_unit,
            "confidence": eff_conf,
        },
        warnings,
    )


def _overlaps(span: Tuple[int, int], occupied: List[Tuple[int, int]]) -> bool:
    return any(span[0] < end and span[1] > start for start, end in occupied)


def sanitize_restock_item_name(raw: str, *, qty_first: bool = False) -> str:
    """Memisahkan frasa kata benda bahan baku dari subjek/kata kerja/klausa kalimat."""
    # ponytail: pemotongan berbasis kamus batas klausa _CLAUSE_BREAK_TOKENS; jika muncul kata kerja/subjek baru di luar daftar, upgrade ke POS/NER tagger atau LLM.
    words = [w.strip(".,;:!?()[]\"'") for w in (raw or "").split() if w.strip(".,;:!?()[]\"'")]
    if not words:
        return ""
    if qty_first:
        qty_first_stop = _BOUNDARY_STOPWORDS | _TRAILING_FILLERS | _ACTION_CLAUSE_VERBS | _SUBJECT_AND_CLAUSE_TOKENS
        kept: List[str] = []
        for w in words:
            if w.lower() in qty_first_stop:
                break
            kept.append(w)
        words = kept
    else:
        if words[-1].lower() in _ACTION_CLAUSE_VERBS:
            return ""
        trailing_cut = _BOUNDARY_STOPWORDS | _TRAILING_FILLERS | _PRE_QTY_BRIDGES | _CLAUSE_BREAK_TOKENS
        while words and words[-1].lower() in trailing_cut:
            words.pop()
        if not words:
            return ""
        cut_idx = -1
        for idx, w in enumerate(words):
            if w.lower() in _CLAUSE_BREAK_TOKENS:
                cut_idx = idx
        if cut_idx != -1:
            words = words[cut_idx + 1:]

    while words and words[0].lower() in _CLAUSE_BREAK_TOKENS:
        words.pop(0)
    trailing_all = _BOUNDARY_STOPWORDS | _TRAILING_FILLERS | _CLAUSE_BREAK_TOKENS
    while words and words[-1].lower() in trailing_all:
        words.pop()

    candidate = " ".join(words).strip()
    lowered = candidate.lower()
    if not candidate or len(candidate) < 2:
        return ""
    if lowered in _GENERIC_NON_INGREDIENTS or lowered in _MENU_PHRASES:
        return ""
    if all(w.lower() in _CLAUSE_BREAK_TOKENS for w in words):
        return ""
    return candidate


def _clean_open_name(raw: str, qty_first: bool = False) -> str:
    return sanitize_restock_item_name(raw, qty_first=qty_first)


_TIGHT_VERB_PREFIX_RE = re.compile(
    r"\b(beli|tambah|restok|restock|masuk|catat|catet)(mie|mi|bakso|baso|bumbu|kemasan|kemasn|daging|ayam|ceker|cekr|telur|telor|kulit|sawi|minyak|kecap|teh|air)\b",
    re.IGNORECASE,
)


def _normalize_tight_spacing(text: str) -> str:
    cleaned = _TIGHT_VERB_PREFIX_RE.sub(r"\1 \2", text or "")
    # Pisahkan angka yang menempel langsung setelah huruf (mis. "bakso50butir" -> "bakso 50butir")
    cleaned = re.sub(r"([a-zA-Z])(\d)", r"\1 \2", cleaned)
    return cleaned


def extract_restock_with_warnings(text: str) -> Tuple[List[Dict[str, Any]], List[str]]:
    """Mengekstrak daftar entitas bahan baku (dua arah urutan kata) beserta peringatan normalisasi."""
    prepared = _normalize_fractions(_strip_prices(_normalize_tight_spacing(text or "")))
    matches: List[Tuple[int, Dict[str, Any], List[str]]] = []
    occupied_spans: List[Tuple[int, int]] = []

    for match in NAME_FIRST_REGEX.finditer(prepared):
        occupied_spans.append(match.span())
        raw_qty = float(match.group("qty").replace(",", "."))
        item, item_warnings = normalize_item(
            raw_name=match.group("name"),
            raw_qty=raw_qty,
            raw_unit=match.group("unit"),
            confidence=0.94,
        )
        matches.append((match.start(), item, item_warnings))

    for match in QTY_FIRST_REGEX.finditer(prepared):
        if _overlaps(match.span(), occupied_spans):
            continue
        occupied_spans.append(match.span())
        raw_qty = float(match.group("qty").replace(",", "."))
        item, item_warnings = normalize_item(
            raw_name=match.group("name"),
            raw_qty=raw_qty,
            raw_unit=match.group("unit"),
            confidence=0.93,
        )
        matches.append((match.start(), item, item_warnings))

    # Pass ke-3 untuk input suara/ketik tanpa satuan pada item yang bisa dihitung (mis. "kemasan bowl 22")
    for regex, conf in ((UNITLESS_NAME_FIRST_REGEX, 0.88), (UNITLESS_QTY_FIRST_REGEX, 0.87)):
        for match in regex.finditer(prepared):
            if _overlaps(match.span(), occupied_spans):
                continue
            occupied_spans.append(match.span())
            raw_name = match.group("name")
            alias_info = _resolve_alias(raw_name)
            inferred_unit = alias_info["standard_unit"] if alias_info else "pcs"
            raw_qty = float(match.group("qty").replace(",", "."))
            item, item_warnings = normalize_item(
                raw_name=raw_name,
                raw_qty=raw_qty,
                raw_unit=inferred_unit,
                confidence=conf,
            )
            matches.append((match.start(), item, item_warnings))

    # Pass ke-4 untuk bahan baku dapur bebas di luar 13 daftar awal (mis. "bawang putih 2 kg", "5 ikat daun bawang")
    for regex, is_qty_first, conf in (
        (OPEN_NAME_FIRST_REGEX, False, 0.85),
        (OPEN_QTY_FIRST_REGEX, True, 0.84),
    ):
        for match in regex.finditer(prepared):
            if _overlaps(match.span(), occupied_spans):
                continue
            clean_name = _clean_open_name(match.group("name"), qty_first=is_qty_first)
            if not clean_name:
                continue
            occupied_spans.append(match.span())
            raw_qty = float(match.group("qty").replace(",", "."))
            item, item_warnings = normalize_item(
                raw_name=clean_name,
                raw_qty=raw_qty,
                raw_unit=match.group("unit"),
                confidence=conf,
            )
            matches.append((match.start(), item, item_warnings))

    matches.sort(key=lambda entry: entry[0])
    items = [entry[1] for entry in matches]
    warnings: List[str] = []
    for entry in matches:
        for warn in entry[2]:
            if warn not in warnings:
                warnings.append(warn)
    return items, warnings


def extract_restock_items(text: str) -> List[Dict[str, Any]]:
    """Wrapper kompatibilitas untuk mengembalikan daftar item saja."""
    return extract_restock_with_warnings(text)[0]
