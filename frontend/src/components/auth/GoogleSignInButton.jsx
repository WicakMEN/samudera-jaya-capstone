import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

let gsiScriptPromise = null;

function loadGoogleIdentityScript() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.google?.accounts?.id) return Promise.resolve(true);
  if (gsiScriptPromise) return gsiScriptPromise;

  gsiScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return gsiScriptPromise;
}

export default function GoogleSignInButton({
  googleEnabled = false,
  googleClientId = "",
  onCredential,
  disabled = false
}) {
  const btnContainerRef = useRef(null);
  const [sdkReady, setSdkReady] = useState(false);
  const [showSetupTip, setShowSetupTip] = useState(false);

  useEffect(() => {
    let active = true;
    if (!googleEnabled || !googleClientId) {
      setSdkReady(false);
      return undefined;
    }

    loadGoogleIdentityScript().then((ok) => {
      if (!active || !ok || !window.google?.accounts?.id || !btnContainerRef.current) return;
      try {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: (resp) => {
            if (resp?.credential) {
              onCredential?.(resp.credential);
            }
          }
        });
        btnContainerRef.current.innerHTML = "";
        window.google.accounts.id.renderButton(btnContainerRef.current, {
          theme: "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          locale: "id",
          width: Math.min(360, btnContainerRef.current.offsetWidth || 320)
        });
        setSdkReady(true);
      } catch {
        setSdkReady(false);
      }
    });

    return () => {
      active = false;
    };
  }, [googleEnabled, googleClientId, onCredential]);

  if (googleEnabled && googleClientId) {
    return (
      <div className={disabled ? "opacity-50 pointer-events-none" : ""}>
        <div ref={btnContainerRef} className="flex justify-center min-h-[44px]" />
        {!sdkReady && (
          <p className="text-center text-xs text-[#737373] mt-1">Memuat tombol Login Google...</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setShowSetupTip((v) => !v)}
        className="w-full min-h-[44px] px-4 rounded-full border border-[#E5E5E5] bg-white text-sm font-medium text-[#171717] hover:bg-[#FAFAFA] flex items-center justify-center gap-2.5"
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-5.9-2.7-5.9-6s2.6-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z" />
        </svg>
        <span>Masuk dengan Google</span>
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F5F5F5] text-[#525252] font-semibold">
          Setup Gratis
        </span>
        {showSetupTip ? <ChevronUp className="w-3.5 h-3.5 text-[#737373]" /> : <ChevronDown className="w-3.5 h-3.5 text-[#737373]" />}
      </button>

      {showSetupTip && (
        <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] p-3 text-xs text-[#525252] space-y-1.5">
          <p className="font-semibold text-[#171717]">Cara mengaktifkan Login Google (100% Gratis Rp0):</p>
          <ol className="list-decimal pl-4 space-y-0.5">
            <li>Buka Google Cloud Console -&gt; Credentials -&gt; Create OAuth Client ID (Web App).</li>
            <li>Tambahkan origin <code className="font-mono text-[#171717]">http://localhost:5173</code>.</li>
            <li>Tempel Client ID di menu <strong>Dashboard -&gt; Email &amp; Integrasi</strong>.</li>
          </ol>
        </div>
      )}
    </div>
  );
}
