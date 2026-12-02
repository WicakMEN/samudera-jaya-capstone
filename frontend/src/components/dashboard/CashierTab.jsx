import { useMemo, useState } from "react";
import { Minus, Plus, Banknote, QrCode, Landmark } from "lucide-react";
import { createOfflineTransaction, updateOrderStatus } from "../../services/api";
import { formatRupiah, formatDateTime } from "../../utils/format";
import StatusChip from "../ui/StatusChip";
import FormField from "../ui/FormField";
import ConfirmDialog from "../ui/ConfirmDialog";

const FILTERS = ["Semua", "Menunggu Konfirmasi", "Selesai", "Dibatalkan"];
const STATUS_TONE = { "Menunggu Konfirmasi": "warning", Selesai: "success", Dibatalkan: "error" };
const PAYMENTS = [
  { id: "tunai", label: "Tunai", icon: Banknote },
  { id: "qris", label: "QRIS", icon: QrCode },
  { id: "transfer", label: "Transfer", icon: Landmark }
];

export default function CashierTab({ menus, orders, loading, notify, refresh }) {
  const [filter, setFilter] = useState("Semua");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [cart, setCart] = useState({});
  const [payment, setPayment] = useState("tunai");
  const [notes, setNotes] = useState("");
  const [posError, setPosError] = useState("");
  const [saving, setSaving] = useState(false);

  const counts = useMemo(() => {
    const c = { Semua: orders.length };
    FILTERS.slice(1).forEach((f) => (c[f] = orders.filter((o) => o.status === f).length));
    return c;
  }, [orders]);

  const visibleOrders = filter === "Semua" ? orders : orders.filter((o) => o.status === filter);

  const posItems = Object.entries(cart)
    .map(([id, quantity]) => ({ menu: menus.find((m) => m.id === Number(id)), quantity }))
    .filter((i) => i.menu);
  const posTotal = posItems.reduce((s, i) => s + i.menu.price * i.quantity, 0);

  function changePos(menu, delta) {
    setPosError("");
    setCart((prev) => {
      const next = Math.max(0, Math.min(menu.max_servings_available, (prev[menu.id] || 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[menu.id];
      else copy[menu.id] = next;
      return copy;
    });
  }

  async function complete(orderId) {
    try {
      setBusyId(orderId);
      await updateOrderStatus(orderId, "Selesai");
      notify("success", `Pesanan #${orderId} selesai dan stok bahan baku otomatis terpotong.`);
      await refresh();
    } catch (err) {
      notify("error", err.response?.data?.error?.message || "Pesanan belum berhasil diselesaikan. Coba lagi.");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmCancel() {
    const id = cancelTarget.order_id;
    try {
      setBusyId(id);
      await updateOrderStatus(id, "Dibatalkan");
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
    if (posItems.length === 0) {
      setPosError("Pilih minimal 1 menu dengan kuantitas lebih dari 0.");
      return;
    }
    if (posItems.some((i) => !Number.isInteger(i.quantity) || i.quantity <= 0)) {
      setPosError("Kuantitas harus bilangan bulat lebih dari 0.");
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
      <section aria-labelledby="queue-title" className="xl:col-span-7 bg-white rounded-xl shadow-fd-sm p-5 space-y-4">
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
            {visibleOrders.map((ord) => (
              <li key={ord.order_id} className="rounded-xl border border-[#E5E5E5] p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[13px] font-medium">{ord.order_code}</span>
                  <StatusChip tone={STATUS_TONE[ord.status] || "neutral"}>{ord.status}</StatusChip>
                  <StatusChip tone={ord.channel === "online_katalog" ? "info" : "neutral"}>
                    {ord.channel === "online_katalog" ? "Online Katalog" : "Offline Kasir"}
                  </StatusChip>
                  <span className="text-xs text-[#525252] ml-auto">{formatDateTime(ord.created_at)}</span>
                </div>
                <div className="text-sm space-y-1">
                  <p className="font-medium">{ord.customer_name}</p>
                  <p className="text-[#525252]">{ord.items.map((i) => `${i.menu_name} x${i.quantity}`).join(", ")}</p>
                  {ord.notes && <p className="text-[#525252]">Catatan: {ord.notes}</p>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-lg font-bold">{formatRupiah(ord.total_amount)}</span>
                  {ord.status === "Menunggu Konfirmasi" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setCancelTarget(ord)}
                        disabled={busyId === ord.order_id}
                        className="min-h-[44px] px-4 rounded-xl border border-[#E5E5E5] text-sm font-semibold text-[#525252] hover:bg-[#F5F5F5] disabled:opacity-40"
                      >
                        Batalkan
                      </button>
                      <button
                        type="button"
                        onClick={() => complete(ord.order_id)}
                        disabled={busyId === ord.order_id}
                        className="min-h-[44px] px-5 rounded-full bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] disabled:opacity-40"
                      >
                        {busyId === ord.order_id ? "Memproses..." : "Tandai Selesai"}
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="pos-title" className="xl:col-span-5 bg-white rounded-xl shadow-fd-sm p-5 space-y-4 xl:sticky xl:top-8">
        <div>
          <h2 id="pos-title" className="text-lg font-semibold">
            Catat transaksi di tempat
          </h2>
          <p className="text-sm text-[#525252]">Pilih menu yang dibeli pelanggan. Stok bahan terpotong otomatis saat disimpan.</p>
        </div>

        <form onSubmit={submitOffline} noValidate className="space-y-4">
          {menus.length === 0 ? (
            <p className="text-sm text-[#525252] rounded-xl border border-dashed border-[#E5E5E5] p-4 text-center">
              Daftar menu belum tersedia.
            </p>
          ) : (
            <ul className="divide-y divide-[#F5F5F5]">
              {menus.map((m) => {
                const qty = cart[m.id] || 0;
                return (
                  <li key={m.id} className="py-3 flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold">{m.name}</p>
                      <p className="text-xs text-[#525252]">
                        {formatRupiah(m.price)} • {m.is_available ? `sisa ${m.max_servings_available} porsi` : "habis"}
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
                        disabled={!m.is_available || qty >= m.max_servings_available}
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
            disabled={saving}
            className="w-full min-h-[50px] rounded-full bg-[#DC2626] text-white font-semibold hover:bg-[#B91C1C] active:shadow-fd-md disabled:opacity-40"
          >
            {saving ? "Menyimpan..." : "Simpan Transaksi Offline"}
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
    </div>
  );
}
