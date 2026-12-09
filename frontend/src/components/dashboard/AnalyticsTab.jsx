import { useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertCircle, Download, FileText, RotateCcw } from "lucide-react";
import { downloadReport, downloadSalesReport } from "../../services/api";
import { formatRupiah, formatShortDate, getStockStatus } from "../../utils/format";
import StatusChip from "../ui/StatusChip";
import DatePickerField from "../ui/DatePickerField";

const PRESETS = [
  { id: 1, label: "Hari Ini" },
  { id: 7, label: "7 Hari" },
  { id: 14, label: "14 Hari" },
  { id: 30, label: "30 Hari" },
  { id: "all", label: "Semua" }
];

function TrendTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-xl bg-[#171717] text-white text-xs p-2.5 shadow-fd-md">
      <p className="font-semibold mb-0.5">{formatShortDate(label)}</p>
      <p>Omzet {formatRupiah(d.revenue)}</p>
      <p>{d.orders} pesanan</p>
    </div>
  );
}

export default function AnalyticsTab({
  analytics,
  loading,
  error,
  filter = { days: 7, startDate: "", endDate: "" },
  onChangeFilter,
  onRetry,
  onGoCashier,
  onRestockNow,
  notify
}) {
  const [exporting, setExporting] = useState("");
  const { days = 7, startDate = "", endDate = "" } = filter;
  const isCustomRange = Boolean(startDate || endDate);

  const dailyTrend = Array.isArray(analytics?.daily_sales_trend) ? analytics.daily_sales_trend : [];
  const topMenus = Array.isArray(analytics?.top_menus) ? analytics.top_menus : [];
  const recommendations = Array.isArray(analytics?.restock_recommendations) ? analytics.restock_recommendations : [];
  const empty =
    !analytics ||
    analytics.is_empty ||
    (Number(analytics.total_orders || 0) === 0 && dailyTrend.length === 0);
  const top = topMenus[0];
  const onlineCh = analytics?.channel_breakdown?.online_katalog || { orders: 0, revenue: 0 };
  const offlineCh = analytics?.channel_breakdown?.offline_kasir || { orders: 0, revenue: 0 };

  function selectPreset(presetDays) {
    onChangeFilter?.({ days: presetDays, startDate: "", endDate: "" });
  }

  function updateDateBound(field, val) {
    const next = { ...filter, [field]: val };
    if (next.startDate && next.endDate && next.startDate > next.endDate) {
      notify?.("error", "Tanggal mulai tidak boleh lebih besar dari tanggal akhir.");
      return;
    }
    onChangeFilter?.(next);
  }

  async function handleExport(format, reportType = "sales") {
    if (startDate && endDate && startDate > endDate) {
      notify?.("error", "Tanggal mulai ekspor tidak boleh lebih besar dari tanggal akhir.");
      return;
    }
    try {
      setExporting(`${reportType}-${format}`);
      if (reportType === "sales") {
        await downloadSalesReport(format, {
          startDate: startDate || undefined,
          endDate: endDate || undefined
        });
      } else {
        await downloadReport({
          type: reportType,
          format,
          days: isCustomRange ? undefined : days,
          startDate: startDate || undefined,
          endDate: endDate || undefined
        });
      }
      notify?.("success", `Laporan (${format.toUpperCase()}) berhasil diunduh.`);
    } catch (err) {
      notify?.("error", err.response?.data?.error?.message || `Gagal mengunduh laporan ${format.toUpperCase()}.`);
    } finally {
      setExporting("");
    }
  }

  const periodDescription = isCustomRange
    ? `${startDate || "Awal"} s.d. ${endDate || "Sekarang"}`
    : days === "all"
      ? "seluruh riwayat"
      : days === 1
        ? "hari ini"
        : `${days} hari terakhir`;

  return (
    <div className="space-y-6">
      <div data-tour="analytics-overview" className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Analitik penjualan dan rekomendasi stok</h2>
          <p className="text-sm text-[#525252]">
            Menampilkan data transaksi selesai ({periodDescription}) & rumus ROP berbasis pemakaian.
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Rentang waktu cepat">
          {PRESETS.map((p) => {
            const active = !isCustomRange && days === p.id;
            return (
              <button
                key={String(p.id)}
                type="button"
                onClick={() => selectPreset(p.id)}
                aria-pressed={active}
                className={`min-h-[42px] px-4 rounded-full text-sm font-medium ${
                  active ? "bg-[#DC2626] text-white hover:bg-[#B91C1C]" : "bg-[#F5F5F5] text-[#171717] hover:bg-[#E5E5E5]"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-fd-sm p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <DatePickerField
            label="Dari tanggal"
            value={startDate}
            maxDate={endDate || undefined}
            onChange={(val) => updateDateBound("startDate", val)}
            className="w-44"
          />
          <DatePickerField
            label="Sampai tanggal"
            value={endDate}
            minDate={startDate || undefined}
            onChange={(val) => updateDateBound("endDate", val)}
            className="w-44"
          />
          {isCustomRange && (
            <button
              type="button"
              onClick={() => selectPreset(7)}
              className="min-h-[42px] px-3 rounded-xl border border-[#E5E5E5] text-xs font-medium text-[#525252] hover:bg-[#F5F5F5] inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExport("csv", "sales")}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5] disabled:opacity-50"
          >
            <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            {exporting === "sales-csv" ? "Mengunduh..." : "Penjualan CSV"}
          </button>
          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExport("pdf", "sales")}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5] disabled:opacity-50"
          >
            <FileText className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            {exporting === "sales-pdf" ? "Menyiapkan..." : "Penjualan PDF"}
          </button>
          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExport("pdf", "analytics")}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#171717] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#262626] disabled:opacity-50"
          >
            <FileText className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            {exporting === "analytics-pdf" ? "Menyiapkan..." : "Ringkasan Analitik PDF"}
          </button>
          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExport("pdf", "low_stock")}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#DC2626] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#B91C1C] disabled:opacity-50"
          >
            <FileText className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            {exporting === "low_stock-pdf" ? "Menyiapkan..." : "Stok Kurang PDF"}
          </button>
        </div>
      </div>

      {loading ? (
        <div role="status">
          <p className="text-sm text-[#525252] mb-2">Memuat data analitik...</p>
          <div className="grid gap-4 md:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 rounded-xl bg-[#F5F5F5] animate-pulse" />
            ))}
          </div>
        </div>
      ) : error && !analytics ? (
        <div role="alert" className="bg-white rounded-xl shadow-fd-sm p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 mx-auto text-[#B91C1C]" aria-hidden="true" />
          <p className="font-semibold">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[44px] px-6 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C]"
            >
              Coba Lagi
            </button>
          )}
        </div>
      ) : empty ? (
        <div className="bg-white rounded-xl shadow-fd-sm p-8 text-center space-y-3">
          <p className="font-semibold">Belum ada transaksi selesai pada rentang {periodDescription}</p>
          <p className="text-sm text-[#525252]">
            Ubah rentang tanggal di atas atau selesaikan pesanan di Kasir agar grafik tren & rekomendasi muncul otomatis.
          </p>
          <button
            type="button"
            onClick={onGoCashier}
            className="min-h-[44px] px-6 rounded-full bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C]"
          >
            Buka Kasir & Antrean
          </button>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="bg-white rounded-xl shadow-fd-sm p-5">
              <p className="text-sm text-[#525252]">Total omzet</p>
              <p className="text-2xl font-bold mt-1">{formatRupiah(analytics.total_revenue)}</p>
              <p className="text-xs text-[#525252] mt-1">
                Rata-rata {formatRupiah(analytics.avg_order_value || 0)} / transaksi
              </p>
            </div>
            <div className="bg-white rounded-xl shadow-fd-sm p-5">
              <p className="text-sm text-[#525252]">Transaksi selesai</p>
              <p className="text-2xl font-bold mt-1">{analytics.total_orders}</p>
              <p className="text-xs text-[#525252] mt-1">
                {analytics.active_sales_days || dailyTrend.length} hari aktif berjualan
              </p>
            </div>
            <div className="bg-white rounded-xl shadow-fd-sm p-5">
              <p className="text-sm text-[#525252]">Kanal penjualan</p>
              <p className="text-sm font-semibold mt-1.5">
                Online: {onlineCh.orders} ({formatRupiah(onlineCh.revenue)})
              </p>
              <p className="text-sm font-semibold text-[#525252]">
                Kasir: {offlineCh.orders} ({formatRupiah(offlineCh.revenue)})
              </p>
            </div>
            <div className="bg-white rounded-xl shadow-fd-sm p-5">
              <p className="text-sm text-[#525252]">Menu terlaris</p>
              <p className="text-lg font-bold mt-1 text-[#B91C1C]">{top ? `${top.name} (${top.total_sold} porsi)` : "-"}</p>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-5">
            <section aria-labelledby="trend-title" className="bg-white rounded-xl shadow-fd-sm p-5 xl:col-span-3">
              <h3 id="trend-title" className="text-base font-semibold mb-3">
                Bagaimana tren omzet harian?
              </h3>
              {dailyTrend.length === 0 ? (
                <p className="text-sm text-[#525252] rounded-xl border border-dashed border-[#E5E5E5] p-6 text-center">
                  Belum ada titik data harian pada rentang {periodDescription}.
                </p>
              ) : (
                <div className="h-64" role="img" aria-label="Grafik area omzet harian">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={dailyTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#DC2626" stopOpacity={0.25} />
                          <stop offset="100%" stopColor="#DC2626" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="#F5F5F5" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={formatShortDate} tick={{ fontSize: 12, fill: "#525252" }} tickLine={false} axisLine={{ stroke: "#E5E5E5" }} />
                      <YAxis
                        tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}rb` : v)}
                        tick={{ fontSize: 12, fill: "#525252" }}
                        tickLine={false}
                        axisLine={false}
                        width={44}
                      />
                      <Tooltip content={<TrendTooltip />} />
                      <Area type="monotone" dataKey="revenue" stroke="#DC2626" strokeWidth={2} fill="url(#revFill)" dot={{ r: 4, fill: "#DC2626" }} activeDot={{ r: 6 }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section aria-labelledby="top-title" className="bg-white rounded-xl shadow-fd-sm p-5 xl:col-span-2">
              <h3 id="top-title" className="text-base font-semibold mb-3">
                Menu apa yang paling banyak terjual?
              </h3>
              {topMenus.length === 0 ? (
                <p className="text-sm text-[#525252] rounded-xl border border-dashed border-[#E5E5E5] p-6 text-center">
                  Belum ada rincian menu terjual pada rentang {periodDescription}.
                </p>
              ) : (
                <div className="h-64" role="img" aria-label="Grafik batang menu terlaris">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topMenus} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="#F5F5F5" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#525252" }} tickLine={false} axisLine={{ stroke: "#E5E5E5" }} />
                      <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: "#171717" }} tickLine={false} axisLine={false} />
                      <Tooltip formatter={(v) => [`${v} porsi`, "Terjual"]} cursor={{ fill: "#FAFAFA" }} />
                      <Bar dataKey="total_sold" fill="#EA580C" radius={[0, 6, 6, 0]} barSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {!loading && analytics && (
        <section
          data-tour="analytics-rop"
          aria-labelledby="rec-title"
          className="bg-white rounded-xl shadow-fd-sm p-5 space-y-3"
        >
          <div>
            <h3 id="rec-title" className="text-base font-semibold">
              Bahan apa yang perlu dibeli berikutnya?
            </h3>
            <p className="text-sm text-[#525252]">Bahan yang stoknya sudah di batas ROP atau di bawahnya.</p>
          </div>
          {recommendations.length === 0 ? (
            <p className="rounded-xl bg-[#DCFCE7] text-[#166534] text-sm font-medium p-4">
              Semua stok bahan baku berada di atas batas ROP. Belum perlu belanja.
            </p>
          ) : (
            <ul className="divide-y divide-[#F5F5F5]">
              {recommendations.map((r) => {
                const isOut = getStockStatus(r).key === "out";
                return (
                  <li key={r.ingredient_id} className="py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="flex-1 min-w-[180px]">
                      <p className="font-semibold text-sm">{r.name}</p>
                      <p className="text-xs text-[#525252]">
                        Sisa {r.current_stock.toLocaleString("id-ID")} / ROP {r.rop.toLocaleString("id-ID")} {r.unit}
                        {typeof r.avg_daily_usage === "number" && r.avg_daily_usage > 0
                          ? ` • Pakai ~${r.avg_daily_usage.toLocaleString("id-ID")} ${r.unit}/hari`
                          : ""}
                        {typeof r.days_of_supply === "number" ? ` (cukup ${r.days_of_supply} hari)` : ""}
                      </p>
                    </div>
                    <p className="text-sm">
                      Beli sekitar <span className="font-bold">{r.recommended_buy_qty.toLocaleString("id-ID")} {r.unit}</span>
                    </p>
                    <div className="flex items-center gap-1.5">
                      {isOut && <StatusChip tone="critical">Habis</StatusChip>}
                      <StatusChip tone={r.priority === "high" ? "error" : "warning"}>
                        Prioritas {r.priority === "high" ? "Tinggi" : "Sedang"}
                      </StatusChip>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRestockNow(r)}
                      className="min-h-[44px] px-4 rounded-xl border-[1.5px] border-[#DC2626] text-[#DC2626] text-sm font-semibold hover:bg-[#FEF2F2]"
                    >
                      Restock Sekarang
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
