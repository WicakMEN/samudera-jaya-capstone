import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  fetchMenus,
  fetchOrders,
  fetchIngredients,
  fetchAnalyticsSummary,
  logoutAdmin
} from "../services/api";
import DashboardShell from "../components/dashboard/DashboardShell";
import CashierTab from "../components/dashboard/CashierTab";
import InventoryTab from "../components/dashboard/InventoryTab";
import AiRestockTab from "../components/dashboard/AiRestockTab";
import AnalyticsTab from "../components/dashboard/AnalyticsTab";
import OnboardingTour, { TOUR_STORAGE_KEY } from "../components/dashboard/OnboardingTour";

export default function DashboardPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("kasir");
  const [menus, setMenus] = useState([]);
  const [orders, setOrders] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState("");
  const [days, setDays] = useState(7);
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
    async (d = days) => {
      const seq = ++refreshSeqRef.current;
      try {
        setRefreshing(true);
        const [mRes, oRes, ingRes, anaRes] = await Promise.allSettled([
          fetchMenus(),
          fetchOrders(),
          fetchIngredients(),
          fetchAnalyticsSummary(d)
        ]);
        if (seq !== refreshSeqRef.current) return;

        if (mRes.status === "fulfilled" && Array.isArray(mRes.value)) setMenus(mRes.value);
        if (oRes.status === "fulfilled" && Array.isArray(oRes.value)) setOrders(oRes.value);
        if (ingRes.status === "fulfilled" && Array.isArray(ingRes.value)) setIngredients(ingRes.value);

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
    [days]
  );

  useEffect(() => {
    refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function changeDays(d) {
    setDays(d);
    const seq = ++analyticsSeqRef.current;
    try {
      setAnalyticsLoading(true);
      setAnalyticsError("");
      const data = await fetchAnalyticsSummary(d);
      if (seq === analyticsSeqRef.current) setAnalytics(data);
    } catch {
      if (seq === analyticsSeqRef.current) {
        setAnalyticsError("Data analitik belum bisa dimuat. Coba lagi.");
        notify("error", "Data analitik belum bisa dimuat. Coba lagi.");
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

  const finishTour = useCallback(() => {
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, "true");
    } catch {
      // Ignore storage errors in restricted browsing modes
    }
    setTourOpen(false);
  }, []);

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
      {activeTab === "inventaris" && (
        <InventoryTab
          ingredients={ingredients}
          loading={loading}
          notify={notify}
          refresh={refreshAll}
          prefill={restockPrefill}
        />
      )}
      {activeTab === "ai-restock" && (
        <AiRestockTab
          ingredients={ingredients}
          notify={notify}
          refresh={refreshAll}
          onSwitchToManualRestock={() => goManualRestock()}
        />
      )}
      {activeTab === "analitik" && (
        <AnalyticsTab
          analytics={analytics}
          loading={analyticsLoading}
          error={analyticsError}
          days={days}
          onChangeDays={changeDays}
          onRetry={() => changeDays(days)}
          onGoCashier={() => setActiveTab("kasir")}
          onRestockNow={(r) => goManualRestock({ ingredientId: r.ingredient_id, quantity: r.recommended_buy_qty })}
        />
      )}
      </DashboardShell>
      <OnboardingTour open={tourOpen} onClose={finishTour} onComplete={finishTour} onSelectTab={setActiveTab} />
    </div>
  );
}
