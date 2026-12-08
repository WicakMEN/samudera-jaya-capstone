import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ExternalLink } from "lucide-react";
import { formatRupiah } from "../../utils/format";

export const DEFAULT_STORE_LOCATION = {
  name: "Bakso & Mie Ayam Samudera Jaya",
  short_name: "Samudera Jaya",
  address: "Cinunuk, Kec. Cileunyi, Kabupaten Bandung, Jawa Barat 40622",
  lat: -6.9478799,
  lng: 107.7336231,
  google_maps_url: "https://maps.app.goo.gl/vnAQk8YVeSqPTv9g6",
  directions_url: "https://www.google.com/maps/dir/?api=1&destination=-6.9478799,107.7336231",
  open_time: "11:00",
  close_time: "20:30",
  free_delivery_radius_km: 2,
  delivery_rate_per_km: 2000,
  max_recommended_radius_km: 15
};

export function calcHaversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function estimateDeliveryFromCoords(buyerLat, buyerLng, store = DEFAULT_STORE_LOCATION) {
  if (!Number.isFinite(Number(buyerLat)) || !Number.isFinite(Number(buyerLng))) {
    return null;
  }
  const dist = calcHaversineKm(store.lat, store.lng, Number(buyerLat), Number(buyerLng));
  const freeKm = Number(store.free_delivery_radius_km ?? 2);
  const rate = Number(store.delivery_rate_per_km ?? 2000);
  const maxKm = Number(store.max_recommended_radius_km ?? 15);
  const chargeable = Math.max(0, dist - freeKm);
  const fee = dist <= freeKm ? 0 : Math.min(50000, Math.max(2000, Math.round((chargeable * rate) / 500) * 500));
  return {
    distance_km: dist,
    delivery_fee: fee,
    within_radius: dist <= maxKm
  };
}

export async function reverseGeocodeCoords(lat, lng) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) return "";
    const data = await res.json();
    return String(data?.display_name || "").split(",").slice(0, 4).join(",").trim();
  } catch {
    return "";
  }
}

export default function StoreLocationMap({
  store = DEFAULT_STORE_LOCATION,
  buyerLocation = null,
  onSelectBuyerLocation = null,
  interactive = true,
  heightClass = "h-56",
  onAddressResolved = null,
  googleMapsUrl = ""
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const storeMarkerRef = useRef(null);
  const buyerMarkerRef = useRef(null);
  const lineRef = useRef(null);

  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState("");

  const activeStore = store || DEFAULT_STORE_LOCATION;
  const mapsUrl = googleMapsUrl || activeStore.google_maps_url;
  const quote = buyerLocation
    ? estimateDeliveryFromCoords(buyerLocation.lat, buyerLocation.lng, activeStore)
    : null;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const map = L.map(containerRef.current, {
      center: [activeStore.lat, activeStore.lng],
      zoom: 16,
      zoomControl: true,
      scrollWheelZoom: false
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19
    }).addTo(map);

    const storeIcon = L.divIcon({
      className: "sj-store-pin",
      html: `<div style="width:max-content;display:inline-flex;align-items:center;background:#DC2626;color:#fff;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:700;line-height:1.2;white-space:nowrap;border:2px solid #fff;box-shadow:0 4px 10px rgba(0,0,0,0.28);transform:translate(-50%,-100%);">Bakso Samudera Jaya</div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });

    storeMarkerRef.current = L.marker([activeStore.lat, activeStore.lng], { icon: storeIcon })
      .addTo(map)
      .bindPopup(
        `<strong>${activeStore.name}</strong><br/><span style="font-size:12px">${activeStore.address}</span>`
      );

    if (interactive && onSelectBuyerLocation) {
      map.on("click", async (ev) => {
        setGpsError("");
        const nextLat = Number(ev.latlng.lat.toFixed(6));
        const nextLng = Number(ev.latlng.lng.toFixed(6));
        onSelectBuyerLocation({ lat: nextLat, lng: nextLng, source: "map_pin" });
        if (onAddressResolved) {
          const addr = await reverseGeocodeCoords(nextLat, nextLng);
          if (addr) onAddressResolved(addr);
        }
      });
    }

    mapRef.current = map;
    const t1 = setTimeout(() => map.invalidateSize(), 180);
    const t2 = setTimeout(() => map.invalidateSize(), 360);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      map.remove();
      mapRef.current = null;
      storeMarkerRef.current = null;
      buyerMarkerRef.current = null;
      lineRef.current = null;
    };
  }, [activeStore.address, activeStore.lat, activeStore.lng, activeStore.name, interactive, onAddressResolved, onSelectBuyerLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (buyerMarkerRef.current) {
      buyerMarkerRef.current.remove();
      buyerMarkerRef.current = null;
    }
    if (lineRef.current) {
      lineRef.current.remove();
      lineRef.current = null;
    }

    if (buyerLocation && Number.isFinite(buyerLocation.lat) && Number.isFinite(buyerLocation.lng)) {
      const buyerIcon = L.divIcon({
        className: "sj-buyer-pin",
        html: `<div style="width:max-content;display:inline-flex;align-items:center;background:#2563EB;color:#fff;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:700;line-height:1.2;white-space:nowrap;border:2px solid #fff;box-shadow:0 4px 10px rgba(37,99,235,0.35);transform:translate(-50%,-100%);">Lokasi Pembeli</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });

      buyerMarkerRef.current = L.marker([buyerLocation.lat, buyerLocation.lng], {
        icon: buyerIcon,
        draggable: Boolean(interactive && onSelectBuyerLocation)
      }).addTo(map);

      if (interactive && onSelectBuyerLocation) {
        buyerMarkerRef.current.on("dragend", async (ev) => {
          const pos = ev.target.getLatLng();
          const nextLat = Number(pos.lat.toFixed(6));
          const nextLng = Number(pos.lng.toFixed(6));
          onSelectBuyerLocation({ lat: nextLat, lng: nextLng, source: "map_drag" });
          if (onAddressResolved) {
            const addr = await reverseGeocodeCoords(nextLat, nextLng);
            if (addr) onAddressResolved(addr);
          }
        });
      }

      lineRef.current = L.polyline(
        [
          [activeStore.lat, activeStore.lng],
          [buyerLocation.lat, buyerLocation.lng]
        ],
        { color: "#DC2626", weight: 2.5, dashArray: "6, 6", opacity: 0.75 }
      ).addTo(map);

      const bounds = L.latLngBounds([
        [activeStore.lat, activeStore.lng],
        [buyerLocation.lat, buyerLocation.lng]
      ]);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    } else {
      map.setView([activeStore.lat, activeStore.lng], 16);
    }
  }, [activeStore.lat, activeStore.lng, buyerLocation, interactive, onAddressResolved, onSelectBuyerLocation]);

  function handleCheckGps() {
    if (!onSelectBuyerLocation) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Browser belum mendukung GPS otomatis. Klik langsung di peta untuk menaruh pin lokasi Anda.");
      return;
    }
    setLocating(true);
    setGpsError("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        onSelectBuyerLocation({ lat: nextLat, lng: nextLng, source: "gps" });
        setLocating(false);
        if (onAddressResolved) {
          const addr = await reverseGeocodeCoords(nextLat, nextLng);
          if (addr) onAddressResolved(addr);
        }
      },
      (err) => {
        setLocating(false);
        setGpsError(
          err?.code === 1
            ? "Izin lokasi GPS ditolak browser. Anda tetap bisa klik atau seret pin langsung pada peta."
            : "Lokasi GPS belum terdeteksi. Klik titik rumah Anda langsung di peta."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  return (
    <div className="space-y-2.5">
      <div className={`w-full rounded-xl overflow-hidden border border-[#E5E5E5] bg-[#F5F5F5] relative z-0 ${heightClass}`}>
        <div ref={containerRef} className="w-full h-full" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[40px] px-4 rounded-full bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C] inline-flex items-center gap-1.5"
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Google Maps Warung
        </a>

        {onSelectBuyerLocation && (
          <button
            type="button"
            onClick={handleCheckGps}
            disabled={locating}
            className="min-h-[40px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium text-[#171717] hover:bg-[#F5F5F5] disabled:opacity-60 inline-flex items-center"
          >
            {locating ? "Mendeteksi GPS..." : buyerLocation ? "Perbarui GPS Saya" : "Cek GPS Saya"}
          </button>
        )}

        <a
          href={
            buyerLocation
              ? `https://www.google.com/maps/dir/?api=1&origin=${buyerLocation.lat},${buyerLocation.lng}&destination=${activeStore.lat},${activeStore.lng}`
              : activeStore.directions_url
          }
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[40px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium text-[#171717] hover:bg-[#F5F5F5] inline-flex items-center"
        >
          {buyerLocation ? "Rute Saya ke Warung" : "Petunjuk Arah"}
        </a>
      </div>

      {quote && (
        <div className="pt-0.5 text-xs text-[#525252] flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p>
            Jarak ke warung{" "}
            <span className="font-semibold text-[#171717]">{quote.distance_km} km</span>
            <span className="mx-1.5 text-[#D4D4D4]" aria-hidden="true">·</span>
            Estimasi ongkir{" "}
            <span className="font-semibold text-[#171717]">
              {quote.delivery_fee === 0 ? "Gratis (<= 2 km)" : formatRupiah(quote.delivery_fee)}
            </span>
          </p>
          {!quote.within_radius && (
            <p className="font-medium text-[#B45309]">
              Di luar {activeStore.max_recommended_radius_km} km (tersedia Ambil Sendiri Terjadwal)
            </p>
          )}
        </div>
      )}

      {interactive && onSelectBuyerLocation && (
        <p className="text-xs text-[#737373]">
          Tips: Klik titik mana saja pada peta (atau seret pin biru) untuk menentukan lokasi Anda.
        </p>
      )}

      {gpsError && (
        <p role="alert" className="text-xs text-[#B91C1C] bg-[#FEE2E2] rounded-xl px-3 py-2">
          {gpsError}
        </p>
      )}
    </div>
  );
}
