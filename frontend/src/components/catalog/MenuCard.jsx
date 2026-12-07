import { useEffect, useState } from "react";
import { Minus, Plus, UtensilsCrossed } from "lucide-react";
import StatusChip from "../ui/StatusChip";
import { formatRupiah, resolveMediaUrl } from "../../utils/format";

export default function MenuCard({ menu, qty, onChangeQty, priority = false, storeClosed = false }) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedImage = resolveMediaUrl(menu.image_url);
  useEffect(() => {
    setImgFailed(false);
  }, [resolvedImage]);
  const soldOut = !menu.is_available || menu.max_servings_available <= 0;
  const maxed = qty >= menu.max_servings_available;
  const disabledAdd = soldOut;

  return (
    <article className="bg-white rounded-xl shadow-fd-sm motion-safe:transition-shadow motion-safe:duration-200 hover:shadow-fd-md overflow-hidden flex flex-row sm:flex-col">
      <div className="w-32 sm:w-full shrink-0 aspect-square sm:aspect-[4/3] bg-[#F5F5F5] relative">
        {imgFailed || !resolvedImage ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[#525252]">
            <UtensilsCrossed className="w-7 h-7" aria-hidden="true" />
            <span className="text-xs">Foto belum tersedia</span>
          </div>
        ) : (
          <img
            src={resolvedImage}
            alt={menu.name}
            width={600}
            height={450}
            loading={priority ? undefined : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            onError={() => setImgFailed(true)}
            className={`absolute inset-0 w-full h-full object-cover ${soldOut ? "grayscale opacity-60" : ""}`}
          />
        )}
        {(menu.promo_badge || Number(menu.promo_discount_percent) > 0) && !soldOut && (
          <span className="absolute top-2 left-2 px-2.5 py-0.5 rounded-full bg-[#DC2626] text-white text-[11px] font-bold shadow-sm">
            {menu.promo_badge || `DISKON ${menu.promo_discount_percent}%`}
          </span>
        )}
      </div>

      <div className="flex-1 min-w-0 p-3 sm:p-4 flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-semibold text-[#171717] leading-snug">{menu.name}</h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <StatusChip tone="neutral">{menu.category}</StatusChip>
          {soldOut ? (
            <StatusChip tone="critical">Habis</StatusChip>
          ) : (
            <StatusChip tone="success">Tersedia {menu.max_servings_available} porsi</StatusChip>
          )}
        </div>
        {menu.description && (
          <p className="text-sm text-[#525252] line-clamp-2">{menu.description}</p>
        )}

        <div className="mt-auto pt-2 flex items-center justify-between gap-2">
          <div>
            {Number(menu.original_price) > Number(menu.price) && (
              <p className="text-xs text-[#737373] line-through leading-none">{formatRupiah(menu.original_price)}</p>
            )}
            <span className={`text-lg font-bold ${Number(menu.original_price) > Number(menu.price) ? "text-[#DC2626]" : "text-[#171717]"}`}>
              {formatRupiah(menu.price)}
            </span>
          </div>

          {qty === 0 ? (
            <button
              type="button"
              disabled={disabledAdd}
              onClick={() => onChangeQty(menu, 1)}
              aria-label={soldOut ? `${menu.name} habis` : storeClosed ? `Pre-order ${menu.name}` : `Pesan ${menu.name}`}
              className="min-h-[44px] px-5 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C] active:shadow-fd-md disabled:opacity-40"
            >
              {soldOut ? "Habis" : storeClosed ? "Pre-Order" : "Pesan"}
            </button>
          ) : (
            <div className="flex items-center gap-1 rounded-full bg-[#FEF2F2] p-1">
              <button
                type="button"
                onClick={() => onChangeQty(menu, -1)}
                aria-label={`Kurangi ${menu.name}`}
                className="w-10 h-10 rounded-full bg-white text-[#DC2626] flex items-center justify-center hover:bg-[#FEE2E2]"
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="w-7 text-center text-sm font-bold" aria-live="polite">
                {qty}
              </span>
              <button
                type="button"
                onClick={() => onChangeQty(menu, 1)}
                disabled={maxed}
                aria-label={`Tambah ${menu.name}`}
                className="w-10 h-10 rounded-full bg-[#DC2626] text-white flex items-center justify-center hover:bg-[#B91C1C] disabled:opacity-40"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
