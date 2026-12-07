import { useMemo, useRef, useState } from "react";
import {
  Camera,
  Download,
  FileText,
  ImagePlus,
  Megaphone,
  PencilLine,
  Plus,
  Search,
  Trash2,
  UtensilsCrossed,
  X
} from "lucide-react";
import {
  createMenu,
  deleteMenu,
  downloadReport,
  updateMenu,
  uploadMenuPhoto,
  uploadTempMenuPhoto
} from "../../services/api";
import { formatRupiah, prepareReceiptImage, resolveMediaUrl } from "../../utils/format";
import ConfirmDialog from "../ui/ConfirmDialog";
import FormField from "../ui/FormField";
import PromoManager from "./PromoManager";
import StatusChip from "../ui/StatusChip";

const CATEGORIES = ["Semua", "Makanan", "Minuman", "Pelengkap"];

export default function MenuTab({ menus = [], promos = [], ingredients = [], recipes = {}, loading, notify, refresh }) {
  const [subTab, setSubTab] = useState("menus"); // menus | promos
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("Semua");
  const [exporting, setExporting] = useState("");
  const [uploadingId, setUploadingId] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState({
    name: "",
    category: "Makanan",
    price: "",
    description: "",
    image_url: "",
    is_active: true,
    recipes: []
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const quickPhotoInputRef = useRef(null);
  const quickMenuIdRef = useRef(null);
  const modalPhotoInputRef = useRef(null);
  const modalCameraInputRef = useRef(null);

  const visibleMenus = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menus.filter((m) => {
      if (catFilter !== "Semua" && m.category !== catFilter) return false;
      if (q && !m.name.toLowerCase().includes(q) && !String(m.description || "").toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [menus, search, catFilter]);

  function openCreateModal() {
    setEditTarget(null);
    setForm({
      name: "",
      category: "Makanan",
      price: "",
      description: "",
      image_url: "",
      is_active: true,
      recipes: []
    });
    setPhotoFile(null);
    setPhotoPreview("");
    setFormError("");
    setModalOpen(true);
  }

  function openEditModal(menu) {
    setEditTarget(menu);
    const existingRecipes = (recipes[menu.id] || []).map((r) => ({
      ingredient_id: String(r.ingredient_id),
      qty_per_serving: String(r.qty_per_serving)
    }));
    setForm({
      name: menu.name || "",
      category: menu.category || "Makanan",
      price: String(menu.base_price ?? menu.price ?? ""),
      description: menu.description || "",
      image_url: menu.image_url || "",
      is_active: menu.is_active !== false,
      recipes: existingRecipes
    });
    setPhotoFile(null);
    setPhotoPreview(resolveMediaUrl(menu.image_url) || "");
    setFormError("");
    setModalOpen(true);
  }

  async function pickModalPhoto(rawFile) {
    if (!rawFile) return;
    const { file, error } = await prepareReceiptImage(rawFile);
    if (error || !file) {
      setFormError(error || "Gagal memproses foto.");
      return;
    }
    setFormError("");
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function handleQuickPhotoSelect(rawFile) {
    const menuId = quickMenuIdRef.current;
    if (!menuId || !rawFile) return;
    const { file, error } = await prepareReceiptImage(rawFile);
    if (error || !file) {
      notify("error", error || "Foto menu gagal diproses.");
      return;
    }
    try {
      setUploadingId(menuId);
      const updated = await uploadMenuPhoto(menuId, file);
      notify("success", `Foto menu '${updated.name}' berhasil diperbarui.`);
      await refresh();
    } catch (err) {
      notify("error", err.response?.data?.error?.message || "Gagal mengunggah foto menu.");
    } finally {
      setUploadingId(null);
      quickMenuIdRef.current = null;
    }
  }

  async function handleSubmitForm(e) {
    e.preventDefault();
    setFormError("");
    const cleanName = form.name.trim();
    const numPrice = Number(form.price);
    if (cleanName.length < 2) {
      setFormError("Nama menu minimal 2 karakter.");
      return;
    }
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      setFormError("Harga menu harus lebih dari Rp0.");
      return;
    }

    const cleanRecipes = (form.recipes || [])
      .filter((r) => r.ingredient_id && Number(r.qty_per_serving) > 0)
      .map((r) => ({
        ingredient_id: Number(r.ingredient_id),
        qty_per_serving: Number(r.qty_per_serving)
      }));

    try {
      setSaving(true);
      let imageUrl = form.image_url.trim();
      if (photoFile && !editTarget) {
        const uploaded = await uploadTempMenuPhoto(photoFile);
        imageUrl = uploaded.image_url;
      }

      const payload = {
        name: cleanName,
        category: form.category,
        price: Math.round(numPrice),
        description: form.description.trim(),
        image_url: imageUrl,
        is_active: form.is_active,
        recipes: cleanRecipes
      };

      if (editTarget) {
        await updateMenu(editTarget.id, payload);
        if (photoFile) {
          await uploadMenuPhoto(editTarget.id, photoFile);
        }
        notify("success", `Menu '${cleanName}' berhasil diperbarui.`);
      } else {
        await createMenu(payload);
        notify("success", `Menu baru '${cleanName}' berhasil ditambahkan.`);
      }

      setModalOpen(false);
      await refresh();
    } catch (err) {
      setFormError(err.response?.data?.error?.message || "Gagal menyimpan data menu.");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await deleteMenu(deleteTarget.id);
      notify("success", `Menu '${deleteTarget.name}' dihapus dari katalog.`);
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      notify("error", err.response?.data?.error?.message || "Gagal menghapus menu.");
    } finally {
      setDeleting(false);
    }
  }

  async function handleExportMenus(format) {
    try {
      setExporting(format);
      await downloadReport({ type: "menus", format });
      notify("success", `Daftar menu (${format.toUpperCase()}) berhasil diunduh.`);
    } catch {
      notify("error", `Gagal mengunduh daftar menu ${format.toUpperCase()}.`);
    } finally {
      setExporting("");
    }
  }

  return (
    <div className="space-y-5">
      {/* Sub-navigation between Menu Catalog and Promotions / Ads */}
      <div data-tour="menu-controls" className="bg-white rounded-xl shadow-fd-sm p-2 inline-flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSubTab("menus")}
          className={`min-h-[42px] px-4 rounded-lg text-sm font-semibold inline-flex items-center gap-2 ${
            subTab === "menus" ? "bg-[#DC2626] text-white" : "text-[#525252] hover:bg-[#F5F5F5]"
          }`}
        >
          <UtensilsCrossed className="w-4 h-4" aria-hidden="true" />
          Katalog Menu ({menus.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab("promos")}
          className={`min-h-[42px] px-4 rounded-lg text-sm font-semibold inline-flex items-center gap-2 ${
            subTab === "promos" ? "bg-[#DC2626] text-white" : "text-[#525252] hover:bg-[#F5F5F5]"
          }`}
        >
          <Megaphone className="w-4 h-4" aria-hidden="true" />
          Iklan &amp; Promo ({promos.filter((p) => p.is_active).length} aktif)
        </button>
      </div>

      {subTab === "promos" ? (
        <PromoManager promos={promos} menus={menus} loading={loading} notify={notify} refresh={refresh} />
      ) : (
        <>
          <div className="bg-white rounded-xl shadow-fd-sm p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#171717]">Manajemen Menu, Harga &amp; Foto</h2>
          <p className="text-sm text-[#525252]">
            Tambah menu baru, ubah harga, ganti foto langsung, atur resep bahan, atau ekspor katalog ke PDF/CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExportMenus("csv")}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#F5F5F5] text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            {exporting === "csv" ? "Mengunduh..." : "Ekspor CSV"}
          </button>
          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExportMenus("pdf")}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#171717] text-white hover:bg-[#262626] text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            {exporting === "pdf" ? "Menyiapkan..." : "Cetak PDF"}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[44px] px-5 rounded-full bg-[#DC2626] text-white hover:bg-[#B91C1C] text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Tambah Menu
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-xl shadow-fd-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => {
            const active = catFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`min-h-[40px] px-4 rounded-full text-sm font-medium ${
                  active ? "bg-[#DC2626] text-white" : "bg-[#F5F5F5] text-[#171717] hover:bg-[#E5E5E5]"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau deskripsi menu..."
            className="w-full min-h-[42px] pl-9 pr-3.5 rounded-xl border border-[#E5E5E5] text-sm focus:outline-none focus:border-[#DC2626]"
          />
        </div>
      </div>

      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          handleQuickPhotoSelect(e.target.files?.[0] || null);
          e.target.value = "";
        }}
        className="hidden"
      />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-56 rounded-xl bg-[#F5F5F5] animate-pulse" />
          ))}
        </div>
      ) : visibleMenus.length === 0 ? (
        <div className="bg-white rounded-xl shadow-fd-sm p-8 text-center space-y-2">
          <p className="font-semibold">Tidak ada menu yang cocok</p>
          <p className="text-sm text-[#525252]">Ubah kata kunci pencarian atau tambah menu baru.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleMenus.map((m) => {
            const imgUrl = resolveMediaUrl(m.image_url);
            const menuRecipes = recipes[m.id] || [];
            const recipeSummary = menuRecipes
              .map((r) => {
                const ing = ingredients.find((i) => i.id === r.ingredient_id);
                return ing ? `${ing.name} (${r.qty_per_serving} ${ing.unit})` : null;
              })
              .filter(Boolean);

            return (
              <article key={m.id} className="bg-white rounded-xl shadow-fd-sm overflow-hidden border border-[#F0F0F0] flex flex-col">
                <div className="aspect-[16/10] bg-[#F5F5F5] relative group">
                  {imgUrl ? (
                    <img src={imgUrl} alt={m.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-[#737373] gap-1">
                      <UtensilsCrossed className="w-7 h-7" aria-hidden="true" />
                      <span className="text-xs">Belum ada foto</span>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={uploadingId === m.id}
                    onClick={() => {
                      quickMenuIdRef.current = m.id;
                      quickPhotoInputRef.current?.click();
                    }}
                    className="absolute bottom-2.5 right-2.5 min-h-[36px] px-3 rounded-full bg-black/75 text-white text-xs font-semibold hover:bg-black inline-flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    {uploadingId === m.id ? "Mengunggah..." : "Ganti Foto"}
                  </button>
                </div>

                <div className="p-4 flex-1 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-base text-[#171717] leading-snug">{m.name}</h3>
                    <div className="text-right shrink-0">
                      {Number(m.original_price) > Number(m.price) && (
                        <p className="text-[11px] text-[#737373] line-through leading-none">{formatRupiah(m.original_price)}</p>
                      )}
                      <span className="font-bold text-[#DC2626] text-base">{formatRupiah(m.price)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <StatusChip tone="neutral">{m.category}</StatusChip>
                    {Number(m.promo_discount_percent) > 0 && (
                      <StatusChip tone="error">{m.promo_badge || `DISKON ${m.promo_discount_percent}%`}</StatusChip>
                    )}
                    {m.is_available ? (
                      <StatusChip tone="success">Tersedia {m.max_servings_available} porsi</StatusChip>
                    ) : (
                      <StatusChip tone="critical">{m.is_active === false ? "Nonaktif" : "Bahan Habis"}</StatusChip>
                    )}
                  </div>

                  {m.description && <p className="text-xs text-[#525252] line-clamp-2">{m.description}</p>}

                  {recipeSummary.length > 0 && (
                    <p className="text-[11px] text-[#737373] bg-[#FAFAFA] rounded-lg px-2.5 py-1.5">
                      <span className="font-semibold">Resep:</span> {recipeSummary.join(", ")}
                    </p>
                  )}

                  <div className="mt-auto pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(m)}
                      className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#F5F5F5] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <PencilLine className="w-3.5 h-3.5" aria-hidden="true" />
                      Edit Menu / Harga
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(m)}
                      aria-label={`Hapus ${m.name}`}
                      className="min-h-[40px] px-3 rounded-xl border border-[#E5E5E5] text-[#B91C1C] hover:bg-[#FEF2F2] inline-flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Create / Edit Menu Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="menu-modal-title"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSubmitForm}
            className="w-full max-w-xl bg-white rounded-2xl overflow-hidden shadow-fd-xl flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 border-b border-[#E5E5E5] flex items-center justify-between">
              <h3 id="menu-modal-title" className="font-bold text-base">
                {editTarget ? `Edit Menu: ${editTarget.name}` : "Tambah Menu Baru"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal menu"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F5F5F5]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {formError && (
                <p role="alert" className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-xs p-3 font-medium">
                  {formError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField
                  label="Nama Menu"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Contoh: Es Jeruk Peras"
                />
                <FormField
                  as="select"
                  label="Kategori"
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                >
                  <option value="Makanan">Makanan</option>
                  <option value="Minuman">Minuman</option>
                  <option value="Pelengkap">Pelengkap</option>
                </FormField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <FormField
                  label="Harga (Rupiah)"
                  type="number"
                  min="500"
                  step="500"
                  value={form.price}
                  onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                  placeholder="12000"
                />
                <label className="min-h-[42px] px-3.5 rounded-xl border border-[#E5E5E5] flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                  />
                  Menu aktif dijual di katalog &amp; kasir
                </label>
              </div>

              <FormField
                as="textarea"
                rows={2}
                label="Deskripsi Menu"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Keterangan porsi atau topping menu..."
              />

              {/* Photo uploader / preview */}
              <div className="rounded-xl border border-[#E5E5E5] p-3.5 space-y-2.5 bg-[#FAFAFA]">
                <p className="text-sm font-medium">Foto Menu</p>
                <div className="flex flex-wrap items-center gap-3">
                  {photoPreview ? (
                    <img src={photoPreview} alt="Pratinjau menu" className="w-20 h-16 rounded-lg object-cover bg-white border border-[#E5E5E5]" />
                  ) : (
                    <div className="w-20 h-16 rounded-lg bg-[#E5E5E5] flex items-center justify-center text-[#737373]">
                      <UtensilsCrossed className="w-5 h-5" aria-hidden="true" />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={modalCameraInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      onChange={(e) => {
                        pickModalPhoto(e.target.files?.[0] || null);
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                    <input
                      ref={modalPhotoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        pickModalPhoto(e.target.files?.[0] || null);
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => modalCameraInputRef.current?.click()}
                      className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5]"
                    >
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      Kamera
                    </button>
                    <button
                      type="button"
                      onClick={() => modalPhotoInputRef.current?.click()}
                      className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5]"
                    >
                      <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      Pilih File Foto
                    </button>
                  </div>
                </div>
                <FormField
                  label="Atau tempel URL foto (opsional)"
                  value={form.image_url}
                  onChange={(e) => {
                    const url = e.target.value;
                    setForm((f) => ({ ...f, image_url: url }));
                    if (!photoFile) setPhotoPreview(resolveMediaUrl(url));
                  }}
                  placeholder="https://... atau biarkan jika unggah file di atas"
                />
              </div>

              {/* Recipe Builder */}
              <div className="rounded-xl border border-[#E5E5E5] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">Takaran Bahan per Porsi (Opsional)</p>
                    <p className="text-xs text-[#737373]">Jika diisi, stok bahan otomatis berkurang saat menu ini terjual.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        recipes: [...f.recipes, { ingredient_id: String(ingredients[0]?.id || ""), qty_per_serving: "1" }]
                      }))
                    }
                    disabled={ingredients.length === 0}
                    className="min-h-[34px] px-3 rounded-lg border border-[#E5E5E5] bg-white text-xs font-semibold hover:bg-[#F5F5F5] inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Bahan
                  </button>
                </div>

                {form.recipes.map((rec, idx) => {
                  const selIng = ingredients.find((i) => String(i.id) === String(rec.ingredient_id));
                  return (
                    <div key={idx} className="flex items-end gap-2">
                      <FormField
                        as="select"
                        label="Bahan"
                        className="flex-1"
                        value={rec.ingredient_id}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            recipes: f.recipes.map((r, ri) => (ri === idx ? { ...r, ingredient_id: e.target.value } : r))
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
                        step="0.1"
                        min="0.01"
                        className="w-32"
                        suffix={selIng?.unit}
                        value={rec.qty_per_serving}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            recipes: f.recipes.map((r, ri) => (ri === idx ? { ...r, qty_per_serving: e.target.value } : r))
                          }))
                        }
                      />
                      <button
                        type="button"
                        aria-label="Hapus bahan resep"
                        onClick={() =>
                          setForm((f) => ({ ...f, recipes: f.recipes.filter((_, ri) => ri !== idx) }))
                        }
                        className="min-h-[42px] px-2.5 rounded-xl text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E5E5E5] flex items-center justify-end gap-2 bg-[#FAFAFA]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#E5E5E5] text-sm font-semibold text-[#525252] hover:bg-[#F5F5F5]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : editTarget ? "Simpan Perubahan" : "Tambah Menu"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Hapus menu "${deleteTarget?.name || ""}"?`}
        description="Menu yang dihapus tidak lagi tampil di Katalog Publik maupun Kasir, sementara riwayat transaksi lama tetap tersimpan."
        confirmLabel="Ya, Hapus Menu"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
