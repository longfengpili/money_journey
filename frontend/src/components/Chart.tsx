import { useEffect, useRef } from "react";
import ChartJS, { BarElement } from "chart.js/auto";
import type { Plugin } from "chart.js/auto";
import { money } from "../lib/money";
import { chartMarkReveal } from "./chartMarkReveal";

const compactAmount = new Intl.NumberFormat("zh-CN", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const percent = new Intl.NumberFormat("zh-CN", {
  style: "percent",
  maximumFractionDigits: 1,
});

export function amountTick(value: string | number) {
  return compactAmount.format(Number(value));
}

export function barEndLabels(labels: string[]): Plugin {
  return {
    id: "bar-end-labels",
    afterDatasetsDraw(chart) {
      const datasets = chart.getSortedVisibleDatasetMetas();
      const { ctx, chartArea } = chart;
      ctx.save();
      ctx.fillStyle = "#34445f";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textBaseline = "middle";
      labels.forEach((label, index) => {
        const bars = datasets
          .map((dataset) => dataset.data[index])
          .filter((bar): bar is BarElement => bar instanceof BarElement);
        const last = bars.at(-1);
        if (last && Number.isFinite(last.y))
          ctx.fillText(
            label,
            Math.min(chartArea.right, Math.max(...bars.map((bar) => bar.x))) +
              6,
            last.y,
          );
      });
      ctx.restore();
    },
  };
}

export default function Chart({
  title,
  labels,
  values,
  type = "bar",
  aurora = false,
  colors,
  shareOf,
  compactAxis = false,
  emptyText = "暂无数据",
}: {
  title: string;
  labels: string[];
  values: (string | number)[];
  type?: "bar" | "horizontalBar" | "doughnut" | "line";
  aurora?: boolean;
  colors?: string | string[];
  shareOf?: string;
  compactAxis?: boolean;
  emptyText?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current || !values.length) return;
    const total = Number(shareOf);
    const endLabels =
      shareOf === undefined
        ? undefined
        : values.map(
            (value) =>
              `¥${amountTick(value)} · ${total ? percent.format(Number(value) / total) : "—"}`,
          );
    const chart = new ChartJS(ref.current, {
      type: type === "horizontalBar" ? "bar" : type,
      data: {
        labels,
        datasets: [
          {
            label: title,
            data: values.map(Number),
            backgroundColor:
              type === "line"
                ? aurora
                  ? "#6966e829"
                  : "#3559e018"
                : (colors ??
                  (aurora
                    ? ["#6966e8", "#2ccbbb", "#ffad6f", "#7ab6ff", "#e78cb7"]
                    : [
                        "#3559e0",
                        "#12a89d",
                        "#74a1f8",
                        "#a68be8",
                        "#f4b759",
                        "#ed8da5",
                      ])),
            borderColor:
              type === "line"
                ? aurora
                  ? "#6966e8"
                  : "#3559e0"
                : "transparent",
            borderWidth: 2,
            borderRadius: type === "doughnut" ? 0 : 7,
            borderSkipped: false,
            maxBarThickness: 32,
            ...(type === "line"
              ? { tension: 0.25, fill: true, pointRadius: 2 }
              : {}),
          },
        ],
      },
      plugins: endLabels
        ? [chartMarkReveal, barEndLabels(endLabels)]
        : [chartMarkReveal],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: type === "horizontalBar" ? "y" : "x",
        ...(endLabels ? { layout: { padding: { right: 92 } } } : {}),
        animation: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? false
          : { duration: 250 },
        plugins: {
          legend: {
            display: type === "doughnut",
            position: "bottom",
            labels: { color: aurora ? "#566686" : "#667085" },
          },
          tooltip: {
            callbacks: {
              label: (item) =>
                `${item.label}: ¥${money(values[item.dataIndex])}`,
            },
          },
        },
        ...(type === "doughnut" ? { cutout: "70%" } : {}),
        ...(type !== "doughnut"
          ? {
              scales: {
                [type === "horizontalBar" ? "x" : "y"]: {
                  beginAtZero: true,
                  grid: { color: aurora ? "#dbe4f2" : "#edf0f6" },
                  ticks: {
                    color: aurora ? "#64718f" : "#667085",
                    ...(compactAxis || endLabels
                      ? {
                          callback: amountTick,
                          maxTicksLimit: 6,
                          maxRotation: 0,
                        }
                      : {}),
                  },
                },
                [type === "horizontalBar" ? "y" : "x"]: {
                  grid: { display: false },
                  ticks: { color: aurora ? "#64718f" : "#667085" },
                },
              },
            }
          : {}),
      },
    });
    let resizeFrame = 0;
    const resize = () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => chart.resize());
    };
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(resizeFrame);
      chart.destroy();
    };
  }, [
    type,
    title,
    aurora,
    compactAxis,
    shareOf,
    JSON.stringify(colors),
    JSON.stringify(labels),
    JSON.stringify(values),
  ]);
  return (
    <div className={values.length ? "chart" : "chart chart-empty"}>
      {values.length ? (
        <canvas ref={ref} role="img" aria-label={title} />
      ) : (
        <div className="empty">{emptyText}</div>
      )}
    </div>
  );
}
