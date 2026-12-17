import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  fetchMenus,
  fetchAdminPromos,
  fetchRecipes,
  fetchOrders,
  fetchIngredients,
  fetchStockLogs,
  fetchAnalyticsSummary,
  logoutAdmin
} from "../services/api";
import DashboardShell from "../components/dashboard/DashboardShell";
import CashierTab from "../components/dashboard/CashierTab";
import MenuTab from "../components/dashboard/MenuTab";
import InventoryTab from "../components/dashboard/InventoryTab";
import AiRestockTab from "../components/dashboard/AiRestockTab";
import IntegrationsTab from "../components/dashboard/IntegrationsTab";
import OnboardingTour, { TOUR_STORAGE_KEY } from "../components/dashboard/OnboardingTour";

const AnalyticsTab = lazy(() => import("../components/dashboard/AnalyticsTab"));

export default function DashboardPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("kasir");
  const [menus, setMenus] = useState([]);
  const [promos, setPromos] = useState([]);
  const [recipes, setRecipes] = useState({});
  const [orders, setOrders] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [stockLogs, setStockLogs] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState("");
  const [analyticsFilter, setAnalyticsFilter] = useState({ days: 7, startDate: "", endDate: "" });
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState(null);
  const [restockPrefill, setRestockPrefill] = useState(null);
  const [tourOpen, setTourOpen] = useState(() => {
    try {
      return localStorage.getItem(TOUR_STORAGE_KEY) !== "true";
    } catch {
      return false;
    }
  });
  const refreshSeqRef = useRef(0);
  const analyticsSeqRef = useRef(0);

  const notify = useCallback((type, text) => setBanner({ type, text }), []);

  const refreshAll = useCallback(
    async (filterOverride = analyticsFilter) => {
      const seq = ++refreshSeqRef.current;
      try {
        setRefreshing(true);
        const [mRes, pRes, recRes, oRes, ingRes, logRes, anaRes] = await Promise.allSettled([
          fetchMenus(),
          fetchAdminPromos(),
          fetchRecipes(),
          fetchOrders(),
          fetchIngredients(),
          fetchStockLogs(30),
          fetchAnalyticsSummary(filterOverride)
        ]);
        if (seq !== refreshSeqRef.current) return;

        if (mRes.status === "fulfilled" && Array.isArray(mRes.value)) setMenus(mRes.value);
        if (pRes.status === "fulfilled" && Array.isArray(pRes.value)) setPromos(pRes.value);
        if (recRes.status === "fulfilled" && recRes.value) setRecipes(recRes.value);
        if (oRes.status === "fulfilled" && Array.isArray(oRes.value)) setOrders(oRes.value);
        if (ingRes.status === "fulfilled" && Array.isArray(ingRes.value)) setIngredients(ingRes.value);
        if (logRes.status === "fulfilled" && Array.isArray(logRes.value)) setStockLogs(logRes.value);

        if (anaRes.status === "fulfilled" && anaRes.value) {
          setAnalytics(anaRes.value);
          setAnalyticsError("");
        } else if (anaRes.status === "rejected") {
          setAnalyticsError("Data analitik belum bisa dimuat. Periksa koneksi backend lalu coba lagi.");
        }

        const coreFailed =
          mRes.status === "rejected" && oRes.status === "rejected" && ingRes.status === "rejected";
        if (coreFailed || oRes.status === "rejected") {
          setBanner({
            type: "error",
            text: "Sebagian data belum bisa dimuat dari Backend API. Pastikan server Express berjalan di port 3000, lalu tekan Muat Ulang Data."
          });
        }
      } finally {
        if (seq === refreshSeqRef.current) {
          setLoading(false);
          setAnalyticsLoading(false);
          setRefreshing(false);
        }
      }
    },
    [analyticsFilter]
  );

  useEffect(() => {
    refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function changeAnalyticsFilter(nextFilter) {
    const merged = typeof nextFilter === "object" && nextFilter !== null
      ? nextFilter
      : { days: nextFilter, startDate: "", endDate: "" };
    setAnalyticsFilter(merged);
    if (merged.startDate && merged.endDate && merged.startDate > merged.endDate) {
      notify("error", "Tanggal mulai tidak boleh lebih besar dari tanggal akhir.");
      return;
    }
    const seq = ++analyticsSeqRef.current;
    try {
      setAnalyticsLoading(true);
      setAnalyticsError("");
      const data = await fetchAnalyticsSummary(merged);
      if (seq === analyticsSeqRef.current) setAnalytics(data);
    } catch (err) {
      if (seq === analyticsSeqRef.current) {
        const msg = err.response?.data?.error?.message || "Data analitik belum bisa dimuat. Coba lagi.";
        setAnalyticsError(msg);
        notify("error", msg);
      }
    } finally {
      if (seq === analyticsSeqRef.current) setAnalyticsLoading(false);
    }
  }

  const handleLocalOrderStatus = useCallback((orderId, nextStatus) => {
    setOrders((prev) => prev.map((o) => (o.order_id === orderId ? { ...o, status: nextStatus } : o)));
  }, []);

  const lowStockAlerts = ingredients.filter((i) => i.is_low_stock);
  const counts = {
    pending: orders.filter((o) => o.status === "Menunggu Konfirmasi").length,
    low: lowStockAlerts.length
  };

  const goManualRestock = (prefill) => {
    setActiveTab("inventaris");
    setRestockPrefill(prefill ? { ...prefill, nonce: Date.now() } : { nonce: Date.now() });
  };

  const markTourSeen = useCallback(() => {
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, "true");
    } catch {
      // Ignore storage errors in restricted browsing modes
    }
  }, []);

  const closeTour = useCallback(() => {
    markTourSeen();
    setTourOpen(false);
  }, [markTourSeen]);

  const completeTour = useCallback(() => {
    markTourSeen();
    setTourOpen(false);
    setActiveTab("kasir");
  }, [markTourSeen]);

  return (
    <div className="ui-sans-only">
      <DashboardShell
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        counts={counts}
        lowStockAlerts={lowStockAlerts}
        banner={banner}
        onDismissBanner={() => setBanner(null)}
        onRefresh={() => refreshAll()}
        refreshing={refreshing}
        onOpenGuide={() => setTourOpen(true)}
        onLogout={() => {
          logoutAdmin();
          navigate("/login", { replace: true });
        }}
      >
      {activeTab === "kasir" && (
        <CashierTab
          menus={menus}
          orders={orders}
          loading={loading}
          notify={notify}
          refresh={refreshAll}
          onOrderStatusLocal={handleLocalOrderStatus}
          onGoInventory={() => setActiveTab("inventaris")}
        />
      )}
      {activeTab === "menu" && (
        <MenuTab
          menus={menus}
          promos={promos}
          ingredients={ingredients}
          recipes={recipes}
          loading={loading}
          notify={notify}
          refresh={refreshAll}
        />
      )}
      {activeTab === "inventaris" && (
        <InventoryTab
          ingredients={ingredients}
          stockLogs={stockLogs}
          loading={loading}
          notify={notify}
          refresh={refreshAll}
          prefill={restockPrefill}
        />
      )}
      {activeTab === "ai-restock" && (
        <AiRestockTab
          menus={menus}
          promos={promos}
          ingredients={ingredients}
          orders={orders}
          recipes={recipes}
          analytics={analytics}
          recommendations={analytics?.restock_recommendations || []}
          stockLogs={stockLogs}
          notify={notify}
          refresh={refreshAll}
          onSwitchToManualRestock={() => goManualRestock()}
        />
      )}
      {activeTab === "analitik" && (
        <Suspense
          fallback={
            <div className="grid gap-4 md:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-24 rounded-xl bg-[#F5F5F5] animate-pulse" />
              ))}
            </div>
          }
        >
          <AnalyticsTab
            analytics={analytics}
            loading={analyticsLoading}
            error={analyticsError}
            filter={analyticsFilter}
            onChangeFilter={changeAnalyticsFilter}
            onRetry={() => changeAnalyticsFilter(analyticsFilter)}
            onGoCashier={() => setActiveTab("kasir")}
            onRestockNow={(r) => goManualRestock({ ingredientId: r.ingredient_id, quantity: r.recommended_buy_qty })}
            notify={notify}
          />
        </Suspense>
      )}
      {activeTab === "integrasi" && <IntegrationsTab notify={notify} />}
      </DashboardShell>
      <OnboardingTour open={tourOpen} onClose={closeTour} onComplete={completeTour} onSelectTab={setActiveTab} />
    </div>
  );
}
