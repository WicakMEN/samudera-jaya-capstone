import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, BookOpen, Package, ReceiptText, ShoppingCart, X } from "lucide-react";

export const TOUR_STORAGE_KEY = "sj_dashboard_tour_done_v1";

export const TOUR_STEPS = [
  {
    tab: "kasir",
    target: "nav-all",
    icon: BookOpen,
    title: "Selamat Datang di Dashboard Samudera Jaya",
    body: "Dashboard ini membantu mencatat pesanan online dan makan di tempat, memantau stok bahan baku, mencatat belanja pasar, dan melihat laporan penjualan dalam satu tempat.",
    tip: "Anda dapat memutar ulang panduan ini kapan saja lewat tombol Panduan."
  },
  {
    tab: "kasir",
    target: "nav-kasir",
    icon: ShoppingCart,
    title: "Kelola Antrean WhatsApp & Kasir Offline",
    body: "Pesanan dari Web Katalog masuk otomatis dengan status Menunggu Konfirmasi. Klik Tandai Selesai setelah sepakat di WhatsApp, atau gunakan panel kanan untuk mencatat pembeli makan di tempat. Stok bahan langsung terpotong otomatis.",
    tip: "Gunakan filter status untuk memantau pesanan yang belum diproses."
  },
  {
    tab: "inventaris",
    target: "nav-inventaris",
    icon: Package,
    title: "Pantau Stok Bahan & Peringatan ROP",
    body: "Bahan yang sudah kosong tampil berlabel Habis, sedangkan bahan di bawah batas aman tampil berlabel Stok Tipis. Gunakan tombol Sesuaikan jika stok fisik berbeda, atau pakai form Restock Manual sebagai cadangan.",
    tip: "Banner merah di atas layar akan selalu mengingatkan bila ada bahan yang perlu dibeli."
  },
  {
    tab: "ai-restock",
    target: "nav-ai-restock",
    icon: ReceiptText,
    title: "Catat Belanja Lebih Cepat dengan Asisten AI",
    body: "Cukup ketik, ucapkan, atau unggah foto nota belanja pasar. Sistem akan membacanya menjadi Kartu Konfirmasi. Selalu periksa dan ubah jika perlu sebelum menekan Ya, Simpan ke Stok.",
    tip: "Stok di database tidak akan berubah sebelum Anda menekan konfirmasi."
  },
  {
    tab: "analitik",
    target: "nav-analitik",
    icon: BarChart3,
    title: "Pantau Grafik Penjualan & Rekomendasi Belanja",
    body: "Lihat tren omzet harian, menu terlaris, dan daftar rekomendasi bahan baku yang perlu dibeli. Anda juga bisa langsung menekan Restock Sekarang atau mengunduh rekap penjualan dalam format CSV.",
    tip: "Selesai! Klik Mulai Bekerja untuk mulai menggunakan dashboard."
  }
];

function findVisibleTargetRect(targetName) {
  if (!targetName || typeof document === "undefined") return null;
  const nodes = document.querySelectorAll(`[data-tour="${targetName}"]`);
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      const pad = 4;
      return {
        top: Math.max(4, Math.round(r.top - pad)),
        left: Math.max(4, Math.round(r.left - pad)),
        width: Math.round(r.width + pad * 2),
        height: Math.round(r.height + pad * 2)
      };
    }
  }
  return null;
}

export default function OnboardingTour({ open, onClose, onComplete, onSelectTab }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [spotRect, setSpotRect] = useState(null);
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const onSelectTabRef = useRef(onSelectTab);
  onCloseRef.current = onClose;
  onSelectTabRef.current = onSelectTab;

  const measureSpot = useCallback(() => {
    if (!open) {
      setSpotRect(null);
      return;
    }
    const target = TOUR_STEPS[stepIndex]?.target;
    setSpotRect(findVisibleTargetRect(target));
  }, [open, stepIndex]);

  useEffect(() => {
    if (!open) return;
    setStepIndex(0);
    onSelectTabRef.current?.(TOUR_STEPS[0].tab);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    onSelectTabRef.current?.(TOUR_STEPS[stepIndex].tab);
    const raf = requestAnimationFrame(measureSpot);
    const timer = setTimeout(measureSpot, 80);
    window.addEventListener("resize", measureSpot);
    window.addEventListener("scroll", measureSpot, true);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener("resize", measureSpot);
      window.removeEventListener("scroll", measureSpot, true);
    };
  }, [open, stepIndex, measureSpot]);

  useEffect(() => {
    if (!open) return undefined;
    const closeBtn = dialogRef.current?.querySelector("button");
    closeBtn?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onCloseRef.current?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  const step = TOUR_STEPS[stepIndex];
  const Icon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;
  const progressPct = Math.round(((stepIndex + 1) / TOUR_STEPS.length) * 100);

  return (
    <>
      <button
        type="button"
        aria-label="Tutup panduan"
        tabIndex={-1}
        onClick={onClose}
        className={spotRect ? "fixed inset-0 z-[49] bg-transparent" : "fd-backdrop-enter fixed inset-0 z-[49] bg-black/55"}
      />

      {spotRect && (
        <div
          aria-hidden="true"
          className="fixed z-50 rounded-xl pointer-events-none motion-safe:transition-all motion-safe:duration-300"
          style={{
            top: spotRect.top,
            left: spotRect.left,
            width: spotRect.width,
            height: spotRect.height,
            boxShadow: "0 0 0 2px #FFFFFF, 0 0 0 5px #DC2626, 0 0 0 9999px rgba(0, 0, 0, 0.55)"
          }}
        />
      )}

      <div className="fixed inset-0 z-[51] pointer-events-none flex items-center lg:items-end lg:justify-end justify-center p-4 pb-24 lg:p-6">
        <section
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-title"
          className="fd-modal-enter pointer-events-auto relative w-full sm:max-w-lg bg-white rounded-2xl shadow-fd-xl border border-[#E5E5E5] overflow-hidden"
        >
          <div className="h-1.5 w-full bg-[#F5F5F5]" aria-hidden="true">
            <div
              className="h-full bg-[#DC2626] motion-safe:transition-all motion-safe:duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-[#DC2626]">
                    Langkah {stepIndex + 1} dari {TOUR_STEPS.length}
                  </p>
                  <h2 id="onboarding-title" className="text-lg font-semibold text-[#171717] leading-snug">
                    {step.title}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup panduan"
                className="w-11 h-11 -mr-2 -mt-2 rounded-xl flex items-center justify-center text-[#525252] hover:bg-[#F5F5F5] shrink-0"
              >
                <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm text-[#171717] leading-relaxed">{step.body}</p>

            <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] p-3 text-xs text-[#525252]">
              <span className="font-semibold text-[#171717]">Catatan: </span>
              {step.tip}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[#525252] hover:bg-[#F5F5F5]"
              >
                Lewati
              </button>

              <div className="flex items-center gap-2 ml-auto">
                {!isFirst && (
                  <button
                    type="button"
                    onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                    className="min-h-[44px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-sm font-semibold text-[#171717] hover:bg-[#F5F5F5]"
                  >
                    Sebelumnya
                  </button>
                )}
                {isLast ? (
                  <button
                    type="button"
                    onClick={onComplete}
                    className="min-h-[44px] px-6 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C]"
                  >
                    Mulai Bekerja
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                    className="min-h-[44px] px-6 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C]"
                  >
                    Lanjut
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
