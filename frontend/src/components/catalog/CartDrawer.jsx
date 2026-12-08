import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  Camera,
  Check,
  Clock,
  Copy,
  ImagePlus,
  Landmark,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  QrCode,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  UtensilsCrossed,
  X
} from "lucide-react";
import FormField from "../ui/FormField";
import DatePickerField from "../ui/DatePickerField";
import TimePickerField from "../ui/TimePickerField";
import StoreLocationMap, { DEFAULT_STORE_LOCATION } from "./StoreLocationMap";
import OrderReceiptList from "./OrderReceiptList";
import { uploadPaymentProof } from "../../services/api";
import { formatRupiah, resolveMediaUrl, validateReceiptImage } from "../../utils/format";

function getWibDateOffsets() {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const now = new Date();
  const toIso = (days) => {
    const d = new Date(now.getTime() + days * 86400000);
    const p = fmt.formatToParts(d);
    const g = (t) => p.find((x) => x.type === t)?.value || "00";
    return `${g("year")}-${g("month")}-${g("day")}`;
  };
  return {
    today: toIso(0),
    tomorrow: toIso(1),
    plus3: toIso(3),
    plus7: toIso(7),
    plus30: toIso(30)
  };
}

function getDaysAhead(targetIso, todayIso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(targetIso || ""))) return 0;
  const a = new Date(`${todayIso}T00:00:00Z`).getTime();
  const b = new Date(`${targetIso}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86400000));
}

export default function CartDrawer({
  open,
  onClose,
  activeTab = "cart",
  onTabChange,
  storeStatus,
  storeLocation = DEFAULT_STORE_LOCATION,
  googleMapsUrl = "",
  cartItems,
  onChangeQty,
  onRemove,
  onClearCart,
  itemsSubtotal = 0,
  deliveryQuote = null,
  deliveryFee = 0,
  totalAmount,
  fulfillmentType = "pickup_now",
  onFulfillmentType,
  scheduledDate = "",
  onScheduledDate,
  scheduledTime = "",
  onScheduledTime,
  deliveryScheduled = false,
  onDeliveryScheduled,
  buyerLocation = null,
  onBuyerLocation,
  deliveryAddress = "",
  onDeliveryAddress,
  paymentMethod = "qris",
  onPaymentMethod,
  paymentProofUrl = "",
  onPaymentProofUrl,
  customerName,
  onCustomerName,
  customerPhone = "",
  onCustomerPhone,
  customerEmail = "",
  onCustomerEmail,
  notes,
  onNotes,
  errors,
  submitError,
  submitting,
  onSubmit,
  receipts = [],
  busyReceiptCode = "",
  receiptNotice = null,
  onReorderReceipt,
  onCancelReceipt,
  onRefreshReceipt,
  onLookupManualReceipt
}) {
  const galleryRef = useRef(null);
  const cameraRef = useRef(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [proofError, setProofError] = useState("");
  const [copiedKey, setCopiedKey] = useState("");

  const wibDates = useMemo(() => getWibDateOffsets(), [open]);
  const daysAhead = useMemo(() => getDaysAhead(scheduledDate, wibDates.today), [scheduledDate, wibDates.today]);
  const requiresPrepayment = fulfillmentType === "delivery" || fulfillmentType === "scheduled_pickup";
  const cartTotalCount = cartItems.reduce((s, i) => s + i.quantity, 0);
  const promoSavings = cartItems.reduce((s, i) => {
    const orig = Number(i.menu.original_price || i.menu.price);
    return s + Math.max(0, orig - Number(i.menu.price)) * i.quantity;
  }, 0);

  const channels = storeLocation?.payment_channels || {};
  const qrisInfo = channels.qris || {
    merchant_name: "BAKSO SAMUDERA JAYA - CINUNUK",
    nmid: "ID1026009847123"
  };
  const bankInfo = channels.transfer || {
    bank_name: "BCA / BRI",
    account_number: "7770891234",
    account_holder: "Samudera Jaya Kuliner"
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  async function handleProofFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const vErr = validateReceiptImage(file);
    if (vErr) {
      setProofError(vErr);
      return;
    }
    try {
      setUploadingProof(true);
      setProofError("");
      const data = await uploadPaymentProof(file);
      onPaymentProofUrl?.(data.image_url);
    } catch (err) {
      setProofError(err.response?.data?.error?.message || "Gagal mengunggah bukti bayar. Coba lagi.");
    } finally {
      setUploadingProof(false);
    }
  }

  function handleCopy(text, label) {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(String(text)).then(() => {
        setCopiedKey(label);
        setTimeout(() => setCopiedKey(""), 2000);
      });
    }
  }

  const modeButtons = [
    {
      id: "pickup_now",
      label: "Ambil Langsung",
      sub: storeStatus.isOpen ? "Di warung" : `Buka ${storeStatus.openTime}`,
      icon: Store,
      disabled: !storeStatus.isOpen
    },
    {
      id: "scheduled_pickup",
      label: "Ambil Nanti",
      sub: "Hari & jam bebas",
      icon: CalendarClock,
      disabled: false
    },
    {
      id: "delivery",
      label: "Diantar (GPS)",
      sub: "Peta + bayar dulu",
      icon: Truck,
      disabled: false
    }
  ];

  const proofSrc = resolveMediaUrl(paymentProofUrl);
  const latestReceipt = receipts[0] || null;

  return (
    <div className="fixed inset-0 z-40 flex items-end lg:items-stretch lg:justify-end">
      <button type="button" aria-label="Tutup keranjang" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-black/50" />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        className="fd-drawer-enter relative bg-white w-full lg:w-[500px] max-h-[94dvh] lg:max-h-none lg:h-full rounded-t-2xl lg:rounded-none shadow-fd-xl flex flex-col"
      >
        {/* Header + Tab Switch Keranjang & Nota Pembelian */}
        <div className="px-5 pt-4 pb-3 border-b border-[#F5F5F5] space-y-3 bg-white">
          <div className="flex items-center justify-between">
            <h2 id="cart-title" className="text-lg font-semibold flex items-center gap-2">
              {activeTab === "receipts" ? (
                <ReceiptText className="w-5 h-5 text-[#15803D]" aria-hidden="true" />
              ) : (
                <ShoppingBag className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
              )}
              {activeTab === "receipts" ? "Nota Pembelian" : "Keranjang & Checkout"}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel"
              className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[#F5F5F5]"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 bg-[#F5F5F5] p-1 rounded-xl" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "cart"}
              onClick={() => onTabChange?.("cart")}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                activeTab === "cart"
                  ? "bg-white text-[#171717] shadow-2xs"
                  : "text-[#525252] hover:text-[#171717]"
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Keranjang
              {cartTotalCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#DC2626] text-white text-[10px]">
                  {cartTotalCount}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "receipts"}
              onClick={() => onTabChange?.("receipts")}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                activeTab === "receipts"
                  ? "bg-white text-[#171717] shadow-2xs"
                  : "text-[#525252] hover:text-[#171717]"
              }`}
            >
              <ReceiptText className="w-3.5 h-3.5" />
              Nota Pembelian
              {receipts.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#15803D] text-white text-[10px]">
                  {receipts.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {activeTab === "receipts" ? (
          <div className="flex-1 overflow-y-auto p-5">
            <OrderReceiptList
              receipts={receipts}
              busyCode={busyReceiptCode}
              receiptNotice={receiptNotice}
              onReorder={onReorderReceipt}
              onCancel={onCancelReceipt}
              onRefresh={onRefreshReceipt}
              onLookupManual={onLookupManualReceipt}
              onGoMenu={onClose}
            />
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {cartItems.length === 0 ? (
                <div className="text-center py-8 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#F5F5F5] mx-auto flex items-center justify-center text-[#737373]">
                    <ShoppingBag className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-[#171717]">Keranjang kosong</p>
                    <p className="text-xs text-[#525252]">
                      Pilih menu di katalog atau muat ulang dari pesanan sebelumnya.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[42px] px-5 rounded-full bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C]"
                    >
                      Pilih Menu di Katalog
                    </button>
                    {latestReceipt && (
                      <button
                        type="button"
                        onClick={() => onReorderReceipt?.(latestReceipt, { cancelOld: false })}
                        className="min-h-[42px] px-4 rounded-full border border-[#E5E5E5] bg-white text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5] inline-flex items-center justify-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-[#DC2626]" />
                        Pesan Ulang ({latestReceipt.order_code})
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Daftar Item Fleksibel dengan Thumbnail & Quick Controls */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#171717]">
                        Daftar Menu ({cartTotalCount} porsi)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={onClose}
                          className="text-xs font-semibold text-[#2563EB] hover:underline"
                        >
                          + Tambah Menu
                        </button>
                        <span className="text-[#D4D4D4]">•</span>
                        <button
                          type="button"
                          onClick={onClearCart}
                          className="text-xs font-semibold text-[#737373] hover:text-[#B91C1C]"
                        >
                          Kosongkan
                        </button>
                      </div>
                    </div>

                    <ul className="rounded-xl border border-[#E5E5E5] divide-y divide-[#F5F5F5] bg-white px-3">
                      {cartItems.map(({ menu, quantity }) => {
                        const thumb = resolveMediaUrl(menu.image_url);
                        return (
                          <li key={menu.id} className="py-3 flex items-center gap-3">
                            <div className="w-14 h-14 rounded-xl bg-[#F5F5F5] overflow-hidden shrink-0 flex items-center justify-center">
                              {thumb ? (
                                <img src={thumb} alt={menu.name} className="w-full h-full object-cover" />
                              ) : (
                                <UtensilsCrossed className="w-5 h-5 text-[#A3A3A3]" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-sm text-[#171717] truncate">{menu.name}</p>
                              <div className="flex items-center gap-1.5">
                                {Number(menu.original_price) > Number(menu.price) && (
                                  <span className="text-[11px] text-[#737373] line-through">
                                    {formatRupiah(menu.original_price)}
                                  </span>
                                )}
                                <span className="text-xs font-semibold text-[#DC2626]">
                                  {formatRupiah(menu.price)}
                                </span>
                              </div>
                              <div className="mt-1.5 flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onChangeQty(menu, -1)}
                                  aria-label={`Kurangi ${menu.name}`}
                                  className="w-8 h-8 rounded-full bg-[#F5F5F5] flex items-center justify-center hover:bg-[#E5E5E5]"
                                >
                                  <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <span className="w-7 text-center text-sm font-bold">{quantity}</span>
                                <button
                                  type="button"
                                  onClick={() => onChangeQty(menu, 1)}
                                  disabled={quantity >= menu.max_servings_available}
                                  aria-label={`Tambah ${menu.name}`}
                                  className="w-8 h-8 rounded-full bg-[#DC2626] text-white flex items-center justify-center hover:bg-[#B91C1C] disabled:opacity-40"
                                >
                                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                            <div className="flex flex-col items-end justify-between self-stretch py-0.5">
                              <button
                                type="button"
                                onClick={() => onRemove(menu)}
                                aria-label={`Hapus ${menu.name} dari keranjang`}
                                className="p-1.5 rounded-full text-[#737373] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <span className="font-bold text-sm text-[#171717]">
                                {formatRupiah(menu.price * quantity)}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* Langkah 1: Cara Pengambilan / Pengiriman */}
                  <div className="space-y-2.5">
                    <p className="text-xs font-bold text-[#171717]">
                      1. Cara Ambil / Pengiriman (Tanpa Perlu Akun)
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {modeButtons.map((m) => {
                        const Icon = m.icon;
                        const active = fulfillmentType === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={m.disabled}
                            onClick={() => onFulfillmentType?.(m.id)}
                            className={`rounded-xl border p-2.5 text-left transition ${
                              active
                                ? "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]"
                                : "border-[#E5E5E5] bg-white text-[#171717] hover:bg-[#FAFAFA]"
                            } disabled:opacity-45 disabled:cursor-not-allowed`}
                          >
                            <Icon className="w-4 h-4 mb-1" />
                            <p className="text-xs font-bold leading-tight">{m.label}</p>
                            <p className="text-[10px] text-[#737373] mt-0.5 leading-tight">{m.sub}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Jadwal Ambil Nanti (Bebas tanggal & jam muter) */}
                  {fulfillmentType === "scheduled_pickup" && (
                    <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] p-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[#171717] flex items-center gap-1.5">
                          <CalendarClock className="w-4 h-4 text-[#DC2626]" />
                          Jadwal Ambil Sendiri (Bebas Hari &amp; Jam)
                        </p>
                        {daysAhead > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[10px] font-bold">
                            H+{daysAhead}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: "Hari Ini", val: wibDates.today },
                          { label: "Besok", val: wibDates.tomorrow },
                          { label: "+3 Hari", val: wibDates.plus3 },
                          { label: "+7 Hari", val: wibDates.plus7 },
                          { label: "+1 Bulan", val: wibDates.plus30 }
                        ].map((q) => (
                          <button
                            key={q.label}
                            type="button"
                            onClick={() => onScheduledDate?.(q.val)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                              scheduledDate === q.val
                                ? "bg-[#DC2626] text-white border-[#DC2626]"
                                : "bg-white text-[#171717] border-[#E5E5E5] hover:bg-[#F5F5F5]"
                            }`}
                          >
                            {q.label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <DatePickerField
                            label="Tanggal Ambil (bebas pilih)"
                            value={scheduledDate}
                            minDate={wibDates.today}
                            onChange={(val) => onScheduledDate?.(val)}
                            placeholder="Pilih tanggal"
                          />
                          {errors.scheduledDate && <p className="text-[11px] text-[#B91C1C] mt-1">{errors.scheduledDate}</p>}
                        </div>
                        <div>
                          <TimePickerField
                            label="Jam Ambil (bebas WIB)"
                            value={scheduledTime}
                            onChange={(val) => onScheduledTime?.(val)}
                            placeholder="Pilih jam"
                            align="right"
                          />
                          {errors.scheduledTime && <p className="text-[11px] text-[#B91C1C] mt-1">{errors.scheduledTime}</p>}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {["09:00", "12:00", "15:00", "18:00", "20:00"].map((slot) => (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => onScheduledTime?.(slot)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                              scheduledTime === slot
                                ? "bg-[#FEF2F2] border-[#DC2626] text-[#B91C1C]"
                                : "bg-white border-[#E5E5E5] text-[#525252]"
                            }`}
                          >
                            {slot} WIB
                          </button>
                        ))}
                      </div>

                      <p className="text-[11px] text-[#525252] leading-relaxed">
                        {daysAhead > 0
                          ? `Pesanan H+${daysAhead} aman dicatat — kasir tidak memasak atau memotong stok hari ini sebelum mendekati waktu pengambilan Anda.`
                          : `Jam buka reguler warung ${storeLocation.open_time || "11:00"} - ${storeLocation.close_time || "20:30"} WIB; Anda tetap bebas menentukan jam sesuai kebutuhan.`}
                      </p>
                    </div>
                  )}

                  {/* Peta & GPS Pembeli untuk Pengantaran */}
                  {fulfillmentType === "delivery" && (
                    <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] p-3.5 space-y-3">
                      <p className="text-xs font-bold text-[#171717] flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#2563EB]" />
                        Pin Lokasi Pengantaran Pembeli
                      </p>
                      <StoreLocationMap
                        store={storeLocation}
                        buyerLocation={buyerLocation}
                        onSelectBuyerLocation={onBuyerLocation}
                        onAddressResolved={(addr) => {
                          if (addr) onDeliveryAddress?.(addr);
                        }}
                        googleMapsUrl={googleMapsUrl}
                        heightClass="h-44"
                      />
                      <FormField
                        as="textarea"
                        rows={2}
                        label="Alamat & Patokan Pengantaran"
                        value={deliveryAddress}
                        onChange={(e) => onDeliveryAddress?.(e.target.value)}
                        placeholder="Otomatis terisi dari GPS atau tulis patokan rumah / gang / pagar..."
                        error={errors.deliveryLocation}
                      />

                      <div className="pt-1 border-t border-[#E5E5E5] space-y-2">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#171717] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={deliveryScheduled}
                            onChange={(e) => onDeliveryScheduled?.(e.target.checked)}
                            className="rounded border-[#D4D4D4] text-[#DC2626]"
                          />
                          Jadwalkan hari &amp; jam pengantaran tertentu (bebas)
                        </label>
                        {deliveryScheduled && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <DatePickerField
                              label="Tanggal Antar"
                              value={scheduledDate}
                              minDate={wibDates.today}
                              onChange={(val) => onScheduledDate?.(val)}
                              placeholder="Pilih tanggal"
                            />
                            <TimePickerField
                              label="Jam Antar (WIB)"
                              value={scheduledTime}
                              onChange={(val) => onScheduledTime?.(val)}
                              placeholder="Pilih jam"
                              align="right"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Langkah 2: Info Pemesan (tersimpan otomatis di browser) */}
                  <div className="space-y-3">
                    <p className="text-xs font-bold text-[#171717]">
                      2. Info Pemesan
                    </p>
                    <FormField
                      label="Nama Pemesan (wajib)"
                      required
                      aria-required="true"
                      value={customerName}
                      onChange={(e) => onCustomerName(e.target.value)}
                      placeholder="Nama Anda"
                      autoComplete="name"
                      error={errors.customerName}
                    />
                    <FormField
                      label={requiresPrepayment ? "No. WhatsApp / HP Pembeli (wajib)" : "No. WhatsApp (opsional)"}
                      required={requiresPrepayment}
                      value={customerPhone}
                      onChange={(e) => onCustomerPhone?.(e.target.value)}
                      placeholder="Contoh: 081234567890"
                      autoComplete="tel"
                      error={errors.customerPhone}
                    />
                    <FormField
                      label="Email Nota & Notifikasi Status (opsional)"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => onCustomerEmail?.(e.target.value)}
                      placeholder="nama@gmail.com (opsional, untuk salinan nota)"
                      autoComplete="email"
                      error={errors.customerEmail}
                    />
                  </div>

                  {/* Langkah 3: Pengaman Bayar Dulu */}
                  {requiresPrepayment && (
                    <div className="rounded-xl border-2 border-[#FECACA] bg-[#FEF2F2]/60 p-3.5 space-y-3">
                      <div className="flex items-start gap-2">
                        <ShieldCheck className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-bold text-[#991B1B]">
                            3. Pengaman Pesanan: Wajib Bayar Dulu di Muka
                          </p>
                          <p className="text-[11px] text-[#7F1D1D] mt-0.5">
                            Agar pesanan tidak fiktif &amp; langsung disiapkan kasir, selesaikan QRIS / Transfer sesuai total tagihan lalu unggah bukti bayarnya.
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: "qris", label: "QRIS", icon: QrCode },
                          { id: "transfer", label: "Transfer Bank", icon: Landmark }
                        ].map((pm) => {
                          const Icon = pm.icon;
                          const act = paymentMethod === pm.id;
                          return (
                            <button
                              key={pm.id}
                              type="button"
                              onClick={() => onPaymentMethod?.(pm.id)}
                              className={`min-h-[40px] rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                                act
                                  ? "border-[#DC2626] bg-white text-[#B91C1C] shadow-xs"
                                  : "border-[#E5E5E5] bg-white/70 text-[#525252]"
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                              {pm.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="rounded-xl bg-white border border-[#E5E5E5] p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#F5F5F5]">
                          <span className="text-[#525252]">Total wajib ditransfer:</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(totalAmount, "nominal")}
                            className="inline-flex items-center gap-1 font-bold text-[#DC2626]"
                          >
                            {formatRupiah(totalAmount)}
                            {copiedKey === "nominal" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>

                        {paymentMethod === "qris" ? (
                          <div className="flex items-center gap-3 pt-1">
                            <div className="w-16 h-16 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] flex flex-col items-center justify-center shrink-0 text-[#171717]">
                              <QrCode className="w-10 h-10" />
                              <span className="text-[8px] font-bold tracking-wider">QRIS</span>
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="font-bold text-[#171717] truncate">{qrisInfo.merchant_name}</p>
                              <p className="font-mono text-[11px] text-[#525252]">NMID: {qrisInfo.nmid}</p>
                              <p className="text-[11px] text-[#737373]">
                                Scan QRIS warung / konfirmasi WA lalu unggah screenshot pembayaran berhasil.
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1 pt-1">
                            <p className="font-semibold text-[#171717]">{bankInfo.bank_name} • a.n. {bankInfo.account_holder}</p>
                            <div className="flex items-center justify-between bg-[#FAFAFA] rounded-lg px-2.5 py-1.5">
                              <span className="font-mono font-bold text-sm">{bankInfo.account_number}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(bankInfo.account_number, "rek")}
                                className="text-[11px] font-semibold text-[#2563EB] inline-flex items-center gap-1"
                              >
                                {copiedKey === "rek" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                {copiedKey === "rek" ? "Disalin" : "Salin"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-[#171717]">
                          Unggah Bukti Pembayaran (Wajib):
                        </p>
                        <input
                          ref={cameraRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          capture="environment"
                          onChange={handleProofFile}
                          className="hidden"
                        />
                        <input
                          ref={galleryRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleProofFile}
                          className="hidden"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={uploadingProof}
                            onClick={() => cameraRef.current?.click()}
                            className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5] inline-flex items-center gap-1.5"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            Kamera
                          </button>
                          <button
                            type="button"
                            disabled={uploadingProof}
                            onClick={() => galleryRef.current?.click()}
                            className="min-h-[38px] px-3 rounded-xl border border-[#DC2626] bg-white text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1.5"
                          >
                            {uploadingProof ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                            {uploadingProof ? "Mengunggah..." : proofSrc ? "Ganti Bukti Bayar" : "Upload Screenshot / Struk"}
                          </button>
                        </div>

                        {proofSrc && (
                          <div className="flex items-center gap-2.5 bg-white border border-[#86EFAC] rounded-xl p-2">
                            <img
                              src={proofSrc}
                              alt="Bukti pembayaran"
                              className="w-12 h-12 rounded-lg object-cover border border-[#E5E5E5]"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-[#166534]">Bukti bayar terunggah</p>
                              <p className="text-[11px] text-[#525252]">Siap diverifikasi kasir</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onPaymentProofUrl?.("")}
                              aria-label="Hapus bukti bayar"
                              className="p-1.5 text-[#737373] hover:text-[#B91C1C]"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        {(proofError || errors.paymentProof) && (
                          <p role="alert" className="text-xs text-[#B91C1C]">
                            {proofError || errors.paymentProof}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <FormField
                    as="textarea"
                    rows={2}
                    label="Catatan Pesanan (opsional)"
                    value={notes}
                    maxLength={200}
                    onChange={(e) => onNotes(e.target.value)}
                    placeholder="Contoh: tidak pakai seledri, sambal dipisah"
                    helper={`${notes.length}/200 karakter`}
                    error={errors.notes}
                  />
                </>
              )}

              {!storeStatus.isOpen && fulfillmentType === "pickup_now" && (
                <div role="status" className="flex items-start gap-2 rounded-xl bg-[#FEF3C7] text-[#92400E] text-sm p-3">
                  <Clock className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{storeStatus.closedMessage}</span>
                </div>
              )}

              {submitError && (
                <div role="alert" className="flex items-start gap-2 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-sm p-3">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}
            </div>

            {cartItems.length > 0 && (
              <div className="border-t border-[#F5F5F5] p-5 space-y-2.5 bg-white">
                <div className="space-y-1 text-xs text-[#525252]">
                  {promoSavings > 0 && (
                    <div className="flex justify-between text-[#15803D] font-semibold">
                      <span>Hemat promo katalog</span>
                      <span>-{formatRupiah(promoSavings)}</span>
                    </div>
                  )}
                  {fulfillmentType === "delivery" && (
                    <>
                      <div className="flex justify-between">
                        <span>Subtotal menu</span>
                        <span>{formatRupiah(itemsSubtotal)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>
                          Ongkir{deliveryQuote ? ` (${deliveryQuote.distance_km} km)` : " (cek GPS untuk hitung)"}
                        </span>
                        <span className="font-medium text-[#171717]">
                          {deliveryFee === 0 ? (deliveryQuote ? "Gratis" : "Rp0") : formatRupiah(deliveryFee)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[#525252]">Total Pembayaran</span>
                  <span className="text-xl font-bold text-[#171717]">{formatRupiah(totalAmount)}</span>
                </div>
                <button
                  type="submit"
                  disabled={submitting || uploadingProof || (fulfillmentType === "pickup_now" && !storeStatus.isOpen)}
                  className="w-full min-h-[50px] rounded-full bg-[#DC2626] text-white font-semibold hover:bg-[#B91C1C] active:shadow-fd-md disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  {requiresPrepayment ? <ShieldCheck className="w-5 h-5" aria-hidden="true" /> : <MessageCircle className="w-5 h-5" aria-hidden="true" />}
                  {fulfillmentType === "pickup_now" && !storeStatus.isOpen
                    ? `Pilih Ambil Nanti / Diantar`
                    : submitting
                      ? "Mengirim pesanan..."
                      : requiresPrepayment
                        ? "Kirim Pesanan & Buat Nota"
                        : "Buat Pesanan & Buat Nota"}
                </button>
              </div>
            )}
          </form>
        )}
      </section>
    </div>
  );
}
