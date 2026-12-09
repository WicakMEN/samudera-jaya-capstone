export default function BrandWordmark({ subtitle, size = "md", serif = false, className = "" }) {
  const sizeClass = size === "lg" ? "text-3xl" : size === "sm" ? "text-lg" : "text-2xl";
  const fontClass = serif ? "font-brand-serif" : "font-heading";
  return (
    <div className={`leading-tight ${className}`}>
      <p className={`${fontClass} font-bold tracking-tight ${sizeClass}`}>
        <span className="text-[#171717]">Samudera</span>
        <span className="text-[#DC2626]">Jaya</span>
      </p>
      {subtitle && <p className="text-xs text-[#525252] mt-0.5">{subtitle}</p>}
    </div>
  );
}
