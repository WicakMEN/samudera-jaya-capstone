import { useRef, useState } from "react";
import {
  Camera,
  Download,
  FileText,
  ImagePlus,
  Megaphone,
  PauseCircle,
  PencilLine,
  PlayCircle,
  Plus,
  Tag,
  Trash2,
  X
} from "lucide-react";
import {
  createPromo,
  deletePromo,
  downloadReport,
  updatePromo,
  uploadPromoPhoto,
  uploadTempPromoPhoto
} from "../../services/api";
import { formatRupiah, prepareReceiptImage, resolveMediaUrl } from "../../utils/format";
import ConfirmDialog from "../ui/ConfirmDialog";
import DatePickerField from "../ui/DatePickerField";
import FormField from "../ui/FormField";
import StatusChip from "../ui/StatusChip";

const BANNER_THEMES = {
  crimson: "bg-gradient-to-br from-[#DC2626] to-[#991B1B] text-white",
  amber: "bg-gradient-to-br from-[#F59E0B] to-[#B45309] text-white",
  emerald: "bg-gradient-to-br from-[#10B981] to-[#047857] text-white",
  dark: "bg-gradient-to-br from-[#262626] to-[#171717] text-white"
};

export default function PromoManager({ promos = [], menus = [], loading, notify, refresh }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState({
    title: "",
    subtitle: "",
    badge_text: "PROMO",
    promo_type: "banner",
    discount_percent: "0",
    menu_id: "",
    banner_color: "crimson",
    image_url: "",
    cta_text: "Pesan Sekarang",
    start_date: "",
    end_date: "",
    is_active: true
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const modalFileRef = useRef(null);
  const modalCamRef = useRef(null);

  function openCreate() {
    setEditTarget(null);
    setForm({
      title: "",
      subtitle: "",
      badge_text: "PROMO",
      promo_type: "banner",
      discount_percent: "0",
      menu_id: "",
      banner_color: "crimson",
      image_url: "",
      cta_text: "Pesan Sekarang",
      start_date: "",
      end_date: "",
      is_active: true
    });
    setPhotoFile(null);
    setPhotoPreview("");
    setFormError("");
    setModalOpen(true);
  }

  function openEdit(promo) {
    setEditTarget(promo);
    setForm({
      title: promo.title || "",
      subtitle: promo.subtitle || "",
      badge_text: promo.badge_text || "",
      promo_type: promo.promo_type || "banner",
      discount_percent: String(promo.discount_percent ?? 0),
      menu_id: promo.menu_id ? String(promo.menu_id) : "",
      banner_color: promo.banner_color || "crimson",
      image_url: promo.image_url || "",
      cta_text: promo.cta_text || "Pesan Sekarang",
      start_date: promo.start_date || "",
      end_date: promo.end_date || "",
      is_active: promo.is_active !== false
    });
    setPhotoFile(null);
    setPhotoPreview(resolveMediaUrl(promo.image_url) || "");
    setFormError("");
    setModalOpen(true);
  }

  async function pickPhoto(raw) {
    if (!raw) return;
    const { file, error } = await prepareReceiptImage(raw);
    if (error || !file) {
      setFormError(error || "Foto banner promo tidak valid.");
      return;
    }
    setFormError("");
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError("");
    const cleanTitle = form.title.trim();
    const pct = Number(form.discount_percent || 0);
    if (cleanTitle.length < 3) {
      setFormError("Judul promo / iklan minimal 3 karakter.");
      return;
    }
    if (!Number.isFinite(pct) || pct < 0 || pct > 90) {
      setFormError("Diskon harus bernilai 0% sampai 90%.");
      return;
    }
    if (form.start_date && form.end_date && form.start_date > form.end_date) {
      setFormError("Tanggal mulai tidak boleh lebih akhir dari tanggal berakhir.");
      return;
    }

    try {
      setSaving(true);
      let imageUrl = form.image_url.trim();
      if (photoFile && !editTarget) {
        const up = await uploadTempPromoPhoto(photoFile);
        imageUrl = up.image_url;
      }
      const payload = {
        title: cleanTitle,
        subtitle: form.subtitle.trim(),
        badge_text: form.badge_text.trim() || (pct > 0 ? `DISKON ${pct}%` : "PROMO"),
        promo_type: form.promo_type,
        discount_percent: Math.round(pct),
        menu_id: form.menu_id ? Number(form.menu_id) : null,
        banner_color: form.banner_color,
        image_url: imageUrl,
        cta_text: form.cta_text.trim() || "Pesan Sekarang",
        start_date: form.start_date || "",
        end_date: form.end_date || "",
        is_active: form.is_active
      };

      if (editTarget) {
        await updatePromo(editTarget.id, payload);
        if (photoFile) {
          await uploadPromoPhoto(editTarget.id, photoFile);
        }
        notify?.("success", `Iklan/Promo '${cleanTitle}' berhasil diperbarui dan disinkronkan ke Katalog.`);
      } else {
        await createPromo(payload);
        notify?.("success", `Iklan/Promo baru '${cleanTitle}' langsung tayang di Katalog Pembeli!`);
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setFormError(err.response?.data?.error?.message || "Gagal menyimpan promo.");
    } finally {
      setSaving(false);
    }
  }

  async function togglePromoActive(p) {
    try {
      setTogglingId(p.id);
      await updatePromo(p.id, { is_active: !p.is_active });
      notify?.("info", `Promo '${p.title}' ${p.is_active ? "dijeda" : "diaktifkan kembali"}.`);
      await refresh();
    } catch {
      notify?.("error", "Gagal mengubah status promo.");
    } finally {
      setTogglingId(null);
    }
  }

  async function confirmDeletePromo() {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await deletePromo(deleteTarget.id);
      notify?.("info", `Promo '${deleteTarget.title}' dihapus.`);
      setDeleteTarget(null);
      await refresh();
    } catch {
      notify?.("error", "Gagal menghapus promo.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl shadow-fd-sm p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#171717] flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
            Manajemen Iklan, Spanduk &amp; Diskon Promo
          </h3>
          <p className="text-xs sm:text-sm text-[#525252]">
            Banner &amp; diskon aktif tampil otomatis di halaman Katalog Pembeli, Kasir, dan dipahami oleh Asisten AI.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadReport({ type: "promos", format: "csv" }).catch(() => notify?.("error", "Gagal ekspor CSV promo."))}
            className="min-h-[40px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5]"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Promo CSV
          </button>
          <button
            type="button"
            onClick={() => downloadReport({ type: "promos", format: "pdf" }).catch(() => notify?.("error", "Gagal cetak PDF promo."))}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#171717] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#262626]"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            Cetak PDF Promo
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[42px] px-4 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Buat Iklan / Promo
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((n) => (
            <div key={n} className="h-36 rounded-xl bg-[#F5F5F5] animate-pulse" />
          ))}
        </div>
      ) : promos.length === 0 ? (
        <div className="bg-white rounded-xl shadow-fd-sm p-8 text-center space-y-2">
          <p className="font-semibold">Belum ada iklan atau promo dibuat</p>
          <p className="text-sm text-[#525252]">Buat promo diskon atau paket bundle lewat tombol di atas atau minta Asisten AI membuatkannya.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {promos.map((p) => {
            const linkedMenu = p.menu_id ? menus.find((m) => Number(m.id) === Number(p.menu_id)) : null;
            const themeCls = BANNER_THEMES[p.banner_color] || BANNER_THEMES.crimson;
            const imgUrl = resolveMediaUrl(p.image_url);
            return (
              <article key={p.id} className="bg-white rounded-xl shadow-fd-sm overflow-hidden border border-[#F0F0F0] flex flex-col">
                <div className={`p-4 flex items-center gap-3.5 ${themeCls} ${!p.is_active ? "opacity-65 grayscale" : ""}`}>
                  {imgUrl && (
                    <img src={imgUrl} alt={p.title} className="w-16 h-16 rounded-xl object-cover shrink-0 bg-white/15 border border-white/25" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-bold uppercase">
                        <Tag className="w-3 h-3" aria-hidden="true" />
                        {p.badge_text || "PROMO"}
                      </span>
                      {Number(p.discount_percent) > 0 && (
                        <span className="inline-flex px-2 py-0.5 rounded-full bg-white text-[#B91C1C] text-[10px] font-extrabold">
                          DISKON {p.discount_percent}%
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-base leading-snug">{p.title}</h4>
                    {p.subtitle && <p className="text-xs text-white/90 line-clamp-2">{p.subtitle}</p>}
                  </div>
                </div>

                <div className="p-3.5 flex-1 flex flex-col gap-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusChip tone={p.is_active ? "success" : "neutral"}>
                      {p.is_active ? "Aktif di Katalog" : "Dijeda"}
                    </StatusChip>
                    <StatusChip tone="info">{p.promo_type}</StatusChip>
                    {linkedMenu && (
                      <StatusChip tone="warning">
                        Menu: {linkedMenu.name} ({formatRupiah(linkedMenu.price)})
                      </StatusChip>
                    )}
                    {(p.start_date || p.end_date) && (
                      <span className="text-[#737373]">
                        Periode: {p.start_date || "*"} s.d. {p.end_date || "*"}
                      </span>
                    )}
                  </div>

                  <div className="mt-auto flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={togglingId === p.id}
                      onClick={() => togglePromoActive(p)}
                      className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#F5F5F5] font-semibold inline-flex items-center gap-1.5"
                    >
                      {p.is_active ? <PauseCircle className="w-4 h-4 text-[#B45309]" aria-hidden="true" /> : <PlayCircle className="w-4 h-4 text-[#15803D]" aria-hidden="true" />}
                      {p.is_active ? "Jeda" : "Aktifkan"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#F5F5F5] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <PencilLine className="w-3.5 h-3.5" aria-hidden="true" />
                      Edit Promo
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      aria-label={`Hapus promo ${p.title}`}
                      className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] text-[#B91C1C] hover:bg-[#FEF2F2]"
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

      {modalOpen && (
        <div role="dialog" aria-modal="true" aria-labelledby="promo-modal-title" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="w-full max-w-xl bg-white rounded-2xl overflow-hidden shadow-fd-xl flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-[#E5E5E5] flex items-center justify-between">
              <h3 id="promo-modal-title" className="font-bold text-base">
                {editTarget ? `Edit Promo: ${editTarget.title}` : "Buat Iklan / Promo Baru"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal promo"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F5F5F5]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3.5">
              {formError && (
                <p role="alert" className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-xs p-3 font-medium">
                  {formError}
                </p>
              )}

              <FormField
                label="Judul Promo / Iklan"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Contoh: Diskon Akhir Pekan Mie Bakso 20%"
              />
              <FormField
                as="textarea"
                rows={2}
                label="Teks Iklan / Deskripsi"
                value={form.subtitle}
                onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
                placeholder="Ceritakan penawaran menarik untuk pembeli..."
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <FormField
                  as="select"
                  label="Tipe Promo"
                  value={form.promo_type}
                  onChange={(e) => setForm((f) => ({ ...f, promo_type: e.target.value }))}
                >
                  <option value="banner">Spanduk Iklan</option>
                  <option value="discount">Diskon Harga</option>
                  <option value="bundle">Paket Bundle</option>
                </FormField>
                <FormField
                  label="Badge Label"
                  value={form.badge_text}
                  onChange={(e) => setForm((f) => ({ ...f, badge_text: e.target.value }))}
                  placeholder="PROMO / HEMAT"
                />
                <FormField
                  label="Diskon (%)"
                  type="number"
                  min="0"
                  max="90"
                  value={form.discount_percent}
                  onChange={(e) => setForm((f) => ({ ...f, discount_percent: e.target.value }))}
                  helper="> 0% memotong harga otomatis"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <FormField
                  as="select"
                  label="Target Menu (Opsional)"
                  value={form.menu_id}
                  onChange={(e) => setForm((f) => ({ ...f, menu_id: e.target.value }))}
                >
                  <option value="">-- Umum / Semua Menu --</option>
                  {menus.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatRupiah(m.base_price ?? m.price)})
                    </option>
                  ))}
                </FormField>
                <FormField
                  as="select"
                  label="Warna Tema Banner"
                  value={form.banner_color}
                  onChange={(e) => setForm((f) => ({ ...f, banner_color: e.target.value }))}
                >
                  <option value="crimson">Merah Samudera (Crimson)</option>
                  <option value="amber">Emas Hangat (Amber)</option>
                  <option value="emerald">Hijau Segar (Emerald)</option>
                  <option value="dark">Gelap Elegan (Dark)</option>
                </FormField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <DatePickerField
                  label="Tanggal Mulai (Opsional)"
                  value={form.start_date}
                  maxDate={form.end_date || undefined}
                  onChange={(val) => setForm((f) => ({ ...f, start_date: val }))}
                  placeholder="Langsung aktif"
                />
                <DatePickerField
                  label="Tanggal Selesai (Opsional)"
                  value={form.end_date}
                  minDate={form.start_date || undefined}
                  onChange={(val) => setForm((f) => ({ ...f, end_date: val }))}
                  placeholder="Tanpa batas"
                />
              </div>

              <div className="rounded-xl border border-[#E5E5E5] p-3 space-y-2 bg-[#FAFAFA]">
                <p className="text-xs font-semibold text-[#525252]">Gambar Banner Iklan (Opsional)</p>
                <div className="flex flex-wrap items-center gap-2.5">
                  {photoPreview && (
                    <img src={photoPreview} alt="Banner promo" className="w-20 h-14 rounded-lg object-cover border border-[#E5E5E5]" />
                  )}
                  <input
                    ref={modalCamRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    onChange={(e) => {
                      pickPhoto(e.target.files?.[0] || null);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                  <input
                    ref={modalFileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      pickPhoto(e.target.files?.[0] || null);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => modalCamRef.current?.click()}
                    className="min-h-[36px] px-3 rounded-lg border border-[#E5E5E5] bg-white text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    Kamera
                  </button>
                  <button
                    type="button"
                    onClick={() => modalFileRef.current?.click()}
                    className="min-h-[36px] px-3 rounded-lg border border-[#E5E5E5] bg-white text-xs font-medium inline-flex items-center gap-1"
                  >
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    Pilih File
                  </button>
                </div>
              </div>

              <label className="min-h-[40px] px-3 rounded-xl border border-[#E5E5E5] flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                />
                Aktif dan tampilkan di halaman web pembeli
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E5E5E5] flex items-center justify-end gap-2 bg-[#FAFAFA]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-[#E5E5E5] text-sm font-semibold text-[#525252] hover:bg-[#F5F5F5]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-5 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : editTarget ? "Simpan Promo" : "Terbitkan Promo"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Hapus promo "${deleteTarget?.title || ""}"?`}
        description="Banner dan diskon yang terhubung akan langsung berhenti tayang dari katalog pembeli."
        confirmLabel="Ya, Hapus Promo"
        busy={deleting}
        onConfirm={confirmDeletePromo}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
