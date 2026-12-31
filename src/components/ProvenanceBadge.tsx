export type BadgeProvenance =
  | "LIVE_PUBLIC_API"
  | "USER_IMPORTED_FILE"
  | "SANDBOX_DETERMINISTIC"
  | "FALLBACK_DEFAULT_RATE"
  | "UNAVAILABLE";

const STYLE_MAP: Readonly<Record<BadgeProvenance, string>> = {
  LIVE_PUBLIC_API: "border-emerald-300 bg-emerald-50 text-emerald-800",
  USER_IMPORTED_FILE: "border-blue-300 bg-blue-50 text-blue-800",
  SANDBOX_DETERMINISTIC: "border-slate-300 bg-slate-100 text-slate-700",
  FALLBACK_DEFAULT_RATE: "border-amber-300 bg-amber-50 text-amber-800",
  UNAVAILABLE: "border-red-300 bg-red-50 text-red-800",
};

export function ProvenanceBadge({ label }: { readonly label: BadgeProvenance }) {
  return (
    <span
      className={`inline-block font-mono text-[10px] font-medium px-1.5 py-0.5 border whitespace-nowrap shrink-0 ${STYLE_MAP[label]}`}
    >
      {label}
    </span>
  );
}
