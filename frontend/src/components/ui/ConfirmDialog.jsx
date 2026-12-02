import { useEffect, useRef } from "react";

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Ya, Lanjutkan",
  cancelLabel = "Batal",
  tone = "danger",
  busy = false,
  onConfirm,
  onCancel,
  children
}) {
  const cancelRef = useRef(null);
  const dialogRef = useRef(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return undefined;
    const firstField = dialogRef.current?.querySelector("input, select, textarea");
    (firstField || cancelRef.current)?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onCancelRef.current?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  const confirmCls =
    tone === "danger"
      ? "bg-[#171717] hover:bg-[#404040] text-white"
      : "bg-[#DC2626] hover:bg-[#B91C1C] text-white";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <button
        type="button"
        aria-label="Tutup dialog"
        className="absolute inset-0 bg-black/50"
        onClick={onCancel}
        tabIndex={-1}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="relative w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-fd-xl p-5 space-y-4"
      >
        <div>
          <h2 id="confirm-title" className="text-lg font-semibold text-[#171717]">
            {title}
          </h2>
          {description && <p className="text-sm text-[#525252] mt-1">{description}</p>}
        </div>
        {children}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-5 rounded-xl text-sm font-semibold text-[#525252] hover:bg-[#F5F5F5]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`min-h-[44px] px-5 rounded-xl text-sm font-semibold disabled:opacity-40 ${confirmCls}`}
          >
            {busy ? "Memproses..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
