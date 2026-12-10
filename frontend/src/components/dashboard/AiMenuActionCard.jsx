import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, ImagePlus, Megaphone, Plus, Receipt, Trash2, UtensilsCrossed, X } from "lucide-react";
import {
  createMenu,
  createOfflineTransaction,
  createPromo,
  updateMenu,
  updatePromo,
  uploadMenuPhoto,
  uploadTempMenuPhoto,
  uploadTempPromoPhoto
} from "../../services/api";
import { formatRupiah, prepareReceiptImage, resolveMediaUrl } from "../../utils/format";
import FormField from "../ui/FormField";
import StatusChip from "../ui/StatusChip";

export default function AiMenuActionCard({
  actionCard,
  menus = [],
  ingredients = [],
  stagedPhotoFile = null,
  stagedPhotoPreview = "",
  onSelectPhotoFile,
  onClearAction,
  onApplied,
  notify
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // State for menu_create
  const [createForm, setCreateForm] = useState({
    name: "",
    category: "Makanan",
    price: "",
    description: "",
    recipes: []
  });

  // State for menu_update
  const [updateRows, setUpdateRows] = useState([]);

  // State for menu_photo
  const [photoMenuId, setPhotoMenuId] = useState("");

  // State for promo_create / promo_update
  const [promoForm, setPromoForm] = useState({
    promo_id: null,
    title: "",
    subtitle: "",
    badge_text: "PROMO",
    promo_type: "banner",
    discount_percent: "0",
    menu_id: "",
    banner_color: "crimson",
    cta_text: "Pesan Sekarang",
    is_active: true
  });

  // State for offline_sale
  const [saleForm, setSaleForm] = useState({
    payment_method: "tunai",
    notes: "Transaksi offline via Chatbot AI",
    items: []
  });

  const cardFileRef = useRef(null);
  const cardCameraRef = useRef(null);

  useEffect(() => {
    setError("");
    if (!actionCard) return;
    if (actionCard.kind === "menu_create" && actionCard.menu) {
      setCreateForm({
        name: actionCard.menu.name || "",
        category: actionCard.menu.category || "Makanan",
        price: String(actionCard.menu.price || ""),
        description: actionCard.menu.description || "",
        recipes: []
      });
    } else if (actionCard.kind === "menu_update") {
      setUpdateRows((actionCard.updates || []).map((u) => ({ ...u, price: String(u.price || "") })));
    } else if (actionCard.kind === "menu_photo") {
      setPhotoMenuId(actionCard.menu_id ? String(actionCard.menu_id) : String(menus[0]?.id || ""));
    } else if (actionCard.kind === "promo_create" && actionCard.promo) {
      const p = actionCard.promo;
      setPromoForm({
        promo_id: null,
        title: p.title || "",
        subtitle: p.subtitle || "",
        badge_text: p.badge_text || "PROMO",
        promo_type: p.promo_type || "banner",
        discount_percent: String(p.discount_percent ?? 0),
        menu_id: p.menu_id ? String(p.menu_id) : "",
        banner_color: p.banner_color || "crimson",
        cta_text: p.cta_text || "Pesan Sekarang",
        is_active: p.is_active !== false
      });
    } else if (actionCard.kind === "promo_update") {
      setPromoForm({
        promo_id: actionCard.promo_id,
        title: actionCard.title || "",
        subtitle: actionCard.subtitle || "",
        badge_text: actionCard.badge_text || "PROMO",
        promo_type: "banner",
        discount_percent: String(actionCard.discount_percent ?? 0),
        menu_id: "",
        banner_color: "crimson",
        cta_text: "Pesan Sekarang",
        is_active: actionCard.is_active !== false
      });
    } else if (actionCard.kind === "offline_sale") {
      setSaleForm({
        payment_method: actionCard.payment_method || "tunai",
        notes: actionCard.notes || "Transaksi offline via Chatbot AI",
        items: (actionCard.items || []).map((it) => ({
          menu_id: it.menu_id ? String(it.menu_id) : String(menus[0]?.id || ""),
          quantity: String(it.quantity || 1)
        }))
      });
    }
  }, [actionCard, menus]);

  async function pickLocalPhoto(raw) {
    if (!raw) return;
    const { file, error: imgErr } = await prepareReceiptImage(raw);
    if (imgErr || !file) {
      setError(imgErr || "File foto tidak valid.");
      return;
    }
    setError("");
    onSelectPhotoFile?.(file);
  }

  async function handleApplyCreate(e) {
    e.preventDefault();
    setError("");
    const cleanName = createForm.name.trim();
    const numPrice = Number(createForm.price);
    if (cleanName.length < 2) {
      setError("Nama menu minimal 2 karakter.");
      return;
    }
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      setError("Harga menu harus lebih dari Rp0.");
      return;
    }

    try {
      setBusy(true);
      let imageUrl = "";
      if (stagedPhotoFile) {
        const up = await uploadTempMenuPhoto(stagedPhotoFile);
        imageUrl = up.image_url;
      }
      const cleanRecipes = (createForm.recipes || [])
        .filter((r) => r.ingredient_id && Number(r.qty_per_serving) > 0)
        .map((r) => ({ ingredient_id: Number(r.ingredient_id), qty_per_serving: Number(r.qty_per_serving) }));

      const created = await createMenu({
        name: cleanName,
        category: createForm.category,
        price: Math.round(numPrice),
        description: createForm.description.trim(),
        image_url: imageUrl,
        recipes: cleanRecipes
      });
      await onApplied?.(`Menu baru '${created.name}' (${formatRupiah(created.price)}) berhasil ditambahkan ke Katalog & Kasir.`);
    } catch (err) {
      const msg = err.response?.data?.error?.message || "Gagal menambahkan menu baru.";
      setError(msg);
      notify?.("error", msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyUpdate(e) {
    e.preventDefault();
    setError("");
    if (updateRows.length === 0) {
      setError("Tidak ada baris menu untuk diperbarui.");
      return;
    }
    for (const row of updateRows) {
      const p = Number(row.price);
      if (!Number.isFinite(p) || p <= 0) {
        setError(`Harga untuk '${row.name}' harus lebih dari Rp0.`);
        return;
      }
    }
    try {
      setBusy(true);
      const updatedMenus = await Promise.all(
        updateRows.map((u) =>
          updateMenu(u.menu_id, {
            name: String(u.name || "").trim(),
            category: u.category,
            price: Math.round(Number(u.price)),
            description: u.description
          })
        )
      );
      const summary = updatedMenus.map((m) => `${m.name} (${formatRupiah(m.price)})`).join(", ");
      await onApplied?.(`Perubahan menu berhasil diterapkan: ${summary}.`);
    } catch (err) {
      const msg = err.response?.data?.error?.message || "Gagal memperbarui data menu.";
      setError(msg);
      notify?.("error", msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyPhoto(e) {
    e.preventDefault();
    setError("");
    if (!photoMenuId) {
      setError("Pilih menu yang ingin diganti fotonya.");
      return;
    }
    if (!stagedPhotoFile) {
      setError("Pilih atau jepret foto baru terlebih dahulu menggunakan tombol di bawah.");
      return;
    }
    try {
      setBusy(true);
      const updated = await uploadMenuPhoto(photoMenuId, stagedPhotoFile);
      await onApplied?.(`Foto menu '${updated.name}' berhasil diperbarui dan langsung aktif di Katalog & Dashboard.`);
    } catch (err) {
      const msg = err.response?.data?.error?.message || "Gagal mengunggah foto menu.";
      setError(msg);
      notify?.("error", msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyPromo(e) {
    e.preventDefault();
    setError("");
    const cleanTitle = promoForm.title.trim();
    const pct = Number(promoForm.discount_percent || 0);
    if (cleanTitle.length < 3) {
      setError("Judul promo minimal 3 karakter.");
      return;
    }
    if (!Number.isFinite(pct) || pct < 0 || pct > 90) {
      setError("Diskon harus 0% sampai 90%.");
      return;
    }
    try {
      setBusy(true);
      if (actionCard.kind === "promo_create") {
        let imageUrl = "";
        if (stagedPhotoFile) {
          const up = await uploadTempPromoPhoto(stagedPhotoFile);
          imageUrl = up.image_url;
        }
        const created = await createPromo({
          title: cleanTitle,
          subtitle: promoForm.subtitle.trim(),
          badge_text: promoForm.badge_text.trim() || (pct > 0 ? `DISKON ${pct}%` : "PROMO"),
          promo_type: promoForm.promo_type,
          discount_percent: Math.round(pct),
          menu_id: promoForm.menu_id ? Number(promoForm.menu_id) : null,
          banner_color: promoForm.banner_color,
          cta_text: promoForm.cta_text.trim() || "Pesan Sekarang",
          image_url: imageUrl,
          is_active: promoForm.is_active
        });
        await onApplied?.(`Promo '${created.title}' berhasil diterbitkan dan tampil di halaman Katalog Pembeli!`);
      } else {
        const updated = await updatePromo(promoForm.promo_id, {
          title: cleanTitle,
          subtitle: promoForm.subtitle.trim(),
          badge_text: promoForm.badge_text.trim(),
          discount_percent: Math.round(pct),
          is_active: promoForm.is_active
        });
        await onApplied?.(`Promo '${updated.title}' berhasil diperbarui (status=${updated.is_active ? "Aktif" : "Dijeda"}).`);
      }
    } catch (err) {
      const msg = err.response?.data?.error?.message || "Gagal menyimpan iklan/promo.";
      setError(msg);
      notify?.("error", msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyOfflineSale(e) {
    e.preventDefault();
    setError("");
    if (!Array.isArray(saleForm.items) || saleForm.items.length === 0) {
      setError("Tambahkan minimal 1 menu pesanan terlebih dahulu.");
      return;
    }
    const validItems = [];
    for (const row of saleForm.items) {
      const menuId = Number(row.menu_id);
      const qty = Number(row.quantity);
      if (!menuId) {
        setError("Pilih menu yang valid pada semua baris pesanan.");
        return;
      }
      if (!Number.isInteger(qty) || qty < 1 || qty > 1000) {
        setError("Jumlah porsi harus bilangan bulat antara 1 sampai 1000.");
        return;
      }
      validItems.push({ menu_id: menuId, quantity: qty });
    }
    const computedTotal = validItems.reduce((sum, item) => {
      const menu = menus.find((m) => Number(m.id) === item.menu_id);
      return sum + Number(menu?.price || 0) * item.quantity;
    }, 0);
    try {
      setBusy(true);
      const trx = await createOfflineTransaction({
        payment_method: saleForm.payment_method,
        notes: saleForm.notes.trim() || "Transaksi offline via Chatbot AI",
        items: validItems
      });
      const summary = validItems
        .map((item) => {
          const menu = menus.find((m) => Number(m.id) === item.menu_id);
          return `${item.quantity}x ${menu?.name || `Menu #${item.menu_id}`}`;
        })
        .join(", ");
      const totalLabel = formatRupiah(trx?.total_amount ?? computedTotal);
      await onApplied?.(
        `Transaksi offline ${trx?.order_code || ""} (${summary}, total ${totalLabel}, ${saleForm.payment_method.toUpperCase()}) berhasil dicatat ke database dan stok bahan baku otomatis terpotong!`
      );
    } catch (err) {
      const msg = err.response?.data?.error?.message || "Gagal mencatat transaksi offline.";
      setError(msg);
      notify?.("error", msg);
    } finally {
      setBusy(false);
    }
  }

  if (!actionCard) return null;

  const isPromo = actionCard.kind === "promo_create" || actionCard.kind === "promo_update";
  const isOfflineSale = actionCard.kind === "offline_sale";
  const saleTotal = (saleForm.items || []).reduce((sum, row) => {
    const menu = menus.find((m) => String(m.id) === String(row.menu_id));
    const qty = Math.max(0, Number(row.quantity || 0));
    return sum + Number(menu?.price || 0) * (Number.isFinite(qty) ? qty : 0);
  }, 0);

  return (
    <div
      className={`rounded-xl border p-4 space-y-4 ${
        isOfflineSale ? "border-[#BBF7D0] bg-[#F7FEF9]" : "border-[#FECACA] bg-[#FFFBFB]"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusChip tone={isOfflineSale ? "success" : isPromo ? "error" : "info"}>
              {isOfflineSale ? "Transaksi Kasir AI" : isPromo ? "Aksi Promo & Iklan AI" : "Aksi Menu AI"}
            </StatusChip>
            <StatusChip tone="warning">Perlu Konfirmasi</StatusChip>
          </div>
          <h4 className="font-bold text-sm mt-1.5 text-[#171717]">
            {actionCard.kind === "menu_create" && "Konfirmasi Tambah Menu Baru"}
            {actionCard.kind === "menu_update" && "Konfirmasi Ubah Harga / Detail Menu"}
            {actionCard.kind === "menu_photo" && "Konfirmasi Ganti Foto Menu"}
            {actionCard.kind === "promo_create" && "Konfirmasi Terbitkan Iklan / Promo"}
            {actionCard.kind === "promo_update" && "Konfirmasi Edit / Status Promo"}
            {actionCard.kind === "offline_sale" && "Konfirmasi Catat Pesanan Offline"}
          </h4>
        </div>
        <button
          type="button"
          onClick={onClearAction}
          aria-label="Batalkan aksi menu"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#737373] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-xs p-2.5 font-medium">
          {error}
        </p>
      )}

      <input
        ref={cardCameraRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={(e) => {
          pickLocalPhoto(e.target.files?.[0] || null);
          e.target.value = "";
        }}
        className="hidden"
      />
      <input
        ref={cardFileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          pickLocalPhoto(e.target.files?.[0] || null);
          e.target.value = "";
        }}
        className="hidden"
      />

      {actionCard.kind === "menu_create" && (
        <form onSubmit={handleApplyCreate} className="space-y-3">
          <FormField
            label="Nama Menu Baru"
            value={createForm.name}
            onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <FormField
              as="select"
              label="Kategori"
              value={createForm.category}
              onChange={(e) => setCreateForm((f) => ({ ...f, category: e.target.value }))}
            >
              <option value="Makanan">Makanan</option>
              <option value="Minuman">Minuman</option>
              <option value="Pelengkap">Pelengkap</option>
            </FormField>
            <FormField
              label="Harga (Rp)"
              type="number"
              min="500"
              step="500"
              value={createForm.price}
              onChange={(e) => setCreateForm((f) => ({ ...f, price: e.target.value }))}
            />
          </div>
          <FormField
            as="textarea"
            rows={2}
            label="Deskripsi"
            value={createForm.description}
            onChange={(e) => setCreateForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Keterangan singkat menu..."
          />

          <div className="rounded-xl border border-[#E5E5E5] bg-white p-3 space-y-2">
            <p className="text-xs font-semibold text-[#525252]">Foto Menu (opsional)</p>
            <div className="flex flex-wrap items-center gap-2.5">
              {stagedPhotoPreview ? (
                <img src={stagedPhotoPreview} alt="Pratinjau foto menu baru" className="w-16 h-12 rounded-lg object-cover border border-[#E5E5E5]" />
              ) : (
                <div className="w-16 h-12 rounded-lg bg-[#F5F5F5] flex items-center justify-center text-[#737373]">
                  <UtensilsCrossed className="w-4 h-4" aria-hidden="true" />
                </div>
              )}
              <button
                type="button"
                onClick={() => cardCameraRef.current?.click()}
                className="min-h-[36px] px-3 rounded-lg border border-[#E5E5E5] text-xs font-medium inline-flex items-center gap-1 hover:bg-[#F5F5F5]"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                Kamera
              </button>
              <button
                type="button"
                onClick={() => cardFileRef.current?.click()}
                className="min-h-[36px] px-3 rounded-lg border border-[#E5E5E5] text-xs font-medium inline-flex items-center gap-1 hover:bg-[#F5F5F5]"
              >
                <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                Pilih Foto
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E5E5] bg-white p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#525252]">Resep Bahan per Porsi (Opsional)</span>
              <button
                type="button"
                disabled={ingredients.length === 0}
                onClick={() =>
                  setCreateForm((f) => ({
                    ...f,
                    recipes: [...f.recipes, { ingredient_id: String(ingredients[0]?.id || ""), qty_per_serving: "1" }]
                  }))
                }
                className="min-h-[30px] px-2.5 rounded-lg border border-[#E5E5E5] text-xs font-medium inline-flex items-center gap-1 hover:bg-[#F5F5F5]"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                Bahan
              </button>
            </div>
            {createForm.recipes.map((rec, ri) => {
              const ing = ingredients.find((i) => String(i.id) === String(rec.ingredient_id));
              return (
                <div key={ri} className="flex items-end gap-2">
                  <FormField
                    as="select"
                    label="Bahan"
                    className="flex-1"
                    value={rec.ingredient_id}
                    onChange={(e) =>
                      setCreateForm((f) => ({
                        ...f,
                        recipes: f.recipes.map((r, idx) => (idx === ri ? { ...r, ingredient_id: e.target.value } : r))
                      }))
                    }
                  >
                    {ingredients.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </FormField>
                  <FormField
                    label="Takaran"
                    type="number"
                    min="0.1"
                    step="0.1"
                    className="w-24"
                    suffix={ing?.unit}
                    value={rec.qty_per_serving}
                    onChange={(e) =>
                      setCreateForm((f) => ({
                        ...f,
                        recipes: f.recipes.map((r, idx) => (idx === ri ? { ...r, qty_per_serving: e.target.value } : r))
                      }))
                    }
                  />
                  <button
                    type="button"
                    aria-label="Hapus baris resep"
                    onClick={() =>
                      setCreateForm((f) => ({ ...f, recipes: f.recipes.filter((_, idx) => idx !== ri) }))
                    }
                    className="min-h-[40px] px-2 text-[#B91C1C]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-full bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            {busy ? "Menyimpan Menu..." : "Ya, Tambahkan Menu Baru"}
          </button>
        </form>
      )}

      {actionCard.kind === "menu_update" && (
        <form onSubmit={handleApplyUpdate} className="space-y-3">
          <ul className="space-y-2.5">
            {updateRows.map((u, idx) => (
              <li key={u.menu_id} className="rounded-xl border border-[#E5E5E5] bg-white p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#737373]">
                    Harga lama: <span className="line-through">{formatRupiah(u.old_price)}</span>
                  </span>
                  {updateRows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setUpdateRows((rows) => rows.filter((_, i) => i !== idx))}
                      className="text-xs text-[#B91C1C] hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <FormField
                    label="Nama Menu"
                    value={u.name}
                    onChange={(e) =>
                      setUpdateRows((rows) => rows.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)))
                    }
                  />
                  <FormField
                    label="Harga Baru (Rp)"
                    type="number"
                    min="500"
                    step="500"
                    value={u.price}
                    onChange={(e) =>
                      setUpdateRows((rows) => rows.map((r, i) => (i === idx ? { ...r, price: e.target.value } : r)))
                    }
                  />
                </div>
              </li>
            ))}
          </ul>
          <button
            type="submit"
            disabled={busy || updateRows.length === 0}
            className="w-full min-h-[44px] rounded-full bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            {busy ? "Menyimpan..." : "Ya, Terapkan Perubahan Menu"}
          </button>
        </form>
      )}

      {actionCard.kind === "menu_photo" && (
        <form onSubmit={handleApplyPhoto} className="space-y-3">
          <FormField
            as="select"
            label="Pilih Menu Target"
            value={photoMenuId}
            onChange={(e) => setPhotoMenuId(e.target.value)}
          >
            <option value="">-- Pilih Menu --</option>
            {menus.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({formatRupiah(m.price)})
              </option>
            ))}
          </FormField>

          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E5E5E5] bg-white p-3 text-center">
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-[#737373]">Foto Saat Ini</p>
              {(() => {
                const target = menus.find((m) => String(m.id) === String(photoMenuId));
                const url = resolveMediaUrl(target?.image_url);
                return url ? (
                  <img src={url} alt="Foto menu lama" className="w-full h-20 object-cover rounded-lg border border-[#E5E5E5]" />
                ) : (
                  <div className="w-full h-20 rounded-lg bg-[#F5F5F5] flex items-center justify-center text-xs text-[#737373]">
                    Kosong
                  </div>
                );
              })()}
            </div>
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-[#15803D]">Foto Baru</p>
              {stagedPhotoPreview ? (
                <img src={stagedPhotoPreview} alt="Foto menu baru" className="w-full h-20 object-cover rounded-lg border border-[#15803D]" />
              ) : (
                <div className="w-full h-20 rounded-lg border border-dashed border-[#D4D4D4] bg-[#FAFAFA] flex items-center justify-center text-[11px] text-[#737373] px-2">
                  Belum ada foto dipilih
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => cardCameraRef.current?.click()}
              className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#F5F5F5]"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Ambil Kamera
            </button>
            <button
              type="button"
              onClick={() => cardFileRef.current?.click()}
              className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#F5F5F5]"
            >
              <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
              Pilih File Foto
            </button>
          </div>

          <button
            type="submit"
            disabled={busy || !photoMenuId || !stagedPhotoFile}
            className="w-full min-h-[44px] rounded-full bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            {busy ? "Mengunggah Foto..." : "Ya, Terapkan Foto Menu"}
          </button>
        </form>
      )}

      {isPromo && (
        <form onSubmit={handleApplyPromo} className="space-y-3">
          <FormField
            label="Judul Iklan / Promo"
            value={promoForm.title}
            onChange={(e) => setPromoForm((f) => ({ ...f, title: e.target.value }))}
          />
          <FormField
            as="textarea"
            rows={2}
            label="Teks Banner / Deskripsi"
            value={promoForm.subtitle}
            onChange={(e) => setPromoForm((f) => ({ ...f, subtitle: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-2">
            <FormField
              label="Badge"
              value={promoForm.badge_text}
              onChange={(e) => setPromoForm((f) => ({ ...f, badge_text: e.target.value }))}
            />
            <FormField
              label="Diskon (%)"
              type="number"
              min="0"
              max="90"
              value={promoForm.discount_percent}
              onChange={(e) => setPromoForm((f) => ({ ...f, discount_percent: e.target.value }))}
            />
          </div>

          {actionCard.kind === "promo_create" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <FormField
                  as="select"
                  label="Target Menu"
                  value={promoForm.menu_id}
                  onChange={(e) => setPromoForm((f) => ({ ...f, menu_id: e.target.value }))}
                >
                  <option value="">Umum / Semua</option>
                  {menus.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </FormField>
                <FormField
                  as="select"
                  label="Tema Banner"
                  value={promoForm.banner_color}
                  onChange={(e) => setPromoForm((f) => ({ ...f, banner_color: e.target.value }))}
                >
                  <option value="crimson">Merah (Crimson)</option>
                  <option value="amber">Emas (Amber)</option>
                  <option value="emerald">Hijau (Emerald)</option>
                  <option value="dark">Gelap (Dark)</option>
                </FormField>
              </div>
              <div className="rounded-xl border border-[#E5E5E5] bg-white p-3 space-y-2">
                <p className="text-xs font-semibold text-[#525252]">Foto Banner Promo (opsional)</p>
                <div className="flex flex-wrap items-center gap-2">
                  {stagedPhotoPreview && (
                    <img src={stagedPhotoPreview} alt="Banner promo" className="w-16 h-12 rounded-lg object-cover border border-[#E5E5E5]" />
                  )}
                  <button
                    type="button"
                    onClick={() => cardCameraRef.current?.click()}
                    className="min-h-[34px] px-3 rounded-lg border border-[#E5E5E5] text-xs font-medium inline-flex items-center gap-1 hover:bg-[#F5F5F5]"
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    Kamera
                  </button>
                  <button
                    type="button"
                    onClick={() => cardFileRef.current?.click()}
                    className="min-h-[34px] px-3 rounded-lg border border-[#E5E5E5] text-xs font-medium inline-flex items-center gap-1 hover:bg-[#F5F5F5]"
                  >
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    Pilih Foto
                  </button>
                </div>
              </div>
            </>
          )}

          <label className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] bg-white flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={promoForm.is_active}
              onChange={(e) => setPromoForm((f) => ({ ...f, is_active: e.target.checked }))}
            />
            Aktifkan &amp; tampilkan di halaman web pembeli
          </label>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-full bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            <Megaphone className="w-4 h-4" aria-hidden="true" />
            {busy ? "Menyimpan Promo..." : actionCard.kind === "promo_create" ? "Ya, Terbitkan Promo" : "Ya, Simpan Perubahan Promo"}
          </button>
        </form>
      )}

      {actionCard.kind === "offline_sale" && (
        <form onSubmit={handleApplyOfflineSale} className="space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#525252]">Rincian Menu Terjual</span>
              <button
                type="button"
                onClick={() =>
                  setSaleForm((f) => ({
                    ...f,
                    items: [...f.items, { menu_id: String(menus[0]?.id || ""), quantity: "1" }]
                  }))
                }
                className="text-xs font-semibold text-[#15803D] inline-flex items-center gap-1 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Tambah Menu
              </button>
            </div>
            {saleForm.items.map((row, idx) => {
              const matchedMenu = menus.find((m) => String(m.id) === String(row.menu_id));
              const rowQty = Math.max(0, Number(row.quantity || 0));
              const rowSub = Number(matchedMenu?.price || 0) * (Number.isFinite(rowQty) ? rowQty : 0);
              return (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center bg-white border border-[#E5E5E5] rounded-xl p-2">
                  <select
                    aria-label="Pilih menu pesanan"
                    value={row.menu_id}
                    onChange={(e) =>
                      setSaleForm((f) => ({
                        ...f,
                        items: f.items.map((it, i) => (i === idx ? { ...it, menu_id: e.target.value } : it))
                      }))
                    }
                    className="col-span-6 rounded-lg border border-[#E5E5E5] px-2 py-1.5 text-xs bg-white"
                  >
                    <option value="">-- Pilih Menu --</option>
                    {menus.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({formatRupiah(m.price)})
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="Jumlah porsi"
                    type="number"
                    min="1"
                    max="1000"
                    step="1"
                    value={row.quantity}
                    onChange={(e) =>
                      setSaleForm((f) => ({
                        ...f,
                        items: f.items.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it))
                      }))
                    }
                    className="col-span-2 rounded-lg border border-[#E5E5E5] px-2 py-1.5 text-xs text-center"
                  />
                  <span className="col-span-3 text-right text-[11px] font-semibold text-[#171717] truncate">
                    {formatRupiah(rowSub)}
                  </span>
                  <button
                    type="button"
                    aria-label="Hapus baris pesanan"
                    onClick={() =>
                      setSaleForm((f) => ({
                        ...f,
                        items: f.items.filter((_, i) => i !== idx)
                      }))
                    }
                    className="col-span-1 text-[#B91C1C] p-1 flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <FormField
              as="select"
              label="Metode Pembayaran"
              value={saleForm.payment_method}
              onChange={(e) => setSaleForm((f) => ({ ...f, payment_method: e.target.value }))}
            >
              <option value="tunai">Tunai</option>
              <option value="qris">QRIS</option>
              <option value="transfer">Transfer Bank</option>
            </FormField>
            <FormField
              label="Catatan"
              value={saleForm.notes}
              onChange={(e) => setSaleForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>

          <div className="rounded-xl border border-[#DCFCE7] bg-white px-3 py-2.5 flex items-center justify-between text-xs">
            <span className="text-[#525252]">Total Transaksi Offline</span>
            <span className="font-bold text-sm text-[#15803D]">{formatRupiah(saleTotal)}</span>
          </div>
          <p className="text-[11px] text-[#525252]">
            Menyimpan penjualan ini akan mencatat omzet di tabel transaksi dan otomatis memotong stok bahan baku sesuai resep menu.
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClearAction}
              disabled={busy}
              className="min-h-[44px] px-4 rounded-full border border-[#E5E5E5] bg-white text-xs sm:text-sm font-semibold text-[#525252] hover:bg-[#F5F5F5] disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-1 min-h-[44px] rounded-full bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
            >
              <Receipt className="w-4 h-4" aria-hidden="true" />
              {busy ? "Mencatat Penjualan..." : "Catat Penjualan & Potong Stok"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
