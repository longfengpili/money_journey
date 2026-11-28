import type { Choices, Member } from "../lib/types";
import { Button, Field } from "./ui";

export default function Filters({
  params,
  onChange,
  owners,
  legacyOwners,
  banks,
  categories,
  statuses,
}: {
  params: URLSearchParams;
  onChange: (params: URLSearchParams) => void;
  owners: Member[];
  legacyOwners?: Choices;
  banks: Choices;
  categories: Choices;
  statuses: Choices;
}) {
  const change = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (legacyOwners && key === "owner_id") {
      next.delete("owner");
      next.delete("owner_id");
      next.delete("legacy_owner");
      if (value.startsWith("legacy:")) next.set("legacy_owner", value.slice(7));
      else if (value) next.set("owner_id", value);
    } else {
      if (params.get("unclassified") === key) next.delete("unclassified");
      if (value === "__unclassified__") {
        next.delete(key);
        next.set("unclassified", key);
      } else next.set(key, value);
    }
    next.delete("page");
    onChange(next);
  };
  return (
    <div className="card filters">
      <Field label="所有者">
        <select
          aria-label="筛选所有者"
          value={
            legacyOwners && params.has("legacy_owner")
              ? `legacy:${params.get("legacy_owner")}`
              : (params.get("owner_id") ?? "")
          }
          onChange={(e) => change("owner_id", e.target.value)}
        >
          <option value="">全家成员</option>
          {owners.map((member) => (
            <option key={member.id} value={member.id}>
              {member.first_name || member.username}
            </option>
          ))}
          {legacyOwners?.map(([owner, label]) => (
            <option key={`legacy:${owner}`} value={`legacy:${owner}`}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {(
        [
          ["bank", "银行", banks],
          ["category", "类别", categories],
          ["savings_status", "状态", statuses],
        ] as [string, string, Choices][]
      ).map(([key, label, choices]) => (
        <Field key={key} label={label}>
          <select
            aria-label={"筛选" + label}
            value={
              params.get("unclassified") === key
                ? "__unclassified__"
                : (params.get(key) ??
                  (key === "savings_status" ? "ACTIVE" : ""))
            }
            onChange={(e) => change(key, e.target.value)}
          >
            <option value="">全部{label}</option>
            {params.get("unclassified") === key && (
              <option value="__unclassified__">未填写{label}</option>
            )}
            {choices.map(([code, text]) => (
              <option key={code} value={code}>
                {text}
              </option>
            ))}
          </select>
        </Field>
      ))}
      <Button onClick={() => onChange(new URLSearchParams())}>重置筛选</Button>
    </div>
  );
}
