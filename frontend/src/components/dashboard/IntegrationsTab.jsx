import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  Send,
  Settings2,
  ShieldCheck
} from "lucide-react";
import FormField from "../ui/FormField";
import {
  fetchAdminEmails,
  fetchAdminIntegrations,
  sendAdminTestEmail,
  updateAdminIntegrations
} from "../../services/api";
import { formatDateTime, resolveMediaUrl } from "../../utils/format";

const CATEGORY_LABELS = {
  order_receipt: { label: "Nota Pembelian", cls: "bg-[#DCFCE7] text-[#166534]" },
  payment_verified: { label: "Pembayaran Lunas", cls: "bg-[#DBEAFE] text-[#1E40AF]" },
  order_completed: { label: "Pesanan Selesai", cls: "bg-[#DCFCE7] text-[#15803D]" },
  password_reset: { label: "Reset Password", cls: "bg-[#FEE2E2] text-[#B91C1C]" },
  welcome: { label: "Selamat Datang", cls: "bg-[#FEF3C7] text-[#92400E]" },
  test: { label: "Tes Email", cls: "bg-[#F5F5F5] text-[#525252]" }
};

export default function IntegrationsTab({ notify }) {
  const [config, setConfig] = useState(null);
  const [emails, setEmails] = useState([]);
  const [selectedEmail, setSelectedEmail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testTargetEmail, setTestTargetEmail] = useState("");

  const [form, setForm] = useState({
    google_client_id: "",
    admin_email: "",
    smtp_host: "smtp.gmail.com",
    smtp_port: "587",
    smtp_user: "",
    smtp_pass: "",
    clear_smtp_pass: false,
    smtp_from_name: "Bakso Samudera Jaya",
    smtp_from_email: "",
    public_app_url: "http://localhost:5173"
  });

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [cfgRes, mailRes] = await Promise.allSettled([
        fetchAdminIntegrations(),
        fetchAdminEmails(60)
      ]);
      if (cfgRes.status === "fulfilled" && cfgRes.value) {
        const c = cfgRes.value;
        setConfig(c);
        setForm({
          google_client_id: c.google_client_id || "",
          admin_email: c.admin_email || "",
          smtp_host: c.smtp_host || "smtp.gmail.com",
          smtp_port: String(c.smtp_port || 587),
          smtp_user: c.smtp_user || "",
          smtp_pass: "",
          clear_smtp_pass: false,
          smtp_from_name: c.smtp_from_name || "Bakso Samudera Jaya",
          smtp_from_email: c.smtp_from_email || "",
          public_app_url: c.public_app_url || "http://localhost:5173"
        });
        setTestTargetEmail((prev) => prev || c.admin_email || c.smtp_user || "");
      }
      if (mailRes.status === "fulfilled" && Array.isArray(mailRes.value)) {
        setEmails(mailRes.value);
        setSelectedEmail((prev) => {
          if (prev && mailRes.value.some((e) => e.id === prev.id)) {
            return mailRes.value.find((e) => e.id === prev.id);
          }
          return mailRes.value[0] || null;
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleSave(e) {
    e.preventDefault();
    try {
      setSaving(true);
      const updated = await updateAdminIntegrations(form);
      setConfig(updated);
      setForm((prev) => ({ ...prev, smtp_pass: "", clear_smtp_pass: false }));
      notify?.("success", "Pengaturan Google Auth & Email SMTP disimpan ke .env.");
    } catch (err) {
      notify?.("error", err.response?.data?.error?.message || "Gagal menyimpan integrasi.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTest() {
    if (!testTargetEmail.trim()) {
      notify?.("error", "Isi email tujuan tes terlebih dahulu.");
      return;
    }
    try {
      setTesting(true);
      const res = await sendAdminTestEmail(testTargetEmail.trim());
      notify?.("success", res.message || "Email tes dibuat.");
      await loadAll();
    } catch (err) {
      notify?.("error", err.response?.data?.error?.message || "Gagal mengirim email tes.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Banner Info 100% Gratis */}
      <div className="rounded-2xl bg-gradient-to-r from-[#DC2626] to-[#991B1B] text-white p-5 flex flex-wrap items-center justify-between gap-4 shadow-fd-sm">
        <div className="space-y-1 max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider bg-white/20 px-2.5 py-0.5 rounded-full">
            <ShieldCheck className="w-3.5 h-3.5" />
            100% Gratis (Rp0/bulan)
          </p>
          <h2 className="text-lg font-bold">Integrasi Auth Akun, Google Login &amp; Email Otomatis</h2>
          <p className="text-xs sm:text-sm text-white/90">
            Akun pembeli opsional, hash password database (`scrypt`), reset password OTP, nota pembelian ke email, dan Google OAuth berjalan tanpa biaya langganan. Pasang Gmail App Password untuk kirim ke inbox nyata, atau lihat langsung di Kotak Preview di bawah!
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="min-h-[40px] px-4 rounded-full bg-white text-[#171717] text-xs font-bold hover:bg-white/90 inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Segarkan Data
        </button>
      </div>

      {/* Form Pengaturan Google Auth + SMTP Email Gratis */}
      <form
        data-tour="integrations-form"
        onSubmit={handleSave}
        className="bg-white rounded-2xl shadow-fd-sm p-5 space-y-5 border border-[#F0F0F0]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F5F5F5]">
          <h3 className="text-base font-bold text-[#171717] flex items-center gap-2">
            <Settings2 className="w-5 h-5 text-[#DC2626]" />
            Konfigurasi Google OAuth &amp; Email SMTP Gratis
          </h3>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className={`px-2.5 py-1 rounded-full font-semibold ${config?.google_enabled ? "bg-[#DCFCE7] text-[#166534]" : "bg-[#F5F5F5] text-[#737373]"}`}>
              Google Auth: {config?.google_enabled ? "Aktif" : "Belum Diisi"}
            </span>
            <span className={`px-2.5 py-1 rounded-full font-semibold ${config?.smtp_configured ? "bg-[#DCFCE7] text-[#166534]" : "bg-[#FEF3C7] text-[#92400E]"}`}>
              Email Mode: {config?.smtp_configured ? "SMTP Nyata Aktif" : "Preview Lokal Gratis"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Kolom Google Auth & Admin Email */}
          <div className="space-y-3.5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#525252] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#2563EB]" />
              Google Sign-In &amp; Akun Pemilik
            </p>
            <FormField
              label="Google OAuth Client ID (Gratis dari Google Cloud Console)"
              value={form.google_client_id}
              onChange={(e) => setForm((f) => ({ ...f, google_client_id: e.target.value }))}
              placeholder="123456789-xxxx.apps.googleusercontent.com"
              helper="Authorized JavaScript origin: http://localhost:5173"
            />
            <FormField
              label="Email Pemilik / Admin (untuk Lupa Password & Tes)"
              type="email"
              value={form.admin_email}
              onChange={(e) => setForm((f) => ({ ...f, admin_email: e.target.value }))}
              placeholder="admin@samuderajaya.id"
            />
            <FormField
              label="URL Web Publik (untuk tautan di dalam email)"
              value={form.public_app_url}
              onChange={(e) => setForm((f) => ({ ...f, public_app_url: e.target.value }))}
              placeholder="http://localhost:5173"
            />
          </div>

          {/* Kolom Email SMTP Gratis */}
          <div className="space-y-3.5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#525252] flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#DC2626]" />
              Email Pengirim (Gmail App Password / Brevo Gratis)
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <FormField
                  label="SMTP Host"
                  value={form.smtp_host}
                  onChange={(e) => setForm((f) => ({ ...f, smtp_host: e.target.value }))}
                  placeholder="smtp.gmail.com"
                />
              </div>
              <FormField
                label="Port"
                value={form.smtp_port}
                onChange={(e) => setForm((f) => ({ ...f, smtp_port: e.target.value }))}
                placeholder="587"
              />
            </div>
            <FormField
              label="Email Pengirim / SMTP User"
              value={form.smtp_user}
              onChange={(e) => setForm((f) => ({ ...f, smtp_user: e.target.value }))}
              placeholder="tokoanda@gmail.com"
            />
            <div>
              <FormField
                label={`Password / Gmail App Password (${config?.has_smtp_pass ? `Tersimpan: ${config.smtp_pass_masked}` : "Belum diisi"})`}
                type="password"
                value={form.smtp_pass}
                onChange={(e) => setForm((f) => ({ ...f, smtp_pass: e.target.value, clear_smtp_pass: false }))}
                placeholder={config?.has_smtp_pass ? "Kosongkan jika tidak diubah" : "16 digit Gmail App Password..."}
              />
              {config?.has_smtp_pass && (
                <label className="inline-flex items-center gap-1.5 mt-1 text-xs text-[#737373] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.clear_smtp_pass}
                    onChange={(e) => setForm((f) => ({ ...f, clear_smtp_pass: e.target.checked, smtp_pass: "" }))}
                  />
                  Hapus password SMTP (kembali ke mode Preview Lokal)
                </label>
              )}
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-[#F5F5F5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="email"
              value={testTargetEmail}
              onChange={(e) => setTestTargetEmail(e.target.value)}
              placeholder="Email tujuan tes..."
              className="min-h-[40px] rounded-xl border border-[#E5E5E5] px-3 text-xs w-56"
            />
            <button
              type="button"
              onClick={handleSendTest}
              disabled={testing || saving}
              className="min-h-[40px] px-4 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] text-xs font-semibold text-[#171717] hover:bg-[#F0F0F0] inline-flex items-center gap-1.5"
            >
              {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Kirim / Pratinjau Email Tes
            </button>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] px-6 rounded-full bg-[#DC2626] text-white text-xs font-bold hover:bg-[#B91C1C] disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            Simpan Pengaturan
          </button>
        </div>
      </form>

      {/* Kotak Keluar & Pratinjau Desain Email HTML */}
      <section className="bg-white rounded-2xl shadow-fd-sm border border-[#F0F0F0] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#F5F5F5] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#171717] flex items-center gap-2">
              <Mail className="w-5 h-5 text-[#DC2626]" />
              Kotak Keluar &amp; Pratinjau Desain Email ({emails.length})
            </h3>
            <p className="text-xs text-[#525252]">
              Semua email keluar (Nota Pembelian, Reset Password OTP, Selamat Datang, Update Lunas) tersimpan rapi dan bisa dilihat pratinjau desain HTML-nya di sini.
            </p>
          </div>
        </div>

        {emails.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#737373]">
            Belum ada email keluar pada sesi ini. Coba klik <strong>Kirim / Pratinjau Email Tes</strong>, daftar akun baru, atau buat pesanan dengan email!
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[460px]">
            <ul className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#F0F0F0] divide-y divide-[#F5F5F5] max-h-[540px] overflow-y-auto">
              {emails.map((em) => {
                const cat = CATEGORY_LABELS[em.category] || { label: em.category, cls: "bg-[#F5F5F5] text-[#525252]" };
                const active = selectedEmail?.id === em.id;
                return (
                  <li key={em.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedEmail(em)}
                      className={`w-full text-left p-4 space-y-1.5 transition ${
                        active ? "bg-[#FEF2F2]/70 border-l-4 border-[#DC2626]" : "hover:bg-[#FAFAFA]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cat.cls}`}>
                          {cat.label}
                        </span>
                        <span className="text-[10px] text-[#737373]">{formatDateTime(em.created_at)}</span>
                      </div>
                      <p className="text-xs font-bold text-[#171717] line-clamp-1">{em.subject}</p>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#525252]">
                        <span className="truncate">Ke: {em.recipient_email}</span>
                        <span className="font-mono text-[10px]">
                          {em.delivery_status === "sent_smtp" ? "Terkirim SMTP" : em.delivery_status === "smtp_error" ? "Fallback Preview" : "Preview Gratis"}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="lg:col-span-7 bg-[#FAFAFA] flex flex-col">
              {selectedEmail ? (
                <>
                  <div className="px-4 py-3 bg-white border-b border-[#F0F0F0] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-[#171717] truncate">{selectedEmail.subject}</p>
                      <p className="text-[#525252] truncate">
                        Kepada: {selectedEmail.recipient_name ? `${selectedEmail.recipient_name} <${selectedEmail.recipient_email}>` : selectedEmail.recipient_email}
                      </p>
                    </div>
                    <a
                      href={resolveMediaUrl(selectedEmail.preview_path)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg border border-[#E5E5E5] bg-white font-semibold text-[#171717] hover:bg-[#F5F5F5] inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Buka Tab Penuh
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <iframe
                    title={`Pratinjau ${selectedEmail.subject}`}
                    srcDoc={selectedEmail.html_body}
                    className="w-full flex-1 min-h-[420px] border-0 bg-[#F5F5F5]"
                  />
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-[#737373] p-6">
                  Pilih salah satu email di sebelah kiri untuk melihat pratinjau desain HTML-nya.
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
