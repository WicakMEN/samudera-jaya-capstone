import { useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, SlidersHorizontal } from "lucide-react";
import { adjustIngredientStock, downloadReport, restockIngredients } from "../../services/api";
import { MAX_RESTOCK_QTY, formatDateTime, getStockStatus } from "../../utils/format";
import StatusChip from "../ui/StatusChip";
import FormField from "../ui/FormField";
import ConfirmDialog from "../ui/ConfirmDialog";

function StockBar({ ing }) {
  const ceiling = Math.max(ing.rop * 2, ing.current_stock, 1);
  const pct = Math.min(100, Math.round((ing.current_stock / ceiling) * 100));
  const ropPct = Math.min(100, Math.round((ing.rop / ceiling) * 100));
  return (
    <div className="relative h-2 rounded-full bg-[#E5E5E5] overflow-hidden" aria-hidden="true">
      <div className={`h-full rounded-full ${ing.is_low_stock ? "bg-[#DC2626]" : "bg-[#15803D]"}`} style={{ width: `${pct}%` }} />
      <div className="absolute top-0 bottom-0 w-0.5 bg-[#171717]" style={{ left: `${ropPct}%` }} />
    </div>
  );
}

export default function InventoryTab({ ingredients, stockLogs = [], loading, notify, refresh, prefill }) {
  const sorted = useMemo(
    () =>
      [...ingredients].sort(
        (a, b) => getStockStatus(a).sortRank - getStockStatus(b).sortRank || a.name.localeCompare(b.name)
      ),
    [ingredients]
  );

  const [ingId, setIngId] = useState("");
  const [qty, setQty] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const formRef = useRef(null);

  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjStock, setAdjStock] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [adjErrors, setAdjErrors] = useState({});
  const [adjBusy, setAdjBusy] = useState(false);

  useEffect(() => {
    if (!ingId && ingredients.length > 0) setIngId(String(ingredients[0].id));
  }, [ingredients, ingId]);

  useEffect(() => {
    if (!prefill) return;
    if (prefill.ingredientId !== undefined) setIngId(String(prefill.ingredientId));
    setQty(prefill.quantity ? String(prefill.quantity) : "");
    setErrors({});
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    formRef.current?.querySelector("input")?.focus();
  }, [prefill]);

  const selected = ingredients.find((i) => String(i.id) === String(ingId));

  async function submitRestock(e) {
    e.preventDefault();
    const n = Number(qty);
    const next = {};
    if (!selected) next.ingredient = "Pilih bahan baku terlebih dahulu.";
    if (qty === "" || !Number.isFinite(n) || n <= 0) next.qty = "Jumlah harus lebih dari 0.";
    else if (n > MAX_RESTOCK_QTY) next.qty = `Jumlah melebihi batas wajar ${MAX_RESTOCK_QTY.toLocaleString("id-ID")}.`;
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    try {
      setSaving(true);
      await restockIngredients({
        source: "manual_form",
        notes: notes.trim() || "Input restock manual",
        items: [{ ingredient_id: selected.id, name: selected.name, quantity: n, unit: selected.unit }]
      });
      setQty("");
      setNotes("");
      notify("success", `Stok ${selected.name} bertambah ${n.toLocaleString("id-ID")} ${selected.unit}.`);
      await refresh();
    } catch (err) {
      notify("error", err.response?.data?.error?.message || "Stok belum berhasil ditambahkan. Coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  function openAdjust(ing) {
    setAdjustTarget(ing);
    setAdjStock(String(ing.current_stock));
    setAdjReason("");
    setAdjErrors({});
  }

  async function submitAdjust() {
    const n = Number(adjStock);
    const next = {};
    if (adjStock === "" || !Number.isFinite(n) || n < 0) next.stock = "Stok fisik harus 0 atau lebih.";
    else if (n > MAX_RESTOCK_QTY) next.stock = `Stok melebihi batas wajar ${MAX_RESTOCK_QTY.toLocaleString("id-ID")}.`;
    if (adjReason.trim().length < 3) next.reason = "Alasan wajib diisi, minimal 3 karakter.";
    setAdjErrors(next);
    if (Object.keys(next).length > 0) return;

    try {
      setAdjBusy(true);
      await adjustIngredientStock(adjustTarget.id, { new_stock: n, reason: adjReason.trim() });
      notify("success", `Stok ${adjustTarget.name} disesuaikan menjadi ${n.toLocaleString("id-ID")} ${adjustTarget.unit}.`);
      setAdjustTarget(null);
      await refresh();
    } catch (err) {
      setAdjErrors({ reason: err.response?.data?.error?.message || "Penyesuaian belum berhasil disimpan." });
    } finally {
      setAdjBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <section
        data-tour="inventory-stock"
        aria-labelledby="stock-title"
        className="xl:col-span-7 bg-white rounded-xl shadow-fd-sm p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="stock-title" className="text-lg font-semibold">
              Stok bahan baku dan batas ROP
            </h2>
            <p className="text-sm text-[#525252]">Bahan yang sudah mencapai batas ROP ditampilkan paling atas. Garis hitam pada bar menandai batas ROP.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadReport({ type: "low_stock", format: "pdf" }).catch(() => notify?.("error", "Gagal mengunduh PDF stok kurang."))}
              className="min-h-[38px] px-3 rounded-xl bg-[#171717] text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#262626]"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              Stok Kurang PDF
            </button>
            <button
              type="button"
              onClick={() => downloadReport({ type: "inventory", format: "csv" }).catch(() => notify?.("error", "Gagal mengunduh CSV inventaris."))}
              className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Stok CSV
            </button>
          </div>
        </div>

        {loading ? (
          <div role="status">
            <p className="text-sm text-[#525252] mb-2">Memuat data inventaris...</p>
            <div className="space-y-2">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-14 rounded-xl bg-[#F5F5F5] animate-pulse" />
              ))}
            </div>
          </div>
        ) : sorted.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E5E5E5] p-8 text-center">
            <p className="font-semibold">Belum ada data bahan baku</p>
            <p className="text-sm text-[#525252] mt-1">Bahan baku akan muncul setelah backend terhubung ke database inventaris.</p>
          </div>
        ) : (
          <>
            <div className="hidden md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[#525252] border-b border-[#E5E5E5]">
                    <th scope="col" className="py-2 font-medium">Bahan baku</th>
                    <th scope="col" className="py-2 font-medium w-48">Sisa stok dan ROP</th>
                    <th scope="col" className="py-2 font-medium">Status</th>
                    <th scope="col" className="py-2 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((ing) => {
                    const st = getStockStatus(ing);
                    return (
                      <tr key={ing.id} className={`border-b border-[#F5F5F5] ${st.key !== "ok" ? "bg-[#FEF2F2]" : ""}`}>
                        <td className="py-3 pr-3 font-semibold">{ing.name}</td>
                        <td className="py-3 pr-3">
                          <p className="mb-1">
                            <span className="font-semibold">{ing.current_stock.toLocaleString("id-ID")}</span>
                            <span className="text-[#525252]">
                              {" "}
                              / ROP {ing.rop.toLocaleString("id-ID")} {ing.unit}
                            </span>
                          </p>
                          <StockBar ing={ing} />
                        </td>
                        <td className="py-3 pr-3">
                          <StatusChip tone={st.tone}>{st.label}</StatusChip>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openAdjust(ing)}
                            className="min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5]"
                          >
                            <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                            Sesuaikan
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden space-y-3">
              {sorted.map((ing) => {
                const st = getStockStatus(ing);
                return (
                  <li key={ing.id} className={`rounded-xl border p-4 space-y-2 ${st.key !== "ok" ? "border-[#FCA5A5] bg-[#FEF2F2]" : "border-[#E5E5E5]"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">{ing.name}</p>
                      <StatusChip tone={st.tone}>{st.label}</StatusChip>
                    </div>
                    <p className="text-sm">
                      <span className="font-semibold">{ing.current_stock.toLocaleString("id-ID")}</span>
                      <span className="text-[#525252]">
                        {" "}
                        / ROP {ing.rop.toLocaleString("id-ID")} {ing.unit}
                      </span>
                    </p>
                    <StockBar ing={ing} />
                    <button
                      type="button"
                      onClick={() => openAdjust(ing)}
                      className="min-h-[44px] w-full rounded-xl border border-[#E5E5E5] bg-white text-sm font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#F5F5F5]"
                    >
                      <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Sesuaikan stok
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section
        data-tour="inventory-restock"
        aria-labelledby="restock-title"
        className="xl:col-span-5 bg-white rounded-xl shadow-fd-sm p-5 space-y-4 xl:sticky xl:top-8"
      >
        <div>
          <h2 id="restock-title" className="text-lg font-semibold">
            Restock manual
          </h2>
          <p className="text-sm text-[#525252]">Dipakai saat Asisten AI tidak tersedia, atau untuk belanja yang sudah jelas jumlahnya.</p>
        </div>
        <form ref={formRef} onSubmit={submitRestock} noValidate className="space-y-4">
          <FormField
            as="select"
            label="Bahan baku"
            value={ingId}
            onChange={(e) => {
              setIngId(e.target.value);
              if (errors.ingredient) setErrors((prev) => ({ ...prev, ingredient: "" }));
            }}
            error={errors.ingredient}
          >
            {ingredients.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} (stok {i.current_stock.toLocaleString("id-ID")} {i.unit})
              </option>
            ))}
          </FormField>
          <FormField
            label="Jumlah tambahan"
            type="number"
            inputMode="decimal"
            min="0"
            value={qty}
            onChange={(e) => {
              setQty(e.target.value);
              if (errors.qty) setErrors((prev) => ({ ...prev, qty: "" }));
            }}
            suffix={selected?.unit}
            placeholder="Jumlah belanja"
            error={errors.qty}
            helper={`Maksimal ${MAX_RESTOCK_QTY.toLocaleString("id-ID")} per input.`}
          />
          <FormField
            label="Catatan (opsional)"
            value={notes}
            maxLength={100}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Contoh: belanja pasar pagi"
          />
          <button
            type="submit"
            disabled={saving || ingredients.length === 0}
            className="w-full min-h-[50px] rounded-full bg-[#DC2626] text-white font-semibold hover:bg-[#B91C1C] active:shadow-fd-md disabled:opacity-40"
          >
            {saving ? "Menyimpan..." : "Tambah Stok Manual"}
          </button>
        </form>
      </section>

      <section aria-labelledby="logs-title" className="xl:col-span-7 bg-white rounded-xl shadow-fd-sm p-5 space-y-3">
        <div>
          <h2 id="logs-title" className="text-lg font-semibold">
            Riwayat mutasi stok terbaru
          </h2>
          <p className="text-sm text-[#525252]">Catatan otomatis pemotongan resep, restock AI/manual, dan penyesuaian fisik.</p>
        </div>
        {stockLogs.length === 0 ? (
          <p className="text-sm text-[#525252] rounded-xl border border-dashed border-[#E5E5E5] p-6 text-center">
            Belum ada mutasi stok pada sesi ini. Mutasi akan tercatat otomatis saat pesanan selesai, restock, atau penyesuaian.
          </p>
        ) : (
          <ul className="divide-y divide-[#F5F5F5] max-h-80 overflow-y-auto pr-1">
            {stockLogs.slice(0, 15).map((log) => {
              const label =
                log.type === "restock" ? "Restock" : log.type === "deduction" ? "Terpakai" : "Penyesuaian";
              const tone = log.type === "restock" ? "success" : log.type === "deduction" ? "warning" : "info";
              return (
                <li key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="min-w-[180px]">
                    <div className="flex items-center gap-2">
                      <StatusChip tone={tone}>{label}</StatusChip>
                      <span className="font-semibold">{log.ingredient_name}</span>
                    </div>
                    <p className="text-xs text-[#525252] mt-0.5">{log.reason || log.notes || log.source || "-"}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">
                      {log.previous_stock !== null && log.new_stock !== null
                        ? `${Number(log.previous_stock).toLocaleString("id-ID")} → ${Number(log.new_stock).toLocaleString("id-ID")} ${log.unit}`
                        : `${Number(log.qty || 0).toLocaleString("id-ID")} ${log.unit}`}
                    </p>
                    <p className="text-xs text-[#525252]">{formatDateTime(log.at)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(adjustTarget)}
        tone="primary"
        title={adjustTarget ? `Sesuaikan stok ${adjustTarget.name}` : ""}
        description={adjustTarget ? `Stok tercatat saat ini ${adjustTarget.current_stock.toLocaleString("id-ID")} ${adjustTarget.unit}. Isi stok fisik yang sebenarnya.` : ""}
        confirmLabel="Simpan Penyesuaian"
        busy={adjBusy}
        onConfirm={submitAdjust}
        onCancel={() => setAdjustTarget(null)}
      >
        <div className="space-y-3">
          <FormField
            label="Stok fisik aktual"
            type="number"
            inputMode="decimal"
            min="0"
            value={adjStock}
            onChange={(e) => {
              setAdjStock(e.target.value);
              if (adjErrors.stock) setAdjErrors((prev) => ({ ...prev, stock: "" }));
            }}
            suffix={adjustTarget?.unit}
            error={adjErrors.stock}
          />
          <FormField
            label="Alasan penyesuaian"
            value={adjReason}
            onChange={(e) => {
              setAdjReason(e.target.value);
              if (adjErrors.reason) setAdjErrors((prev) => ({ ...prev, reason: "" }));
            }}
            placeholder="Contoh: ada bahan rusak 200 gram"
            error={adjErrors.reason}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
