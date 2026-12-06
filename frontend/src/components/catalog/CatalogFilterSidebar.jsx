import { RotateCcw } from "lucide-react";

export const PRICE_RANGES = [
  { id: "all", label: "Semua Harga", test: () => true },
  { id: "low", label: "Di bawah Rp15.000", test: (p) => p < 15000 },
  { id: "mid", label: "Rp15.000 sampai Rp20.000", test: (p) => p >= 15000 && p <= 20000 },
  { id: "high", label: "Di atas Rp20.000", test: (p) => p > 20000 }
];

export const EMPTY_FILTERS = { categories: [], onlyAvailable: false, price: "all" };

export const isFilterActive = (f) => f.categories.length > 0 || f.onlyAvailable || f.price !== "all";

export default function CatalogFilterSidebar({ categories, filters, onChange, className = "" }) {
  const toggleCategory = (cat) => {
    const next = filters.categories.includes(cat)
      ? filters.categories.filter((c) => c !== cat)
      : [...filters.categories, cat];
    onChange({ ...filters, categories: next });
  };

  return (
    <aside aria-label="Filter menu" className={`bg-white rounded-xl shadow-fd-sm p-5 space-y-6 ${className}`}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Filter</h2>
        {isFilterActive(filters) && (
          <button
            type="button"
            onClick={() => onChange(EMPTY_FILTERS)}
            className="min-h-[44px] px-3 rounded-xl text-sm font-medium text-[#525252] hover:bg-[#F5F5F5] flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Reset Filter
          </button>
        )}
      </div>

      <fieldset>
        <legend className="text-sm font-semibold mb-2">Kategori</legend>
        <div className="space-y-1">
          {categories.map((cat) => (
            <label key={cat} className="flex items-center gap-2 min-h-[36px] text-sm">
              <input
                type="checkbox"
                checked={filters.categories.includes(cat)}
                onChange={() => toggleCategory(cat)}
                className="w-5 h-5 rounded-md accent-[#DC2626]"
              />
              {cat}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold mb-2">Ketersediaan</legend>
        <label className="flex items-center gap-2 min-h-[36px] text-sm">
          <input
            type="checkbox"
            checked={filters.onlyAvailable}
            onChange={(e) => onChange({ ...filters, onlyAvailable: e.target.checked })}
            className="w-5 h-5 rounded-md accent-[#DC2626]"
          />
          Hanya menu tersedia
        </label>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold mb-2">Rentang Harga</legend>
        <div className="space-y-1">
          {PRICE_RANGES.map((r) => (
            <label key={r.id} className="flex items-center gap-2 min-h-[36px] text-sm">
              <input
                type="radio"
                name="price-range"
                checked={filters.price === r.id}
                onChange={() => onChange({ ...filters, price: r.id })}
                className="w-5 h-5 accent-[#DC2626]"
              />
              {r.label}
            </label>
          ))}
        </div>
      </fieldset>
    </aside>
  );
}
