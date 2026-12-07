import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, LogOut, Mail, Shield, UserCheck, X } from "lucide-react";
import AccountAuthPanel from "./AccountAuthPanel";
import FormField from "../ui/FormField";
import { updateMyProfile } from "../../services/api";
import { resolveMediaUrl } from "../../utils/format";

export default function AccountAuthModal({
  open,
  onClose,
  user = null,
  onAuthSuccess,
  onLogout,
  onProfileUpdated
}) {
  const [name, setName] = useState(user?.name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [defaultAddress, setDefaultAddress] = useState(user?.default_address || "");
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState("");
  const [profileErr, setProfileErr] = useState("");
  const [welcomePreviewUrl, setWelcomePreviewUrl] = useState("");

  useEffect(() => {
    setName(user?.name || "");
    setPhone(user?.phone || "");
    setDefaultAddress(user?.default_address || "");
    setProfileMsg("");
    setProfileErr("");
  }, [user, open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSaveProfile(e) {
    e.preventDefault();
    try {
      setSaving(true);
      setProfileErr("");
      setProfileMsg("");
      const updated = await updateMyProfile({
        name: name.trim(),
        phone: phone.trim(),
        default_address: defaultAddress.trim()
      });
      onProfileUpdated?.(updated);
      setProfileMsg("Profil tersimpan ke database.");
    } catch (err) {
      setProfileErr(err.response?.data?.error?.message || "Gagal memperbarui profil.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="acc-modal-title"
        className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-fd-xl space-y-4 max-h-[92dvh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="acc-modal-title" className="text-lg font-bold text-[#171717]">
              {user ? "Akun Pelanggan Saya" : "Akun Pembeli (Opsional)"}
            </h2>
            <p className="text-xs text-[#525252]">
              {user
                ? "Profil, nota pembelian, dan notifikasi email Anda tersinkron."
                : "Tanpa login pun tetap bisa memesan bebas. Login hanya bonus agar nota & profil tersimpan lintas perangkat + terkirim ke email."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal akun"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F5F5F5]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {welcomePreviewUrl && (
          <div className="rounded-xl bg-[#DCFCE7] text-[#166534] text-xs p-3 space-y-1.5">
            <p className="font-semibold flex items-center gap-1.5">
              <Mail className="w-4 h-4" />
              Email Selamat Datang siap dilihat!
            </p>
            <a
              href={welcomePreviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold underline"
            >
              Buka Pratinjau Email Selamat Datang
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}

        {!user ? (
          <AccountAuthPanel
            onSuccess={(data) => {
              if (data?.email_preview_url) {
                setWelcomePreviewUrl(resolveMediaUrl(data.email_preview_url));
              }
              onAuthSuccess?.(data);
              if (!data?.email_preview_url) onClose();
            }}
          />
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5]">
              {user.avatar_url ? (
                <img src={user.avatar_url} alt={user.name} className="w-11 h-11 rounded-full object-cover" />
              ) : (
                <div className="w-11 h-11 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center font-bold">
                  {String(user.name || "P").slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#171717] truncate">{user.name}</p>
                <p className="text-xs text-[#525252] truncate">{user.email}</p>
                <span className="inline-flex items-center gap-1 mt-0.5 text-[10px] font-bold text-[#15803D]">
                  <UserCheck className="w-3 h-3" />
                  {user.has_google ? "Terhubung Google" : "Akun Email"} • Role: {user.role}
                </span>
              </div>
            </div>

            {profileMsg && (
              <p className="text-xs bg-[#DCFCE7] text-[#166534] rounded-xl px-3 py-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                {profileMsg}
              </p>
            )}
            {profileErr && (
              <p className="text-xs bg-[#FEE2E2] text-[#B91C1C] rounded-xl px-3 py-2">
                {profileErr}
              </p>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <FormField label="Nama Lengkap" value={name} onChange={(e) => setName(e.target.value)} />
              <FormField label="No. WhatsApp Default" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="081234567890" />
              <FormField
                as="textarea"
                rows={2}
                label="Alamat Pengantaran Tersimpan"
                value={defaultAddress}
                onChange={(e) => setDefaultAddress(e.target.value)}
                placeholder="Jl. / Patokan rumah..."
              />
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[42px] rounded-full bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C] disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan Profil ke Database"}
              </button>
            </form>

            {["owner", "admin", "staff"].includes(String(user.role)) && (
              <a
                href="/dashboard"
                className="w-full min-h-[40px] rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5] flex items-center justify-center gap-1.5"
              >
                <Shield className="w-4 h-4 text-[#DC2626]" />
                Buka Dashboard Pemilik / Kasir
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                onLogout?.();
                onClose();
              }}
              className="w-full min-h-[40px] rounded-xl border border-[#FECACA] text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              Keluar dari Akun
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
