import { useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2
} from "lucide-react";
import { formatDateTime, formatRupiah, resolveMediaUrl } from "../../utils/format";

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function openPrintableReceipt(ord) {
  const modeLabel =
    ord.fulfillment_type === "delivery"
      ? `Diantar${ord.distance_km !== null ? ` (${ord.distance_km} km)` : ""}`
      : ord.fulfillment_type === "scheduled_pickup"
        ? "Ambil Sendiri Terjadwal"
        : "Ambil Langsung";

  const rowsHtml = (ord.items || [])
    .map(
      (it) =>
        `<tr><td>${escapeHtml(it.menu_name)} x${Number(it.quantity)}</td><td style="text-align:right">${escapeHtml(formatRupiah(it.subtotal))}</td></tr>`
    )
    .join("");

  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Nota ${escapeHtml(ord.order_code)} - Samudera Jaya</title>
<style>
  body { font-family: 'Courier New', monospace; max-width: 340px; margin: 20px auto; color: #111; font-size: 13px; }
  h1 { font-size: 16px; text-align: center; margin: 0; }
  .sub { text-align: center; font-size: 11px; color: #555; margin: 4px 0 12px; }
  .line { border-top: 1px dashed #999; margin: 10px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 3px 0; vertical-align: top; }
  .tot { font-weight: bold; font-size: 15px; }
  .pin { border: 1.5px solid #111; padding: 6px; text-align: center; font-weight: bold; font-size: 15px; margin: 8px 0; }
  @media print { .no-print { display: none; } body { margin: 0; } }
</style>
</head>
<body>
  <h1>BAKSO & MIE AYAM SAMUDERA JAYA</h1>
  <div class="sub">Cinunuk, Cileunyi, Kab. Bandung<br/>Nota Pembelian Resmi (Pelanggan Web)</div>
  <div class="line"></div>
  <div><strong>No Order:</strong> ${escapeHtml(ord.order_code)}</div>
  <div><strong>Waktu:</strong> ${escapeHtml(formatDateTime(ord.created_at))}</div>
  <div><strong>Nama:</strong> ${escapeHtml(ord.customer_name || "Pelanggan")}</div>
  ${ord.customer_phone ? `<div><strong>WA:</strong> +${escapeHtml(ord.customer_phone)}</div>` : ""}
  <div><strong>Mode:</strong> ${escapeHtml(modeLabel)}</div>
  ${ord.scheduled_at ? `<div><strong>Jadwal:</strong> ${escapeHtml(ord.scheduled_at)}</div>` : ""}
  ${ord.delivery_address ? `<div><strong>Alamat:</strong> ${escapeHtml(ord.delivery_address)}</div>` : ""}
  <div><strong>Status:</strong> ${escapeHtml(ord.status)} (${escapeHtml(ord.payment_status || "Belum Bayar")})</div>
  ${ord.pickup_pin ? `<div class="pin">PIN PENGAMAN: ${escapeHtml(ord.pickup_pin)}</div>` : ""}
  <div class="line"></div>
  <table>${rowsHtml}</table>
  ${Number(ord.delivery_fee) > 0 ? `<div class="line"></div><table><tr><td>Ongkir Estimasi</td><td style="text-align:right">${escapeHtml(formatRupiah(ord.delivery_fee))}</td></tr></table>` : ""}
  <div class="line"></div>
  <table><tr class="tot"><td>TOTAL</td><td style="text-align:right">${escapeHtml(formatRupiah(ord.total_amount))}</td></tr></table>
  <div class="line"></div>
  <div class="sub">Simpan nota & PIN pengaman ini untuk pengambilan/konfirmasi.<br/>Terima kasih!</div>
  <div class="no-print" style="text-align:center;margin-top:14px;">
    <button onclick="window.print()" style="padding:8px 16px;font-weight:bold;cursor:pointer;">Cetak / Simpan PDF</button>
  </div>
</body>
</html>`;

  const win = typeof window !== "undefined" ? window.open("", "_blank", "width=420,height=640") : null;
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => {
      try {
        win.print();
      } catch {
        // user can click Cetak button inside popup
      }
    }, 250);
  } else {
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nota-${ord.order_code || "samudera-jaya"}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export default function OrderReceiptList({
  receipts = [],
  busyCode = "",
  receiptNotice = null,
  onReorder,
  onCancel,
  onRefresh,
  onLookupManual,
  onGoMenu
}) {
  const [lookupOpen, setLookupOpen] = useState(receipts.length === 0);
  const [lookupCode, setLookupCode] = useState("");
  const [lookupPin, setLookupPin] = useState("");
  const [lookupErr, setLookupErr] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);

  async function handleManualSubmit(e) {
    e.preventDefault();
    if (!lookupCode.trim() || !lookupPin.trim()) {
      setLookupErr("Masukkan kode pesanan dan PIN pengaman.");
      return;
    }
    try {
      setLookupLoading(true);
      setLookupErr("");
      await onLookupManual?.(lookupCode.trim(), lookupPin.trim());
      setLookupCode("");
      setLookupPin("");
      setLookupOpen(false);
    } catch (err) {
      setLookupErr(err.response?.data?.error?.message || "Nota tidak ditemukan. Cek kembali kode & PIN.");
    } finally {
      setLookupLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-[#171717]">Nota Pembelian Saya</p>
          <p className="text-[11px] text-[#737373]">
            Tersimpan otomatis di browser tanpa akun. Gunakan PIN untuk lacak, cetak, atau revisi pesanan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setLookupOpen((v) => !v)}
          className="px-3 py-1.5 rounded-full border border-[#E5E5E5] bg-white text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5] inline-flex items-center gap-1"
        >
          <Search className="w-3.5 h-3.5" />
          Lacak Nota Lain
        </button>
      </div>

      {receiptNotice && (
        <div
          role="status"
          className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 ${
            receiptNotice.type === "error"
              ? "bg-[#FEE2E2] text-[#B91C1C]"
              : "bg-[#DCFCE7] text-[#166534]"
          }`}
        >
          {receiptNotice.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{receiptNotice.text}</span>
        </div>
      )}

      {lookupOpen && (
        <form onSubmit={handleManualSubmit} className="rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 space-y-2.5">
          <p className="text-xs font-bold text-[#171717]">Cari Nota dengan Kode Order &amp; PIN</p>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="ORD-20261207-..."
              className="min-h-[38px] rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs font-mono"
            />
            <input
              type="text"
              value={lookupPin}
              onChange={(e) => setLookupPin(e.target.value)}
              placeholder="PIN: SJ-1234"
              className="min-h-[38px] rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs font-mono"
            />
          </div>
          {lookupErr && <p className="text-xs text-[#B91C1C]">{lookupErr}</p>}
          <button
            type="submit"
            disabled={lookupLoading}
            className="min-h-[36px] px-4 rounded-full bg-[#171717] text-white text-xs font-semibold hover:bg-black disabled:opacity-50"
          >
            {lookupLoading ? "Mencari..." : "Muat Nota"}
          </button>
        </form>
      )}

      {receipts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E5E5E5] p-6 text-center space-y-2.5">
          <ShoppingBag className="w-8 h-8 mx-auto text-[#A3A3A3]" />
          <p className="text-sm font-semibold text-[#171717]">Belum ada nota pembelian di browser ini</p>
          <p className="text-xs text-[#737373]">
            Setelah pesanan dibuat, struk resmi lengkap dengan PIN pengaman & tombol pesan ulang muncul di sini.
          </p>
          <button
            type="button"
            onClick={onGoMenu}
            className="min-h-[40px] px-5 rounded-full bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C]"
          >
            Pilih Menu Sekarang
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {receipts.map((ord) => {
            const isBusy = busyCode === ord.order_code;
            const statusTone =
              ord.status === "Selesai"
                ? "bg-[#DCFCE7] text-[#166534]"
                : ord.status === "Dibatalkan"
                  ? "bg-[#FEE2E2] text-[#B91C1C]"
                  : "bg-[#FEF3C7] text-[#92400E]";
            const payTone =
              ord.payment_status === "Lunas"
                ? "bg-[#DCFCE7] text-[#166534]"
                : ord.payment_status === "Ditolak"
                  ? "bg-[#FEE2E2] text-[#B91C1C]"
                  : "bg-[#F5F5F5] text-[#525252]";
            const canReviseOrCancel =
              ord.status === "Menunggu Konfirmasi" && ord.payment_status !== "Lunas" && Boolean(ord.pickup_pin);

            return (
              <article
                key={ord.order_code}
                className="rounded-2xl border border-[#E5E5E5] bg-white overflow-hidden shadow-fd-sm"
              >
                {/* Header Nota ala Struk Resmi */}
                <div className="bg-[#FAFAFA] px-4 py-3 border-b border-dashed border-[#D4D4D4] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-bold text-[#171717]">{ord.order_code}</p>
                    <p className="text-[11px] text-[#737373]">{formatDateTime(ord.created_at)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${statusTone}`}>
                      {ord.status}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onRefresh?.(ord)}
                      title="Perbarui status terbaru dari kasir"
                      aria-label={`Segarkan status ${ord.order_code}`}
                      className="w-7 h-7 rounded-full border border-[#E5E5E5] bg-white flex items-center justify-center text-[#525252] hover:bg-[#F5F5F5]"
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Isi Struk */}
                <div className="p-4 space-y-3 text-xs">
                  {ord.pickup_pin && (
                    <div className="flex items-center justify-between bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-3 py-2">
                      <span className="flex items-center gap-1.5 font-semibold text-[#166534]">
                        <KeyRound className="w-4 h-4" />
                        PIN Pengaman
                      </span>
                      <span className="font-mono text-sm font-extrabold tracking-wider text-[#15803D]">
                        {ord.pickup_pin}
                      </span>
                    </div>
                  )}

                  <div className="space-y-1 text-[#525252]">
                    <div className="flex justify-between gap-2">
                      <span>Pemesan</span>
                      <span className="font-semibold text-[#171717]">
                        {ord.customer_name || "Pelanggan"}
                        {ord.customer_phone ? ` (+${ord.customer_phone})` : ""}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>Mode</span>
                      <span className="font-semibold text-[#171717] text-right">
                        {ord.fulfillment_type === "delivery"
                          ? `Diantar${ord.distance_km !== null ? ` (${ord.distance_km} km)` : ""}`
                          : ord.fulfillment_type === "scheduled_pickup"
                            ? "Ambil Terjadwal"
                            : "Ambil Langsung"}
                      </span>
                    </div>
                    {ord.scheduled_at && (
                      <div className="flex justify-between gap-2 text-[#B91C1C] font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="w-3.5 h-3.5" />
                          Jadwal
                        </span>
                        <span>{ord.scheduled_at}</span>
                      </div>
                    )}
                    {ord.delivery_address && (
                      <div className="flex justify-between gap-2">
                        <span className="inline-flex items-center gap-1 shrink-0">
                          <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
                          Alamat
                        </span>
                        <span className="text-right text-[#171717]">{ord.delivery_address}</span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2 items-center">
                      <span>Pembayaran</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${payTone}`}>
                        {ord.payment_method ? `${String(ord.payment_method).toUpperCase()} • ` : ""}
                        {ord.payment_status || "Belum Bayar"}
                      </span>
                    </div>
                  </div>

                  {/* Daftar Menu Rinci */}
                  <div className="border-t border-b border-dashed border-[#E5E5E5] py-2 space-y-1">
                    {(ord.items || []).length === 0 ? (
                      <p className="text-[#737373] italic">Rincian menu tersimpan</p>
                    ) : (
                      ord.items.map((it, i) => (
                        <div key={`${ord.order_code}-${it.menu_id || i}`} className="flex justify-between gap-2">
                          <span className="text-[#171717]">
                            {it.menu_name} <span className="font-mono text-[#737373]">x{it.quantity}</span>
                          </span>
                          <span className="font-mono font-medium text-[#171717]">{formatRupiah(it.subtotal)}</span>
                        </div>
                      ))
                    )}
                    {Number(ord.delivery_fee) > 0 && (
                      <div className="flex justify-between gap-2 text-[#525252]">
                        <span>Ongkir Estimasi</span>
                        <span className="font-mono">{formatRupiah(ord.delivery_fee)}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-between items-center text-sm font-bold text-[#171717]">
                    <span>Total Nota</span>
                    <span>{formatRupiah(ord.total_amount)}</span>
                  </div>

                  {ord.notes && (
                    <p className="text-[11px] text-[#737373] bg-[#FAFAFA] rounded-lg px-2.5 py-1.5">
                      Catatan: {ord.notes}
                    </p>
                  )}

                  {ord.email_preview_url && (
                    <a
                      href={resolveMediaUrl(ord.email_preview_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[34px] rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[11px] font-semibold text-[#166534] hover:bg-[#DCFCE7] flex items-center justify-center gap-1.5"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Lihat Desain Email Nota ({ord.customer_email || "Terkirim"})
                    </a>
                  )}

                  {/* Tombol Aksi Nota */}
                  <div className="pt-1 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openPrintableReceipt(ord)}
                      className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5] inline-flex items-center justify-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Cetak Nota
                    </button>
                    {ord.whatsapp_url ? (
                      <a
                        href={ord.whatsapp_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] px-3 rounded-xl bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] inline-flex items-center justify-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Kirim WA
                      </a>
                    ) : (
                      <span />
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onReorder?.(ord, { cancelOld: false })}
                      className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold hover:bg-[#FEE2E2] inline-flex items-center justify-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Pesan Lagi / Tambah Menu
                    </button>
                    {canReviseOrCancel && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onReorder?.(ord, { cancelOld: true })}
                        className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] text-xs font-semibold hover:bg-[#DBEAFE] inline-flex items-center justify-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Salah? Revisi di Keranjang
                      </button>
                    )}
                  </div>

                  {canReviseOrCancel && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onCancel?.(ord)}
                      className="w-full min-h-[34px] rounded-xl text-[11px] font-semibold text-[#737373] hover:text-[#B91C1C] hover:bg-[#FEF2F2] inline-flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Batalkan Pesanan Ini
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
