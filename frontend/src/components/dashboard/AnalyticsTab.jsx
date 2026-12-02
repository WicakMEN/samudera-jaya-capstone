import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertCircle, Download } from "lucide-react";
import { getExportCsvUrl } from "../../services/api";
import { formatRupiah, formatShortDate, getStockStatus } from "../../utils/format";
import StatusChip from "../ui/StatusChip";

const RANGES = [7, 14, 30];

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

export default function AnalyticsTab({ analytics, loading, error, days, onChangeDays, onRetry, onGoCashier, onRestockNow }) {
  const dailyTrend = Array.isArray(analytics?.daily_sales_trend) ? analytics.daily_sales_trend : [];
  const topMenus = Array.isArray(analytics?.top_menus) ? analytics.top_menus : [];
  const recommendations = Array.isArray(analytics?.restock_recommendations) ? analytics.restock_recommendations : [];
  const empty =
    !analytics ||
    analytics.is_empty ||
    (Number(analytics.total_orders || 0) === 0 && dailyTrend.length === 0);
  const top = topMenus[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Analitik penjualan dan rekomendasi stok</h2>
          <p className="text-sm text-[#525252]">Dihitung dari transaksi berstatus Selesai.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-2" role="group" aria-label="Rentang hari">
            {RANGES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChangeDays(d)}
                aria-pressed={days === d}
                className={`min-h-[44px] px-4 rounded-full text-sm font-medium ${
                  days === d ? "bg-[#DC2626] text-white hover:bg-[#B91C1C]" : "bg-[#F5F5F5] text-[#171717] hover:bg-[#E5E5E5]"
                }`}
              >
                {d} Hari
              </button>
            ))}
          </div>
          <a
            href={getExportCsvUrl()}
            className="min-h-[44px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[#F5F5F5]"
          >
            <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            Ekspor CSV
          </a>
        </div>
      </div>

      {loading ? (
        <div role="status">
          <p className="text-sm text-[#525252] mb-2">Memuat data analitik...</p>
          <div className="grid gap-4 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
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
          <p className="font-semibold">Belum ada transaksi selesai dalam {days} hari terakhir</p>
          <p className="text-sm text-[#525252]">
            Grafik tren, menu terlaris, dan rekomendasi belanja muncul otomatis setelah ada pesanan yang ditandai Selesai atau transaksi kasir tersimpan.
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
          <div className="grid gap-4 md:grid-cols-3">
            <div className="bg-white rounded-xl shadow-fd-sm p-5 md:col-span-1">
              <p className="text-sm text-[#525252]">Total omzet</p>
              <p className="text-2xl font-bold mt-1">{formatRupiah(analytics.total_revenue)}</p>
            </div>
            <div className="bg-white rounded-xl shadow-fd-sm p-5">
              <p className="text-sm text-[#525252]">Transaksi selesai</p>
              <p className="text-2xl font-bold mt-1">{analytics.total_orders}</p>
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
                  Belum ada titik data harian pada rentang {days} hari terakhir.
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
                  Belum ada rincian menu terjual pada rentang {days} hari terakhir.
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
        <section aria-labelledby="rec-title" className="bg-white rounded-xl shadow-fd-sm p-5 space-y-3">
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
                    <div className="flex-1 min-w-[160px]">
                      <p className="font-semibold text-sm">{r.name}</p>
                      <p className="text-xs text-[#525252]">
                        Sisa {r.current_stock.toLocaleString("id-ID")} / ROP {r.rop.toLocaleString("id-ID")} {r.unit}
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
