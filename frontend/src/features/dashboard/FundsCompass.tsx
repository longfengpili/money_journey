import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Summary } from "../../lib/types";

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
  share: number;
  percent: number;
  start: number;
  color: string;
};

function buildRing(
  rows: Omit<CompassOption, "share" | "percent" | "start" | "color">[],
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
  let start = 0;
  return options.map((option, i) => {
    const result = {
      ...option,
      share: shares[i],
      percent: integers[i],
      start,
      color: `hsl(${hue + [0, 18, -18, 31, -31][i % 5]} 59% ${[46, 63, 54, 49, 67][i % 5]}%)`,
    };
    start += result.share;
    return result;
  });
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
  const dial = useRef<SVGSVGElement>(null);
  const selectedRing =
    selected && rings.find((ring) => ring.options.includes(selected))?.key;
  const [dimension, setDimension] = useState<Ring["key"]>(
    selectedRing ?? "category",
  );
  useEffect(() => {
    if (selectedRing) setDimension(selectedRing);
  }, [selectedRing, selected?.value]);
  const activeRing = rings.find((ring) => ring.key === dimension)!;
  const isSelected = (option: CompassOption) =>
    selected?.key === option.key && selected.value === option.value;

  function select(ring: Ring, option: CompassOption) {
    const box = dial.current?.getBoundingClientRect();
    if (!box) return;
    const angle = Math.PI * ((option.start + option.share / 2) / 50 - 0.5);
    setDimension(ring.key);
    onSelect(option, {
      x:
        box.left +
        ((center + Math.cos(angle) * ring.radius) * box.width) / size,
      y:
        box.top +
        ((center + Math.sin(angle) * ring.radius) * box.height) / size,
    });
  }

  return (
    <section
      className="dashboard-orbit dashboard-compass"
      aria-label="资金光环"
    >
      <div className="dashboard-compass-stage">
        <svg ref={dial} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          {rings.map((ring) => (
            <g
              key={ring.key}
              data-compass-ring={ring.key}
              transform={`rotate(-90 ${center} ${center})`}
            >
              <circle
                className="dashboard-compass-track"
                cx={center}
                cy={center}
                r={ring.radius}
              />
              {ring.options.map((option) => (
                <circle
                  key={`${option.key}:${option.value}`}
                  className={`dashboard-compass-segment${isSelected(option) ? " is-selected" : selected ? " is-muted" : ""}`}
                  cx={center}
                  cy={center}
                  r={ring.radius}
                  pathLength={100}
                  stroke={option.color}
                  strokeDasharray={`${Math.max(option.share - Math.min(0.4, option.share / 4), 0)} 100`}
                  strokeDashoffset={-option.start}
                  onClick={() => select(ring, option)}
                >
                  <title>
                    {option.label} {option.percent}%
                  </title>
                </circle>
              ))}
            </g>
          ))}
        </svg>
        <div className="dashboard-orbit-core">{children}</div>
      </div>
      <div
        className="dashboard-compass-tabs"
        role="group"
        aria-label="罗盘维度"
      >
        {rings.map((ring) => (
          <button
            key={ring.key}
            type="button"
            aria-pressed={ring.key === dimension}
            onClick={() => setDimension(ring.key)}
          >
            {ring.label}
          </button>
        ))}
      </div>
      <div
        className="dashboard-compass-options"
        role="group"
        aria-label={`${activeRing.label}选项`}
      >
        {activeRing.options.map((option) => (
          <button
            key={`${option.key}:${option.value}`}
            type="button"
            aria-pressed={isSelected(option)}
            aria-label={`聚焦${option.label}，占比${option.percent}%`}
            onClick={() => select(activeRing, option)}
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
      <small className="dashboard-compass-total">
        {activeRing.key === "category" ? "分类" : activeRing.label}占比合计{" "}
        {activeRing.options.length ? 100 : 0}%
      </small>
    </section>
  );
}
