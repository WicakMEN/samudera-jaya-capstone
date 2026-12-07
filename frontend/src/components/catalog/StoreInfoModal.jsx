import { useEffect, useRef } from "react";
import { Clock, ExternalLink, Info, MapPin, Store, X } from "lucide-react";
import StatusChip from "../ui/StatusChip";

export default function StoreInfoModal({ open, onClose, storeStatus, storeProfile }) {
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
        className="fd-modal-enter relative bg-white w-full sm:max-w-xl max-h-[90dvh] rounded-t-2xl sm:rounded-2xl shadow-fd-xl flex flex-col overflow-hidden"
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
          <div className="rounded-xl border border-[#E5E5E5] p-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-[#525252] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-[#171717]">Jam Operasional</p>
                <p className="text-xs text-[#525252]">Setiap hari, pukul {storeStatus.scheduleText}</p>
              </div>
            </div>
            <StatusChip tone={storeStatus.isOpen ? "success" : "critical"}>{storeStatus.shortLabel}</StatusChip>
          </div>

          <div className="rounded-xl border border-[#E5E5E5] p-4 space-y-1">
            <p className="text-xs font-semibold text-[#525252] uppercase tracking-wide">Alamat Warung</p>
            {storeProfile.hasAddress ? (
              <p className="text-sm text-[#171717]">{storeProfile.address}</p>
            ) : (
              <p className="text-sm text-[#525252]">
                Alamat warung belum diisi. Atur <span className="font-mono text-xs">VITE_STORE_ADDRESS</span> pada file{" "}
                <span className="font-mono text-xs">.env</span> frontend.
              </p>
            )}
          </div>

          {storeProfile.hasMapsEmbed ? (
            <div className="aspect-[16/9] w-full rounded-xl overflow-hidden border border-[#E5E5E5] bg-[#F5F5F5]">
              <iframe
                title="Peta lokasi Samudera Jaya"
                src={storeProfile.mapsEmbedSrc}
                className="w-full h-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#E5E5E5] bg-[#FAFAFA] p-6 text-center space-y-2">
              <MapPin className="w-7 h-7 mx-auto text-[#525252]" strokeWidth={1.75} aria-hidden="true" />
              <p className="text-sm font-medium text-[#171717]">Pratinjau peta belum dikonfigurasi</p>
              <p className="text-xs text-[#525252]">
                Isi <span className="font-mono">VITE_STORE_MAPS_EMBED_URL</span> di <span className="font-mono">.env</span>{" "}
                frontend untuk menampilkan peta langsung.
              </p>
            </div>
          )}

          {storeProfile.hasMaps ? (
            <a
              href={storeProfile.mapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[48px] px-5 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Buka di Google Maps
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="w-full min-h-[48px] px-5 rounded-full bg-[#DC2626] text-white text-sm font-semibold opacity-40 flex items-center justify-center gap-2"
            >
              <MapPin className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Link Google Maps Belum Diatur
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
