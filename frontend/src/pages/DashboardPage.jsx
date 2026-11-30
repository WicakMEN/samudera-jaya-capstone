import { useCallback, useEffect, useState } from "react";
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

export default function DashboardPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("kasir");
  const [menus, setMenus] = useState([]);
  const [orders, setOrders] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [days, setDays] = useState(7);
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState(null);
  const [restockPrefill, setRestockPrefill] = useState(null);

  const notify = useCallback((type, text) => setBanner({ type, text }), []);

  const refreshAll = useCallback(
    async (d = days) => {
      try {
        setRefreshing(true);
        const [m, o, ing, ana] = await Promise.all([
          fetchMenus(),
          fetchOrders(),
          fetchIngredients(),
          fetchAnalyticsSummary(d)
        ]);
        setMenus(m);
        setOrders(o);
        setIngredients(ing);
        setAnalytics(ana);
      } catch {
        setBanner({
          type: "error",
          text: "Data belum bisa dimuat dari Backend API. Pastikan server Express berjalan di port 3000, lalu tekan Muat Ulang Data."
        });
      } finally {
        setLoading(false);
        setAnalyticsLoading(false);
        setRefreshing(false);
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
    try {
      setAnalyticsLoading(true);
      setAnalytics(await fetchAnalyticsSummary(d));
    } catch {
      notify("error", "Data analitik belum bisa dimuat. Coba lagi.");
    } finally {
      setAnalyticsLoading(false);
    }
  }

  const lowStockAlerts = ingredients.filter((i) => i.is_low_stock);
  const counts = {
    pending: orders.filter((o) => o.status === "Menunggu Konfirmasi").length,
    low: lowStockAlerts.length
  };

  const goManualRestock = (prefill) => {
    setActiveTab("inventaris");
    setRestockPrefill(prefill ? { ...prefill, nonce: Date.now() } : { nonce: Date.now() });
  };

  return (
    <DashboardShell
      activeTab={activeTab}
      onChangeTab={setActiveTab}
      counts={counts}
      lowStockAlerts={lowStockAlerts}
      banner={banner}
      onDismissBanner={() => setBanner(null)}
      onRefresh={() => refreshAll()}
      refreshing={refreshing}
      onLogout={() => {
        logoutAdmin();
        navigate("/login", { replace: true });
      }}
    >
      {activeTab === "kasir" && (
        <CashierTab menus={menus} orders={orders} loading={loading} notify={notify} refresh={refreshAll} />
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
          days={days}
          onChangeDays={changeDays}
          onGoCashier={() => setActiveTab("kasir")}
          onRestockNow={(r) => goManualRestock({ ingredientId: r.ingredient_id, quantity: r.recommended_buy_qty })}
        />
      )}
    </DashboardShell>
  );
}
