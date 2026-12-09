import { useCallback, useEffect, useRef, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Bot,
  ClipboardPlus,
  Mail,
  Package,
  ReceiptText,
  ShoppingBag,
  ShoppingCart,
  UtensilsCrossed,
  X
} from "lucide-react";

export const TOUR_STORAGE_KEY = "sj_dashboard_tour_done_v2";

export const TOUR_STEPS = [
  {
    tab: "kasir",
    target: "nav-all",
    fallbackTarget: "nav-kasir",
    section: "Navigasi Utama",
    icon: BookOpen,
    title: "Selamat Datang di Dashboard Samudera Jaya",
    body: "Dashboard ini menyatukan enam menu kerja: Kasir & Antrean, Menu & Promo, Inventaris & ROP, Asisten AI Cerdas, Analitik & Laporan, serta Email & Integrasi.",
    tip: "Anda dapat memutar ulang panduan ini kapan saja lewat tombol Panduan di navigasi."
  },
  {
    tab: "kasir",
    target: "cashier-queue",
    fallbackTarget: "nav-kasir",
    section: "Kasir & Antrean",
    icon: ShoppingCart,
    title: "Kelola Antrean Katalog & WhatsApp",
    body: "Pesanan dari Web Katalog (termasuk pre-order dan pengantaran) masuk otomatis dengan status Menunggu Konfirmasi. Gunakan filter status lalu klik Tandai Selesai setelah transaksi beres.",
    tip: "Setiap pesanan yang selesai otomatis memotong stok bahan baku sesuai resep."
  },
  {
    tab: "kasir",
    target: "cashier-pos",
    fallbackTarget: "nav-kasir",
    section: "Kasir & Antrean",
    icon: ReceiptText,
    title: "Catat Transaksi Kasir Offline (Mini-POS)",
    body: "Gunakan panel ini untuk mencatat pembeli makan di tempat langsung di warung tanpa harus membuka halaman katalog. Pilih menu dan jumlah porsi, lalu simpan transaksi.",
    tip: "Stok bahan baku juga ikut terpotong otomatis saat transaksi offline disimpan."
  },
  {
    tab: "menu",
    target: "menu-controls",
    fallbackTarget: "nav-menu",
    section: "Menu & Promo",
    icon: UtensilsCrossed,
    title: "Atur Daftar Menu, Resep & Banner Promo",
    body: "Kelola daftar menu, harga, foto, dan takaran resep bahan baku per porsi, serta ekspor katalog ke CSV/PDF. Pindah ke sub-tab Iklan & Promo untuk mengatur banner diskon di katalog.",
    tip: "Pastikan resep tiap menu terisi agar pemotongan stok saat penjualan tetap akurat."
  },
  {
    tab: "inventaris",
    target: "inventory-stock",
    fallbackTarget: "nav-inventaris",
    section: "Inventaris & ROP",
    icon: Package,
    title: "Pantau Stok Bahan & Peringatan ROP",
    body: "Bahan yang sudah kosong berlabel Habis, sedangkan bahan di bawah batas aman berlabel Stok Tipis dengan penanda garis batas ROP. Klik Sesuaikan bila stok fisik di dapur berbeda.",
    tip: "Banner peringatan di bagian atas selalu mengingatkan bahan yang perlu segera dibeli."
  },
  {
    tab: "inventaris",
    target: "inventory-restock",
    fallbackTarget: "nav-inventaris",
    section: "Inventaris & ROP",
    icon: ClipboardPlus,
    title: "Input Cepat lewat Restock Manual",
    body: "Pakai form Restock Manual untuk menambah stok bahan baku secara langsung ketika jumlah belanja sudah pasti, atau sebagai cadangan saat tidak memakai Asisten AI.",
    tip: "Semua penambahan stok tercatat otomatis di tabel Riwayat Aktivitas Stok."
  },
  {
    tab: "ai-restock",
    target: "ai-workspace",
    fallbackTarget: "nav-ai-restock",
    section: "Asisten AI Cerdas",
    icon: Bot,
    title: "Catat Belanja & Kelola Warung via Asisten AI",
    body: "Kirim catatan belanja lewat teks, suara, atau foto nota untuk diubah menjadi Kartu Konfirmasi sebelum disimpan ke stok. Asisten AI juga siap membantu kelola menu, promo, dan laporan.",
    tip: "Stok database tidak berubah sebelum Anda memeriksa hasil baca dan menekan Simpan."
  },
  {
    tab: "analitik",
    target: "analytics-overview",
    fallbackTarget: "nav-analitik",
    section: "Analitik & Laporan",
    icon: BarChart3,
    title: "Pantau Tren Omzet & Ekspor Laporan",
    body: "Pilih rentang waktu cepat atau tanggal kustom untuk melihat ringkasan omzet, grafik tren penjualan harian, dan daftar menu terlaris, lalu unduh rekap CSV atau PDF.",
    tip: "Gunakan perbandingan periode untuk melihat menu yang paling laris minggu ini."
  },
  {
    tab: "analitik",
    target: "analytics-rop",
    fallbackTarget: "nav-analitik",
    section: "Analitik & Laporan",
    icon: ShoppingBag,
    title: "Cek Rekomendasi Belanja Berbasis ROP",
    body: "Bagian ini merangkum bahan baku yang sudah mencapai batas ROP beserta estimasi jumlah yang perlu dibeli. Tekan Restock Sekarang untuk langsung membuka form belanja terisi.",
    tip: "Jika semua stok aman di atas batas ROP, daftar ini akan menampilkan status aman."
  },
  {
    tab: "integrasi",
    target: "integrations-form",
    fallbackTarget: "nav-integrasi",
    section: "Email & Integrasi",
    icon: Mail,
    title: "Atur Google Login & Notifikasi Email SMTP",
    body: "Simpan Client ID Google Login dan konfigurasi Email SMTP untuk pengiriman nota pesanan serta reset sandi otomatis. Anda juga bisa mengirim tes email dan melihat kotak log di bawah.",
    tip: "Selesai! Klik Mulai Bekerja untuk kembali ke tab Kasir & Antrean."
  }
];

function findVisibleElement(targetName) {
  if (!targetName || typeof document === "undefined") return null;
  const nodes = document.querySelectorAll(`[data-tour="${targetName}"]`);
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function computeClampedRect(el) {
  if (!el || typeof window === "undefined") return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  const pad = 6;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rawTop = r.top - pad;
  const rawLeft = r.left - pad;
  const rawRight = r.right + pad;
  const rawBottom = r.bottom + pad;
  if (rawBottom <= 12 || rawTop >= vh - 12 || rawRight <= 12 || rawLeft >= vw - 12) {
    return null;
  }
  const top = Math.max(6, Math.round(rawTop));
  const left = Math.max(6, Math.round(rawLeft));
  const right = Math.min(vw - 6, Math.round(rawRight));
  const bottom = Math.min(vh - 6, Math.round(rawBottom));
  return {
    top,
    left,
    width: Math.max(24, right - left),
    height: Math.max(24, bottom - top)
  };
}

export default function OnboardingTour({ open, onClose, onComplete, onSelectTab }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [spotRect, setSpotRect] = useState(null);
  const dialogRef = useRef(null);
  const scrolledKeyRef = useRef("");
  const onCloseRef = useRef(onClose);
  const onSelectTabRef = useRef(onSelectTab);
  onCloseRef.current = onClose;
  onSelectTabRef.current = onSelectTab;

  const measureSpot = useCallback(() => {
    if (!open) {
      setSpotRect(null);
      return;
    }
    const step = TOUR_STEPS[stepIndex];
    if (!step) return;
    const primaryEl = findVisibleElement(step.target);
    const el = primaryEl || findVisibleElement(step.fallbackTarget);
    const key = `${stepIndex}:${primaryEl ? step.target : step.fallbackTarget}`;
    if (el && scrolledKeyRef.current !== key) {
      scrolledKeyRef.current = key;
      el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    }
    const nextRect = computeClampedRect(el);
    setSpotRect((prev) => {
      if (!prev && !nextRect) return prev;
      if (
        prev &&
        nextRect &&
        prev.top === nextRect.top &&
        prev.left === nextRect.left &&
        prev.width === nextRect.width &&
        prev.height === nextRect.height
      ) {
        return prev;
      }
      return nextRect;
    });
  }, [open, stepIndex]);

  useEffect(() => {
    if (!open) {
      scrolledKeyRef.current = "";
      return;
    }
    setStepIndex(0);
    onSelectTabRef.current?.(TOUR_STEPS[0].tab);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    onSelectTabRef.current?.(TOUR_STEPS[stepIndex].tab);
    const raf = requestAnimationFrame(measureSpot);
    const t1 = setTimeout(measureSpot, 100);
    const t2 = setTimeout(measureSpot, 300);
    const t3 = setTimeout(measureSpot, 550);

    let observerRaf = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(observerRaf);
      observerRaf = requestAnimationFrame(measureSpot);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    window.addEventListener("resize", measureSpot);
    window.addEventListener("scroll", measureSpot, true);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(observerRaf);
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      observer.disconnect();
      window.removeEventListener("resize", measureSpot);
      window.removeEventListener("scroll", measureSpot, true);
    };
  }, [open, stepIndex, measureSpot]);

  useEffect(() => {
    if (!open) return undefined;
    const closeBtn = dialogRef.current?.querySelector("button");
    closeBtn?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") {
        onCloseRef.current?.();
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable) {
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setStepIndex((i) => Math.max(0, i - 1));
      }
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
  const isRightSideTarget =
    typeof window !== "undefined" &&
    window.innerWidth >= 1024 &&
    Boolean(spotRect) &&
    spotRect.left + spotRect.width / 2 > window.innerWidth * 0.52;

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

      <div
        className={`fixed inset-0 z-[51] pointer-events-none flex items-end sm:items-center lg:items-end justify-center p-4 pb-24 lg:p-6 ${
          isRightSideTarget ? "lg:justify-start" : "lg:justify-end"
        }`}
      >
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
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-11 h-11 rounded-xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#DC2626]">
                    Langkah {stepIndex + 1} dari {TOUR_STEPS.length} · {step.section}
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

            <nav aria-label="Pilih langkah panduan" className="flex items-center justify-center gap-1 pt-0.5">
              {TOUR_STEPS.map((s, idx) => {
                const active = idx === stepIndex;
                return (
                  <button
                    key={`${s.tab}-${s.target}`}
                    type="button"
                    onClick={() => setStepIndex(idx)}
                    aria-label={`Langkah ${idx + 1}: ${s.title}`}
                    aria-current={active ? "step" : undefined}
                    className="h-8 px-1 flex items-center justify-center rounded-md focus-visible:outline-2"
                  >
                    <span
                      className={`block h-2 rounded-full motion-safe:transition-all motion-safe:duration-200 ${
                        active ? "w-6 bg-[#DC2626]" : "w-2 bg-[#D4D4D4] hover:bg-[#737373]"
                      }`}
                    />
                  </button>
                );
              })}
            </nav>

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
