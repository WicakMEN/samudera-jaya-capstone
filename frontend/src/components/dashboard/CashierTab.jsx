import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Eye,
  KeyRound,
  Landmark,
  MapPin,
  Minus,
  Plus,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Store,
  Truck,
  X
} from "lucide-react";
import { createOfflineTransaction, updateOrderStatus, verifyOrderPayment } from "../../services/api";
import { formatRupiah, formatDateTime, resolveMediaUrl } from "../../utils/format";
import { DEFAULT_STORE_LOCATION } from "../catalog/StoreLocationMap";
import StatusChip from "../ui/StatusChip";
import FormField from "../ui/FormField";
import ConfirmDialog from "../ui/ConfirmDialog";
import DatePickerField from "../ui/DatePickerField";

const FILTERS = ["Semua", "Menunggu Konfirmasi", "Selesai", "Dibatalkan"];
const STATUS_TONE = { "Menunggu Konfirmasi": "warning", Selesai: "success", Dibatalkan: "error" };
const PAYMENTS = [
  { id: "tunai", label: "Tunai", icon: Banknote },
  { id: "qris", label: "QRIS", icon: QrCode },
  { id: "transfer", label: "Transfer", icon: Landmark }
];

export default function CashierTab({
  menus,
  orders,
  loading,
  notify,
  refresh,
  onOrderStatusLocal,
  onGoInventory
}) {
  const [filter, setFilter] = useState("Semua");
  const [dateStart, setDateStart] = useState("");
  const [dateEnd, setDateEnd] = useState("");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [proofPreviewOrder, setProofPreviewOrder] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [cart, setCart] = useState({});
  const [payment, setPayment] = useState("tunai");
  const [notes, setNotes] = useState("");
  const [posError, setPosError] = useState("");
  const [saving, setSaving] = useState(false);

  const queueBusy = busyId !== null;
  const allMenusSoldOut = menus.length > 0 && menus.every((m) => !m.is_available || m.max_servings_available <= 0);

  useEffect(() => {
    if (menus.length === 0) return;
    setCart((prev) => {
      let changed = false;
      const adjustedNames = [];
      const next = {};
      for (const [id, qty] of Object.entries(prev)) {
        const menu = menus.find((m) => m.id === Number(id));
        if (!menu || !menu.is_available || menu.max_servings_available <= 0) {
          changed = true;
          if (menu) adjustedNames.push(menu.name);
          continue;
        }
        const clamped = Math.min(qty, menu.max_servings_available);
        if (clamped !== qty) {
          changed = true;
          adjustedNames.push(menu.name);
        }
        if (clamped > 0) next[id] = clamped;
      }
      if (adjustedNames.length > 0) {
        setPosError(`Keranjang disesuaikan karena perubahan stok: ${adjustedNames.join(", ")}.`);
      }
      return changed ? next : prev;
    });
  }, [menus]);

  const counts = useMemo(() => {
    const c = { Semua: orders.length };
    FILTERS.slice(1).forEach((f) => (c[f] = orders.filter((o) => o.status === f).length));
    return c;
  }, [orders]);

  const visibleOrders = useMemo(() => {
    return orders.filter((o) => {
      if (filter !== "Semua" && o.status !== filter) return false;
      const dayKey = String(o.created_at || "").slice(0, 10);
      if (dateStart && (!dayKey || dayKey < dateStart)) return false;
      if (dateEnd && (!dayKey || dayKey > dateEnd)) return false;
      return true;
    });
  }, [orders, filter, dateStart, dateEnd]);

  const posItems = Object.entries(cart)
    .map(([id, quantity]) => ({ menu: menus.find((m) => m.id === Number(id)), quantity }))
    .filter((i) => i.menu);
  const posTotal = posItems.reduce((s, i) => s + i.menu.price * i.quantity, 0);

  function changePos(menu, delta) {
    setPosError("");
    setCart((prev) => {
      const max = Math.max(0, Number(menu.max_servings_available || 0));
      const next = Math.max(0, Math.min(max, (prev[menu.id] || 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[menu.id];
      else copy[menu.id] = next;
      return copy;
    });
  }

  async function handlePaymentDecision(orderId, action) {
    if (queueBusy) return;
    try {
      setBusyId(orderId);
      await verifyOrderPayment(orderId, action);
      notify(
        "success",
        action === "approve"
          ? `Pembayaran pesanan #${orderId} terverifikasi LUNAS.`
          : `Bukti pembayaran pesanan #${orderId} ditolak dan pesanan dibatalkan.`
      );
      setProofPreviewOrder(null);
      await refresh();
    } catch (err) {
      notify("error", err.response?.data?.error?.message || "Gagal memperbarui status pembayaran.");
    } finally {
      setBusyId(null);
    }
  }

  async function complete(orderId) {
    if (queueBusy) return;
    try {
      setBusyId(orderId);
      await updateOrderStatus(orderId, "Selesai");
      onOrderStatusLocal?.(orderId, "Selesai");
      notify("success", `Pesanan #${orderId} selesai dan stok bahan baku otomatis terpotong.`);
      await refresh();
    } catch (err) {
      notify("error", err.response?.data?.error?.message || "Pesanan belum berhasil diselesaikan. Coba lagi.");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmCancel() {
    if (!cancelTarget || queueBusy) return;
    const id = cancelTarget.order_id;
    try {
      setBusyId(id);
      await updateOrderStatus(id, "Dibatalkan");
      onOrderStatusLocal?.(id, "Dibatalkan");
      notify("success", `Pesanan #${id} dibatalkan. Stok tidak berubah.`);
      setCancelTarget(null);
      await refresh();
    } catch (err) {
      notify("error", err.response?.data?.error?.message || "Pesanan belum berhasil dibatalkan. Coba lagi.");
      setCancelTarget(null);
    } finally {
      setBusyId(null);
    }
  }

  async function submitOffline(e) {
    e.preventDefault();
    if (allMenusSoldOut) {
      setPosError("Semua menu sedang habis (stok bahan 0). Lakukan restock di tab Inventaris terlebih dahulu.");
      return;
    }
    if (posItems.length === 0) {
      setPosError("Pilih minimal 1 menu dengan kuantitas lebih dari 0.");
      return;
    }
    if (posItems.some((i) => !Number.isInteger(i.quantity) || i.quantity <= 0)) {
      setPosError("Kuantitas harus bilangan bulat lebih dari 0.");
      return;
    }
    const emptyItem = posItems.find((i) => !i.menu.is_available || i.menu.max_servings_available <= 0);
    if (emptyItem) {
      setPosError(`Stok ${emptyItem.menu.name} sudah habis (0 porsi). Lakukan restock terlebih dahulu.`);
      return;
    }
    const overItem = posItems.find((i) => i.quantity > i.menu.max_servings_available);
    if (overItem) {
      setPosError(`Stok ${overItem.menu.name} hanya tersisa ${overItem.menu.max_servings_available} porsi.`);
      return;
    }
    try {
      setSaving(true);
      await createOfflineTransaction({
        payment_method: payment,
        notes: notes.trim(),
        items: posItems.map((i) => ({ menu_id: i.menu.id, quantity: i.quantity }))
      });
      setCart({});
      setNotes("");
      setPosError("");
      notify("success", "Transaksi offline tersimpan dan stok bahan baku diperbarui.");
      await refresh();
    } catch (err) {
      setPosError(err.response?.data?.error?.message || "Transaksi belum berhasil disimpan. Coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <section
        data-tour="cashier-queue"
        aria-labelledby="queue-title"
        className="xl:col-span-7 bg-white rounded-xl shadow-fd-sm p-5 space-y-4"
      >
        <h2 id="queue-title" className="text-lg font-semibold">
          Antrean pesanan WhatsApp dan riwayat
        </h2>

        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1" role="group" aria-label="Filter status pesanan">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`min-h-[44px] px-4 rounded-full text-sm font-medium whitespace-nowrap ${
                filter === f ? "bg-[#DC2626] text-white hover:bg-[#B91C1C]" : "bg-[#F5F5F5] text-[#171717] hover:bg-[#E5E5E5]"
              }`}
            >
              {f} ({counts[f]})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <DatePickerField
            label="Dari tanggal"
            value={dateStart}
            maxDate={dateEnd || undefined}
            onChange={setDateStart}
            className="w-40"
          />
          <DatePickerField
            label="Sampai tanggal"
            value={dateEnd}
            minDate={dateStart || undefined}
            onChange={setDateEnd}
            className="w-40"
          />
          {(dateStart || dateEnd) && (
            <button
              type="button"
              onClick={() => {
                setDateStart("");
                setDateEnd("");
              }}
              className="min-h-[42px] px-3 rounded-xl border border-[#E5E5E5] text-xs font-medium text-[#525252] hover:bg-[#F5F5F5]"
            >
              Reset Tanggal
            </button>
          )}
        </div>

        {loading ? (
          <div role="status">
            <p className="text-sm text-[#525252] mb-2">Memuat antrean pesanan...</p>
            <div className="space-y-3">
              {[1, 2].map((n) => (
                <div key={n} className="h-24 rounded-xl bg-[#F5F5F5] animate-pulse" />
              ))}
            </div>
          </div>
        ) : visibleOrders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E5E5E5] p-8 text-center">
            <p className="font-semibold">
              {filter === "Semua" ? "Belum ada pesanan" : `Tidak ada pesanan berstatus ${filter}`}
            </p>
            <p className="text-sm text-[#525252] mt-1">
              {filter === "Semua"
                ? "Pesanan dari katalog publik dan transaksi kasir akan muncul di sini."
                : "Pilih filter Semua untuk melihat seluruh riwayat."}
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {visibleOrders.map((ord) => {
              const mode = ord.fulfillment_type || "pickup_now";
              const needsPrepay = mode === "delivery" || mode === "scheduled_pickup";
              const payStatus = ord.payment_status || (ord.channel === "offline_kasir" ? "Lunas" : "Belum Bayar");
              const payTone =
                payStatus === "Lunas"
                  ? "success"
                  : payStatus === "Ditolak"
                    ? "error"
                    : payStatus === "Menunggu Verifikasi"
                      ? "warning"
                      : "neutral";
              const canComplete = !needsPrepay || payStatus === "Lunas";
              const proofUrl = resolveMediaUrl(ord.payment_proof_url);
              const mapsDirUrl =
                Number.isFinite(ord.buyer_lat) && Number.isFinite(ord.buyer_lng)
                  ? `https://www.google.com/maps/dir/?api=1&origin=${DEFAULT_STORE_LOCATION.lat},${DEFAULT_STORE_LOCATION.lng}&destination=${ord.buyer_lat},${ord.buyer_lng}`
                  : "";

              return (
                <li key={ord.order_id} className="rounded-xl border border-[#E5E5E5] p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-medium">{ord.order_code}</span>
                    <StatusChip tone={STATUS_TONE[ord.status] || "neutral"}>{ord.status}</StatusChip>
                    <StatusChip tone={ord.channel === "online_katalog" ? "info" : "neutral"}>
                      {ord.channel === "online_katalog" ? "Online Katalog" : "Offline Kasir"}
                    </StatusChip>
                    {ord.channel === "online_katalog" && (
                      <StatusChip tone={mode === "delivery" ? "warning" : mode === "scheduled_pickup" ? "info" : "neutral"}>
                        {mode === "delivery"
                          ? `Diantar${ord.distance_km !== null ? ` (${ord.distance_km} km)` : ""}`
                          : mode === "scheduled_pickup"
                            ? "Ambil Terjadwal"
                            : "Ambil Langsung"}
                      </StatusChip>
                    )}
                    {ord.payment_method && (
                      <StatusChip tone={payTone}>
                        {String(ord.payment_method).toUpperCase()} • {payStatus}
                      </StatusChip>
                    )}
                    <span className="text-xs text-[#525252] ml-auto">{formatDateTime(ord.created_at)}</span>
                  </div>

                  <div className="text-sm space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{ord.customer_name}</p>
                      {ord.pickup_pin && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F5F5F5] font-mono text-xs font-bold text-[#171717]">
                          <KeyRound className="w-3 h-3 text-[#DC2626]" />
                          PIN: {ord.pickup_pin}
                        </span>
                      )}
                      {ord.customer_phone && (
                        <a
                          href={`https://wa.me/${ord.customer_phone}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-[#15803D] hover:underline"
                        >
                          WA: +{ord.customer_phone}
                        </a>
                      )}
                    </div>

                    {ord.scheduled_at && (
                      <p className="text-xs font-semibold text-[#B91C1C] flex flex-wrap items-center gap-1.5">
                        <CalendarClock className="w-3.5 h-3.5" />
                        <span>Jadwal {mode === "delivery" ? "Antar" : "Ambil"}: {ord.scheduled_at}</span>
                        {ord.scheduled_at.slice(0, 10) > new Date().toISOString().slice(0, 10) && (
                          <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10px] font-bold">
                            Jadwal Mendatang • Siapkan Mendekati Hari H
                          </span>
                        )}
                      </p>
                    )}

                    {mode === "delivery" && (
                      <div className="text-xs text-[#525252] flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
                          {ord.delivery_address || "Pin GPS Pembeli"}
                        </span>
                        {mapsDirUrl && (
                          <a
                            href={mapsDirUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:underline"
                          >
                            Rute Google Maps
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}

                    <p className="text-[#525252]">
                      {ord.items.map((i) => `${i.menu_name} x${i.quantity}`).join(", ")}
                      {ord.delivery_fee > 0 ? ` + Ongkir (${formatRupiah(ord.delivery_fee)})` : ""}
                    </p>
                    {ord.notes && <p className="text-[#525252]">Catatan: {ord.notes}</p>}

                    {proofUrl && (
                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setProofPreviewOrder(ord)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5]"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
                          Lihat Bukti Pembayaran
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-lg font-bold">{formatRupiah(ord.total_amount)}</span>
                    {ord.status === "Menunggu Konfirmasi" && (
                      <div className="flex flex-wrap gap-2">
                        {needsPrepay && payStatus !== "Lunas" && (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePaymentDecision(ord.order_id, "reject")}
                              disabled={queueBusy}
                              className="min-h-[42px] px-3.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-40 inline-flex items-center gap-1"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              Tolak Bukti
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePaymentDecision(ord.order_id, "approve")}
                              disabled={queueBusy}
                              className="min-h-[42px] px-3.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-40 inline-flex items-center gap-1"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Verifikasi Lunas
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setCancelTarget(ord)}
                          disabled={queueBusy}
                          className="min-h-[42px] px-4 rounded-xl border border-[#E5E5E5] text-xs font-semibold text-[#525252] hover:bg-[#F5F5F5] disabled:opacity-40"
                        >
                          Batalkan
                        </button>
                        <button
                          type="button"
                          onClick={() => complete(ord.order_id)}
                          disabled={queueBusy || !canComplete}
                          title={!canComplete ? "Verifikasi pembayaran hingga Lunas terlebih dahulu" : undefined}
                          className="min-h-[42px] px-4 rounded-full bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] disabled:opacity-40"
                        >
                          {busyId === ord.order_id
                            ? "Memproses..."
                            : !canComplete
                              ? "Perlu Verifikasi Bayar"
                              : "Tandai Selesai"}
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section
        data-tour="cashier-pos"
        aria-labelledby="pos-title"
        className="xl:col-span-5 bg-white rounded-xl shadow-fd-sm p-5 space-y-4 xl:sticky xl:top-8"
      >
        <div>
          <h2 id="pos-title" className="text-lg font-semibold">
            Catat transaksi di tempat
          </h2>
          <p className="text-sm text-[#525252]">Pilih menu yang dibeli pelanggan. Stok bahan terpotong otomatis saat disimpan.</p>
        </div>

        <form onSubmit={submitOffline} noValidate className="space-y-4">
          {allMenusSoldOut && (
            <div role="alert" className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] p-3 text-sm space-y-2">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                Semua menu sedang habis karena stok bahan 0.
              </p>
              {onGoInventory && (
                <button
                  type="button"
                  onClick={onGoInventory}
                  className="min-h-[40px] px-3 rounded-xl bg-white text-[#B91C1C] text-xs font-semibold hover:bg-[#FEF2F2]"
                >
                  Restock di Inventaris
                </button>
              )}
            </div>
          )}

          {menus.length === 0 ? (
            <p className="text-sm text-[#525252] rounded-xl border border-dashed border-[#E5E5E5] p-4 text-center">
              Daftar menu belum tersedia.
            </p>
          ) : (
            <ul className="divide-y divide-[#F5F5F5]">
              {menus.map((m) => {
                const qty = cart[m.id] || 0;
                const soldOut = !m.is_available || m.max_servings_available <= 0;
                return (
                  <li key={m.id} className="py-3 flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold">{m.name}</p>
                        {soldOut && <StatusChip tone="critical">Habis</StatusChip>}
                      </div>
                      <p className="text-xs text-[#525252] mt-0.5">
                        {formatRupiah(m.price)} {soldOut ? "• stok 0 porsi" : `• sisa ${m.max_servings_available} porsi`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => changePos(m, -1)}
                        disabled={qty === 0}
                        aria-label={`Kurangi ${m.name}`}
                        className="w-11 h-11 rounded-xl bg-[#F5F5F5] flex items-center justify-center hover:bg-[#E5E5E5] disabled:opacity-40"
                      >
                        <Minus className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <span className="w-8 text-center text-sm font-bold" aria-live="polite">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => changePos(m, 1)}
                        disabled={soldOut || qty >= m.max_servings_available}
                        aria-label={`Tambah ${m.name}`}
                        className="w-11 h-11 rounded-xl bg-[#DC2626] text-white flex items-center justify-center hover:bg-[#B91C1C] disabled:opacity-40"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <fieldset>
            <legend className="text-sm font-medium mb-1.5">Metode pembayaran</legend>
            <div className="grid grid-cols-3 gap-2">
              {PAYMENTS.map((p) => {
                const Icon = p.icon;
                return (
                  <label
                    key={p.id}
                    className={`min-h-[44px] rounded-xl border flex items-center justify-center gap-1.5 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[#DC2626] ${
                      payment === p.id
                        ? "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]"
                        : "border-[#E5E5E5] text-[#171717] hover:bg-[#F5F5F5]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment"
                      value={p.id}
                      checked={payment === p.id}
                      onChange={() => setPayment(p.id)}
                      className="sr-only"
                    />
                    <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {p.label}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <FormField
            label="Catatan atau nomor meja (opsional)"
            value={notes}
            maxLength={100}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Contoh: Meja 3"
          />

          {posError && (
            <p role="alert" className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-sm p-3">
              {posError}
            </p>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="text-sm text-[#525252]">
              Total ({posItems.reduce((s, i) => s + i.quantity, 0)} porsi)
            </span>
            <span className="text-xl font-bold">{formatRupiah(posTotal)}</span>
          </div>

          <button
            type="submit"
            disabled={saving || allMenusSoldOut}
            className="w-full min-h-[50px] rounded-full bg-[#DC2626] text-white font-semibold hover:bg-[#B91C1C] active:shadow-fd-md disabled:opacity-40"
          >
            {allMenusSoldOut ? "Stok Menu Habis" : saving ? "Menyimpan..." : "Simpan Transaksi Offline"}
          </button>
        </form>
      </section>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Batalkan pesanan ini?"
        description={
          cancelTarget
            ? `Pesanan ${cancelTarget.order_code} atas nama ${cancelTarget.customer_name} akan ditandai Dibatalkan. Stok bahan tidak dipotong.`
            : ""
        }
        confirmLabel="Ya, Batalkan Pesanan"
        cancelLabel="Kembali"
        busy={busyId === cancelTarget?.order_id}
        onConfirm={confirmCancel}
        onCancel={() => setCancelTarget(null)}
      />

      {proofPreviewOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-fd-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                Bukti Pembayaran • {proofPreviewOrder.order_code}
              </h3>
              <button
                type="button"
                onClick={() => setProofPreviewOrder(null)}
                aria-label="Tutup pratinjau"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F5F5F5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={resolveMediaUrl(proofPreviewOrder.payment_proof_url)}
              alt={`Bukti bayar ${proofPreviewOrder.order_code}`}
              className="w-full max-h-80 object-contain rounded-xl border border-[#E5E5E5] bg-[#FAFAFA]"
            />
            <div className="text-xs text-[#525252] flex justify-between">
              <span>Total Tagihan: <strong>{formatRupiah(proofPreviewOrder.total_amount)}</strong></span>
              <span>Metode: <strong>{String(proofPreviewOrder.payment_method || "-").toUpperCase()}</strong></span>
            </div>
            {proofPreviewOrder.status === "Menunggu Konfirmasi" && proofPreviewOrder.payment_status !== "Lunas" && (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={queueBusy}
                  onClick={() => handlePaymentDecision(proofPreviewOrder.order_id, "reject")}
                  className="flex-1 min-h-[42px] rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-xs font-bold text-[#B91C1C]"
                >
                  Tolak Bukti
                </button>
                <button
                  type="button"
                  disabled={queueBusy}
                  onClick={() => handlePaymentDecision(proofPreviewOrder.order_id, "approve")}
                  className="flex-1 min-h-[42px] rounded-full bg-[#15803D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Verifikasi Lunas
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
