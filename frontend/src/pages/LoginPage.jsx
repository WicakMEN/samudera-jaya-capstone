import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Eye, EyeOff, AlertCircle } from "lucide-react";
import { loginAdmin } from "../services/api";
import BrandWordmark from "../components/ui/BrandWordmark";
import FormField from "../components/ui/FormField";

export default function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setApiError("");
    const next = {};
    if (!username.trim()) next.username = "Username wajib diisi.";
    if (!password) next.password = "Password wajib diisi.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    try {
      setLoading(true);
      await loginAdmin({ username: username.trim(), password });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setApiError(
        err.response?.data?.error?.message ||
          "Login belum berhasil. Periksa username dan password, atau pastikan server backend berjalan."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="ui-sans-only min-h-screen bg-[#FAFAFA] flex items-center justify-center px-4 py-8">
      <main className="w-full max-w-md bg-white rounded-2xl shadow-fd-md border border-[#E5E5E5] p-6 sm:p-8 space-y-6">
        <BrandWordmark size="lg" />
        <div>
          <h1 className="text-[22px] leading-7 font-semibold">Masuk Dashboard Internal</h1>
          <p className="text-sm text-[#525252] mt-1">Khusus Pemilik dan Kasir Samudera Jaya.</p>
        </div>

        {apiError && (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-sm p-3">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{apiError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FormField
            label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            error={errors.username}
          />
          <div className="relative">
            <FormField
              label="Password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              error={errors.password}
              className="[&_input]:pr-12"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
              className="absolute right-1 top-[26px] w-10 h-10 rounded-xl flex items-center justify-center text-[#525252] hover:bg-[#F5F5F5]"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Eye className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[50px] rounded-full bg-[#DC2626] text-white font-semibold hover:bg-[#B91C1C] active:shadow-fd-md disabled:opacity-40"
          >
            {loading ? "Memverifikasi..." : "Masuk ke Dashboard"}
          </button>
        </form>

        <div className="pt-4 border-t border-[#F5F5F5] flex flex-wrap items-center justify-between gap-2 text-sm text-[#525252]">
          <span>Demo lokal: admin / samudera2026</span>
          <Link to="/" className="font-medium text-[#DC2626] hover:underline min-h-[44px] inline-flex items-center">
            Kembali ke Katalog Publik
          </Link>
        </div>
      </main>
    </div>
  );
}
