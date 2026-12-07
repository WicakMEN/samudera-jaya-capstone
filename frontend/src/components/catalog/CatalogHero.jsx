import { useState } from "react";
import { ArrowDown, MapPin, UtensilsCrossed } from "lucide-react";
import StatusChip from "../ui/StatusChip";

export default function CatalogHero({ storeStatus, storeProfile, onOpenStoreInfo }) {
  const [imgError, setImgError] = useState(false);

  return (
    <section
      aria-label="Profil warung Samudera Jaya"
      className="bg-white rounded-2xl shadow-fd-sm border border-[#E5E5E5] overflow-hidden fd-fade-in mb-6 lg:mb-8"
    >
      <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
        <div className="md:col-span-7 p-5 sm:p-6 flex flex-col justify-center gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={storeStatus.isOpen ? "success" : "critical"}>{storeStatus.shortLabel}</StatusChip>
            <span className="text-xs font-medium text-[#525252]">Buka setiap hari {storeStatus.scheduleText}</span>
          </div>

          <h1 className="font-heading text-2xl sm:text-[28px] font-bold text-[#171717] leading-tight">
            Mie Ayam &amp; Bakso Yamin Samudera Jaya
          </h1>

          <p className="text-sm text-[#525252]">
            Pilih menu favorit Anda langsung dari katalog di bawah, lalu konfirmasi pesanan ke WhatsApp Ibu Sandra sesuai stok real-time.
          </p>

          {storeProfile.hasAddress && (
            <p className="flex items-center gap-1.5 text-xs text-[#525252]">
              <MapPin className="w-4 h-4 text-[#DC2626] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="line-clamp-1">{storeProfile.address}</span>
            </p>
          )}

          <div className="flex flex-wrap gap-2.5 pt-1">
            <a
              href="#daftar-menu"
              className="min-h-[44px] px-5 rounded-full bg-[#DC2626] text-white hover:bg-[#B91C1C] text-sm font-semibold inline-flex items-center gap-2"
            >
              <span>{storeStatus.isOpen ? "Lihat & Pesan Menu" : "Lihat Daftar Menu"}</span>
              <ArrowDown className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={onOpenStoreInfo}
              className="min-h-[44px] px-4 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#F5F5F5] text-sm font-semibold text-[#171717] inline-flex items-center gap-2"
            >
              <MapPin className="w-4 h-4 text-[#DC2626]" strokeWidth={1.75} aria-hidden="true" />
              Lokasi &amp; Peta Warung
            </button>
          </div>
        </div>

        <div className="md:col-span-5 relative aspect-[16/9] md:aspect-auto md:min-h-[220px] bg-[#F5F5F5]">
          {imgError || !storeProfile.heroImage ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-[#525252] p-4 text-center">
              <UtensilsCrossed className="w-8 h-8" strokeWidth={1.75} aria-hidden="true" />
              <span className="text-xs font-medium">Foto hidangan Samudera Jaya</span>
            </div>
          ) : (
            <img
              src={storeProfile.heroImage}
              alt="Hidangan Mie Ayam dan Bakso Yamin Samudera Jaya"
              width={1200}
              height={675}
              fetchPriority="high"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          )}
        </div>
      </div>
    </section>
  );
}
