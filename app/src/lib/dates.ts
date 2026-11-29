import type { DateRange } from "@/content/types";

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" });
const dayMonthYear = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

/** "2025" stays "2025"; "2025-10" -> "Oct 2025" */
function formatPartial(iso: string): string {
  const [year, month] = iso.split("-").map(Number);
  return month ? monthYear.format(new Date(Date.UTC(year, month - 1, 15))) : String(year);
}

/** "Oct 2025 – Jul 2026", "2019 – 2025", or "Oct 2025 – now" */
export function formatRange({ start, end }: DateRange): string {
  return `${formatPartial(start)} – ${end ? formatPartial(end) : "now"}`;
}

/** Years only, for tight spaces: "2025–26", "2020–24", "2024", "2026–" (ongoing) */
export function formatYears({ start, end }: DateRange): string {
  const a = start.slice(0, 4);
  if (!end) return `${a}–`;
  const b = end.slice(0, 4);
  if (a === b) return a;
  return a.slice(0, 2) === b.slice(0, 2) ? `${a}–${b.slice(2)}` : `${a}–${b}`;
}

/** "20 Nov 2026" from "2026-11-20" */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return dayMonthYear.format(new Date(Date.UTC(y, m - 1, d, 12)));
}
