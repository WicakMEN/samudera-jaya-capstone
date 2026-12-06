import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, ImagePlus, Trash2, Plus, AlertTriangle, ShieldAlert, PencilLine, Check } from "lucide-react";
import { parseRestockAI, restockIngredients } from "../../services/api";
import { MAX_RESTOCK_QTY, formatFileSize, validateReceiptImage } from "../../utils/format";
import StatusChip from "../ui/StatusChip";
import FormField from "../ui/FormField";

let rowSeq = 0;

function matchIngredient(ingredients, name) {
  const key = String(name || "").trim().toLowerCase();
  if (!key) return null;
  return ingredients.find((i) => i.name.toLowerCase() === key) || null;
}

function buildDraft(parsed, ingredients) {
  return (parsed.items || []).map((it) => {
    const ing = matchIngredient(ingredients, it.matched_ingredient_name) || matchIngredient(ingredients, it.raw_name);
    return {
      key: ++rowSeq,
      ingredientId: ing ? String(ing.id) : "",
      rawName: it.matched_ingredient_name || it.raw_name || "",
      quantity: String(it.normalized_quantity ?? it.quantity ?? ""),
      aiUnit: it.normalized_unit ?? it.unit ?? "",
      confidence: it.confidence
    };
  });
}

export default function AiRestockTab({ ingredients, notify, refresh, onSwitchToManualRestock }) {
  const [text, setText] = useState("");
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState("");
  const [imageError, setImageError] = useState("");
  const [loading, setLoading] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [parsed, setParsed] = useState(null);
  const [draft, setDraft] = useState([]);
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const recognitionRef = useRef(null);

  useEffect(() => {
    if (!image) {
      setPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  useEffect(() => () => recognitionRef.current?.stop(), []);

  function pickImage(file) {
    const err = validateReceiptImage(file);
    setImageError(err);
    setImage(err ? null : file || null);
  }

  function toggleVoice() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setVoiceError("Browser ini belum mendukung input suara. Gunakan Chrome atau Edge, atau ketik manual.");
      return;
    }
    setVoiceError("");
    const rec = new SR();
    rec.lang = "id-ID";
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setVoiceError("Suara belum terbaca. Periksa izin mikrofon lalu coba lagi.");
    rec.onresult = (ev) => {
      const t = ev.results[0][0].transcript;
      setText((prev) => (prev ? `${prev} ${t}` : t));
    };
    recognitionRef.current = rec;
    rec.start();
  }

  async function handleParse(e) {
    e.preventDefault();
    setAiError(null);
    setParsed(null);
    setSaveError("");
    const normalizedText = text.trim().replace(/\s+/g, " ");
    if (!normalizedText && !image) {
      setAiError({ kind: "input", message: "Ketik atau ucapkan daftar belanja, atau unggah foto nota terlebih dahulu." });
      return;
    }
    try {
      setLoading(true);
      const data = await parseRestockAI({ text: normalizedText, imageFile: image });
      setParsed(data);
      setDraft(buildDraft(data, ingredients));
      setEditing(false);
    } catch (err) {
      const status = err.response?.status;
      const code = err.response?.data?.error?.code;
      const message = err.response?.data?.error?.message;
      if (status === 429 || code === "OCR_RATE_LIMITED") {
        setAiError({
          kind: "rate",
          message: message || "Kuota layanan baca nota sedang penuh. Gunakan form restock manual untuk sementara."
        });
      } else if (status === 422) {
        setAiError({ kind: "guardrail", message: message || "Input ditolak karena di luar konteks belanja bahan baku atau kuantitas tidak valid." });
      } else {
        setAiError({
          kind: "down",
          message: "Layanan AI belum bisa dihubungi (port 8000 belum aktif atau sedang gangguan). Gunakan form restock manual."
        });
      }
    } finally {
      setLoading(false);
    }
  }

  function updateRow(key, patch) {
    setSaveError("");
    setDraft((d) => d.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function qtyError(r) {
    const n = Number(r.quantity);
    if (r.quantity === "" || !Number.isFinite(n) || n <= 0) return "Jumlah harus lebih dari 0.";
    if (n > MAX_RESTOCK_QTY) return `Maksimal ${MAX_RESTOCK_QTY.toLocaleString("id-ID")}.`;
    return "";
  }

  const hasUnmatched = draft.some((r) => !r.ingredientId);
  const hasBadQty = draft.some((r) => qtyError(r));
  const needsEdit = hasUnmatched || hasBadQty;

  async function handleConfirm() {
    if (draft.length === 0) {
      setSaveError("Tidak ada item untuk disimpan. Tambah item atau batalkan.");
      return;
    }
    if (hasUnmatched) {
      setEditing(true);
      setSaveError("Ada bahan yang belum terdaftar di inventaris. Pilih bahan yang sesuai atau hapus barisnya.");
      return;
    }
    if (hasBadQty) {
      setEditing(true);
      setSaveError("Ada jumlah yang tidak valid. Perbaiki dulu sebelum menyimpan.");
      return;
    }
    const items = draft.map((r) => {
      const ing = ingredients.find((i) => String(i.id) === r.ingredientId);
      return { ingredient_id: ing.id, name: ing.name, quantity: Number(r.quantity), unit: ing.unit };
    });
    try {
      setSaving(true);
      await restockIngredients({
        source: "ai_assistant",
        notes: parsed?.raw_extracted_text || "Restock via Asisten AI",
        items
      });
      setParsed(null);
      setDraft([]);
      setText("");
      setImage(null);
      notify("success", "Hasil ekstraksi AI sudah dikonfirmasi dan stok berhasil ditambahkan.");
      await refresh();
    } catch (err) {
      setSaveError(err.response?.data?.error?.message || "Stok belum berhasil disimpan. Coba lagi atau gunakan restock manual.");
    } finally {
      setSaving(false);
    }
  }

  const warnings = Array.isArray(parsed?.warnings) ? parsed.warnings : [];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
      <section aria-labelledby="ai-input-title" className="bg-white rounded-xl shadow-fd-sm p-5 space-y-4">
        <div>
          <h2 id="ai-input-title" className="text-lg font-semibold">
            Catat belanja dari pasar
          </h2>
          <p className="text-sm text-[#525252]">
            Tulis atau ucapkan belanjaan, misalnya &quot;beli mie basah 5 kg dan bakso 100 butir&quot;. Bisa juga unggah foto nota.
          </p>
        </div>

        <form onSubmit={handleParse} noValidate className="space-y-4">
          <div>
            <FormField
              as="textarea"
              rows={4}
              label="Daftar belanja"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Tulis belanjaan di sini"
            />
            <button
              type="button"
              onClick={toggleVoice}
              aria-pressed={listening}
              className={`mt-2 min-h-[44px] px-4 rounded-xl border text-sm font-medium inline-flex items-center gap-2 ${
                listening ? "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]" : "border-[#E5E5E5] bg-white hover:bg-[#F5F5F5]"
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" /> : <Mic className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
              {listening ? "Mendengarkan, ketuk untuk berhenti" : "Ucapkan belanjaan"}
            </button>
            {voiceError && (
              <p role="alert" className="mt-1 text-xs text-[#B91C1C]">
                {voiceError}
              </p>
            )}
          </div>

          <div>
            <p className="text-sm font-medium mb-1">Foto nota belanja (opsional)</p>
            {image ? (
              <div className="rounded-xl border border-[#E5E5E5] p-3 flex items-center gap-3">
                <img src={preview} alt="Pratinjau nota belanja" width={72} height={72} className="w-[72px] h-[72px] rounded-lg object-cover bg-[#F5F5F5]" />
                <div className="flex-1 min-w-0 text-sm">
                  <p className="font-medium truncate">{image.name}</p>
                  <p className="text-[#525252]">{formatFileSize(image.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => pickImage(null)}
                  aria-label="Hapus foto nota"
                  className="min-h-[44px] px-3 rounded-xl text-sm font-medium text-[#B91C1C] hover:bg-[#FEF2F2] inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  Hapus
                </button>
              </div>
            ) : (
              <label
                htmlFor="receipt-file"
                className={`min-h-[88px] rounded-xl border border-dashed flex flex-col items-center justify-center gap-1 text-sm text-[#525252] hover:bg-[#FAFAFA] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[#DC2626] ${
                  imageError ? "border-[#EF4444] bg-[#FEF2F2]" : "border-[#A3A3A3]"
                }`}
              >
                <ImagePlus className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                <span>Pilih foto nota (JPG, PNG, atau WEBP, maks 5 MB)</span>
                <input
                  id="receipt-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => pickImage(e.target.files?.[0] || null)}
                  className="sr-only"
                />
              </label>
            )}
            {imageError && (
              <p role="alert" className="mt-1 text-xs text-[#B91C1C]">
                {imageError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[50px] rounded-full bg-[#DC2626] text-white font-semibold hover:bg-[#B91C1C] active:shadow-fd-md disabled:opacity-40"
          >
            {loading ? "Membaca belanjaan..." : "Ekstrak dengan AI"}
          </button>
        </form>

        {aiError && (
          <div
            role="alert"
            className={`rounded-xl p-4 text-sm space-y-3 ${
              aiError.kind === "rate" ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[#FEE2E2] text-[#B91C1C]"
            }`}
          >
            <div className="flex items-start gap-2">
              {aiError.kind === "guardrail" ? (
                <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              )}
              <div>
                {aiError.kind === "guardrail" && <p className="font-semibold">Input ditolak oleh pengaman AI</p>}
                {aiError.kind === "rate" && <p className="font-semibold">Kuota baca nota sedang penuh (OCR_RATE_LIMITED)</p>}
                <p>{aiError.message}</p>
              </div>
            </div>
            {(aiError.kind === "rate" || aiError.kind === "down") && (
              <button
                type="button"
                onClick={onSwitchToManualRestock}
                className="min-h-[44px] px-4 rounded-xl bg-white text-[#171717] text-sm font-semibold hover:bg-[#F5F5F5]"
              >
                {aiError.kind === "rate" ? "Pindah ke Form Restock Manual" : "Buka Form Restock Manual"}
              </button>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="ai-card-title" className="bg-white rounded-xl shadow-fd-md p-5 space-y-4">
        <div>
          <h2 id="ai-card-title" className="text-lg font-semibold">
            Periksa sebelum disimpan
          </h2>
          <p className="text-sm text-[#525252]">Stok baru bertambah setelah Anda menekan Ya, Simpan ke Stok.</p>
        </div>

        {!parsed ? (
          <div className="rounded-xl border border-dashed border-[#E5E5E5] p-8 text-center">
            <p className="font-semibold">Belum ada hasil ekstraksi</p>
            <p className="text-sm text-[#525252] mt-1">Kirim daftar belanja di sebelah kiri. Hasil bacaan AI muncul di sini untuk Anda cek dan ubah.</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-xs text-[#525252] space-y-1">
              <div className="flex flex-wrap gap-2 items-center">
                <StatusChip tone="info">{parsed.intent}</StatusChip>
                <span className="font-mono">{parsed.model_used}</span>
              </div>
              {parsed.raw_extracted_text && <p>Teks terbaca: &quot;{parsed.raw_extracted_text}&quot;</p>}
            </div>

            {warnings.length > 0 && (
              <div role="status" className="rounded-xl bg-[#FEF3C7] text-[#92400E] p-3 text-sm">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  Peringatan dari AI
                </p>
                <ul className="list-disc pl-5 mt-1 space-y-0.5">
                  {warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {draft.length === 0 ? (
              <p className="text-sm text-[#525252] rounded-xl border border-dashed border-[#E5E5E5] p-4 text-center">
                Tidak ada item. Tambah item secara manual atau batalkan.
              </p>
            ) : (
              <ul className="space-y-3">
                {draft.map((r) => {
                  const ing = ingredients.find((i) => String(i.id) === r.ingredientId);
                  const err = qtyError(r);
                  const open = editing || !r.ingredientId || Boolean(err);
                  return (
                    <li key={r.key} className="rounded-xl border border-[#E5E5E5] p-3 space-y-2">
                      {open ? (
                        <div className="space-y-2">
                          <FormField
                            as="select"
                            label="Bahan baku"
                            value={r.ingredientId}
                            onChange={(e) => updateRow(r.key, { ingredientId: e.target.value })}
                            error={!r.ingredientId ? `"${r.rawName || "Item"}" belum terdaftar di inventaris. Pilih bahan yang sesuai.` : ""}
                          >
                            <option value="">Pilih bahan baku</option>
                            {ingredients.map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({i.unit})
                              </option>
                            ))}
                          </FormField>
                          <FormField
                            label="Jumlah"
                            type="number"
                            inputMode="decimal"
                            min="0"
                            value={r.quantity}
                            onChange={(e) => updateRow(r.key, { quantity: e.target.value })}
                            suffix={ing?.unit || r.aiUnit}
                            error={err}
                          />
                          <button
                            type="button"
                            onClick={() => setDraft((d) => d.filter((x) => x.key !== r.key))}
                            aria-label={`Hapus item ${ing?.name || r.rawName}`}
                            className="min-h-[44px] px-3 rounded-xl text-sm font-medium text-[#B91C1C] hover:bg-[#FEF2F2] inline-flex items-center gap-1.5"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                            Hapus baris
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-sm">{ing?.name}</p>
                            {typeof r.confidence === "number" && (
                              <p className="text-xs text-[#525252]">Keyakinan AI {Math.round(r.confidence * 100)}%</p>
                            )}
                          </div>
                          <span className="font-bold text-[#15803D] text-sm">
                            +{Number(r.quantity).toLocaleString("id-ID")} {ing?.unit}
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setDraft((d) => [...d, { key: ++rowSeq, ingredientId: "", rawName: "", quantity: "", aiUnit: "", confidence: undefined }]);
              }}
              className="min-h-[44px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Tambah Item
            </button>

            {saveError && (
              <p role="alert" className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-sm p-3">
                {saveError}
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => {
                  setParsed(null);
                  setDraft([]);
                  setSaveError("");
                }}
                className="min-h-[50px] px-5 rounded-xl border border-[#E5E5E5] text-sm font-semibold text-[#525252] hover:bg-[#F5F5F5]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                disabled={needsEdit && editing}
                className="min-h-[50px] px-5 rounded-xl border-[1.5px] border-[#DC2626] text-[#DC2626] text-sm font-semibold hover:bg-[#FEF2F2] inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                {editing ? <Check className="w-4 h-4" aria-hidden="true" /> : <PencilLine className="w-4 h-4" aria-hidden="true" />}
                {editing ? "Selesai Edit" : "Edit"}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={saving}
                className="flex-1 min-h-[50px] rounded-full bg-[#15803D] text-white font-semibold hover:bg-[#166534] active:shadow-fd-md disabled:opacity-40"
              >
                {saving ? "Menyimpan..." : "Ya, Simpan ke Stok"}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
