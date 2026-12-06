import { useEffect } from "react";
import { X, Trash2, Minus, Plus, MessageCircle, CheckCircle2, AlertCircle, ShoppingBag, Clock } from "lucide-react";
import FormField from "../ui/FormField";
import { formatRupiah } from "../../utils/format";

export default function CartDrawer({
  open,
  onClose,
  storeStatus,
  cartItems,
  onChangeQty,
  onRemove,
  totalAmount,
  customerName,
  onCustomerName,
  notes,
  onNotes,
  errors,
  submitError,
  submitting,
  onSubmit,
  orderResult,
  onOrderAgain
}) {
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

  return (
    <div className="fixed inset-0 z-40 flex items-end lg:items-stretch lg:justify-end">
      <button type="button" aria-label="Tutup keranjang" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-black/50" />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        className="fd-drawer-enter relative bg-white w-full lg:w-[420px] max-h-[92dvh] lg:max-h-none lg:h-full rounded-t-2xl lg:rounded-none shadow-fd-xl flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#F5F5F5]">
          <h2 id="cart-title" className="text-lg font-semibold flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#171717]" aria-hidden="true" />
            {orderResult ? "Pesanan Tercatat" : "Pesanan Anda"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup keranjang"
            className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-[#F5F5F5]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {orderResult ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            <div className="rounded-xl bg-[#DCFCE7] p-4 space-y-2">
              <p className="flex items-center gap-2 font-semibold text-[#166534]">
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                Pesanan masuk ke antrean kasir
              </p>
              <dl className="text-sm text-[#166534] space-y-1">
                <div className="flex justify-between gap-2">
                  <dt>Kode pesanan</dt>
                  <dd className="font-mono font-medium">{orderResult.order_code}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Total</dt>
                  <dd className="font-bold">{formatRupiah(orderResult.total_amount)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Status</dt>
                  <dd className="font-medium">{orderResult.status}</dd>
                </div>
              </dl>
            </div>
            <p className="text-sm text-[#525252]">
              Langkah terakhir: kirim rincian pesanan ke WhatsApp Ibu Sandra agar pesanan segera diproses.
            </p>
            <a
              href={orderResult.whatsapp_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 min-h-[50px] rounded-full bg-[#15803D] text-white font-semibold hover:bg-[#166534] active:shadow-fd-md"
            >
              <MessageCircle className="w-5 h-5" aria-hidden="true" />
              Buka WhatsApp Ibu Sandra
            </a>
            <button
              type="button"
              onClick={onOrderAgain}
              className="w-full min-h-[44px] rounded-xl border-[1.5px] border-[#DC2626] text-[#DC2626] font-semibold hover:bg-[#FEF2F2]"
            >
              Pesan Lagi
            </button>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {cartItems.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <p className="font-semibold text-[#171717]">Keranjang masih kosong</p>
                  <p className="text-sm text-[#525252]">Tekan tombol Pesan pada menu yang diinginkan, lalu kembali ke sini.</p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-5 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C]"
                  >
                    Lihat Menu
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-[#F5F5F5]">
                  {cartItems.map(({ menu, quantity }) => (
                    <li key={menu.id} className="py-3 flex gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm text-[#171717]">{menu.name}</p>
                        <p className="text-xs text-[#525252]">{formatRupiah(menu.price)} per porsi</p>
                        <div className="mt-2 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onChangeQty(menu, -1)}
                            aria-label={`Kurangi ${menu.name}`}
                            className="w-10 h-10 rounded-full bg-[#F5F5F5] flex items-center justify-center hover:bg-[#E5E5E5]"
                          >
                            <Minus className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <span className="w-8 text-center text-sm font-bold">{quantity}</span>
                          <button
                            type="button"
                            onClick={() => onChangeQty(menu, 1)}
                            disabled={quantity >= menu.max_servings_available || !storeStatus.isOpen}
                            aria-label={`Tambah ${menu.name}`}
                            className="w-10 h-10 rounded-full bg-[#DC2626] text-white flex items-center justify-center hover:bg-[#B91C1C] disabled:opacity-40"
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-col items-end justify-between">
                        <button
                          type="button"
                          onClick={() => onRemove(menu)}
                          aria-label={`Hapus ${menu.name} dari keranjang`}
                          className="w-10 h-10 rounded-full flex items-center justify-center text-[#525252] hover:bg-[#F5F5F5]"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <span className="font-bold text-sm">{formatRupiah(menu.price * quantity)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {cartItems.length > 0 && (
                <div className="space-y-4">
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
                    as="textarea"
                    rows={2}
                    label="Catatan Pesanan (opsional)"
                    value={notes}
                    maxLength={200}
                    onChange={(e) => onNotes(e.target.value)}
                    placeholder="Contoh: tidak pakai seledri"
                    helper={`${notes.length}/200 karakter`}
                    error={errors.notes}
                  />
                </div>
              )}

              {!storeStatus.isOpen && (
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
              <div className="border-t border-[#F5F5F5] p-5 space-y-3 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[#525252]">Total</span>
                  <span className="text-xl font-bold text-[#171717]">{formatRupiah(totalAmount)}</span>
                </div>
                <button
                  type="submit"
                  disabled={submitting || !storeStatus.isOpen}
                  className="w-full min-h-[50px] rounded-full bg-[#DC2626] text-white font-semibold hover:bg-[#B91C1C] active:shadow-fd-md disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-5 h-5" aria-hidden="true" />
                  {!storeStatus.isOpen
                    ? `Tutup (Buka ${storeStatus.openTime} WIB)`
                    : submitting
                      ? "Memproses pesanan..."
                      : "Buat Pesanan & Siapkan WhatsApp"}
                </button>
              </div>
            )}
          </form>
        )}
      </section>
    </div>
  );
}
