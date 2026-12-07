import { Link, useNavigate, useSearchParams } from "react-router-dom";
import BrandWordmark from "../components/ui/BrandWordmark";
import AccountAuthPanel from "../components/auth/AccountAuthPanel";

const ADMIN_ROLES = new Set(["owner", "admin", "staff"]);

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialMode = searchParams.get("mode") || "login";
  const initialEmail = searchParams.get("email") || "";
  const initialToken = searchParams.get("token") || "";

  function handleAuthSuccess(data) {
    const role = String(data?.user?.role || "customer").toLowerCase();
    if (ADMIN_ROLES.has(role)) {
      navigate("/dashboard", { replace: true });
    } else {
      navigate("/", { replace: true });
    }
  }

  return (
    <div className="ui-sans-only min-h-screen bg-[#FAFAFA] flex items-center justify-center px-4 py-8">
      <main className="w-full max-w-md bg-white rounded-2xl shadow-fd-md border border-[#E5E5E5] p-6 sm:p-8 space-y-6">
        <BrandWordmark size="lg" serif />
        <div>
          <h1 className="text-[22px] leading-7 font-semibold">Masuk / Akun Samudera Jaya</h1>
          <p className="text-sm text-[#525252] mt-1">
            Pemilik/Kasir masuk ke Dashboard; Pembeli juga dapat login opsional via Email atau Google (tanpa login tetap bebas memesan).
          </p>
        </div>

        <AccountAuthPanel
          initialMode={initialMode}
          initialEmail={initialEmail}
          initialToken={initialToken}
          allowRegister
          onSuccess={handleAuthSuccess}
        />

        <div className="pt-4 border-t border-[#F5F5F5] flex flex-wrap items-center justify-between gap-2 text-xs text-[#525252]">
          <span>Demo Pemilik: admin / samudera2026</span>
          <Link to="/" className="font-semibold text-[#DC2626] hover:underline min-h-[36px] inline-flex items-center">
            Pesan Tanpa Login -&gt; Katalog
          </Link>
        </div>
      </main>
    </div>
  );
}
