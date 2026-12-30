"use client";

import { useState } from "react";
import { useLang, useT } from "@/components/Lang";
import { checkboxCls } from "@/components/styles";
import { sumMoney, type CashItem } from "@/lib/cash";
import { formatDate, formatMoney } from "@/lib/format";

export interface HeldGroup {
  renterId: string;
  name: string;
  items: CashItem[];
}

/** The cash still held, per renter, with a tick for what goes into this transfer (everything, to start with). */
export function HeldFields({ groups }: { groups: HeldGroup[] }) {
  const t = useT();
  const lang = useLang();
  const all = groups.flatMap((g) => g.items);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const total = sumMoney(all.filter((x) => !off.has(x.id)).map((x) => x.remaining));
  const toggle = (id: string) => {
    const next = new Set(off);
    if (!next.delete(id)) next.add(id);
    setOff(next);
  };

  return (
    <div>
      {groups.map((g) => (
        <fieldset key={g.renterId} className="border-b border-line py-4 first:pt-0">
          <legend className="sr-only">{g.name}</legend>
          <div className="flex items-baseline justify-between gap-4 font-semibold" aria-hidden="true">
            <span className="min-w-0 wrap-anywhere">{g.name}</span>
            {g.items.length > 1 ? <span className="tabular">{formatMoney(sumMoney(g.items.map((x) => x.remaining)))}</span> : null}
          </div>
          {g.items.map((x) => (
            <label key={x.id} className="-mx-2 mt-1 flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-well/70">
              <input type="checkbox" name="item" value={x.id} checked={!off.has(x.id)} onChange={() => toggle(x.id)} className={checkboxCls} />
              <span className="min-w-0 flex-1">
                <span className="tabular">{formatDate(x.date, lang)}</span>
                {x.other ? <span className="block text-sm text-muted">{t("Di luar aplikasi", "From outside the app")}{x.note ? <span lang="id"> · {x.note}</span> : null}</span> : null}
                {x.transferred !== 0 ? (
                  <span className="block text-sm text-wait-ink">
                    {t(
                      `Pembayaran ini diubah setelah ditransfer: sekarang ${formatMoney(x.amount)}, sudah ditransfer ${formatMoney(x.transferred)}`,
                      `Changed after it was transferred: now ${formatMoney(x.amount)}, already transferred ${formatMoney(x.transferred)}`,
                    )}
                    {x.remaining < 0 ? t(". Selisihnya mengurangi transfer ini.", ". The difference comes off this transfer.") : null}
                  </span>
                ) : null}
              </span>
              <span className="tabular shrink-0">{formatMoney(x.remaining)}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <p className="flex items-baseline justify-between gap-4 py-4" aria-live="polite">
        <span className="font-semibold">{t("Jumlah transfer ini", "This transfer")}</span>
        <span className="numeral text-[1.6rem]">{formatMoney(total)}</span>
      </p>
      <input type="hidden" name="total" value={total} />
    </div>
  );
}
