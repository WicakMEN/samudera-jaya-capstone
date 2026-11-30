import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, SearchX, ShoppingBag } from "lucide-react";
import { fetchMenus, createOrder } from "../services/api";
import { formatRupiah } from "../utils/format";
import CatalogHeader from "../components/catalog/CatalogHeader";
import CatalogFilterSidebar, {
  EMPTY_FILTERS,
  PRICE_RANGES,
  isFilterActive
} from "../components/catalog/CatalogFilterSidebar";
import MenuCard from "../components/catalog/MenuCard";
import CartDrawer from "../components/catalog/CartDrawer";

export default function CatalogPage() {
  const [menus, setMenus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const [cart, setCart] = useState({});
  const [cartOpen, setCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [orderResult, setOrderResult] = useState(null);

  const loadMenus = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError("");
      setMenus(await fetchMenus());
    } catch {
      setLoadError("Daftar menu belum bisa dimuat. Periksa koneksi internet Anda, lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMenus();
  }, [loadMenus]);

  const categories = useMemo(() => [...new Set(menus.map((m) => m.category).filter(Boolean))], [menus]);

  const visibleMenus = useMemo(() => {
    const q = search.trim().toLowerCase();
    const range = PRICE_RANGES.find((r) => r.id === filters.price) || PRICE_RANGES[0];
    return menus.filter((m) => {
      if (q && !`${m.name} ${m.description || ""}`.toLowerCase().includes(q)) return false;
      if (filters.categories.length > 0 && !filters.categories.includes(m.category)) return false;
      if (filters.onlyAvailable && !m.is_available) return false;
      return range.test(m.price);
    });
  }, [menus, search, filters]);

  const changeQty = useCallback((menu, delta) => {
    setCart((prev) => {
      const next = Math.max(0, Math.min(menu.max_servings_available, (prev[menu.id] || 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[menu.id];
      else copy[menu.id] = next;
      return copy;
    });
  }, []);

  const removeItem = useCallback((menu) => {
    setCart((prev) => {
      const copy = { ...prev };
      delete copy[menu.id];
      return copy;
    });
  }, []);

  const cartItems = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, quantity]) => ({ menu: menus.find((m) => m.id === Number(id)), quantity }))
        .filter((i) => i.menu),
    [cart, menus]
  );
  const cartCount = cartItems.reduce((s, i) => s + i.quantity, 0);
  const totalAmount = cartItems.reduce((s, i) => s + i.menu.price * i.quantity, 0);

  const closeCart = useCallback(() => setCartOpen(false), []);

  function validate() {
    const next = {};
    if (customerName.trim().length < 2) next.customerName = "Nama pemesan wajib diisi, minimal 2 karakter.";
    if (notes.length > 200) next.notes = "Catatan maksimal 200 karakter.";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitError("");
    if (cartItems.length === 0) {
      setSubmitError("Pilih minimal 1 menu sebelum membuat pesanan.");
      return;
    }
    if (!validate()) return;

    try {
      setSubmitting(true);
      const result = await createOrder({
        customer_name: customerName.trim(),
        notes: notes.trim(),
        items: cartItems.map((i) => ({ menu_id: i.menu.id, quantity: i.quantity }))
      });
      setOrderResult(result);
      setCart({});
      setCustomerName("");
      setNotes("");
      setErrors({});
      loadMenus();
    } catch (err) {
      setSubmitError(
        err.response?.data?.error?.message || "Pesanan belum berhasil dikirim. Coba lagi beberapa saat lagi."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const showCartBar = cartCount > 0 || Boolean(orderResult);

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      <CatalogHeader
        search={search}
        onSearch={setSearch}
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
        categories={categories}
        activeCategories={filters.categories}
        onToggleCategory={(c) =>
          setFilters((f) => ({
            ...f,
            categories: f.categories.includes(c) ? f.categories.filter((x) => x !== c) : [...f.categories, c]
          }))
        }
        onClearCategories={() => setFilters((f) => ({ ...f, categories: [] }))}
        onlyAvailable={filters.onlyAvailable}
        onToggleAvailable={() => setFilters((f) => ({ ...f, onlyAvailable: !f.onlyAvailable }))}
      />

      <main className="max-w-6xl mx-auto px-4 pt-5 pb-28 lg:pt-8 lg:pb-12 lg:grid lg:grid-cols-[260px_1fr] lg:gap-8">
        <CatalogFilterSidebar
          categories={categories}
          filters={filters}
          onChange={setFilters}
          className="hidden lg:block self-start sticky top-24"
        />

        <section aria-labelledby="menu-heading">
          <div className="flex items-end justify-between mb-4">
            <h1 id="menu-heading" className="text-[22px] leading-7 font-semibold">
              Menu Samudera Jaya
            </h1>
            {!loading && !loadError && (
              <p className="text-sm text-[#525252]" aria-live="polite">
                {visibleMenus.length} menu
              </p>
            )}
          </div>

          {loading ? (
            <div role="status" aria-live="polite">
              <p className="text-sm text-[#525252] mb-3">Memuat daftar menu...</p>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-32 sm:h-72 rounded-xl bg-[#E5E5E5] animate-pulse" />
                ))}
              </div>
            </div>
          ) : loadError ? (
            <div role="alert" className="rounded-xl bg-white shadow-fd-sm p-8 text-center space-y-3">
              <AlertCircle className="w-8 h-8 mx-auto text-[#B91C1C]" aria-hidden="true" />
              <p className="font-semibold">{loadError}</p>
              <button
                type="button"
                onClick={loadMenus}
                className="min-h-[44px] px-6 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C]"
              >
                Coba Lagi
              </button>
            </div>
          ) : menus.length === 0 ? (
            <div className="rounded-xl bg-white shadow-fd-sm p-8 text-center space-y-1">
              <p className="font-semibold">Belum ada menu yang dijual</p>
              <p className="text-sm text-[#525252]">Daftar menu akan muncul di sini setelah pemilik menambahkannya.</p>
            </div>
          ) : visibleMenus.length === 0 ? (
            <div className="rounded-xl bg-white shadow-fd-sm p-8 text-center space-y-3">
              <SearchX className="w-8 h-8 mx-auto text-[#525252]" aria-hidden="true" />
              <p className="font-semibold">Tidak ada menu yang cocok</p>
              <p className="text-sm text-[#525252]">Ubah kata kunci pencarian atau longgarkan filter.</p>
              {(isFilterActive(filters) || search) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilters(EMPTY_FILTERS);
                    setSearch("");
                  }}
                  className="min-h-[44px] px-6 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C]"
                >
                  Reset Filter
                </button>
              )}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visibleMenus.map((menu, idx) => (
                <MenuCard
                  key={menu.id}
                  menu={menu}
                  qty={cart[menu.id] || 0}
                  onChangeQty={changeQty}
                  priority={idx < 2}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {showCartBar && !cartOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:p-0">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full lg:w-auto min-h-[56px] px-5 rounded-full bg-[#DC2626] text-white shadow-fd-lg hover:bg-[#B91C1C] flex items-center justify-between gap-6"
          >
            <span className="flex items-center gap-2 font-semibold">
              <ShoppingBag className="w-5 h-5" aria-hidden="true" />
              {orderResult && cartCount === 0 ? "Lihat Pesanan" : `${cartCount} item`}
            </span>
            <span className="font-bold">
              {orderResult && cartCount === 0 ? orderResult.order_code : formatRupiah(totalAmount)}
            </span>
          </button>
        </div>
      )}

      <CartDrawer
        open={cartOpen}
        onClose={closeCart}
        cartItems={cartItems}
        onChangeQty={changeQty}
        onRemove={removeItem}
        totalAmount={totalAmount}
        customerName={customerName}
        onCustomerName={setCustomerName}
        notes={notes}
        onNotes={setNotes}
        errors={errors}
        submitError={submitError}
        submitting={submitting}
        onSubmit={handleSubmit}
        orderResult={orderResult}
        onOrderAgain={() => {
          setOrderResult(null);
          setCartOpen(false);
        }}
      />
    </div>
  );
}
