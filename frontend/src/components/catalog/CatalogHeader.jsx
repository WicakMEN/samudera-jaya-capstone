import { MapPin, ReceiptText, Search, ShoppingCart, UserCircle2, X } from "lucide-react";
import BrandWordmark from "../ui/BrandWordmark";
import StatusChip from "../ui/StatusChip";

function SearchBar({ value, onChange, className = "" }) {
  return (
    <div className={`relative ${className}`}>
      <label htmlFor="menu-search" className="sr-only">
        Cari menu
      </label>
      <Search className="w-5 h-5 text-[#525252] absolute left-4 top-1/2 -translate-y-1/2" aria-hidden="true" />
      <input
        id="menu-search"
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Cari mie ayam, bakso..."
        className="w-full min-h-[44px] pl-12 pr-11 rounded-full bg-white border border-[#E5E5E5] shadow-fd-sm text-sm placeholder:text-[#737373] hover:border-[#A3A3A3] focus:outline-none focus:border-[#DC2626] focus:shadow-fd-focus"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Hapus pencarian"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-[#525252] hover:bg-[#F5F5F5]"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export default function CatalogHeader({
  search,
  onSearch,
  storeStatus,
  cartCount,
  receiptCount = 0,
  authUser = null,
  onOpenAccount,
  onOpenCart,
  onOpenReceipts,
  categories,
  activeCategories,
  onToggleCategory,
  onClearCategories,
  onlyAvailable,
  onToggleAvailable
}) {
  return (
    <header className="bg-white sticky top-0 z-30 shadow-fd-sm">
      <div className="max-w-6xl mx-auto px-4 pt-3 pb-3 lg:py-3 space-y-3 lg:space-y-0">
        <div className="flex items-center gap-3 sm:gap-4">
          <BrandWordmark subtitle="Mie Ayam & Bakso Yamin" size="sm" className="shrink-0" />
          <StatusChip tone={storeStatus.isOpen ? "success" : "critical"} className="sm:hidden">
            {storeStatus.shortLabel}
          </StatusChip>
          <StatusChip tone={storeStatus.isOpen ? "success" : "critical"} className="hidden sm:inline-flex">
            {storeStatus.badgeLabel}
          </StatusChip>
          <SearchBar value={search} onChange={onSearch} className="hidden lg:block flex-1 max-w-xl mx-auto" />
          <a
            href="#lokasi-warung"
            className="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-full border border-[#E5E5E5] text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5] shrink-0"
          >
            <MapPin className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
            Lokasi &amp; GPS
          </a>
          {receiptCount > 0 && (
            <button
              type="button"
              onClick={onOpenReceipts}
              className="relative inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-full border border-[#E5E5E5] text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5] shrink-0"
              aria-label={`Lihat Nota Pembelian (${receiptCount})`}
            >
              <ReceiptText className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
              <span className="hidden sm:inline">Nota</span>
              <span className="px-1.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[10px] font-bold">
                {receiptCount}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAccount}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-full border text-xs font-semibold shrink-0 transition ${
              authUser
                ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
                : "border-[#E5E5E5] bg-white text-[#525252] hover:bg-[#F5F5F5]"
            }`}
            aria-label={authUser ? `Akun ${authUser.name}` : "Masuk atau daftar (opsional)"}
          >
            {authUser?.avatar_url ? (
              <img src={authUser.avatar_url} alt="" className="w-4 h-4 rounded-full object-cover" />
            ) : (
              <UserCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="max-w-[90px] truncate hidden sm:inline">
              {authUser ? authUser.name.split(" ")[0] : "Akun"}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Buka keranjang pesanan, ${cartCount} item`}
            className="relative ml-auto lg:ml-0 w-11 h-11 rounded-full flex items-center justify-center text-[#171717] hover:bg-[#F5F5F5]"
          >
            <ShoppingCart className="w-6 h-6" aria-hidden="true" />
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-[#DC2626] text-white text-xs font-bold flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </button>
        </div>

        <div className="lg:hidden space-y-3">
          <SearchBar value={search} onChange={onSearch} />
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4" role="group" aria-label="Filter kategori">
            <Chip active={activeCategories.length === 0} onClick={onClearCategories}>
              Semua
            </Chip>
            {categories.map((c) => (
              <Chip key={c} active={activeCategories.includes(c)} onClick={() => onToggleCategory(c)}>
                {c}
              </Chip>
            ))}
            <Chip active={onlyAvailable} onClick={onToggleAvailable}>
              Tersedia Saja
            </Chip>
          </div>
        </div>
      </div>
    </header>
  );
}

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-[44px] px-4 rounded-full text-sm font-medium whitespace-nowrap ${
        active ? "bg-[#DC2626] text-white hover:bg-[#B91C1C]" : "bg-[#F5F5F5] text-[#171717] hover:bg-[#E5E5E5]"
      }`}
    >
      {children}
    </button>
  );
}
