import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Eye, EyeOff, ExternalLink, KeyRound, Mail } from "lucide-react";
import FormField from "../ui/FormField";
import GoogleSignInButton from "./GoogleSignInButton";
import {
  fetchAuthConfig,
  forgotPasswordAccount,
  loginAccount,
  loginWithGoogle,
  registerAccount,
  resetPasswordAccount
} from "../../services/api";
import { resolveMediaUrl } from "../../utils/format";

export default function AccountAuthPanel({
  initialMode = "login", // "login" | "register" | "forgot" | "reset"
  initialEmail = "",
  initialToken = "",
  allowRegister = true,
  title = "",
  subtitle = "",
  onSuccess
}) {
  const [mode, setMode] = useState(initialMode);
  const [authConfig, setAuthConfig] = useState({ google_enabled: false, google_client_id: "", smtp_configured: false });

  const [identifier, setIdentifier] = useState(initialEmail || "");
  const [name, setName] = useState("");
  const [email, setEmail] = useState(initialEmail || "");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);

  const [otpOrToken, setOtpOrToken] = useState(initialToken || "");
  const [newPassword, setNewPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  const [emailPreviewUrl, setEmailPreviewUrl] = useState("");

  useEffect(() => {
    fetchAuthConfig()
      .then((cfg) => cfg && setAuthConfig(cfg))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (initialMode) setMode(initialMode);
    if (initialEmail) {
      setEmail(initialEmail);
      setIdentifier(initialEmail);
    }
    if (initialToken) setOtpOrToken(initialToken);
  }, [initialMode, initialEmail, initialToken]);

  function switchMode(nextMode) {
    setMode(nextMode);
    setErrorMsg("");
    setInfoMsg("");
    setEmailPreviewUrl("");
  }

  async function handleLogin(e) {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    if (!identifier.trim() || !password) {
      setErrorMsg("Email/username dan password wajib diisi.");
      return;
    }
    try {
      setLoading(true);
      const data = await loginAccount({ identifier: identifier.trim(), password });
      onSuccess?.(data);
    } catch (err) {
      setErrorMsg(err.response?.data?.error?.message || "Gagal masuk. Periksa akun dan password Anda.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    setEmailPreviewUrl("");
    if (name.trim().length < 2) {
      setErrorMsg("Nama lengkap minimal 2 karakter.");
      return;
    }
    if (!email.trim()) {
      setErrorMsg("Email wajib diisi.");
      return;
    }
    if (password.length < 6) {
      setErrorMsg("Password minimal 6 karakter.");
      return;
    }
    try {
      setLoading(true);
      const data = await registerAccount({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password
      });
      onSuccess?.(data);
    } catch (err) {
      setErrorMsg(err.response?.data?.error?.message || "Registrasi belum berhasil.");
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e) {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    setEmailPreviewUrl("");
    if (!email.trim()) {
      setErrorMsg("Masukkan alamat email akun Anda.");
      return;
    }
    try {
      setLoading(true);
      const res = await forgotPasswordAccount(email.trim());
      setInfoMsg(res.message || "Kode OTP reset password telah dikirim.");
      if (res.data?.preview_url) {
        setEmailPreviewUrl(resolveMediaUrl(res.data.preview_url));
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.error?.message || "Gagal mengirim permintaan reset password.");
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e) {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    if (!otpOrToken.trim()) {
      setErrorMsg("Masukkan 6 digit kode OTP atau token reset.");
      return;
    }
    if (newPassword.length < 6) {
      setErrorMsg("Password baru minimal 6 karakter.");
      return;
    }
    try {
      setLoading(true);
      const res = await resetPasswordAccount({
        email: email.trim(),
        otp: otpOrToken.trim(),
        new_password: newPassword
      });
      setMode("login");
      setIdentifier(res.data?.email || email.trim());
      setPassword("");
      setOtpOrToken("");
      setNewPassword("");
      setInfoMsg(res.message || "Password berhasil diubah! Silakan masuk dengan password baru.");
    } catch (err) {
      setErrorMsg(err.response?.data?.error?.message || "Kode reset salah atau sudah kedaluwarsa.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleCredential(credential) {
    try {
      setLoading(true);
      setErrorMsg("");
      const data = await loginWithGoogle({ credential });
      onSuccess?.(data);
    } catch (err) {
      setErrorMsg(err.response?.data?.error?.message || "Login Google belum berhasil.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {(title || subtitle) && (
        <div>
          {title && <h2 className="text-xl font-bold text-[#171717]">{title}</h2>}
          {subtitle && <p className="text-xs sm:text-sm text-[#525252] mt-0.5">{subtitle}</p>}
        </div>
      )}

      {allowRegister && (
        <div className="grid grid-cols-2 gap-1 bg-[#F5F5F5] p-1 rounded-xl">
          <button
            type="button"
            onClick={() => switchMode("login")}
            className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
              mode === "login" || mode === "forgot" || mode === "reset"
                ? "bg-white text-[#171717] shadow-2xs"
                : "text-[#525252]"
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => switchMode("register")}
            className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
              mode === "register" ? "bg-white text-[#171717] shadow-2xs" : "text-[#525252]"
            }`}
          >
            Daftar Baru
          </button>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-xs p-3">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {infoMsg && (
        <div role="status" className="rounded-xl bg-[#DCFCE7] text-[#166534] text-xs p-3 space-y-2">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{infoMsg}</span>
          </div>
          {emailPreviewUrl && (
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href={emailPreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white text-[#166534] font-bold border border-[#86EFAC] hover:bg-[#F0FDF4]"
              >
                <Mail className="w-3.5 h-3.5" />
                Lihat Desain Email &amp; Kode OTP
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() => setMode("reset")}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#15803D] text-white font-bold hover:bg-[#166534]"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Masukkan Kode OTP
              </button>
            </div>
          )}
        </div>
      )}

      {mode === "login" && (
        <form onSubmit={handleLogin} noValidate className="space-y-3.5">
          <FormField
            label="Email atau Username"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="email@contoh.com atau admin"
            autoComplete="username"
          />
          <div className="relative">
            <FormField
              label="Password"
              type={showPass ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              className="[&_input]:pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              aria-label={showPass ? "Sembunyikan password" : "Tampilkan password"}
              className="absolute right-1 top-[26px] w-9 h-9 rounded-lg flex items-center justify-center text-[#525252] hover:bg-[#F5F5F5]"
            >
              {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                if (identifier.includes("@")) setEmail(identifier);
                switchMode("forgot");
              }}
              className="text-xs font-semibold text-[#DC2626] hover:underline"
            >
              Lupa password?
            </button>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {loading ? "Memverifikasi..." : "Masuk"}
          </button>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#E5E5E5]" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-white px-2.5 text-[11px] text-[#737373]">atau</span>
            </div>
          </div>

          <GoogleSignInButton
            googleEnabled={authConfig.google_enabled}
            googleClientId={authConfig.google_client_id}
            onCredential={handleGoogleCredential}
            disabled={loading}
          />
        </form>
      )}

      {mode === "register" && (
        <form onSubmit={handleRegister} noValidate className="space-y-3.5">
          <FormField
            label="Nama Lengkap (wajib)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nama Anda"
            autoComplete="name"
          />
          <FormField
            label="Email (wajib)"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@gmail.com"
            autoComplete="email"
          />
          <FormField
            label="No. WhatsApp (opsional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="081234567890"
            autoComplete="tel"
          />
          <FormField
            label="Password (min. 6 karakter)"
            type={showPass ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {loading ? "Mendaftarkan..." : "Buat Akun & Kirim Email Selamat Datang"}
          </button>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#E5E5E5]" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-white px-2.5 text-[11px] text-[#737373]">atau daftar cepat</span>
            </div>
          </div>

          <GoogleSignInButton
            googleEnabled={authConfig.google_enabled}
            googleClientId={authConfig.google_client_id}
            onCredential={handleGoogleCredential}
            disabled={loading}
          />
        </form>
      )}

      {mode === "forgot" && (
        <form onSubmit={handleForgot} noValidate className="space-y-3.5">
          <p className="text-xs text-[#525252]">
            Masukkan email akun Anda. Kami akan mengirimkan kode OTP 6 digit &amp; tautan reset password.
          </p>
          <FormField
            label="Email Akun"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@contoh.com"
            autoComplete="email"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {loading ? "Mengirim..." : "Kirim Kode OTP Reset Password"}
          </button>
          <div className="flex items-center justify-between text-xs pt-1">
            <button type="button" onClick={() => switchMode("reset")} className="font-semibold text-[#2563EB] hover:underline">
              Sudah punya kode OTP?
            </button>
            <button type="button" onClick={() => switchMode("login")} className="font-medium text-[#525252] hover:underline">
              Kembali ke Login
            </button>
          </div>
        </form>
      )}

      {mode === "reset" && (
        <form onSubmit={handleReset} noValidate className="space-y-3.5">
          <FormField
            label="Email Akun"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@contoh.com"
          />
          <FormField
            label="Kode OTP (6 digit) atau Token Reset"
            value={otpOrToken}
            onChange={(e) => setOtpOrToken(e.target.value)}
            placeholder="Contoh: 482910"
          />
          <FormField
            label="Password Baru (min. 6 karakter)"
            type={showPass ? "text" : "password"}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] disabled:opacity-50"
          >
            {loading ? "Menyimpan..." : "Simpan Password Baru"}
          </button>
          <button type="button" onClick={() => switchMode("login")} className="w-full text-center text-xs font-medium text-[#525252] hover:underline">
            Kembali ke Login
          </button>
        </form>
      )}
    </div>
  );
}
