import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ShoppingCart,
  Package,
  Bot,
  BarChart3,
  UtensilsCrossed,
  Mail,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Store,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  BookOpen,
  X
} from "lucide-react";
import BrandWordmark from "../ui/BrandWordmark";
import { getStockStatus } from "../../utils/format";

export const NAV_GROUPS = [
  {
    label: "Operasional",
    items: [
      { id: "kasir", label: "Kasir & Antrean", short: "Kasir", icon: ShoppingCart, badge: "pending", tone: "amber" },
      { id: "menu", label: "Menu & Promo", short: "Menu", icon: UtensilsCrossed },
      { id: "inventaris", label: "Inventaris & ROP", short: "Stok", icon: Package, badge: "low", tone: "red" }
    ]
  },
  {
    label: "AI & Laporan",
    items: [
      { id: "ai-restock", label: "Asisten AI Cerdas", short: "AI", icon: Bot },
      { id: "analitik", label: "Analitik & Laporan", short: "Analitik", icon: BarChart3 },
      { id: "integrasi", label: "Email & Integrasi", short: "Email", icon: Mail }
    ]
  }
];

function Badge({ count, tone }) {
  if (!count) return null;
  const cls = tone === "red" ? "bg-[#B91C1C] text-white" : "bg-[#B45309] text-white";
  return (
    <span
      className={`min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold flex items-center justify-center ${cls}`}
      aria-label={`${count} perlu perhatian`}
    >
      {count}
    </span>
  );
}

export default function DashboardShell({
  activeTab,
  onChangeTab,
  counts,
  lowStockAlerts,
  banner,
  onDismissBanner,
  onRefresh,
  refreshing,
  onOpenGuide,
  onLogout,
  children
}) {
  const [collapsed, setCollapsed] = useState(false);
  const mainRef = useRef(null);

  useEffect(() => {
    mainRef.current?.focus({ preventScroll: true });
  }, [activeTab]);

  const countFor = (item) => (item.badge === "pending" ? counts.pending : item.badge === "low" ? counts.low : 0);
  const outOfStock = lowStockAlerts.filter((a) => getStockStatus(a).key === "out");
  const thinStock = lowStockAlerts.filter((a) => getStockStatus(a).key !== "out");
  const formatAlertItem = (a) => `${a.name} (${a.current_stock ?? a.remaining_stock ?? 0} ${a.unit})`;

  return (
    <div className="min-h-screen bg-[#FAFAFA] lg:flex">
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white border-r border-[#E5E5E5] sticky top-0 h-screen ${
          collapsed ? "w-[76px]" : "w-64"
        }`}
        aria-label="Navigasi dashboard"
      >
        <div className={`flex items-center ${collapsed ? "justify-center py-5" : "justify-between px-5 py-5"}`}>
          {!collapsed && <BrandWordmark subtitle="Pemilik & Kasir" size="sm" />}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            className="w-11 h-11 rounded-xl flex items-center justify-center text-[#525252] hover:bg-[#F5F5F5]"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-5 h-5" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3">
          <div data-tour="nav-all" className="space-y-5 rounded-xl py-1">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                {!collapsed && <p className="px-3 mb-1 text-xs font-medium text-[#525252]">{group.label}</p>}
                <ul className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    const count = countFor(item);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          data-tour={`nav-${item.id}`}
                          onClick={() => onChangeTab(item.id)}
                          aria-current={active ? "page" : undefined}
                          aria-label={collapsed ? item.label : undefined}
                          title={collapsed ? item.label : undefined}
                          className={`relative w-full min-h-[44px] rounded-xl flex items-center gap-3 text-sm ${
                            collapsed ? "justify-center" : "px-3"
                          } ${
                            active
                              ? "bg-[#FEF2F2] text-[#B91C1C] font-semibold"
                              : "text-[#171717] hover:bg-[#F5F5F5] active:bg-[#E5E5E5]"
                          }`}
                        >
                          {active && (
                            <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[#DC2626]" aria-hidden="true" />
                          )}
                          <Icon className="w-5 h-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          {!collapsed && <span className="flex-1 text-left">{item.label}</span>}
                          {!collapsed && <Badge count={count} tone={item.tone} />}
                          {collapsed && count > 0 && (
                            <span className="absolute top-1 right-2 w-2.5 h-2.5 rounded-full bg-[#B91C1C]" aria-hidden="true" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </nav>

        <div className="p-3 border-t border-[#F5F5F5] space-y-1">
          <button
            type="button"
            onClick={onOpenGuide}
            aria-label={collapsed ? "Buka panduan penggunaan" : undefined}
            title={collapsed ? "Panduan" : undefined}
            className={`w-full min-h-[44px] rounded-xl flex items-center gap-3 text-sm text-[#171717] hover:bg-[#F5F5F5] ${
              collapsed ? "justify-center" : "px-3"
            }`}
          >
            <BookOpen className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            {!collapsed && "Panduan"}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label={collapsed ? "Muat ulang data" : undefined}
            title={collapsed ? "Muat ulang data" : undefined}
            className={`w-full min-h-[44px] rounded-xl flex items-center gap-3 text-sm text-[#171717] hover:bg-[#F5F5F5] disabled:opacity-40 ${
              collapsed ? "justify-center" : "px-3"
            }`}
          >
            <RefreshCw className={`w-5 h-5 ${refreshing ? "motion-safe:animate-spin" : ""}`} strokeWidth={1.75} aria-hidden="true" />
            {!collapsed && "Muat Ulang Data"}
          </button>
          <Link
            to="/"
            aria-label={collapsed ? "Katalog Publik" : undefined}
            title={collapsed ? "Katalog Publik" : undefined}
            className={`w-full min-h-[44px] rounded-xl flex items-center gap-3 text-sm text-[#171717] hover:bg-[#F5F5F5] ${
              collapsed ? "justify-center" : "px-3"
            }`}
          >
            <Store className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            {!collapsed && "Katalog Publik"}
          </Link>
          <button
            type="button"
            onClick={onLogout}
            aria-label={collapsed ? "Keluar" : undefined}
            title={collapsed ? "Keluar" : undefined}
            className={`w-full min-h-[44px] rounded-xl flex items-center gap-3 text-sm text-[#B91C1C] hover:bg-[#FEF2F2] ${
              collapsed ? "justify-center" : "px-3"
            }`}
          >
            <LogOut className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            {!collapsed && "Keluar"}
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="lg:hidden sticky top-0 z-30 bg-white shadow-fd-sm px-4 py-2.5 flex items-center justify-between gap-2">
          <BrandWordmark subtitle="Dashboard" size="sm" />
          <div className="flex items-center">
            <button
              type="button"
              onClick={onOpenGuide}
              aria-label="Buka panduan penggunaan"
              className="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-[#F5F5F5]"
            >
              <BookOpen className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Muat ulang data"
              className="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-[#F5F5F5] disabled:opacity-40"
            >
              <RefreshCw className={`w-5 h-5 ${refreshing ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
            </button>
            <Link to="/" aria-label="Katalog Publik" className="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-[#F5F5F5]">
              <Store className="w-5 h-5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Keluar"
              className="w-11 h-11 rounded-xl flex items-center justify-center text-[#B91C1C] hover:bg-[#FEF2F2]"
            >
              <LogOut className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main ref={mainRef} tabIndex={-1} className="px-4 py-5 lg:px-8 lg:py-8 pb-28 lg:pb-10 space-y-5 max-w-[1200px] focus:outline-none">
          {lowStockAlerts.length > 0 && (
            <div role="alert" className="rounded-xl bg-[#FEE2E2] text-[#B91C1C] p-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-sm space-y-0.5">
                  <p className="font-bold">
                    {outOfStock.length > 0
                      ? "Ada bahan baku yang habis dan perlu segera di-restock"
                      : "Stok menipis, sudah sampai batas ROP atau di bawahnya"}
                  </p>
                  {outOfStock.length > 0 && (
                    <p>
                      <span className="font-semibold">Habis (0):</span> {outOfStock.map(formatAlertItem).join(", ")}.
                    </p>
                  )}
                  {thinStock.length > 0 && (
                    <p>
                      <span className="font-semibold">Stok tipis:</span> {thinStock.map(formatAlertItem).join(", ")}.
                    </p>
                  )}
                </div>
              </div>
              {activeTab !== "inventaris" && (
                <button
                  type="button"
                  onClick={() => onChangeTab("inventaris")}
                  className="min-h-[44px] px-4 rounded-xl bg-white text-[#B91C1C] text-sm font-semibold hover:bg-[#FEF2F2] shrink-0"
                >
                  Buka Inventaris
                </button>
              )}
            </div>
          )}

          {banner && (
            <div
              role={banner.type === "error" ? "alert" : "status"}
              className={`rounded-xl p-3.5 text-sm flex items-start gap-2 ${
                banner.type === "error" ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#DCFCE7] text-[#166534]"
              }`}
            >
              {banner.type === "error" ? (
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              )}
              <span className="flex-1">{banner.text}</span>
              <button
                type="button"
                onClick={onDismissBanner}
                aria-label="Tutup pesan"
                className="w-8 h-8 -my-1 -mr-1 rounded-lg flex items-center justify-center hover:bg-black/5"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {children}
        </main>
      </div>

      <nav
        aria-label="Navigasi dashboard"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5E5E5] shadow-fd-lg pb-[env(safe-area-inset-bottom)]"
      >
        <ul data-tour="nav-all" className="flex overflow-x-auto no-scrollbar">
          {NAV_GROUPS.flatMap((g) => g.items).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const count = countFor(item);
            return (
              <li key={item.id} className="flex-1 min-w-[60px]">
                <button
                  type="button"
                  data-tour={`nav-${item.id}`}
                  onClick={() => onChangeTab(item.id)}
                  aria-current={active ? "page" : undefined}
                  aria-label={count ? `${item.label}, ${count} perlu perhatian` : item.label}
                  className={`relative w-full min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-xs ${
                    active ? "text-[#B91C1C] font-semibold" : "text-[#525252] hover:bg-[#F5F5F5]"
                  }`}
                >
                  {active && <span className="absolute top-0 inset-x-4 h-[3px] rounded-b-full bg-[#DC2626]" aria-hidden="true" />}
                  <span className="relative">
                    <Icon className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                    {count > 0 && (
                      <span
                        className={`absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold text-white flex items-center justify-center ${
                          item.tone === "red" ? "bg-[#B91C1C]" : "bg-[#B45309]"
                        }`}
                        aria-hidden="true"
                      >
                        {count}
                      </span>
                    )}
                  </span>
                  {item.short}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
