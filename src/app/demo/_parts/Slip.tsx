import type { DateStr } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";

/** A drawn bank transfer receipt, in place of the photo a renter sends. */
export function Slip({ from, amount, date, className = "" }: { from: string; amount: number; date: DateStr; className?: string }) {
  return (
    <span lang="en" className={`block rounded-[4px] border border-line-strong bg-white p-4 text-ink ${className}`}>
      <span className="flex items-baseline justify-between gap-3 text-[0.85rem]">
        <span className="font-semibold">Transfer receipt</span>
        <span className="text-muted">sample</span>
      </span>
      <span className="numeral mt-3 block text-[2.2rem]">{formatMoney(amount)}</span>
      <span className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-dashed border-line-strong pt-3 text-[0.85rem]">
        <span className="text-muted">From</span>
        <span className="text-right font-medium">{from}</span>
        <span className="text-muted">To</span>
        <span className="text-right font-medium">Rumah Sabilillah</span>
        <span className="text-muted">Date</span>
        <span className="tabular text-right font-medium">{formatDate(date, "en")}</span>
      </span>
    </span>
  );
}
