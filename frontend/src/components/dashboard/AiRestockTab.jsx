import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  ImagePlus,
  Mic,
  MicOff,
  PencilLine,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Send,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
  Zap
} from "lucide-react";
import {
  clearAiChatSession,
  clearAiPendingDraft,
  clearAiLogs,
  downloadCustomAiDocument,
  downloadReport,
  fetchAiChatSession,
  fetchAiLogs,
  fetchAiSettings,
  restockIngredients,
  sendAiChat,
  testAiConnection,
  transcribeAudioAI,
  updateAiSettings
} from "../../services/api";
import { MAX_RESTOCK_QTY, convertUnitQuantity, formatFileSize, formatRupiah, normalizeUnitLabel, prepareReceiptImage } from "../../utils/format";
import AiMenuActionCard from "./AiMenuActionCard";
import DatePickerField from "../ui/DatePickerField";
import FormField from "../ui/FormField";
import StatusChip from "../ui/StatusChip";

const CHAT_SESSION_ID = "default";
let rowSeq = 0;

const stripUnitSuffix = (name) => String(name || "").replace(/\s*\([^)]+\)\s*$/, "").trim();

function matchCompatibleIngredient(ingredients, name, qty, unit) {
  const key = String(name || "").trim().toLowerCase();
  if (!key) return { ing: null, baseConflict: null, convertedQty: qty };
  const baseKey = stripUnitSuffix(key).toLowerCase();

  // 1. Prioritaskan nama persis dengan satuan kompatibel
  const exact = ingredients.find((i) => i.name.toLowerCase() === key);
  if (exact) {
    const conv = convertUnitQuantity(qty, unit, exact.unit);
    if (conv.ok) return { ing: exact, baseConflict: null, convertedQty: conv.quantity };
  }

  // 2. Cari varian satuan kompatibel (mis. "Bakso (gram)" untuk "bakso 5 kg")
  for (const ing of ingredients) {
    if (stripUnitSuffix(ing.name).toLowerCase() === baseKey) {
      const conv = convertUnitQuantity(qty, unit, ing.unit);
      if (conv.ok) return { ing, baseConflict: null, convertedQty: conv.quantity };
    }
  }

  return { ing: null, baseConflict: exact || null, convertedQty: qty };
}

function buildDraftFromItems(items, ingredients) {
  return (Array.isArray(items) ? items : []).map((it) => {
    const rawName = it.matched_ingredient_name || it.raw_name || "";
    const qty = Number(it.normalized_quantity ?? it.quantity ?? 0);
    const unit = normalizeUnitLabel(it.normalized_unit ?? it.unit ?? "pcs");

    let match = matchCompatibleIngredient(ingredients, rawName, qty, unit);
    if (!match.ing && it.raw_name && it.raw_name !== rawName) {
      const alt = matchCompatibleIngredient(ingredients, it.raw_name, qty, unit);
      if (alt.ing) match = alt;
    }

    const baseName = stripUnitSuffix(rawName);
    const isVariant = Boolean(!match.ing && match.baseConflict);
    const suggestedNewName = isVariant ? `${baseName} (${unit})` : rawName;

    return {
      key: ++rowSeq,
      ingredientId: match.ing ? String(match.ing.id) : rawName ? "__NEW__" : "",
      newName: suggestedNewName,
      newUnit: unit,
      variantOfUnit: isVariant ? match.baseConflict.unit : "",
      rawName,
      quantity: String(match.ing ? match.convertedQty : qty || ""),
      aiUnit: unit,
      confidence: it.confidence
    };
  });
}

function formatShortTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return "";
  }
}

function getProviderBadgeText(settings) {
  if (!settings) return "AI Siap";
  const pref = settings.provider_preference || "auto";
  if (pref === "local_only") return "Lokal NLP Saja";
  if (pref === "groq") return `Groq • ${settings.groq_text_model || "llama"}`;
  if (pref === "gemini") return `Gemini • ${settings.gemini_model || "flash"}`;
  if (settings.has_gemini_key) return `Auto • ${settings.gemini_model || "gemini"}`;
  if (settings.has_groq_key) return `Auto • ${settings.groq_text_model || "groq"}`;
  return "Auto • Lokal NLP";
}

function getLogTone(status) {
  if (status === "success") return "success";
  if (status === "clarification") return "warning";
  if (status === "guardrail_blocked" || status === "error") return "error";
  return "neutral";
}

export default function AiRestockTab({
  menus = [],
  promos = [],
  ingredients = [],
  orders = [],
  recipes = {},
  analytics = null,
  recommendations = [],
  stockLogs = [],
  notify,
  refresh,
  onSwitchToManualRestock
}) {
  // Chat & memory state
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState("");
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState("");
  const [imageError, setImageError] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState(null);

  // Draft & Menu/Report Action state
  const [draft, setDraft] = useState([]);
  const [pendingSessionItems, setPendingSessionItems] = useState(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [stagedPhotoFile, setStagedPhotoFile] = useState(null);
  const [stagedPhotoPreview, setStagedPhotoPreview] = useState("");
  const [downloadingKey, setDownloadingKey] = useState("");
  const [draftIntent, setDraftIntent] = useState("");
  const [draftModel, setDraftModel] = useState("");
  const [draftWarnings, setDraftWarnings] = useState([]);
  const [restockDate, setRestockDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);

  // Voice & camera state
  const [listening, setListening] = useState(false);
  const [voiceMode, setVoiceMode] = useState("idle"); // idle | speech | recording | transcribing
  const [voiceHint, setVoiceHint] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const videoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const chatScrollRef = useRef(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraFacing, setCameraFacing] = useState("environment");

  // Settings & Logs modal state
  const [aiSettings, setAiSettings] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    provider_preference: "auto",
    gemini_model: "gemini-3.5-flash-lite",
    groq_text_model: "llama-3.3-70b-versatile",
    groq_vision_model: "meta-llama/llama-4-scout-17b-16e-instruct",
    ocr_min_interval_seconds: "0.5",
    gemini_api_key: "",
    groq_api_key: "",
    clear_gemini_key: false,
    clear_groq_key: false
  });
  const [testingConn, setTestingConn] = useState(false);
  const [testResults, setTestResults] = useState(null);

  const [logsOpen, setLogsOpen] = useState(false);
  const [logsLoading, setLogsLoading] = useState(false);
  const [aiLogs, setAiLogs] = useState([]);

  const lowStockItems = useMemo(() => {
    return (ingredients || [])
      .filter((i) => Number(i.current_stock ?? 0) <= Number(i.min_stock_rop ?? 0))
      .sort((a, b) => Number(a.current_stock ?? 0) - Number(b.current_stock ?? 0));
  }, [ingredients]);

  const proactiveWelcome = useMemo(() => {
    const activePromoCount = promos.filter((p) => p.is_active).length;
    const revSummary = analytics?.total_revenue
      ? ` Omzet periode aktif ${formatRupiah(analytics.total_revenue)} (${analytics.total_orders || 0} transaksi), ${menus.length} menu & ${activePromoCount} promo aktif.`
      : ` ${menus.length} menu & ${activePromoCount} promo aktif di katalog.`;

    if (lowStockItems.length === 0) {
      return `Halo! Saya Asisten AI Operasional & Strategi Bisnis Samudera Jaya. Semua stok bahan baku aman di atas batas ROP.${revSummary} Anda dapat mencatat restock belanja, mengelola menu/harga/foto/iklan promo, brainstorming ide bisnis, mencari referensi internet, hingga mencetak laporan PDF/CSV di sini.`;
    }
    const previewList = lowStockItems
      .slice(0, 3)
      .map((i) => `${i.name} (${Number(i.current_stock).toLocaleString("id-ID")} ${i.unit})`)
      .join(", ");
    const extra = lowStockItems.length > 3 ? ` dan ${lowStockItems.length - 3} bahan lainnya` : "";
    return `Halo! Saya Asisten AI Operasional & Strategi Bisnis Samudera Jaya. Terdapat ${lowStockItems.length} bahan baku habis/menipis (<= ROP): ${previewList}${extra}.${revSummary} Saya siap membantu restock, kelola menu/iklan promo, brainstorming ide, mencari referensi internet, hingga mencetak laporan PDF/CSV.`;
  }, [lowStockItems, analytics, menus.length, promos]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [sess, settings] = await Promise.allSettled([
          fetchAiChatSession(CHAT_SESSION_ID),
          fetchAiSettings()
        ]);
        if (!active) return;
        if (sess.status === "fulfilled" && sess.value) {
          if (Array.isArray(sess.value.messages) && sess.value.messages.length > 0) {
            setMessages(sess.value.messages);
          }
          if (Array.isArray(sess.value.pending_items) && sess.value.pending_items.length > 0) {
            if (ingredients.length > 0) {
              setDraft(buildDraftFromItems(sess.value.pending_items, ingredients));
            } else {
              setPendingSessionItems(sess.value.pending_items);
            }
            setDraftIntent("restock_inventaris");
            setDraftModel("chat_memory");
          }
          if (
            sess.value.pending_action &&
            ["menu_create", "menu_update", "menu_photo", "promo_create", "promo_update", "offline_sale"].includes(sess.value.pending_action.kind)
          ) {
            setPendingAction(sess.value.pending_action);
          }
        }
        if (settings.status === "fulfilled" && settings.value) {
          setAiSettings(settings.value);
        }
      } catch {
        // Layanan AI opsional saat dashboard awal dimuat
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!stagedPhotoFile) {
      setStagedPhotoPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(stagedPhotoFile);
    setStagedPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [stagedPhotoFile]);

  useEffect(() => {
    if (pendingSessionItems && ingredients.length > 0) {
      setDraft(buildDraftFromItems(pendingSessionItems, ingredients));
      setPendingSessionItems(null);
    }
  }, [ingredients, pendingSessionItems]);

  useEffect(() => {
    if (!image) {
      setPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  useEffect(
    () => () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
      try {
        mediaRecorderRef.current?.stop();
      } catch {}
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    },
    []
  );

  function buildInventoryContextPayload() {
    return {
      ingredients: (ingredients || []).map((i) => {
        const cur = Number(i.current_stock ?? 0);
        const rop = Number(i.min_stock_rop ?? 0);
        return {
          id: i.id,
          name: i.name,
          current_stock: cur,
          rop,
          min_stock_rop: rop,
          is_low_stock: cur <= rop,
          unit: i.unit
        };
      }),
      menus: (menus || []).map((m) => ({
        id: m.id,
        name: m.name,
        category: m.category,
        price: Number(m.price || 0),
        base_price: Number(m.base_price ?? m.price ?? 0),
        promo_discount_percent: Number(m.promo_discount_percent || 0),
        description: m.description || "",
        image_url: m.image_url || "",
        is_available: Boolean(m.is_available),
        max_servings_available: Number(m.max_servings_available || 0)
      })),
      promos: (promos || []).map((p) => ({
        id: p.id,
        title: p.title,
        subtitle: p.subtitle || "",
        badge_text: p.badge_text || "",
        promo_type: p.promo_type || "banner",
        discount_percent: Number(p.discount_percent || 0),
        menu_id: p.menu_id || null,
        is_active: p.is_active !== false
      })),
      analytics: analytics
        ? {
            total_revenue: analytics.total_revenue || 0,
            total_orders: analytics.total_orders || 0,
            avg_order_value: analytics.avg_order_value || 0,
            period_days: analytics.period_days || 7,
            period_start: analytics.period_start || "",
            period_end: analytics.period_end || "",
            top_menus: (analytics.top_menus || []).slice(0, 6),
            channel_breakdown: analytics.channel_breakdown || {}
          }
        : {},
      recommendations: (recommendations || []).slice(0, 12),
      orders_count: Array.isArray(orders) ? orders.length : 0,
      recipes_count: recipes && typeof recipes === "object" ? Object.keys(recipes).length : 0,
      recent_logs: (stockLogs || []).slice(0, 10).map((l) => ({
        ingredient_name: l.ingredient_name,
        type: l.type,
        qty: l.qty,
        previous_stock: l.previous_stock,
        new_stock: l.new_stock,
        unit: l.unit,
        notes: l.notes || l.reason,
        at: l.at
      }))
    };
  }

  async function handleDownloadReportFile(reportCard, formatOverride) {
    const fmt = formatOverride || reportCard?.format || "pdf";
    const key = `${reportCard?.report_type || "analytics"}-${fmt}`;
    try {
      setDownloadingKey(key);
      const fname = await downloadReport({
        type: reportCard?.report_type || "analytics",
        format: fmt,
        days: reportCard?.days || undefined,
        startDate: reportCard?.start_date || undefined,
        endDate: reportCard?.end_date || undefined
      });
      notify?.("success", `Dokumen '${fname}' berhasil diunduh.`);
    } catch (err) {
      notify?.("error", err.response?.data?.error?.message || `Gagal mengunduh laporan ${fmt.toUpperCase()}.`);
    } finally {
      setDownloadingKey("");
    }
  }

  async function handleDownloadCustomDoc(docCard, formatOverride) {
    const fmt = formatOverride || docCard?.recommended_format || "pdf";
    const key = `custom-${docCard?.filename_slug || "doc"}-${fmt}`;
    try {
      setDownloadingKey(key);
      const fname = await downloadCustomAiDocument(docCard, fmt);
      notify?.("success", `Dokumen kustom AI '${fname}' berhasil diunduh.`);
    } catch (err) {
      notify?.("error", err.response?.data?.error?.message || `Gagal mengekspor dokumen kustom ${fmt.toUpperCase()}.`);
    } finally {
      setDownloadingKey("");
    }
  }

  async function handleCopyCustomDocText(docCard) {
    const lines = [];
    lines.push(`*${docCard?.title || "Dokumen Kustom AI - Samudera Jaya"}*`);
    if (docCard?.subtitle) lines.push(docCard.subtitle);
    lines.push("");
    if (Array.isArray(docCard?.summary_metrics) && docCard.summary_metrics.length > 0) {
      lines.push("*Ringkasan Utama:*");
      docCard.summary_metrics.forEach((m) => lines.push(`• ${m.label}: ${m.value}`));
      lines.push("");
    }
    (docCard?.sections || []).forEach((sec) => {
      if (sec.heading) lines.push(`*${sec.heading}*`);
      (sec.paragraphs || []).forEach((p) => lines.push(p));
      (sec.bullets || []).forEach((b) => lines.push(`- ${b}`));
      lines.push("");
    });
    if (docCard?.table?.columns?.length && docCard?.table?.rows?.length) {
      lines.push(`*${docCard.table.title || "Rincian Tabel"}*`);
      lines.push(docCard.table.columns.join(" | "));
      docCard.table.rows.forEach((row) => lines.push(row.join(" | ")));
      lines.push("");
    }
    if (Array.isArray(docCard?.recommendations) && docCard.recommendations.length > 0) {
      lines.push("*Rekomendasi Aksi:*");
      docCard.recommendations.forEach((r, i) => lines.push(`${i + 1}. ${r}`));
    }
    const text = lines.join("\n").trim();
    try {
      await navigator.clipboard.writeText(text);
      notify?.("success", "Isi dokumen kustom AI berhasil disalin (siap tempel ke WhatsApp/Docs).");
    } catch {
      notify?.("info", "Salin otomatis tidak diizinkan browser; gunakan tombol Unduh PDF atau CSV.");
    }
  }

  function stopCameraStream() {
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
  }

  async function startLiveCamera(facing = cameraFacing) {
    stopCameraStream();
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraOpen(false);
      cameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1600 }, height: { ideal: 1200 } },
        audio: false
      });
      cameraStreamRef.current = stream;
      setCameraOpen(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      stopCameraStream();
      setCameraOpen(false);
      setImageError("Kamera live belum bisa dibuka. Silakan pilih file foto atau gunakan kamera HP.");
      cameraInputRef.current?.click();
    }
  }

  useEffect(() => {
    if (cameraOpen && videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current;
    }
  }, [cameraOpen]);

  function openCameraCapture() {
    setImageError("");
    const isMobile =
      typeof navigator !== "undefined" &&
      navigator.maxTouchPoints > 0 &&
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile) {
      cameraInputRef.current?.click();
      return;
    }
    startLiveCamera(cameraFacing);
  }

  async function snapCameraPhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    stopCameraStream();
    setCameraOpen(false);
    if (!blob) {
      setImageError("Gagal mengambil gambar dari kamera.");
      return;
    }
    const file = new File([blob], `nota-kamera-${Date.now()}.jpg`, { type: "image/jpeg" });
    await pickImage(file);
  }

  async function pickImage(file) {
    if (!file) {
      setImageError("");
      setImage(null);
      return;
    }
    const { file: prepared, error } = await prepareReceiptImage(file);
    setImageError(error);
    setImage(error ? null : prepared);
  }

  async function startMediaRecorderFallback(reasonHint = "") {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError(
        "Browser/webview ini tidak mendukung Web Speech API maupun perekaman mikrofon. Gunakan Google Chrome/Microsoft Edge atau ketik manual."
      );
      setListening(false);
      setVoiceMode("idle");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((m) =>
        MediaRecorder.isTypeSupported?.(m)
      );
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setListening(false);
        setVoiceHint("");

        const blobType = recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: blobType });
        if (blob.size < 500) {
          setVoiceMode("idle");
          setVoiceError("Rekaman terlalu singkat. Coba ucapkan daftar belanja lebih jelas.");
          return;
        }

        try {
          setVoiceMode("transcribing");
          const ext = blobType.includes("ogg") ? "ogg" : blobType.includes("mp4") ? "mp4" : "webm";
          const res = await transcribeAudioAI(blob, `voice.${ext}`);
          if (res?.text) {
            setInputText((prev) => (prev ? `${prev} ${res.text}` : res.text));
          }
        } catch (err) {
          const code = err.response?.data?.error?.code;
          const msg = err.response?.data?.error?.message;
          if (code === "STT_NOT_CONFIGURED") {
            setVoiceError(
              `${reasonHint ? `${reasonHint} ` : ""}Transkripsi server butuh GROQ_API_KEY atau GEMINI_API_KEY di Pengaturan AI.`
            );
          } else {
            setVoiceError(msg || "Gagal mentranskripsikan suara ke server AI.");
          }
        } finally {
          setVoiceMode("idle");
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setListening(true);
      setVoiceMode("recording");
      setVoiceHint("Merekam audio mikrofon (mode fallback)... ketuk lagi untuk selesai.");
    } catch (err) {
      setListening(false);
      setVoiceMode("idle");
      setVoiceHint("");
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        setVoiceError("Izin mikrofon ditolak oleh browser/sistem. Aktifkan izin mikrofon lalu coba lagi.");
      } else if (err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError") {
        setVoiceError("Perangkat mikrofon tidak ditemukan pada komputer/HP ini.");
      } else {
        setVoiceError("Gagal mengakses mikrofon. Periksa izin perangkat lalu coba lagi.");
      }
    }
  }

  function toggleVoice() {
    if (voiceMode === "transcribing") return;

    if (listening) {
      if (voiceMode === "recording") {
        mediaRecorderRef.current?.stop();
      } else {
        recognitionRef.current?.stop();
      }
      return;
    }

    setVoiceError("");
    setVoiceHint("");

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      startMediaRecorderFallback("Browser ini tidak mendukung Web Speech API.");
      return;
    }

    const rec = new SR();
    rec.lang = "id-ID";
    rec.interimResults = true;
    rec.continuous = false;
    let fellBack = false;

    rec.onstart = () => {
      setListening(true);
      setVoiceMode("speech");
      setVoiceHint("Mendengarkan Bahasa Indonesia... silakan bicara.");
    };

    rec.onend = () => {
      if (fellBack) return;
      setListening(false);
      setVoiceMode("idle");
      setVoiceHint("");
    };

    rec.onerror = (ev) => {
      const code = ev?.error || "";
      if (code === "network" || code === "service-not-allowed" || code === "language-not-supported") {
        fellBack = true;
        try {
          rec.abort();
        } catch {}
        startMediaRecorderFallback(`Web Speech API browser tidak tersedia (${code}).`);
        return;
      }

      setListening(false);
      setVoiceMode("idle");
      setVoiceHint("");
      if (code === "not-allowed" || code === "permission-denied") {
        setVoiceError("Izin mikrofon ditolak. Izinkan akses mikrofon di browser lalu coba lagi.");
      } else if (code === "audio-capture") {
        setVoiceError("Mikrofon tidak terdeteksi atau sedang dipakai aplikasi lain.");
      } else if (code === "no-speech") {
        setVoiceError("Tidak ada suara terdeteksi. Dekatkan mikrofon lalu coba ucapkan lagi.");
      } else if (code !== "aborted") {
        setVoiceError(`Input suara gagal (${code || "unknown"}). Coba lagi atau ketik manual.`);
      }
    };

    rec.onresult = (ev) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const transcript = ev.results[i][0]?.transcript || "";
        if (ev.results[i].isFinal) {
          finalChunk += `${transcript} `;
        } else {
          interimChunk += transcript;
        }
      }
      if (interimChunk.trim()) {
        setVoiceHint(`Terdengar: "${interimChunk.trim()}"`);
      }
      if (finalChunk.trim()) {
        setInputText((prev) => (prev ? `${prev} ${finalChunk.trim()}` : finalChunk.trim()));
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      startMediaRecorderFallback("Web Speech API gagal dimulai.");
    }
  }

  async function submitChatMessage(customText = null) {
    if (sending) return;
    setChatError(null);
    setSaveError("");

    const rawMsg = typeof customText === "string" ? customText : inputText;
    const normalizedText = rawMsg.trim().replace(/\s+/g, " ");
    const attachedImage = typeof customText === "string" ? null : image;

    if (!normalizedText && !attachedImage) {
      setChatError({
        kind: "input",
        message: "Ketik pesan, ucapkan daftar belanja, atau unggah foto nota terlebih dahulu."
      });
      return;
    }

    try {
      setSending(true);
      const data = await sendAiChat({
        sessionId: CHAT_SESSION_ID,
        message: normalizedText,
        imageFile: attachedImage,
        inventoryContext: buildInventoryContextPayload()
      });

      const returnedMessages = Array.isArray(data.messages) ? [...data.messages] : [];
      if (returnedMessages.length > 0) {
        const lastIdx = returnedMessages.length - 1;
        returnedMessages[lastIdx] = {
          ...returnedMessages[lastIdx],
          warnings: data.warnings || [],
          needs_clarification: Boolean(data.needs_clarification),
          action_card: data.action_card || returnedMessages[lastIdx].action_card || null,
          web_references: data.web_references?.length ? data.web_references : (returnedMessages[lastIdx].web_references || [])
        };
        setMessages(returnedMessages);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "user", text: normalizedText || "[Mengunggah foto]" },
          {
            role: "assistant",
            text: data.reply,
            intent: data.intent,
            model_used: data.model_used,
            warnings: data.warnings || [],
            needs_clarification: Boolean(data.needs_clarification),
            action_card: data.action_card || null,
            web_references: data.web_references || []
          }
        ]);
      }

      if (data.intent === "reset_draft") {
        setDraft([]);
        setDraftIntent("");
        setDraftModel("");
        setDraftWarnings([]);
        setPendingAction(null);
        setStagedPhotoFile(null);
      } else {
        if (
          data.action_card &&
          ["menu_create", "menu_update", "menu_photo", "promo_create", "promo_update", "offline_sale"].includes(data.action_card.kind)
        ) {
          setPendingAction(data.action_card);
          if (attachedImage) {
            setStagedPhotoFile(attachedImage);
          }
        }
        if (
          Array.isArray(data.items) &&
          !["inventory_query", "report_export", "custom_document", "menu_create", "menu_update", "menu_photo", "promo_create", "promo_update", "offline_sale", "business_ideas", "web_research"].includes(data.intent)
        ) {
          if (data.items.length > 0) {
            setDraft(buildDraftFromItems(data.items, ingredients));
            setDraftIntent(data.intent || "restock_inventaris");
            setDraftModel(data.model_used || "");
            setDraftWarnings(Array.isArray(data.warnings) ? data.warnings : []);
            setEditing(false);
          }
        }
      }

      if (typeof customText !== "string") {
        setInputText("");
        setImage(null);
      }
    } catch (err) {
      const status = err.response?.status;
      const code = err.response?.data?.error?.code;
      const message = err.response?.data?.error?.message;
      if (status === 429 || status === 503 || code === "OCR_RATE_LIMITED" || code === "AI_TEMPORARILY_BUSY") {
        setChatError({
          kind: "rate",
          message: message || "Server AI sedang padat sementara. Coba kirim ulang sebentar lagi atau gunakan form restock manual."
        });
      } else if (status === 422) {
        setChatError({
          kind: "guardrail",
          message: message || "Input ditolak pengaman AI karena di luar konteks belanja bahan baku atau stok kuliner."
        });
      } else {
        setChatError({
          kind: "down",
          message: "Layanan AI belum bisa dihubungi (port 8000 belum aktif atau sedang gangguan). Gunakan form restock manual."
        });
      }
    } finally {
      setSending(false);
    }
  }

  async function handleResetChat() {
    try {
      await clearAiChatSession(CHAT_SESSION_ID);
    } catch {
      // Tetap bersihkan state lokal meskipun backend offline
    }
    setMessages([]);
    setDraft([]);
    setDraftIntent("");
    setDraftModel("");
    setDraftWarnings([]);
    setPendingAction(null);
    setStagedPhotoFile(null);
    setInputText("");
    setImage(null);
    setChatError(null);
    setSaveError("");
    setEditing(false);
    notify?.("info", "Memori & percakapan AI berhasil direset.");
  }

  async function openLogsModal() {
    setLogsOpen(true);
    setLogsLoading(true);
    try {
      const logs = await fetchAiLogs(60);
      setAiLogs(logs);
    } catch {
      notify?.("error", "Gagal memuat log aktivitas AI.");
    } finally {
      setLogsLoading(false);
    }
  }

  async function handleClearLogs() {
    try {
      await clearAiLogs();
      setAiLogs([]);
      notify?.("info", "Log aktivitas AI berhasil dibersihkan.");
    } catch {
      notify?.("error", "Gagal membersihkan log AI.");
    }
  }

  async function openSettingsModal() {
    setSettingsOpen(true);
    setTestResults(null);
    try {
      const s = await fetchAiSettings();
      setAiSettings(s);
      setSettingsForm({
        provider_preference: s.provider_preference || "auto",
        gemini_model: s.gemini_model || "gemini-3.5-flash-lite",
        groq_text_model: s.groq_text_model || "llama-3.3-70b-versatile",
        groq_vision_model: s.groq_vision_model || "meta-llama/llama-4-scout-17b-16e-instruct",
        ocr_min_interval_seconds: String(s.ocr_min_interval_seconds ?? "0.5"),
        gemini_api_key: "",
        groq_api_key: "",
        clear_gemini_key: false,
        clear_groq_key: false
      });
    } catch {
      notify?.("error", "Gagal memuat pengaturan AI dari server.");
    }
  }

  function buildSettingsPayload() {
    const payload = {
      provider_preference: settingsForm.provider_preference,
      gemini_model: settingsForm.gemini_model.trim() || "gemini-3.5-flash-lite",
      groq_text_model: settingsForm.groq_text_model.trim() || "llama-3.3-70b-versatile",
      groq_vision_model: settingsForm.groq_vision_model.trim() || "meta-llama/llama-4-scout-17b-16e-instruct",
      ocr_min_interval_seconds: Number(settingsForm.ocr_min_interval_seconds || 0.5)
    };
    if (settingsForm.clear_gemini_key) {
      payload.clear_gemini_key = true;
    } else if (settingsForm.gemini_api_key.trim()) {
      payload.gemini_api_key = settingsForm.gemini_api_key.trim();
    }
    if (settingsForm.clear_groq_key) {
      payload.clear_groq_key = true;
    } else if (settingsForm.groq_api_key.trim()) {
      payload.groq_api_key = settingsForm.groq_api_key.trim();
    }
    return payload;
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    try {
      setSettingsSaving(true);
      const updated = await updateAiSettings(buildSettingsPayload());
      setAiSettings(updated);
      setSettingsForm((prev) => ({
        ...prev,
        gemini_api_key: "",
        groq_api_key: "",
        clear_gemini_key: false,
        clear_groq_key: false
      }));
      notify?.("success", "Pengaturan AI (model & API key) berhasil disimpan.");
    } catch {
      notify?.("error", "Gagal menyimpan pengaturan AI.");
    } finally {
      setSettingsSaving(false);
    }
  }

  async function handleTestConnection() {
    try {
      setTestingConn(true);
      const updated = await updateAiSettings(buildSettingsPayload());
      setAiSettings(updated);
      setSettingsForm((prev) => ({
        ...prev,
        gemini_api_key: "",
        groq_api_key: "",
        clear_gemini_key: false,
        clear_groq_key: false
      }));
      const res = await testAiConnection();
      setTestResults(res);
    } catch {
      setTestResults({
        ok: false,
        results: [{ provider: "server", model: "-", ok: false, message: "Gagal menghubungi endpoint uji koneksi AI." }]
      });
    } finally {
      setTestingConn(false);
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

  function rowNameError(r) {
    if (r.ingredientId === "__NEW__") {
      return String(r.newName || "").trim().length < 2 ? "Nama bahan baru minimal 2 karakter." : "";
    }
    return !r.ingredientId ? "Pilih bahan baku atau buat bahan baru." : "";
  }

  const hasUnmatched = draft.some((r) => Boolean(rowNameError(r)));
  const hasBadQty = draft.some((r) => qtyError(r));
  const needsEdit = hasUnmatched || hasBadQty;

  async function handleConfirm() {
    if (draft.length === 0) {
      setSaveError("Tidak ada item untuk disimpan. Tambah item atau batalkan.");
      return;
    }
    if (hasUnmatched) {
      setEditing(true);
      setSaveError("Lengkapi nama bahan baku yang masih kosong atau hapus barisnya.");
      return;
    }
    if (hasBadQty) {
      setEditing(true);
      setSaveError("Ada jumlah yang tidak valid. Perbaiki dulu sebelum menyimpan.");
      return;
    }
    const items = draft.map((r) => {
      if (r.ingredientId === "__NEW__") {
        return {
          name: String(r.newName || "").trim(),
          quantity: Number(r.quantity),
          unit: String(r.newUnit || r.aiUnit || "pcs").trim().toLowerCase() || "pcs"
        };
      }
      const ing = ingredients.find((i) => String(i.id) === r.ingredientId);
      return { ingredient_id: ing.id, name: ing.name, quantity: Number(r.quantity), unit: ing.unit };
    });
    try {
      setSaving(true);
      const res = await restockIngredients({
        source: "ai_assistant",
        notes: `Restock via Chatbot AI (${items.map((x) => `${x.name} +${x.quantity} ${x.unit}`).join(", ")})`.slice(0, 220),
        restock_date: restockDate || undefined,
        items
      });
      const createdCount = (res?.updated_items || []).filter((u) => u.is_new).length;
      setDraft([]);
      setDraftIntent("");
      setDraftWarnings([]);
      try {
        await clearAiChatSession(CHAT_SESSION_ID);
      } catch {}
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          intent: "confirmed",
          model_used: "inventory_commit",
          text:
            createdCount > 0
              ? `Stok berhasil disimpan (${items.length} item, ${createdCount} bahan baru ditambahkan)! Memori draf belanja sudah dibersihkan untuk transaksi berikutnya.`
              : `Stok berhasil disimpan (${items.length} item)! Memori draf belanja sudah dibersihkan untuk transaksi berikutnya.`
        }
      ]);
      notify?.(
        "success",
        createdCount > 0
          ? `Hasil ekstraksi AI disimpan! ${createdCount} bahan baru otomatis ditambahkan ke inventaris.`
          : "Hasil ekstraksi AI sudah dikonfirmasi dan stok berhasil ditambahkan."
      );
      await refresh();
    } catch (err) {
      setSaveError(err.response?.data?.error?.message || "Stok belum berhasil disimpan. Coba lagi atau gunakan restock manual.");
    } finally {
      setSaving(false);
    }
  }

  const geminiModelOptions = aiSettings?.available_models?.gemini || [
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite"
  ];
  const groqTextOptions = aiSettings?.available_models?.groq_text || [
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant"
  ];
  const groqVisionOptions = aiSettings?.available_models?.groq_vision || [
    "meta-llama/llama-4-scout-17b-16e-instruct"
  ];

  return (
    <div className="space-y-4">
      {/* Header Control Bar */}
      <div className="bg-white rounded-xl shadow-fd-sm px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[#171717]">Asisten Chatbot AI Operasional</h2>
              <StatusChip tone="info" icon={Sparkles}>
                {getProviderBadgeText(aiSettings)}
              </StatusChip>
              {lowStockItems.length > 0 && (
                <StatusChip tone="warning" icon={AlertTriangle}>
                  {lowStockItems.length} Stok Kritis
                </StatusChip>
              )}
            </div>
            <p className="text-xs text-[#525252] mt-0.5">
              Tanya penjualan live hari ini, restock pintar, kelola menu &amp; promo, hingga generate &amp; ekspor dokumen PDF/CSV kustom bebas.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openLogsModal}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#F5F5F5] text-sm font-medium inline-flex items-center gap-1.5"
          >
            <ScrollText className="w-4 h-4 text-[#525252]" aria-hidden="true" />
            Log AI
          </button>
          <button
            type="button"
            onClick={openSettingsModal}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#F5F5F5] text-sm font-medium inline-flex items-center gap-1.5"
          >
            <Settings2 className="w-4 h-4 text-[#525252]" aria-hidden="true" />
            Pengaturan AI
          </button>
          <button
            type="button"
            onClick={handleResetChat}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#FEF2F2] hover:text-[#B91C1C] text-sm font-medium inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Reset Chat
          </button>
        </div>
      </div>

      {/* Main 2-Column Chat + Confirmation Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Conversational AI Chatbot */}
        <section
          data-tour="ai-workspace"
          aria-labelledby="ai-chat-title"
          className="xl:col-span-7 bg-white rounded-xl shadow-fd-sm flex flex-col overflow-hidden border border-[#F0F0F0]"
        >
          <div className="px-5 py-3.5 border-b border-[#EFEFEF] flex flex-wrap items-center justify-between gap-2 bg-[#FAFAFA]">
            <div>
              <h3 id="ai-chat-title" className="text-sm font-semibold text-[#171717]">
                Percakapan &amp; Input Belanja
              </h3>
              <p className="text-xs text-[#525252]">
                Tanya stok menipis, kirim catatan belanja, koreksi jumlah, atau unggah foto nota.
              </p>
            </div>
            {lowStockItems.length > 0 && (
              <button
                type="button"
                onClick={() => submitChatMessage("Cek stok yang menipis dan beri rekomendasi belanja hari ini")}
                disabled={sending}
                className="min-h-[36px] px-3 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-semibold hover:bg-[#FDE68A] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                Ingatkan Stok Menipis
              </button>
            )}
          </div>

          {/* Chat Thread */}
          <div
            ref={chatScrollRef}
            className="p-4 sm:p-5 space-y-3 max-h-[440px] min-h-[300px] overflow-y-auto bg-[#FCFCFC]"
          >
            {/* Proactive Welcome Bubble */}
            <div className="flex items-start gap-2.5 max-w-[92%]">
              <div className="w-8 h-8 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="rounded-2xl rounded-tl-sm bg-white border border-[#E5E5E5] px-4 py-3 text-sm text-[#171717] shadow-2xs space-y-2">
                <p className="whitespace-pre-line leading-relaxed">{proactiveWelcome}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    "Apa aja menu yang terjual hari ini?",
                    "Buatkan PDF laporan penjualan hari ini & strategi besok",
                    "Ekspor CSV kebutuhan bahan untuk 50 porsi Mie Ayam",
                    "Buatkan PDF rencana promo weekend & caption WA",
                    "Cek stok menipis",
                    "Cari referensi promo mie ayam di internet"
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sending}
                      onClick={() => submitChatMessage(prompt)}
                      className="px-2.5 py-1 rounded-full bg-[#F5F5F5] hover:bg-[#FEE2E2] hover:text-[#B91C1C] text-xs font-medium text-[#404040] transition-colors disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Persisted Conversation Messages */}
            {messages.map((m, idx) => {
              const isUser = m.role === "user";
              return (
                <div
                  key={`${m.role}-${idx}`}
                  className={`flex items-start gap-2.5 ${isUser ? "justify-end" : "justify-start"}`}
                >
                  {!isUser && (
                    <div className="w-8 h-8 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" aria-hidden="true" />
                    </div>
                  )}
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm space-y-1.5 ${
                      isUser
                        ? "bg-[#171717] text-white rounded-tr-sm"
                        : "bg-white border border-[#E5E5E5] text-[#171717] rounded-tl-sm shadow-2xs"
                    }`}
                  >
                    {!isUser && (m.needs_clarification || m.intent || m.model_used) && (
                      <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                        {m.needs_clarification && <StatusChip tone="warning">Butuh Klarifikasi</StatusChip>}
                        {m.intent && !m.needs_clarification && <StatusChip tone="info">{m.intent}</StatusChip>}
                        {m.model_used && <span className="text-[11px] font-mono text-[#737373]">{m.model_used}</span>}
                      </div>
                    )}
                    <p className="whitespace-pre-line leading-relaxed">{m.text}</p>
                    {!isUser && m.action_card?.kind === "report_export" && (
                      <div className="rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-3 space-y-2 mt-1">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-xs text-[#171717]">{m.action_card.label}</p>
                            <p className="text-[11px] font-mono text-[#737373]">{m.action_card.filename}</p>
                          </div>
                          <StatusChip tone="success">Siap Unduh</StatusChip>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={Boolean(downloadingKey)}
                            onClick={() => handleDownloadReportFile(m.action_card, "pdf")}
                            className="min-h-[34px] px-3 rounded-lg bg-[#171717] text-white text-xs font-semibold hover:bg-[#262626] inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            {downloadingKey === `${m.action_card.report_type}-pdf` ? "Mengunduh..." : "Unduh PDF"}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(downloadingKey)}
                            onClick={() => handleDownloadReportFile(m.action_card, "csv")}
                            className="min-h-[34px] px-3 rounded-lg border border-[#E5E5E5] bg-white text-[#171717] text-xs font-semibold hover:bg-[#F5F5F5] inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            {downloadingKey === `${m.action_card.report_type}-csv` ? "Mengunduh..." : "Unduh CSV"}
                          </button>
                        </div>
                      </div>
                    )}
                    {!isUser && m.action_card?.kind === "custom_document" && (
                      <div className="rounded-xl border border-[#FECACA] bg-gradient-to-b from-[#FFFDFD] to-[#FAFAFA] p-3.5 space-y-3 mt-1.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#B91C1C] bg-[#FEE2E2] px-2 py-0.5 rounded-full mb-1">
                              <Sparkles className="w-3 h-3" aria-hidden="true" />
                              Dokumen Kustom AI (Data Live)
                            </div>
                            <p className="font-bold text-sm text-[#171717] leading-snug">{m.action_card.title}</p>
                            {m.action_card.subtitle && (
                              <p className="text-xs text-[#525252] mt-0.5">{m.action_card.subtitle}</p>
                            )}
                          </div>
                          <StatusChip tone="success">Siap Ekspor</StatusChip>
                        </div>

                        {Array.isArray(m.action_card.summary_metrics) && m.action_card.summary_metrics.length > 0 && (
                          <div className="grid grid-cols-2 gap-2">
                            {m.action_card.summary_metrics.slice(0, 4).map((metric, mi) => (
                              <div key={mi} className="rounded-lg bg-white border border-[#EBEBEB] px-2.5 py-2">
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-[#737373] truncate">
                                  {metric.label}
                                </p>
                                <p className="text-xs font-bold text-[#171717] mt-0.5 truncate">{metric.value}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {Array.isArray(m.action_card.sections) && m.action_card.sections.length > 0 && (
                          <div className="space-y-2">
                            {m.action_card.sections.slice(0, 3).map((sec, si) => (
                              <div key={si} className="rounded-lg bg-white border border-[#EFEFEF] px-3 py-2 text-xs space-y-1">
                                {sec.heading && <p className="font-semibold text-[#171717]">{sec.heading}</p>}
                                {(sec.paragraphs || []).slice(0, 2).map((p, pi) => (
                                  <p key={pi} className="text-[#404040] leading-relaxed">{p}</p>
                                ))}
                                {Array.isArray(sec.bullets) && sec.bullets.length > 0 && (
                                  <ul className="list-disc pl-4 space-y-0.5 text-[#404040]">
                                    {sec.bullets.slice(0, 4).map((b, bi) => (
                                      <li key={bi}>{b}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {m.action_card.table?.columns?.length > 0 && m.action_card.table?.rows?.length > 0 && (
                          <div className="rounded-lg border border-[#E5E5E5] bg-white overflow-hidden">
                            <div className="px-2.5 py-1.5 bg-[#F5F5F5] border-b border-[#E5E5E5] flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-[#171717] truncate">
                                {m.action_card.table.title || "Tabel Data Kustom"}
                              </span>
                              <span className="text-[10px] text-[#737373] shrink-0">
                                {m.action_card.table.rows.length} baris
                              </span>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-[11px] border-collapse">
                                <thead>
                                  <tr className="bg-[#1F2937] text-white">
                                    {m.action_card.table.columns.map((col, ci) => (
                                      <th key={ci} className="px-2 py-1.5 font-semibold whitespace-nowrap">
                                        {col}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {m.action_card.table.rows.slice(0, 8).map((row, ri) => (
                                    <tr key={ri} className={ri % 2 === 1 ? "bg-[#FAFAFA]" : "bg-white"}>
                                      {m.action_card.table.columns.map((_, ci) => (
                                        <td key={ci} className="px-2 py-1.5 border-t border-[#F0F0F0] text-[#262626] whitespace-nowrap">
                                          {row[ci] ?? "-"}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            {m.action_card.table.rows.length > 8 && (
                              <p className="px-2.5 py-1 text-[10px] text-[#737373] bg-[#FAFAFA] border-t border-[#EFEFEF]">
                                +{m.action_card.table.rows.length - 8} baris lainnya tersedia lengkap saat diunduh PDF/CSV.
                              </p>
                            )}
                          </div>
                        )}

                        {Array.isArray(m.action_card.recommendations) && m.action_card.recommendations.length > 0 && (
                          <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-xs space-y-1">
                            <p className="font-semibold text-[#166534]">Rekomendasi Aksi</p>
                            <ol className="list-decimal pl-4 space-y-0.5 text-[#14532D]">
                              {m.action_card.recommendations.slice(0, 5).map((rec, ri) => (
                                <li key={ri}>{rec}</li>
                              ))}
                            </ol>
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={Boolean(downloadingKey)}
                            onClick={() => handleDownloadCustomDoc(m.action_card, "pdf")}
                            className="min-h-[36px] px-3 rounded-lg bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C] inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            {downloadingKey === `custom-${m.action_card.filename_slug || "doc"}-pdf` ? "Membuat PDF..." : "Unduh PDF Kustom"}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(downloadingKey)}
                            onClick={() => handleDownloadCustomDoc(m.action_card, "csv")}
                            className="min-h-[36px] px-3 rounded-lg bg-[#171717] text-white text-xs font-semibold hover:bg-[#262626] inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                            {downloadingKey === `custom-${m.action_card.filename_slug || "doc"}-csv` ? "Membuat CSV..." : "Unduh CSV / Excel"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyCustomDocText(m.action_card)}
                            className="min-h-[36px] px-3 rounded-lg border border-[#E5E5E5] bg-white text-[#171717] text-xs font-semibold hover:bg-[#F5F5F5] inline-flex items-center gap-1.5"
                          >
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            Salin Teks / WA
                          </button>
                        </div>
                      </div>
                    )}
                    {!isUser && Array.isArray(m.web_references) && m.web_references.length > 0 && (
                      <div className="rounded-xl border border-[#DBEAFE] bg-[#F8FAFF] p-3 space-y-2 mt-1">
                        <p className="text-xs font-semibold text-[#1E40AF] flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                          Referensi Internet Langsung ({m.web_references.length} sumber)
                        </p>
                        <ul className="space-y-1.5">
                          {m.web_references.map((ref, ri) => (
                            <li key={ri} className="bg-white rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-xs space-y-0.5">
                              <a
                                href={ref.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                              >
                                {ref.title}
                                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                              </a>
                              <p className="text-[11px] text-[#737373]">{ref.source}</p>
                              {ref.snippet && <p className="text-[#404040] line-clamp-2">{ref.snippet}</p>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {!isUser && Array.isArray(m.warnings) && m.warnings.length > 0 && (
                      <div className="rounded-lg bg-[#FEF3C7] text-[#92400E] px-2.5 py-1.5 text-xs space-y-0.5">
                        {m.warnings.map((w, wi) => (
                          <p key={wi}>• {w}</p>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 animate-pulse" aria-hidden="true" />
                </div>
                <div className="rounded-2xl rounded-tl-sm bg-white border border-[#E5E5E5] px-4 py-2.5 text-sm text-[#525252]">
                  Asisten AI sedang menganalisis dan memeriksa stok...
                </div>
              </div>
            )}
          </div>

          {/* Chat Guardrail / Network Error Alert */}
          {chatError && (
            <div role="alert" className="mx-4 mt-3 rounded-xl bg-[#FEE2E2] text-[#B91C1C] p-3 text-sm space-y-2">
              <div className="flex items-start gap-2">
                {chatError.kind === "guardrail" ? (
                  <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                )}
                <div>
                  {chatError.kind === "guardrail" && <p className="font-semibold">Ditolak oleh Pengaman AI</p>}
                  {chatError.kind === "rate" && <p className="font-semibold">Kuota AI Sedang Penuh (OCR_RATE_LIMITED)</p>}
                  <p>{chatError.message}</p>
                </div>
              </div>
              {(chatError.kind === "rate" || chatError.kind === "down") && (
                <button
                  type="button"
                  onClick={onSwitchToManualRestock}
                  className="min-h-[40px] px-4 rounded-xl bg-white text-[#171717] text-xs font-semibold hover:bg-[#F5F5F5]"
                >
                  Pindah ke Form Restock Manual
                </button>
              )}
            </div>
          )}

          {/* Composer Area */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitChatMessage();
            }}
            className="p-4 border-t border-[#EFEFEF] bg-white space-y-3"
          >
            {/* Attached Receipt Image Preview */}
            {image && (
              <div className="rounded-xl border border-[#E5E5E5] p-2.5 flex items-center gap-3 bg-[#FAFAFA]">
                <img
                  src={preview}
                  alt="Pratinjau nota belanja"
                  width={56}
                  height={56}
                  className="w-14 h-14 rounded-lg object-cover bg-[#F5F5F5]"
                />
                <div className="flex-1 min-w-0 text-xs">
                  <p className="font-semibold truncate text-[#171717]">{image.name}</p>
                  <p className="text-[#525252]">{formatFileSize(image.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setImage(null)}
                  aria-label="Hapus foto nota"
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Hapus
                </button>
              </div>
            )}

            {imageError && (
              <p role="alert" className="text-xs text-[#B91C1C]">
                {imageError}
              </p>
            )}
            {voiceHint && (
              <p aria-live="polite" className="text-xs text-[#525252]">
                {voiceHint}
              </p>
            )}
            {voiceError && (
              <p role="alert" className="text-xs text-[#B91C1C]">
                {voiceError}
              </p>
            )}

            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitChatMessage();
                }
              }}
              aria-label="Pesan untuk Asisten AI"
              placeholder="Contoh: 'buat promo diskon 15% untuk Mie Ayam', 'ide promo hari ini', 'cari referensi tren mie ayam di internet', atau 'cetak PDF stok kurang'..."
              className="w-full rounded-xl border border-[#E5E5E5] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#DC2626]/20 focus:border-[#DC2626] resize-none"
            />

            {/* Hidden file inputs for Camera & Gallery */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={(e) => {
                pickImage(e.target.files?.[0] || null);
                e.target.value = "";
              }}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                pickImage(e.target.files?.[0] || null);
                e.target.value = "";
              }}
              className="hidden"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleVoice}
                  disabled={voiceMode === "transcribing"}
                  aria-pressed={listening}
                  className={`min-h-[42px] px-3.5 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50 ${
                    listening
                      ? "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]"
                      : "border-[#E5E5E5] bg-white hover:bg-[#F5F5F5]"
                  }`}
                >
                  {listening ? (
                    <MicOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Mic className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {voiceMode === "transcribing" ? "Transkripsi..." : listening ? "Stop Suara" : "Suara"}
                </button>
                <button
                  type="button"
                  onClick={openCameraCapture}
                  className="min-h-[42px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#F5F5F5] text-xs sm:text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <Camera className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Kamera Nota/Menu
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[42px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#F5F5F5] text-xs sm:text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <ImagePlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Foto / Nota
                </button>
              </div>

              <button
                type="submit"
                disabled={sending}
                className="min-h-[44px] px-5 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] active:shadow-fd-md disabled:opacity-50 inline-flex items-center gap-2"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                {sending ? "Memproses..." : "Kirim"}
              </button>
            </div>
          </form>
        </section>

        {/* Right: Human-in-the-Loop Confirmation Panel */}
        <section aria-labelledby="ai-card-title" className="xl:col-span-5 bg-white rounded-xl shadow-fd-md p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 id="ai-card-title" className="text-lg font-semibold">
                Periksa Sebelum Diterapkan
              </h3>
              <p className="text-xs sm:text-sm text-[#525252]">
                Semua perubahan stok atau katalog menu menunggu konfirmasi Anda sebelum disimpan.
              </p>
            </div>
          </div>

          {pendingAction && (
            <AiMenuActionCard
              actionCard={pendingAction}
              menus={menus}
              ingredients={ingredients}
              stagedPhotoFile={stagedPhotoFile}
              stagedPhotoPreview={stagedPhotoPreview}
              onSelectPhotoFile={(f) => setStagedPhotoFile(f)}
              onClearAction={() => {
                setPendingAction(null);
                setStagedPhotoFile(null);
              }}
              onApplied={async (summaryText) => {
                setPendingAction(null);
                setStagedPhotoFile(null);
                setMessages((prev) => [
                  ...prev,
                  {
                    role: "assistant",
                    intent: "menu_confirmed",
                    model_used: "menu_commit",
                    text: summaryText
                  }
                ]);
                notify?.("success", summaryText);
                await refresh();
              }}
              notify={notify}
            />
          )}

          {draft.length === 0 ? (
            !pendingAction && (
              <div className="space-y-4">
                <div className="rounded-xl border border-dashed border-[#E5E5E5] p-6 text-center space-y-3">
                  <p className="font-semibold text-sm">Belum ada draf aksi tertunda</p>
                  <p className="text-xs sm:text-sm text-[#525252]">
                    Kirim catatan belanja, foto nota, catat pesanan offline, perintah ubah/tambah menu, atau minta cetak laporan PDF/CSV di chat sebelah kiri.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(true);
                      setDraft([
                        { key: ++rowSeq, ingredientId: "__NEW__", newName: "", newUnit: "pcs", rawName: "", quantity: "", aiUnit: "pcs", confidence: undefined }
                      ]);
                    }}
                    className="min-h-[40px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-xs font-semibold hover:bg-[#F5F5F5] inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Tambah Item Restock Manual ke Draf
                  </button>
                </div>

                <div className="rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-4 space-y-2.5">
                  <p className="text-xs font-semibold text-[#171717]">Pusat Ekspor Dokumen Cepat (PDF / CSV)</p>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { type: "low_stock", label: "Stok Kurang PDF" },
                      { type: "menus", label: "Daftar Menu PDF" },
                      { type: "promos", label: "Iklan & Promo PDF" },
                      { type: "analytics", label: "Analitik Bisnis PDF" },
                      { type: "ai_logs", label: "Log Aktivitas AI PDF" },
                      { type: "sales", label: "Penjualan PDF" }
                    ].map((rep) => (
                      <button
                        key={rep.type}
                        type="button"
                        disabled={Boolean(downloadingKey)}
                        onClick={() => handleDownloadReportFile({ report_type: rep.type, format: "pdf" }, "pdf")}
                        className="min-h-[38px] px-3 rounded-lg border border-[#E5E5E5] bg-white text-xs font-medium text-[#171717] hover:bg-[#F5F5F5] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
                        {downloadingKey === `${rep.type}-pdf` ? "Mengunduh..." : rep.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )
          ) : (
            <div className="space-y-4">
              {(draftIntent || draftModel) && (
                <div className="flex flex-wrap gap-2 items-center text-xs text-[#525252]">
                  {draftIntent && <StatusChip tone="info">{draftIntent}</StatusChip>}
                  {draftModel && <span className="font-mono">{draftModel}</span>}
                </div>
              )}

              {draftWarnings.length > 0 && (
                <div role="status" className="rounded-xl bg-[#FEF3C7] text-[#92400E] p-3 text-xs sm:text-sm">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                    Catatan Konversi / Peringatan AI
                  </p>
                  <ul className="list-disc pl-5 mt-1 space-y-0.5">
                    {draftWarnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <ul className="space-y-3">
                {draft.map((r) => {
                  const isNew = r.ingredientId === "__NEW__";
                  const ing = !isNew ? ingredients.find((i) => String(i.id) === r.ingredientId) : null;
                  const err = qtyError(r);
                  const nameErr = rowNameError(r);
                  const open = editing || Boolean(nameErr) || Boolean(err);
                  const displayName = isNew ? r.newName : ing?.name;
                  const displayUnit = isNew ? r.newUnit || r.aiUnit || "pcs" : ing?.unit;
                  return (
                    <li key={r.key} className="rounded-xl border border-[#E5E5E5] p-3 space-y-2">
                      {open ? (
                        <div className="space-y-2">
                          <FormField
                            as="select"
                            label="Bahan baku"
                            value={r.ingredientId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              const nextIng = ingredients.find((i) => String(i.id) === nextId);
                              const currentUnit = ing?.unit || r.newUnit || r.aiUnit;
                              const conv =
                                nextIng && currentUnit
                                  ? convertUnitQuantity(r.quantity, currentUnit, nextIng.unit)
                                  : { ok: false };
                              updateRow(r.key, {
                                ingredientId: nextId,
                                ...(conv.ok ? { quantity: String(conv.quantity) } : {})
                              });
                            }}
                            error={!r.ingredientId ? nameErr : ""}
                          >
                            <option value="">Pilih bahan baku</option>
                            <option value="__NEW__">+ Tambah sebagai bahan baru</option>
                            {ingredients.map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({i.unit})
                              </option>
                            ))}
                          </FormField>
                          {isNew && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <FormField
                                label="Nama bahan baru"
                                value={r.newName}
                                onChange={(e) => updateRow(r.key, { newName: e.target.value })}
                                placeholder="Contoh: Bawang Putih"
                                error={nameErr}
                              />
                              <FormField
                                label="Satuan"
                                value={r.newUnit}
                                onChange={(e) => updateRow(r.key, { newUnit: e.target.value })}
                                placeholder="gram / ml / pcs / ikat"
                              />
                            </div>
                          )}
                          <FormField
                            label="Jumlah"
                            type="number"
                            inputMode="decimal"
                            min="0"
                            value={r.quantity}
                            onChange={(e) => updateRow(r.key, { quantity: e.target.value })}
                            suffix={displayUnit}
                            error={err}
                          />
                          <button
                            type="button"
                            onClick={() => setDraft((d) => d.filter((x) => x.key !== r.key))}
                            aria-label={`Hapus item ${displayName || r.rawName}`}
                            className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] inline-flex items-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Hapus baris
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-sm">{displayName}</p>
                              {isNew && (
                                <StatusChip tone={r.variantOfUnit ? "warning" : "info"}>
                                  {r.variantOfUnit ? `Varian ukuran (DB: ${r.variantOfUnit})` : "Bahan baru"}
                                </StatusChip>
                              )}
                            </div>
                            {typeof r.confidence === "number" && (
                              <p className="text-xs text-[#525252]">Keyakinan AI {Math.round(r.confidence * 100)}%</p>
                            )}
                          </div>
                          <span className="font-bold text-[#15803D] text-sm shrink-0">
                            +{Number(r.quantity).toLocaleString("id-ID")} {displayUnit}
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              <button
                type="button"
                onClick={() => {
                  setEditing(true);
                  setDraft((d) => [
                    ...d,
                    { key: ++rowSeq, ingredientId: "__NEW__", newName: "", newUnit: "pcs", rawName: "", quantity: "", aiUnit: "pcs", confidence: undefined }
                  ]);
                }}
                className="min-h-[42px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5]"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Tambah Item
              </button>

              <DatePickerField
                label="Tanggal nota / belanja (opsional)"
                value={restockDate}
                onChange={setRestockDate}
                placeholder="Hari ini"
                className="max-w-xs"
              />

              {saveError && (
                <p role="alert" className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-sm p-3">
                  {saveError}
                </p>
              )}

              <div className="flex flex-col-reverse sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraft([]);
                    setDraftWarnings([]);
                    setSaveError("");
                    clearAiPendingDraft(CHAT_SESSION_ID).catch(() => {});
                  }}
                  className="min-h-[46px] px-4 rounded-xl border border-[#E5E5E5] text-sm font-semibold text-[#525252] hover:bg-[#F5F5F5]"
                >
                  Kosongkan
                </button>
                <button
                  type="button"
                  onClick={() => setEditing((v) => !v)}
                  disabled={needsEdit && editing}
                  className="min-h-[46px] px-4 rounded-xl border-[1.5px] border-[#DC2626] text-[#DC2626] text-sm font-semibold hover:bg-[#FEF2F2] inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  {editing ? <Check className="w-4 h-4" aria-hidden="true" /> : <PencilLine className="w-4 h-4" aria-hidden="true" />}
                  {editing ? "Selesai Edit" : "Edit"}
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={saving}
                  className="flex-1 min-h-[46px] rounded-full bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] active:shadow-fd-md disabled:opacity-40"
                >
                  {saving ? "Menyimpan..." : "Ya, Simpan ke Stok"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Live Camera Capture Modal */}
      {cameraOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="camera-modal-title"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-white rounded-2xl overflow-hidden shadow-fd-lg">
            <div className="px-4 py-3 border-b border-[#E5E5E5] flex items-center justify-between">
              <h3 id="camera-modal-title" className="font-semibold text-base">
                Foto Nota Belanja
              </h3>
              <button
                type="button"
                onClick={() => {
                  stopCameraStream();
                  setCameraOpen(false);
                }}
                aria-label="Tutup kamera"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F5F5F5]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="bg-black relative aspect-[4/3] flex items-center justify-center">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            </div>
            {cameraError && (
              <p role="alert" className="px-4 pt-3 text-xs text-[#B91C1C]">
                {cameraError}
              </p>
            )}
            <div className="p-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = cameraFacing === "environment" ? "user" : "environment";
                  setCameraFacing(next);
                  startLiveCamera(next);
                }}
                className="min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5]"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                Ganti Kamera
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopCameraStream();
                    setCameraOpen(false);
                    cameraInputRef.current?.click();
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] text-sm font-medium hover:bg-[#F5F5F5]"
                >
                  Pilih File
                </button>
                <button
                  type="button"
                  onClick={snapCameraPhoto}
                  className="min-h-[44px] px-5 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] inline-flex items-center gap-1.5"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  Jepret Nota
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI Activity Logs Modal */}
      {logsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-logs-title"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl bg-white rounded-2xl overflow-hidden shadow-fd-lg flex flex-col max-h-[85vh]">
            <div className="px-5 py-4 border-b border-[#E5E5E5] flex items-center justify-between gap-3">
              <div>
                <h3 id="ai-logs-title" className="font-bold text-base">
                  Log Aktivitas AI
                </h3>
                <p className="text-xs text-[#525252]">Riwayat permintaan AI, model yang dipakai, status pengaman, dan latensi.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadReportFile({ report_type: "ai_logs", format: "pdf" }, "pdf")}
                  className="min-h-[38px] px-3 rounded-xl bg-[#171717] text-white text-xs font-medium hover:bg-[#262626] inline-flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  Cetak PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadReportFile({ report_type: "ai_logs", format: "csv" }, "csv")}
                  className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] text-xs font-medium hover:bg-[#F5F5F5] inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={openLogsModal}
                  className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] text-xs font-medium hover:bg-[#F5F5F5] inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Muat Ulang
                </button>
                <button
                  type="button"
                  onClick={handleClearLogs}
                  className="min-h-[38px] px-3 rounded-xl border border-[#E5E5E5] text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  Bersihkan Log
                </button>
                <button
                  type="button"
                  onClick={() => setLogsOpen(false)}
                  aria-label="Tutup log AI"
                  className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F5F5F5]"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-2.5 flex-1 bg-[#FAFAFA]">
              {logsLoading ? (
                <p className="text-sm text-[#525252] text-center py-8">Memuat log AI...</p>
              ) : aiLogs.length === 0 ? (
                <p className="text-sm text-[#525252] text-center py-8">Belum ada log aktivitas AI yang tercatat.</p>
              ) : (
                aiLogs.map((log) => (
                  <div key={log.id} className="bg-white rounded-xl border border-[#E5E5E5] p-3.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusChip tone={getLogTone(log.status)}>{log.status}</StatusChip>
                        <StatusChip tone="neutral">{log.action}</StatusChip>
                        {log.intent && <span className="font-semibold text-[#404040]">{log.intent}</span>}
                        {log.model_used && <span className="font-mono text-[#737373]">{log.model_used}</span>}
                      </div>
                      <div className="flex items-center gap-2 text-[#737373]">
                        {typeof log.items_count === "number" && log.items_count > 0 && (
                          <span>{log.items_count} item</span>
                        )}
                        {typeof log.latency_ms === "number" && log.latency_ms > 0 && (
                          <span>{Math.round(log.latency_ms)} ms</span>
                        )}
                        <span>{formatShortTime(log.timestamp)}</span>
                      </div>
                    </div>
                    {log.input_preview && (
                      <p className="text-[#404040]">
                        <span className="font-medium text-[#737373]">Input:</span> &quot;{log.input_preview}&quot;
                      </p>
                    )}
                    {log.summary && <p className="text-[#525252]">{log.summary}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* AI Settings Modal */}
      {settingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-settings-title"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveSettings}
            className="w-full max-w-xl bg-white rounded-2xl overflow-hidden shadow-fd-lg flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-4 border-b border-[#E5E5E5] flex items-center justify-between">
              <div>
                <h3 id="ai-settings-title" className="font-bold text-base">
                  Pengaturan Model &amp; API Key AI
                </h3>
                <p className="text-xs text-[#525252]">Ubah provider, model Gemini/Groq, jeda OCR, atau ganti API Key.</p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Tutup pengaturan AI"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F5F5F5]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <FormField
                as="select"
                label="Prioritas Provider AI"
                value={settingsForm.provider_preference}
                onChange={(e) => setSettingsForm((s) => ({ ...s, provider_preference: e.target.value }))}
              >
                <option value="auto">Auto (Gemini utama + Fallback Groq / Lokal)</option>
                <option value="gemini">Utamakan Gemini</option>
                <option value="groq">Utamakan Groq</option>
                <option value="local_only">Lokal NLP Saja (Tanpa API Eksternal)</option>
              </FormField>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField
                  as="select"
                  label="Model Gemini"
                  value={geminiModelOptions.includes(settingsForm.gemini_model) ? settingsForm.gemini_model : "__custom__"}
                  onChange={(e) => {
                    if (e.target.value !== "__custom__") {
                      setSettingsForm((s) => ({ ...s, gemini_model: e.target.value }));
                    }
                  }}
                >
                  {geminiModelOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                  {!geminiModelOptions.includes(settingsForm.gemini_model) && (
                    <option value="__custom__">{settingsForm.gemini_model}</option>
                  )}
                </FormField>

                <FormField
                  label="Custom Nama Model Gemini"
                  value={settingsForm.gemini_model}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, gemini_model: e.target.value }))}
                  placeholder="gemini-3.5-flash-lite"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField
                  as="select"
                  label="Model Groq Text"
                  value={groqTextOptions.includes(settingsForm.groq_text_model) ? settingsForm.groq_text_model : groqTextOptions[0]}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, groq_text_model: e.target.value }))}
                >
                  {groqTextOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </FormField>

                <FormField
                  as="select"
                  label="Model Groq Vision"
                  value={groqVisionOptions.includes(settingsForm.groq_vision_model) ? settingsForm.groq_vision_model : groqVisionOptions[0]}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, groq_vision_model: e.target.value }))}
                >
                  {groqVisionOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </FormField>
              </div>

              <FormField
                label="Jeda Minimal OCR (detik)"
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={settingsForm.ocr_min_interval_seconds}
                onChange={(e) => setSettingsForm((s) => ({ ...s, ocr_min_interval_seconds: e.target.value }))}
              />

              <div className="rounded-xl border border-[#E5E5E5] p-3.5 space-y-3 bg-[#FAFAFA]">
                <div>
                  <FormField
                    label={`Gemini API Key (${aiSettings?.has_gemini_key ? `Tersimpan: ${aiSettings.gemini_key_masked}` : "Belum diisi"})`}
                    type="password"
                    value={settingsForm.gemini_api_key}
                    onChange={(e) => setSettingsForm((s) => ({ ...s, gemini_api_key: e.target.value, clear_gemini_key: false }))}
                    placeholder={aiSettings?.has_gemini_key ? "Biarkan kosong jika tidak ingin mengubah" : "Tempel Gemini API Key..."}
                  />
                  {aiSettings?.has_gemini_key && (
                    <label className="mt-1.5 inline-flex items-center gap-2 text-xs text-[#525252] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.clear_gemini_key}
                        onChange={(e) => setSettingsForm((s) => ({ ...s, clear_gemini_key: e.target.checked, gemini_api_key: "" }))}
                      />
                      Hapus Gemini API Key yang tersimpan
                    </label>
                  )}
                </div>

                <div>
                  <FormField
                    label={`Groq API Key (${aiSettings?.has_groq_key ? `Tersimpan: ${aiSettings.groq_key_masked}` : "Belum diisi"})`}
                    type="password"
                    value={settingsForm.groq_api_key}
                    onChange={(e) => setSettingsForm((s) => ({ ...s, groq_api_key: e.target.value, clear_groq_key: false }))}
                    placeholder={aiSettings?.has_groq_key ? "Biarkan kosong jika tidak ingin mengubah" : "Tempel Groq API Key (opsional)..."}
                  />
                  {aiSettings?.has_groq_key && (
                    <label className="mt-1.5 inline-flex items-center gap-2 text-xs text-[#525252] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.clear_groq_key}
                        onChange={(e) => setSettingsForm((s) => ({ ...s, clear_groq_key: e.target.checked, groq_api_key: "" }))}
                      />
                      Hapus Groq API Key yang tersimpan
                    </label>
                  )}
                </div>
              </div>

              {testResults && (
                <div className={`rounded-xl p-3 text-xs space-y-1.5 ${testResults.ok ? "bg-[#DCFCE7] text-[#166534]" : "bg-[#FEE2E2] text-[#B91C1C]"}`}>
                  <p className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    Hasil Tes Koneksi AI
                  </p>
                  {(testResults.results || []).map((r, i) => (
                    <p key={i}>
                      <span className="font-semibold uppercase">{r.provider}</span> ({r.model}): {r.message}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#E5E5E5] flex flex-wrap items-center justify-between gap-2 bg-[#FAFAFA]">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testingConn || settingsSaving}
                className="min-h-[42px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-xs sm:text-sm font-semibold hover:bg-[#F5F5F5] disabled:opacity-50"
              >
                {testingConn ? "Menguji..." : "Simpan & Tes Koneksi"}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-[#E5E5E5] text-xs sm:text-sm font-semibold text-[#525252] hover:bg-[#F5F5F5]"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={settingsSaving}
                  className="min-h-[42px] px-5 rounded-full bg-[#DC2626] text-white text-xs sm:text-sm font-semibold hover:bg-[#B91C1C] disabled:opacity-50"
                >
                  {settingsSaving ? "Menyimpan..." : "Simpan Pengaturan"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
