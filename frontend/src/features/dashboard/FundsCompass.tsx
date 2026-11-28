import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Summary } from "../../lib/types";
import { elementCenter } from "./beamMotion";

const size = 360;
const center = size / 2;
const dimensions = [
  { key: "member", label: "成员", radius: 163, hue: 161 },
  { key: "bank", label: "银行", radius: 136, hue: 205 },
  { key: "category", label: "类别", radius: 109, hue: 253 },
] as const;
export const compassFilterKeys = [
  "owner_id",
  "legacy_owner",
  "owner",
  "bank",
  "category",
  "unclassified",
] as const;
export type CompassOption = {
  key: Exclude<(typeof compassFilterKeys)[number], "owner">;
  value: string;
  label: string;
  amount: string;
  arcLength: number;
  percent: number;
  arcStart: number;
  color: string;
};

function buildRing(
  rows: Omit<CompassOption, "arcLength" | "percent" | "arcStart" | "color">[],
  hue: number,
) {
  const options = rows
    .filter((row) => Number(row.amount) > 0)
    .sort((a, b) => Number(b.amount) - Number(a.amount));
  const total = options.reduce((sum, row) => sum + Number(row.amount), 0);
  const shares = options.map((row) => (100 * Number(row.amount)) / total);
  const integers = shares.map(Math.floor);
  shares
    .map((share, index) => ({ index, fraction: share - integers[index] }))
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, 100 - integers.reduce((sum, percent) => sum + percent, 0))
    .forEach(({ index }) => integers[index]++);
  const arcLength = options.length ? 100 / options.length : 0;
  return options.map((option, i) => ({
    ...option,
    arcLength,
    percent: integers[i],
    arcStart: i * arcLength,
    color: `hsl(${hue + [0, 18, -18, 31, -31][i % 5]} 59% ${[46, 63, 54, 49, 67][i % 5]}%)`,
  }));
}

export function getCompassRings(data: Summary) {
  const memberNames = data.owner_summary.map(
    (row) => row.first_name || row.owner || "待核对所有者",
  );
  const nameCounts = new Map<string, number>();
  memberNames.forEach((name) =>
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1),
  );
  const sources: Parameters<typeof buildRing>[0][] = [
    data.owner_summary.map((row, index) => ({
      key: row.user_id == null ? "legacy_owner" : "owner_id",
      value: row.user_id == null ? (row.owner ?? "") : String(row.user_id),
      label:
        nameCounts.get(memberNames[index]) === 1
          ? memberNames[index]
          : `${memberNames[index]}（${row.user_id == null ? "未关联 · " : ""}${row.owner || "无姓名"}）`,
      amount: row.total_amount,
    })),
    data.bank_summary.map((row) => ({
      key: row.bank ? "bank" : "unclassified",
      value: row.bank || "bank",
      label: row.bank_display || row.bank || "未填写银行",
      amount: row.total_amount,
    })),
    data.category_summary.map((row) => ({
      key: row.category ? "category" : "unclassified",
      value: row.category || "category",
      label: row.category_display || row.category || "未填写类别",
      amount: row.total_amount,
    })),
  ];
  return dimensions.map((dimension, index) => ({
    ...dimension,
    options: buildRing(sources[index], dimension.hue),
  }));
}

type Ring = ReturnType<typeof getCompassRings>[number];

function optionAngle(option: CompassOption) {
  return Math.PI * ((option.arcStart + option.arcLength / 2) / 50 - 0.5);
}

function ringSides(ring: Ring) {
  const options = ring.options.map((option) => {
    const angle = optionAngle(option);
    return { option, x: Math.cos(angle), y: Math.sin(angle) };
  });
  return [options.filter(({ x }) => x < 0), options.filter(({ x }) => x >= 0)];
}

export default function FundsCompass({
  rings,
  selected,
  onSelect,
  children,
}: {
  rings: Ring[];
  selected: CompassOption | undefined;
  onSelect: (option: CompassOption, source: { x: number; y: number }) => void;
  children: ReactNode;
}) {
  const surface = useRef<HTMLElement>(null);
  const dial = useRef<SVGSVGElement>(null);
  const dialGradient = useId();
  const fishBody = `${dialGradient}-fish-body`;
  const fishFin = `${dialGradient}-fish-fin`;
  const fishScales = `${dialGradient}-fish-scales`;
  const callouts = useRef<HTMLDivElement>(null);
  const previewTimer = useRef<number>(undefined);
  const [width, setWidth] = useState(0);
  const [preview, setPreview] = useState<Ring["key"]>();
  const selectedRing =
    selected && rings.find((ring) => ring.options.includes(selected))?.key;
  const [dimension, setDimension] = useState<Ring["key"]>(
    selectedRing ?? "category",
  );
  useEffect(() => {
    if (selectedRing) setDimension(selectedRing);
  }, [selectedRing, selected?.value]);
  useEffect(() => {
    const element = surface.current!;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.clearTimeout(previewTimer.current);
    };
  }, []);
  const activeRing = rings.find((ring) => ring.key === (preview ?? dimension))!;
  const compact = width < 415;
  const labelWidth = width < 260 ? 52 : compact ? 62 : 98;
  const spacing = compact ? 48 : 36;
  const dialSize = Math.min(360, Math.max(0, width - 2 * (labelWidth + 4)));
  const maxRows = Math.max(
    ...rings.flatMap((ring) => ringSides(ring).map((side) => side.length)),
  );
  const height = Math.max(dialSize, maxRows * spacing);
  const labels = ringSides(activeRing).flatMap((side, index) => {
    const left = index === 0;
    const edge = left ? labelWidth : width - labelWidth;
    let previous = -spacing / 2;
    return side
      .sort((a, b) => a.y - b.y)
      .map(({ option, x, y }, row) => {
        const top = Math.min(
          height - (side.length - row - 0.5) * spacing,
          Math.max(previous + spacing, height / 2 + y * dialSize * 0.43),
        );
        previous = top;
        return {
          option,
          left: left ? 0 : width - labelWidth,
          top,
          anchorX: width / 2 + (x * activeRing.radius * dialSize) / size,
          anchorY: height / 2 + (y * activeRing.radius * dialSize) / size,
          edge,
        };
      });
  });
  const isSelected = (option: CompassOption) =>
    selected?.key === option.key && selected.value === option.value;

  function queuePreview(ring: Ring["key"] | undefined, delay: number) {
    window.clearTimeout(previewTimer.current);
    previewTimer.current = window.setTimeout(() => setPreview(ring), delay);
  }

  function select(
    ring: Ring,
    option: CompassOption,
    label?: HTMLButtonElement,
  ) {
    const box = dial.current?.getBoundingClientRect();
    if (!box) return;
    const angle = optionAngle(option);
    window.clearTimeout(previewTimer.current);
    setDimension(ring.key);
    setPreview(undefined);
    onSelect(
      option,
      label
        ? elementCenter(label)
        : {
            x:
              box.left +
              ((center + Math.cos(angle) * ring.radius) * box.width) / size,
            y:
              box.top +
              ((center + Math.sin(angle) * ring.radius) * box.height) / size,
          },
    );
  }

  return (
    <section
      ref={surface}
      className="dashboard-orbit dashboard-compass"
      aria-label="资金光环"
      data-compact={compact}
      style={{ height }}
      onPointerLeave={() => {
        window.clearTimeout(previewTimer.current);
        setPreview(undefined);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setPreview(undefined);
      }}
    >
      <div className="dashboard-compass-stage" style={{ width: dialSize }}>
        <svg
          ref={dial}
          viewBox={`0 0 ${size} ${size}`}
          role="group"
          aria-label="罗盘圈层"
        >
          <defs>
            <linearGradient
              id={dialGradient}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="0"
              x2={size}
              y2={size}
            >
              <stop stopColor="#96a5ef" />
              <stop offset="0.52" stopColor="#75c8de" />
              <stop offset="1" stopColor="#dfd6fa" />
            </linearGradient>
            <linearGradient id={fishBody} x1="0.18" y1="0" x2="0.78" y2="1">
              <stop stopColor="#fffbed" />
              <stop offset=".28" stopColor="#f7e2a4" />
              <stop offset=".65" stopColor="#dfa348" />
              <stop offset="1" stopColor="#a26a25" />
            </linearGradient>
            <linearGradient id={fishFin} x1="1" y1=".3" x2="0" y2=".72">
              <stop stopColor="#b57a35" stopOpacity=".96" />
              <stop offset=".48" stopColor="#f1cf84" stopOpacity=".9" />
              <stop offset="1" stopColor="#fff9e6" stopOpacity=".72" />
            </linearGradient>
            <pattern
              id={fishScales}
              patternUnits="userSpaceOnUse"
              width="6"
              height="6"
            >
              <path
                d="M0 0Q5 1.5 0 3M3 3Q8 4.5 3 6"
                fill="none"
                stroke="#fff7d9"
                strokeWidth=".72"
              />
              <path
                d="M0 .7Q4 1.8 0 3.2M3 3.7Q7 4.8 3 6.2"
                fill="none"
                stroke="#9c672c"
                strokeOpacity=".65"
                strokeWidth=".42"
              />
            </pattern>
          </defs>
          {rings.map((ring) => (
            <g
              key={ring.key}
              data-compass-ring={ring.key}
              transform={`rotate(-90 ${center} ${center})`}
              role="button"
              tabIndex={0}
              aria-label={`显示${ring.label}标签`}
              aria-expanded={ring.key === activeRing.key}
              data-preview={ring.key === preview}
              onPointerEnter={(event) => {
                if (event.pointerType !== "touch") queuePreview(ring.key, 100);
              }}
              onPointerLeave={(event) => {
                if (event.pointerType !== "touch") queuePreview(undefined, 320);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                window.clearTimeout(previewTimer.current);
                setPreview(ring.key);
                window.requestAnimationFrame(() =>
                  callouts.current
                    ?.querySelector("button")
                    ?.focus({ preventScroll: true }),
                );
              }}
            >
              <circle
                className="dashboard-compass-track"
                cx={center}
                cy={center}
                r={ring.radius}
                stroke={`url(#${dialGradient})`}
              />
              {ring.options.map((option) => (
                <circle
                  key={`${option.key}:${option.value}`}
                  className="dashboard-compass-segment"
                  cx={center}
                  cy={center}
                  r={ring.radius}
                  pathLength={100}
                  strokeDasharray={`${option.arcLength} 100`}
                  strokeDashoffset={-option.arcStart}
                  onClick={() => select(ring, option)}
                />
              ))}
            </g>
          ))}
          <g className="dashboard-compass-ticks" aria-hidden="true">
            <circle cx={center} cy={center} r={149.5} />
            <circle cx={center} cy={center} r={122.5} />
          </g>
          <g className="dashboard-orbit-spark" aria-hidden="true">
            <circle
              className="dashboard-compass-spark-trail"
              cx={center}
              cy={center}
              r={174}
              pathLength={100}
            />
            <g
              className="dashboard-compass-goldfish"
              transform={`translate(${center} ${center - 174}) scale(1.2)`}
            >
              <g className="dashboard-compass-fish-tail">
                <path
                  fill={`url(#${fishFin})`}
                  stroke="#aa783b"
                  strokeWidth=".65"
                  d="M-13 1C-21-1-23-11-34-12C-31-6-29-3-25-1C-29 3-30 8-34 12C-25 11-20 5-13 3Z"
                />
                <path
                  d="M-15 2C-25 0-28-7-32-10M-15 2C-25 3-29 9-32 10M-18 2Q-25 2-29 4"
                  fill="none"
                  stroke="#fff4ce"
                  strokeWidth=".78"
                  strokeLinecap="round"
                />
              </g>
              <path
                fill={`url(#${fishFin})`}
                d="M-12-3C-10-9-5-13 1-13C6-13 7-10 7-7Z"
              />
              <path
                fill={`url(#${fishBody})`}
                stroke="#a96e31"
                strokeWidth=".72"
                d="M-17 1C-11-2-10-7 0-8C10-10 17-7 18-2C20 3 14 8 6 8C-4 8-11 5-17 3Z"
              />
              <path
                fill={`url(#${fishScales})`}
                d="M-16 2C-11-1-8-6-2-6.7C3-7.5 6-7.2 8-6C6-3 6 3 8 6.5C-3 7.2-10 4.8-16 3Z"
              />
              <path
                className="dashboard-compass-fish-sheen"
                d="M-12 1C-7-4 1-7.7 10-6.3"
                pathLength={100}
                fill="none"
                stroke="#fffdf2"
                strokeWidth="1.35"
                strokeLinecap="round"
              />
              <g className="dashboard-compass-fish-fin">
                <path
                  fill={`url(#${fishFin})`}
                  stroke="#d2a561"
                  strokeWidth=".55"
                  d="M5 2C4 8-2 15-13 15C-9 12-8 7-4 5C0 2 2 2 5 2Z"
                />
                <path
                  d="M3 3C-1 8-7 13-11 14M1 4Q-3 10-8 12"
                  fill="none"
                  stroke="#fff9de"
                  strokeWidth=".68"
                  strokeLinecap="round"
                />
              </g>
              <circle cx="13" cy="-2.9" r="1.25" fill="#384257" />
              <circle cx="13.34" cy="-3.27" r=".46" fill="#fffceb" />
              <path
                d="M17 1.3Q20 1 21-1.6M17 3Q21 3.8 21.5 5.4"
                fill="none"
                stroke="#b98443"
                strokeWidth=".72"
                strokeLinecap="round"
              />
            </g>
          </g>
        </svg>
        <div className="dashboard-orbit-core">{children}</div>
      </div>
      {width > 0 && (
        <>
          <svg className="dashboard-compass-leaders" aria-hidden="true">
            {labels.map(({ option, anchorX, anchorY, edge, top }) => (
              <line
                key={`${option.key}:${option.value}`}
                className={`dashboard-compass-leader${isSelected(option) ? " is-selected" : ""}`}
                x1={anchorX}
                y1={anchorY}
                x2={edge}
                y2={top}
                stroke={option.color}
              />
            ))}
          </svg>
          <div
            ref={callouts}
            className="dashboard-compass-options"
            role="group"
            aria-label={`${activeRing.label}选项`}
          >
            {labels.map(({ option, left, top }) => (
              <button
                key={`${option.key}:${option.value}`}
                type="button"
                aria-pressed={isSelected(option)}
                aria-label={`聚焦${option.label}，占比${option.percent}%`}
                title={`${option.label} · ${option.percent}%`}
                style={{ left, top, width: labelWidth }}
                onPointerEnter={() => window.clearTimeout(previewTimer.current)}
                onPointerLeave={(event) => {
                  if (event.pointerType !== "touch")
                    queuePreview(undefined, 320);
                }}
                onClick={(event) =>
                  select(activeRing, option, event.currentTarget)
                }
              >
                <span
                  className="dashboard-compass-swatch"
                  style={{ background: option.color }}
                  aria-hidden="true"
                />
                <span>{option.label}</span>
                <strong>{option.percent}%</strong>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
