"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatRupiah } from "@/lib/format";
import { ChartCard, CHART_GRID, CHART_TICK, CHART_TOOLTIP_STYLE } from "./dashboard/chart-card";

const CHART_MARGIN = { top: 8, right: 8, left: 0, bottom: 0 }
const BAR_RADIUS = [8, 8, 0, 0]
const axisCompact = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  compactDisplay: "short",
})
const formatAxisTick = (value) => axisCompact.format(value)
const tooltipPendapatan = (value) => [formatRupiah(value), "Pendapatan"]
const tooltipMinggu = (label) => `Minggu ${label}`

export default function GrafikPenjualan({ data = [], loading = false, title, subtitle }) {
  return (
    <ChartCard
      title={title || "Grafik Penjualan Mingguan"}
      subtitle={subtitle || "Total pendapatan per minggu (8 minggu terakhir)."}
      loading={loading}
      empty={!loading && data.length === 0}
      emptyLabel="Belum ada data penjualan."
      minHeight={320}
    >
      <ResponsiveContainer width="100%" height={320}>
        <BarChart data={data} margin={CHART_MARGIN}>
          <CartesianGrid {...CHART_GRID} />
          <XAxis
            dataKey="minggu"
            tick={CHART_TICK}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={CHART_TICK}
            axisLine={false}
            tickLine={false}
            tickFormatter={formatAxisTick}
          />
          <Tooltip animationDuration={160}
            formatter={tooltipPendapatan}
            labelFormatter={tooltipMinggu}
            contentStyle={CHART_TOOLTIP_STYLE}
          />
          <Bar animationDuration={200} animationEasing="ease-out" dataKey="pendapatan" fill="var(--accent-primary)" radius={BAR_RADIUS} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
