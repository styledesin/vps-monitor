import { useId } from "react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatClockTime } from "../utils/format";

interface LiveMetricChartProps {
  data: Array<{ timestampMs: number; value: number | null }>;
  unit: string;
  color?: string;
  domain?: [number | "auto", number | "auto"];
  height?: number;
  decimals?: number;
}

export function LiveMetricChart({
  data,
  unit,
  color = "#673DE6",
  domain = [0, "auto"],
  height = 84,
  decimals = 1,
}: LiveMetricChartProps) {
  const gradientId = useId();

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.22} />
              <stop offset="95%" stopColor={color} stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <XAxis dataKey="timestampMs" hide />
          <YAxis domain={domain} hide />
          <Tooltip
            isAnimationActive={false}
            contentStyle={{
              backgroundColor: "#1D1E20",
              border: "none",
              borderRadius: "8px",
              padding: "6px 10px",
              fontSize: "12px",
              color: "#FFFFFF",
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            }}
            itemStyle={{ color: "#FFFFFF" }}
            labelStyle={{ color: "#9CA3AF", fontSize: "11px", marginBottom: "2px" }}
            labelFormatter={(ts) => formatClockTime(Number(ts))}
            formatter={(val) => {
              if (val === null || val === undefined) return ["No data", ""];
              return [`${Number(val).toFixed(decimals)} ${unit}`, ""];
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            connectNulls={false}
            isAnimationActive={false}
            dot={false}
            activeDot={{ r: 3.5, fill: color, stroke: "#FFFFFF", strokeWidth: 1.5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
