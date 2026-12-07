import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Clock, MapPin, ReceiptText, SearchX, ShoppingBag, Tag } from "lucide-react";
import {
  fetchMenus,
  fetchPromos,
  fetchStoreLocation,
  createOrder,
  lookupOrderReceipt,
  cancelOrderByBuyer,
  getStoredAccountUser,
  isUserAuthenticated,
  fetchMyProfile,
  fetchMyOrders,
  logoutAccount
} from "../services/api";
import { formatRupiah, getStoreProfile, getStoreStatus, resolveMediaUrl } from "../utils/format";
import CatalogHeader from "../components/catalog/CatalogHeader";
import CatalogHero from "../components/catalog/CatalogHero";
import StoreInfoModal from "../components/catalog/StoreInfoModal";
import CatalogFilterSidebar, {
  EMPTY_FILTERS,
  PRICE_RANGES,
  isFilterActive
} from "../components/catalog/CatalogFilterSidebar";
import MenuCard from "../components/catalog/MenuCard";
import CartDrawer from "../components/catalog/CartDrawer";
import AccountAuthModal from "../components/auth/AccountAuthModal";
import StoreLocationMap, {
  DEFAULT_STORE_LOCATION,
  estimateDeliveryFromCoords
} from "../components/catalog/StoreLocationMap";

const LS_CART_KEY = "sj_cart_v1";
const LS_BUYER_KEY = "sj_buyer_profile_v1";
const LS_RECEIPTS_KEY = "sj_order_receipts_v1";

function readJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function parseScheduledAtParts(scheduledAt) {
  const m = /^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/.exec(String(scheduledAt || "").trim());
  if (!m) return null;
  return { date: m[1], time: m[2] };
}

function getDefaultWibSchedule() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(now);
  const g = (t) => parts.find((p) => p.type === t)?.value || "00";
  const todayStr = `${g("year")}-${g("month")}-${g("day")}`;
  const mins = (Number(g("hour")) % 24) * 60 + Number(g("minute"));
  if (mins >= 20 * 60) {
    const tmr = new Date(now.getTime() + 86400000);
    const tp = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(tmr);
    const tg = (t) => tp.find((p) => p.type === t)?.value || "00";
    return { date: `${tg("year")}-${tg("month")}-${tg("day")}`, time: "12:00" };
  }
  const slotMins = Math.min(20 * 60, Math.max(11 * 60 + 30, mins + 60));
  const hh = String(Math.floor(slotMins / 60)).padStart(2, "0");
  const mm = String(Math.floor((slotMins % 60) / 15) * 15).padStart(2, "0");
  return { date: todayStr, time: `${hh}:${mm}` };
}

export default function CatalogPage() {
  const [menus, setMenus] = useState([]);
  const [promos, setPromos] = useState([]);
  const [storeLocation, setStoreLocation] = useState(DEFAULT_STORE_LOCATION);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [storeStatus, setStoreStatus] = useState(() => getStoreStatus());
  const storeProfile = useMemo(() => getStoreProfile(), []);
  const [storeInfoOpen, setStoreInfoOpen] = useState(false);

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const [authUser, setAuthUser] = useState(() => getStoredAccountUser());
  const [accountOpen, setAccountOpen] = useState(false);

  const initialProfile = useMemo(() => readJsonStorage(LS_BUYER_KEY, {}), []);
  const [cart, setCart] = useState(() => {
    const stored = readJsonStorage(LS_CART_KEY, {});
    return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState("cart");
  const [customerName, setCustomerName] = useState(() => String(initialProfile.customerName || authUser?.name || ""));
  const [customerPhone, setCustomerPhone] = useState(() => String(initialProfile.customerPhone || authUser?.phone || ""));
  const [customerEmail, setCustomerEmail] = useState(() => String(initialProfile.customerEmail || authUser?.email || ""));
  const [notes, setNotes] = useState("");

  const [fulfillmentType, setFulfillmentType] = useState(() =>
    getStoreStatus().isOpen ? "pickup_now" : "scheduled_pickup"
  );
  const defaultSched = useMemo(() => getDefaultWibSchedule(), []);
  const [scheduledDate, setScheduledDate] = useState(defaultSched.date);
  const [scheduledTime, setScheduledTime] = useState(defaultSched.time);
  const [deliveryScheduled, setDeliveryScheduled] = useState(false);
  const [buyerLocation, setBuyerLocation] = useState(() => initialProfile.buyerLocation || null);
  const [deliveryAddress, setDeliveryAddress] = useState(() => String(initialProfile.deliveryAddress || ""));
  const [paymentMethod, setPaymentMethod] = useState("qris");
  const [paymentProofUrl, setPaymentProofUrl] = useState("");

  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [orderHistory, setOrderHistory] = useState(() => {
    const stored = readJsonStorage(LS_RECEIPTS_KEY, []);
    return Array.isArray(stored) ? stored.slice(0, 10) : [];
  });
  const [busyReceiptCode, setBusyReceiptCode] = useState("");
  const [receiptNotice, setReceiptNotice] = useState(null);

  useEffect(() => {
    try {
      localStorage.setItem(LS_CART_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(
        LS_BUYER_KEY,
        JSON.stringify({ customerName, customerPhone, customerEmail, deliveryAddress, buyerLocation })
      );
    } catch {
      // ignore
    }
  }, [customerName, customerPhone, customerEmail, deliveryAddress, buyerLocation]);

  const syncAccountData = useCallback(async () => {
    if (!isUserAuthenticated()) return;
    try {
      const [prof, myOrds] = await Promise.allSettled([fetchMyProfile(), fetchMyOrders()]);
      if (prof.status === "fulfilled" && prof.value) {
        const u = prof.value;
        setAuthUser(u);
        setCustomerName((prev) => prev || u.name || "");
        setCustomerPhone((prev) => prev || u.phone || "");
        setCustomerEmail((prev) => prev || u.email || "");
        setDeliveryAddress((prev) => prev || u.default_address || "");
      }
      if (myOrds.status === "fulfilled" && Array.isArray(myOrds.value)) {
        setOrderHistory((prev) => {
          const merged = new Map();
          for (const r of [...myOrds.value, ...prev]) {
            if (r?.order_code && !merged.has(r.order_code)) {
              merged.set(r.order_code, r);
            }
          }
          return Array.from(merged.values()).slice(0, 12);
        });
      }
    } catch {
      // optional account sync never blocks guest ordering
    }
  }, []);

  useEffect(() => {
    syncAccountData();
  }, [syncAccountData]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_RECEIPTS_KEY, JSON.stringify(orderHistory.slice(0, 10)));
    } catch {
      // ignore
    }
  }, [orderHistory]);

  const loadMenus = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError("");
      const [mRes, pRes, sRes] = await Promise.allSettled([
        fetchMenus(),
        fetchPromos(),
        fetchStoreLocation()
      ]);
      if (mRes.status === "fulfilled" && Array.isArray(mRes.value)) {
        setMenus(mRes.value);
      } else {
        throw new Error("Failed loading menus");
      }
      if (pRes.status === "fulfilled" && Array.isArray(pRes.value)) {
        setPromos(pRes.value);
      }
      if (sRes.status === "fulfilled" && sRes.value?.lat) {
        setStoreLocation(sRes.value);
      }
    } catch {
      setLoadError("Daftar menu belum bisa dimuat. Periksa koneksi internet Anda, lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMenus();
  }, [loadMenus]);

  useEffect(() => {
    const timer = setInterval(() => setStoreStatus(getStoreStatus()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (menus.length === 0) return;
    setCart((prev) => {
      let changed = false;
      const next = {};
      for (const [id, qty] of Object.entries(prev)) {
        const menu = menus.find((m) => m.id === Number(id));
        if (!menu || !menu.is_available || menu.max_servings_available <= 0) {
          changed = true;
          continue;
        }
        const clamped = Math.min(qty, menu.max_servings_available);
        if (clamped !== qty) changed = true;
        if (clamped > 0) next[id] = clamped;
      }
      return changed ? next : prev;
    });
  }, [menus]);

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
    if (delta > 0) {
      setDrawerTab("cart");
    }
    setCart((prev) => {
      const max = Math.max(0, Number(menu.max_servings_available || 0));
      const next = Math.max(0, Math.min(max, (prev[menu.id] || 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[menu.id];
      else copy[menu.id] = next;
      return copy;
    });
  }, []);

  const clearCart = useCallback(() => {
    setCart({});
    setNotes("");
    setSubmitError("");
    setErrors({});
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
  const itemsSubtotal = cartItems.reduce((s, i) => s + i.menu.price * i.quantity, 0);
  const deliveryQuote = useMemo(() => {
    if (fulfillmentType !== "delivery" || !buyerLocation) return null;
    return estimateDeliveryFromCoords(buyerLocation.lat, buyerLocation.lng, storeLocation);
  }, [fulfillmentType, buyerLocation, storeLocation]);
  const deliveryFee = deliveryQuote ? deliveryQuote.delivery_fee : 0;
  const totalAmount = itemsSubtotal + deliveryFee;

  const closeCart = useCallback(() => setCartOpen(false), []);

  function validate() {
    const next = {};
    if (customerName.trim().length < 2) next.customerName = "Nama pemesan wajib diisi, minimal 2 karakter.";
    if (notes.length > 200) next.notes = "Catatan maksimal 200 karakter.";

    const needsPrepay = fulfillmentType === "delivery" || fulfillmentType === "scheduled_pickup";
    if (needsPrepay) {
      const phoneDigits = customerPhone.replace(/[^\d]/g, "");
      if (phoneDigits.length < 9) {
        next.customerPhone = "Nomor WhatsApp aktif wajib diisi untuk konfirmasi antar / ambil terjadwal.";
      }
      if (!["qris", "transfer"].includes(paymentMethod)) {
        next.paymentMethod = "Pilih QRIS atau Transfer Bank untuk pengaman pembayaran di muka.";
      }
      if (!paymentProofUrl) {
        next.paymentProof = "Wajib unggah foto/screenshot bukti bayar agar pesanan diproses.";
      }
    }
    if (fulfillmentType === "scheduled_pickup") {
      if (!scheduledDate) next.scheduledDate = "Pilih tanggal pengambilan.";
      if (!scheduledTime) next.scheduledTime = "Pilih jam pengambilan.";
    }
    if (fulfillmentType === "delivery" && deliveryScheduled) {
      if (!scheduledDate) next.scheduledDate = "Pilih tanggal pengantaran.";
      if (!scheduledTime) next.scheduledTime = "Pilih jam pengantaran.";
    }
    if (fulfillmentType === "delivery") {
      if (!buyerLocation && deliveryAddress.trim().length < 10) {
        next.deliveryLocation = "Klik Cek GPS / taruh pin di peta, atau isi alamat lengkap minimal 10 karakter.";
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitError("");
    const currentStore = getStoreStatus();
    setStoreStatus(currentStore);
    if (fulfillmentType === "pickup_now" && !currentStore.isOpen) {
      setSubmitError(
        `${currentStore.closedMessage} Pilih mode "Ambil Nanti (Hari & Jam)" atau "Diantar" dengan pembayaran di muka.`
      );
      return;
    }
    if (cartItems.length === 0) {
      setSubmitError("Pilih minimal 1 menu sebelum membuat pesanan.");
      return;
    }
    const unavailableItem = cartItems.find(
      (i) => !i.menu.is_available || i.menu.max_servings_available <= 0 || i.quantity > i.menu.max_servings_available
    );
    if (unavailableItem) {
      setSubmitError(
        unavailableItem.menu.max_servings_available <= 0
          ? `Stok ${unavailableItem.menu.name} sudah habis.`
          : `Stok ${unavailableItem.menu.name} hanya tersisa ${unavailableItem.menu.max_servings_available} porsi.`
      );
      return;
    }
    if (!validate()) return;

    try {
      setSubmitting(true);
      const effectivePayMethod =
        fulfillmentType === "pickup_now" && !paymentProofUrl ? null : paymentMethod;
      const result = await createOrder({
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        customer_email: customerEmail.trim(),
        notes: notes.trim(),
        fulfillment_type: fulfillmentType,
        scheduled_date: fulfillmentType === "scheduled_pickup" || (fulfillmentType === "delivery" && deliveryScheduled) ? scheduledDate : "",
        scheduled_time: fulfillmentType === "scheduled_pickup" || (fulfillmentType === "delivery" && deliveryScheduled) ? scheduledTime : "",
        delivery_address: fulfillmentType === "delivery" ? deliveryAddress.trim() : "",
        buyer_lat: fulfillmentType === "delivery" && buyerLocation ? buyerLocation.lat : null,
        buyer_lng: fulfillmentType === "delivery" && buyerLocation ? buyerLocation.lng : null,
        payment_method: effectivePayMethod,
        payment_proof_url: paymentProofUrl,
        items: cartItems.map((i) => ({ menu_id: i.menu.id, quantity: i.quantity }))
      });
      setOrderHistory((prev) => [result, ...prev.filter((r) => r.order_code !== result.order_code)].slice(0, 10));
      setCart({});
      setNotes("");
      setPaymentProofUrl("");
      setErrors({});
      setReceiptNotice({
        type: "success",
        text: `Pesanan ${result.order_code} tersimpan. Simpan PIN ${result.pickup_pin} di nota ini.`
      });
      setDrawerTab("receipts");
      loadMenus();
    } catch (err) {
      setSubmitError(
        err.response?.data?.error?.message || "Pesanan belum berhasil dikirim. Coba lagi beberapa saat lagi."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReorderFromReceipt(receipt, { cancelOld = false } = {}) {
    setReceiptNotice(null);
    if (cancelOld) {
      try {
        setBusyReceiptCode(receipt.order_code);
        const updated = await cancelOrderByBuyer(
          receipt.order_code,
          receipt.pickup_pin,
          "Revisi pesanan di keranjang"
        );
        setOrderHistory((prev) =>
          prev.map((r) => (r.order_code === receipt.order_code ? { ...r, ...updated } : r))
        );
      } catch (err) {
        setReceiptNotice({
          type: "error",
          text: err.response?.data?.error?.message || "Pesanan gagal dibatalkan untuk revisi."
        });
        setBusyReceiptCode("");
        return;
      } finally {
        setBusyReceiptCode("");
      }
    }

    const nextCart = { ...(cancelOld ? {} : cart) };
    let restoredCount = 0;
    for (const it of receipt.items || []) {
      const m = menus.find((x) => Number(x.id) === Number(it.menu_id));
      if (!m || !m.is_available || m.max_servings_available <= 0) continue;
      const mergedQty = Math.min(m.max_servings_available, (nextCart[m.id] || 0) + Number(it.quantity || 1));
      if (mergedQty > 0) {
        nextCart[m.id] = mergedQty;
        restoredCount += 1;
      }
    }
    setCart(nextCart);
    if (receipt.customer_name) setCustomerName(receipt.customer_name);
    if (receipt.customer_phone) setCustomerPhone(receipt.customer_phone);
    if (receipt.delivery_address) setDeliveryAddress(receipt.delivery_address);
    if (Number.isFinite(receipt.buyer_lat) && Number.isFinite(receipt.buyer_lng)) {
      setBuyerLocation({ lat: Number(receipt.buyer_lat), lng: Number(receipt.buyer_lng), source: "receipt" });
    }
    if (receipt.fulfillment_type) {
      const fallbackMode = !getStoreStatus().isOpen && receipt.fulfillment_type === "pickup_now"
        ? "scheduled_pickup"
        : receipt.fulfillment_type;
      setFulfillmentType(fallbackMode);
    }
    const parsedSched = parseScheduledAtParts(receipt.scheduled_at);
    if (parsedSched) {
      setScheduledDate(parsedSched.date);
      setScheduledTime(parsedSched.time);
      if (receipt.fulfillment_type === "delivery") setDeliveryScheduled(true);
    }
    const cleanNote = String(receipt.notes || "").replace(/\s*\[Dibatalkan[^\]]*\]/g, "").trim();
    if (cleanNote) setNotes(cleanNote);
    setSubmitError("");
    setErrors({});
    setDrawerTab("cart");
    if (restoredCount === 0) {
      setSubmitError("Menu dari nota sebelumnya sedang habis; pilih menu pengganti di katalog.");
    }
  }

  async function handleCancelReceipt(receipt) {
    try {
      setBusyReceiptCode(receipt.order_code);
      setReceiptNotice(null);
      const updated = await cancelOrderByBuyer(receipt.order_code, receipt.pickup_pin);
      setOrderHistory((prev) =>
        prev.map((r) => (r.order_code === receipt.order_code ? { ...r, ...updated } : r))
      );
      setReceiptNotice({
        type: "success",
        text: `Pesanan ${receipt.order_code} berhasil dibatalkan.`
      });
    } catch (err) {
      setReceiptNotice({
        type: "error",
        text: err.response?.data?.error?.message || "Gagal membatalkan pesanan."
      });
    } finally {
      setBusyReceiptCode("");
    }
  }

  async function handleRefreshReceipt(receipt) {
    if (!receipt.pickup_pin) return;
    try {
      setBusyReceiptCode(receipt.order_code);
      const latest = await lookupOrderReceipt(receipt.order_code, receipt.pickup_pin);
      setOrderHistory((prev) =>
        prev.map((r) => (r.order_code === receipt.order_code ? { ...r, ...latest } : r))
      );
    } catch {
      // keep local copy if lookup fails
    } finally {
      setBusyReceiptCode("");
    }
  }

  async function handleLookupManualReceipt(orderCode, pickupPin) {
    const found = await lookupOrderReceipt(orderCode, pickupPin);
    setOrderHistory((prev) => [found, ...prev.filter((r) => r.order_code !== found.order_code)].slice(0, 10));
    setReceiptNotice({ type: "success", text: `Nota ${found.order_code} berhasil dimuat.` });
  }

  const latestReceipt = orderHistory[0] || null;
  const showCartBar = cartCount > 0 || orderHistory.length > 0;

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      <CatalogHeader
        search={search}
        onSearch={setSearch}
        cartCount={cartCount}
        receiptCount={orderHistory.length}
        authUser={authUser}
        onOpenAccount={() => setAccountOpen(true)}
        onOpenStoreInfo={() => setStoreInfoOpen(true)}
        onOpenCart={() => {
          setDrawerTab(cartCount > 0 || orderHistory.length === 0 ? "cart" : "receipts");
          setCartOpen(true);
        }}
        onOpenReceipts={() => {
          setDrawerTab("receipts");
          setCartOpen(true);
        }}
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

      <main className="max-w-6xl mx-auto px-4 pt-5 pb-28 lg:pt-8 lg:pb-12">
        <CatalogHero
          storeStatus={storeStatus}
          storeProfile={storeProfile}
          onOpenStoreInfo={() => setStoreInfoOpen(true)}
        />

        <div className="lg:grid lg:grid-cols-[260px_1fr] lg:gap-8">
          <CatalogFilterSidebar
            categories={categories}
            filters={filters}
            onChange={setFilters}
            className="hidden lg:block self-start sticky top-24"
          />

          <section id="daftar-menu" aria-labelledby="menu-heading" className="scroll-mt-24">
            {!storeStatus.isOpen && (
              <div
                role="status"
                className="mb-4 rounded-xl bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] p-4 flex items-start gap-3"
              >
                <Clock className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
                <div className="text-sm">
                  <p className="font-semibold">Warung sedang tutup ({storeStatus.scheduleText})</p>
                  <p className="mt-0.5">
                    Anda tetap bisa memesan <strong>Pre-Order Ambil Nanti (Pilih Hari/Jam)</strong> atau <strong>Diantar</strong> dengan pembayaran lunas di muka. Jam buka langsung pukul {storeStatus.openTime} WIB.
                  </p>
                </div>
              </div>
            )}

            {promos.length > 0 && (
              <section aria-label="Promo dan Iklan Spesial" className="mb-6 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#B91C1C]">
                  <Tag className="w-4 h-4" aria-hidden="true" />
                  <span>Promo &amp; Penawaran Spesial</span>
                </div>
                <div className={`grid gap-3 ${promos.length > 1 ? "sm:grid-cols-2" : "grid-cols-1"}`}>
                  {promos.map((p) => {
                    const themeCls =
                      p.banner_color === "amber"
                        ? "bg-gradient-to-br from-[#F59E0B] to-[#B45309] text-white"
                        : p.banner_color === "emerald"
                          ? "bg-gradient-to-br from-[#10B981] to-[#047857] text-white"
                          : p.banner_color === "dark"
                            ? "bg-gradient-to-br from-[#262626] to-[#171717] text-white"
                            : "bg-gradient-to-br from-[#DC2626] to-[#991B1B] text-white";
                    const targetMenu = p.menu_id ? menus.find((m) => Number(m.id) === Number(p.menu_id)) : null;
                    const imgUrl = resolveMediaUrl(p.image_url);
                    return (
                      <div
                        key={p.id}
                        className={`rounded-2xl p-4 sm:p-5 shadow-fd-sm relative overflow-hidden flex items-center gap-4 ${themeCls}`}
                      >
                        {imgUrl && (
                          <img
                            src={imgUrl}
                            alt={p.title}
                            className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover shrink-0 bg-white/10 border border-white/20"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-xs text-[11px] font-bold tracking-wide uppercase">
                              <Tag className="w-3 h-3" aria-hidden="true" />
                              {p.badge_text || "PROMO"}
                            </span>
                            {Number(p.discount_percent) > 0 && (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-white text-[#B91C1C] text-[11px] font-extrabold">
                                HEMAT {p.discount_percent}%
                              </span>
                            )}
                          </div>
                          <h3 className="font-bold text-base sm:text-lg leading-snug">{p.title}</h3>
                          {p.subtitle && <p className="text-xs sm:text-sm text-white/90 line-clamp-2">{p.subtitle}</p>}
                          {targetMenu && (
                            <button
                              type="button"
                              disabled={!targetMenu.is_available}
                              onClick={() => {
                                if (targetMenu.is_available) {
                                  changeQty(targetMenu, 1);
                                  setSearch(targetMenu.name);
                                }
                              }}
                              className="mt-1 inline-flex min-h-[34px] px-3.5 rounded-full bg-white text-[#171717] text-xs font-bold hover:bg-white/90 disabled:opacity-60"
                            >
                              {!targetMenu.is_available
                                ? "Stok Habis"
                                : `${p.cta_text || "Pesan Sekarang"} • ${formatRupiah(targetMenu.price)}`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <div className="flex items-end justify-between mb-4">
              <h2 id="menu-heading" className="text-[22px] leading-7 font-semibold">
                Daftar Menu
              </h2>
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
                  storeClosed={!storeStatus.isOpen}
                />
              ))}
            </div>
          )}
          </section>
        </div>

        <section id="lokasi-warung" aria-label="Lokasi Warung dan Cek GPS" className="mt-8 bg-white rounded-2xl shadow-fd-sm p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold flex items-center gap-2 text-[#171717]">
                <MapPin className="w-5 h-5 text-[#DC2626]" aria-hidden="true" />
                Lokasi {storeLocation.name}
              </h2>
              <p className="text-xs sm:text-sm text-[#525252] mt-0.5">
                {storeLocation.address} • Buka {storeLocation.open_time} - {storeLocation.close_time} WIB
              </p>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#166534] text-xs font-semibold">
              Cek GPS &amp; Pesan Tanpa Akun
            </span>
          </div>

          <StoreLocationMap
            store={storeLocation}
            buyerLocation={buyerLocation}
            onSelectBuyerLocation={(loc) => {
              setBuyerLocation(loc);
              if (errors.deliveryLocation) setErrors((prev) => ({ ...prev, deliveryLocation: "" }));
            }}
            onAddressResolved={(addr) => {
              if (addr && !deliveryAddress) setDeliveryAddress(addr);
            }}
            heightClass="h-60 sm:h-72"
          />
        </section>
      </main>

      {showCartBar && !cartOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:p-0 flex gap-2 justify-end">
          {orderHistory.length > 0 && cartCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setDrawerTab("receipts");
                setCartOpen(true);
              }}
              className="min-h-[56px] px-4 rounded-full bg-white text-[#171717] border border-[#E5E5E5] shadow-fd-lg hover:bg-[#F5F5F5] flex items-center gap-2 text-sm font-semibold"
            >
              <ReceiptText className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
              Nota ({orderHistory.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setDrawerTab(cartCount > 0 ? "cart" : "receipts");
              setCartOpen(true);
            }}
            className="flex-1 lg:flex-initial lg:w-auto min-h-[56px] px-5 rounded-full bg-[#DC2626] text-white shadow-fd-lg hover:bg-[#B91C1C] flex items-center justify-between gap-6"
          >
            <span className="flex items-center gap-2 font-semibold">
              {cartCount === 0 && latestReceipt ? (
                <ReceiptText className="w-5 h-5" aria-hidden="true" />
              ) : (
                <ShoppingBag className="w-5 h-5" aria-hidden="true" />
              )}
              {cartCount === 0 && latestReceipt ? `Nota (${orderHistory.length})` : `${cartCount} item`}
            </span>
            <span className="font-bold">
              {cartCount === 0 && latestReceipt ? latestReceipt.order_code : formatRupiah(totalAmount)}
            </span>
          </button>
        </div>
      )}

      <CartDrawer
        open={cartOpen}
        onClose={closeCart}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
        storeStatus={storeStatus}
        storeLocation={storeLocation}
        cartItems={cartItems}
        onChangeQty={changeQty}
        onRemove={removeItem}
        onClearCart={clearCart}
        itemsSubtotal={itemsSubtotal}
        deliveryQuote={deliveryQuote}
        deliveryFee={deliveryFee}
        totalAmount={totalAmount}
        fulfillmentType={fulfillmentType}
        onFulfillmentType={(val) => {
          setFulfillmentType(val);
          setErrors((prev) => ({
            ...prev,
            deliveryLocation: "",
            scheduledDate: "",
            scheduledTime: "",
            paymentProof: ""
          }));
        }}
        scheduledDate={scheduledDate}
        onScheduledDate={(val) => {
          setScheduledDate(val);
          if (errors.scheduledDate) setErrors((prev) => ({ ...prev, scheduledDate: "" }));
        }}
        scheduledTime={scheduledTime}
        onScheduledTime={(val) => {
          setScheduledTime(val);
          if (errors.scheduledTime) setErrors((prev) => ({ ...prev, scheduledTime: "" }));
        }}
        deliveryScheduled={deliveryScheduled}
        onDeliveryScheduled={setDeliveryScheduled}
        buyerLocation={buyerLocation}
        onBuyerLocation={(loc) => {
          setBuyerLocation(loc);
          if (errors.deliveryLocation) setErrors((prev) => ({ ...prev, deliveryLocation: "" }));
        }}
        deliveryAddress={deliveryAddress}
        onDeliveryAddress={(val) => {
          setDeliveryAddress(val);
          if (errors.deliveryLocation) setErrors((prev) => ({ ...prev, deliveryLocation: "" }));
        }}
        paymentMethod={paymentMethod}
        onPaymentMethod={setPaymentMethod}
        paymentProofUrl={paymentProofUrl}
        onPaymentProofUrl={(val) => {
          setPaymentProofUrl(val);
          if (errors.paymentProof) setErrors((prev) => ({ ...prev, paymentProof: "" }));
        }}
        customerName={customerName}
        onCustomerName={(val) => {
          setCustomerName(val);
          if (errors.customerName) setErrors((prev) => ({ ...prev, customerName: "" }));
        }}
        customerPhone={customerPhone}
        onCustomerPhone={(val) => {
          setCustomerPhone(val);
          if (errors.customerPhone) setErrors((prev) => ({ ...prev, customerPhone: "" }));
        }}
        customerEmail={customerEmail}
        onCustomerEmail={(val) => {
          setCustomerEmail(val);
          if (errors.customerEmail) setErrors((prev) => ({ ...prev, customerEmail: "" }));
        }}
        notes={notes}
        onNotes={(val) => {
          setNotes(val);
          if (errors.notes) setErrors((prev) => ({ ...prev, notes: "" }));
        }}
        errors={errors}
        submitError={submitError}
        submitting={submitting}
        onSubmit={handleSubmit}
        receipts={orderHistory}
        busyReceiptCode={busyReceiptCode}
        receiptNotice={receiptNotice}
        onReorderReceipt={handleReorderFromReceipt}
        onCancelReceipt={handleCancelReceipt}
        onRefreshReceipt={handleRefreshReceipt}
        onLookupManualReceipt={handleLookupManualReceipt}
      />

      <AccountAuthModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        user={authUser}
        onAuthSuccess={(data) => {
          const u = data?.user || null;
          setAuthUser(u);
          if (u) {
            setCustomerName((prev) => prev || u.name || "");
            setCustomerPhone((prev) => prev || u.phone || "");
            setCustomerEmail((prev) => prev || u.email || "");
            setDeliveryAddress((prev) => prev || u.default_address || "");
            syncAccountData();
          }
        }}
        onProfileUpdated={(u) => {
          setAuthUser(u);
          if (u?.name) setCustomerName(u.name);
          if (u?.phone) setCustomerPhone(u.phone);
          if (u?.default_address) setDeliveryAddress(u.default_address);
        }}
        onLogout={() => {
          logoutAccount();
          setAuthUser(null);
        }}
      />

      <StoreInfoModal
        open={storeInfoOpen}
        onClose={() => setStoreInfoOpen(false)}
        storeStatus={storeStatus}
        storeProfile={storeProfile}
      />
    </div>
  );
}
