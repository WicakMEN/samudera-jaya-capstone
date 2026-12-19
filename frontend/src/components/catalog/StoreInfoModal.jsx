import { useEffect, useRef } from "react";
import { Clock, MessageCircle, Store, X } from "lucide-react";
import StatusChip from "../ui/StatusChip";
import StoreLocationMap from "./StoreLocationMap";

export default function StoreInfoModal({
  open,
  onClose,
  storeStatus,
  storeProfile,
  storeLocation,
  buyerLocation,
  onSelectBuyerLocation,
  onAddressResolved
}) {
  const closeBtnRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    closeBtnRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onCloseRef.current?.();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  const displayAddress = storeProfile?.address || storeLocation?.address;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <button
        type="button"
        aria-label="Tutup info warung"
        tabIndex={-1}
        onClick={onClose}
        className="fd-backdrop-enter absolute inset-0 bg-black/50"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="store-info-title"
        className="fd-modal-enter relative bg-white w-full sm:max-w-2xl max-h-[90dvh] rounded-t-2xl sm:rounded-2xl shadow-fd-xl flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#F5F5F5]">
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-[#DC2626]" strokeWidth={1.75} aria-hidden="true" />
            <h2 id="store-info-title" className="text-lg font-semibold text-[#171717]">
              Info &amp; Lokasi Warung
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup info warung"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-[#525252] hover:bg-[#F5F5F5]"
          >
            <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="space-y-3 pb-4 border-b border-[#F5F5F5]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm text-[#171717]">
                <Clock className="w-4 h-4 text-[#525252] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-semibold">Jam Operasional:</span>
                <span className="text-[#525252]">Setiap hari, {storeStatus.scheduleText}</span>
              </div>
              <StatusChip tone={storeStatus.isOpen ? "success" : "critical"}>{storeStatus.shortLabel}</StatusChip>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#525252] uppercase tracking-wide">Alamat Warung</p>
              {displayAddress ? (
                <p className="text-sm text-[#171717] mt-0.5">{displayAddress}</p>
              ) : (
                <p className="text-sm text-[#525252] mt-0.5">
                  Alamat warung belum diisi. Atur <span className="font-mono text-xs">VITE_STORE_ADDRESS</span> pada
                  file <span className="font-mono text-xs">.env</span> frontend.
                </p>
              )}
            </div>

            {storeLocation?.whatsapp_number && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div>
                  <p className="text-xs font-semibold text-[#525252] uppercase tracking-wide">WhatsApp Warung</p>
                  <p className="text-sm font-medium text-[#171717] mt-0.5">
                    {storeLocation.whatsapp_display || `+${storeLocation.whatsapp_number}`} (Ibu Sandra)
                  </p>
                </div>
                <a
                  href={`https://wa.me/${storeLocation.whatsapp_number}?text=${encodeURIComponent("Halo Samudera Jaya, saya ingin bertanya tentang menu.")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#15803D] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#166534]"
                >
                  <MessageCircle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Chat WhatsApp
                </a>
              </div>
            )}
          </div>

          <StoreLocationMap
            store={storeLocation}
            buyerLocation={buyerLocation}
            onSelectBuyerLocation={onSelectBuyerLocation}
            onAddressResolved={onAddressResolved}
            googleMapsUrl={storeProfile?.mapsHref || storeLocation?.google_maps_url}
            heightClass="h-60 sm:h-72"
          />
        </div>
      </section>
    </div>
  );
}
