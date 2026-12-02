const TONES = {
  success: "bg-[#DCFCE7] text-[#15803D]",
  warning: "bg-[#FEF3C7] text-[#B45309]",
  error: "bg-[#FEE2E2] text-[#B91C1C]",
  critical: "bg-[#B91C1C] text-white",
  info: "bg-[#DBEAFE] text-[#1D4ED8]",
  neutral: "bg-[#F5F5F5] text-[#525252]"
};

export default function StatusChip({ tone = "neutral", icon: Icon, children, className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${TONES[tone]} ${className}`}
    >
      {Icon && <Icon className="w-3.5 h-3.5" aria-hidden="true" />}
      {children}
    </span>
  );
}
