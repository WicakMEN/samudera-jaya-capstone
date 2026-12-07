"""Pencarian referensi internet langsung (Google News RSS Indonesia + Wikipedia ID/EN)
untuk mendukung riset tren kuliner, ide promo UMKM, dan benchmarking menu/bahan.
"""

import asyncio
import html
import re
import urllib.parse
import xml.etree.ElementTree as ET
from typing import Any, Dict, List

import httpx

_HEADERS = {
    "User-Agent": "SamuderaJayaAssistant/1.0 (+https://localhost)",
    "Accept": "application/xml, application/json, text/xml;q=0.9",
}

_STRIP_COMMAND_RE = re.compile(
    r"^(?:tolong\s+|coba\s+)?(?:cari(?:kan)?|search|riset|lihat|cek)\s+(?:referensi\s+|artikel\s+|berita\s+|ide\s+)?(?:di\s+)?(?:internet|google|web|online)?\s*(?:tentang|soal|mengenai)?\s*",
    re.IGNORECASE,
)
_TRAILING_FILLER_RE = re.compile(r"\s+(?:di\s+internet|di\s+google|di\s+web|online|cuy|dong|ya|lah)\s*[?!.]*$", re.IGNORECASE)


def build_clean_search_query(raw_text: str) -> str:
    cleaned = (raw_text or "").strip()
    cleaned = _STRIP_COMMAND_RE.sub("", cleaned).strip()
    cleaned = _TRAILING_FILLER_RE.sub("", cleaned).strip(" ?!.,")
    if len(cleaned) < 3:
        return "promo kuliner mie ayam bakso indonesia"
    # Pastikan konteks kuliner / UMKM tetap relevan jika query singkat
    if not re.search(r"\b(?:kuliner|mie|mi|bakso|warung|umkm|restoran|makanan|minuman|promo|harga|menu)\b", cleaned, re.IGNORECASE):
        cleaned = f"{cleaned} kuliner UMKM"
    return cleaned[:120]


def _clean_html(raw: str) -> str:
    no_tags = re.sub(r"<[^>]+>", " ", raw or "")
    return re.sub(r"\s+", " ", html.unescape(no_tags)).strip()


async def _fetch_google_news_rss(client: httpx.AsyncClient, query: str, limit: int = 4) -> List[Dict[str, Any]]:
    url = f"https://news.google.com/rss/search?q={urllib.parse.quote(query)}&hl=id&gl=ID&ceid=ID:id"
    try:
        resp = await client.get(url, headers=_HEADERS)
        if resp.status_code != 200 or not resp.text:
            return []
        root = ET.fromstring(resp.text)
        out: List[Dict[str, Any]] = []
        for item in root.findall(".//item")[:limit]:
            raw_title = (item.findtext("title") or "").strip()
            link = (item.findtext("link") or "").strip()
            pub_date = (item.findtext("pubDate") or "").strip()
            desc = _clean_html(item.findtext("description") or "")
            source_el = item.find("source")
            source_name = (source_el.text or "").strip() if source_el is not None else ""
            if not source_name and " - " in raw_title:
                raw_title, source_name = raw_title.rsplit(" - ", 1)
            if raw_title and link.startswith("http"):
                out.append({
                    "title": raw_title.strip(),
                    "url": link,
                    "source": source_name or "Google News ID",
                    "snippet": desc[:220] if desc and desc != raw_title else f"Referensi berita ({pub_date[:16]})" if pub_date else "Referensi berita kuliner/UMKM",
                })
        return out
    except Exception:
        return []


async def _fetch_wikipedia_id(client: httpx.AsyncClient, query: str, limit: int = 3) -> List[Dict[str, Any]]:
    url = (
        "https://id.wikipedia.org/w/api.php"
        f"?action=query&list=search&srsearch={urllib.parse.quote(query)}&format=json&srlimit={limit}"
    )
    try:
        resp = await client.get(url, headers=_HEADERS)
        if resp.status_code != 200:
            return []
        hits = resp.json().get("query", {}).get("search", []) or []
        out: List[Dict[str, Any]] = []
        for h in hits:
            title = str(h.get("title") or "").strip()
            snippet = _clean_html(str(h.get("snippet") or ""))
            if title:
                slug = urllib.parse.quote(title.replace(" ", "_"))
                out.append({
                    "title": title,
                    "url": f"https://id.wikipedia.org/wiki/{slug}",
                    "source": "Wikipedia ID",
                    "snippet": snippet[:220],
                })
        return out
    except Exception:
        return []


async def search_web_references(raw_query: str, max_results: int = 5) -> Dict[str, Any]:
    query = build_clean_search_query(raw_query)
    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
        news_task = _fetch_google_news_rss(client, query, limit=max_results)
        wiki_task = _fetch_wikipedia_id(client, query, limit=2)
        news_hits, wiki_hits = await asyncio.gather(news_task, wiki_task)

    combined: List[Dict[str, Any]] = []
    seen_urls = set()
    for entry in news_hits + wiki_hits:
        u = entry.get("url", "")
        if u and u not in seen_urls:
            seen_urls.add(u)
            combined.append(entry)
        if len(combined) >= max_results:
            break

    return {
        "query": query,
        "results": combined,
        "sources_count": len(combined),
    }
