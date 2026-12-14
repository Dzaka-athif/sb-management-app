import { ActionForm, type FormActionFn } from "@/components/ActionForm";
import { Panel } from "@/components/ui";
import { addDays } from "@/lib/dates";
import { weekendPanjang } from "@/lib/piket/messages";
import { displayName } from "@/lib/piket/people";
import type { Attendance, PiketData } from "@/lib/piket/types";

/** Who still owes kafaroh and who has paid. `paid` marks one as paid. */
export function KafarohLists({ data, paid }: { data: PiketData; paid: FormActionFn }) {
  const sort = (list: Attendance[]) => [...list].sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  const open = sort(data.attendance.filter((a) => a.kafaroh === "perlu"));
  const settled = sort(data.attendance.filter((a) => a.kafaroh === "lunas")).slice(0, 30);
  const row = (a: Attendance, action: boolean) => (
    <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
      <div className="min-w-0">
        <div className="font-semibold">{displayName(data.people, a.nama)}</div>
        <div className="text-sm text-muted">
          Weekend {weekendPanjang(a.tanggal, addDays(a.tanggal, 1))}
          {a.catatan ? ` · ${a.catatan}` : ""}
          {a.kafaroh_lunas_pada ? ` · lunas ${a.kafaroh_lunas_pada}` : a.kafaroh_diingatkan ? ` · terakhir diingatkan ${a.kafaroh_diingatkan}` : ""}
        </div>
      </div>
      {action ? (
        <ActionForm action={paid} submitLabel="Tandai lunas" pendingLabel="…" variant="secondary" layout="button">
          <input type="hidden" name="id" value={a.id} />
        </ActionForm>
      ) : null}
    </li>
  );
  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 display text-[1.45rem]">Belum dibayar (<span className="tabular">{open.length}</span>)</h2>
        <Panel className="overflow-hidden">
          {open.length ? <ul className="divide-y divide-line">{open.map((a) => row(a, true))}</ul> : <p className="px-4 py-4 text-muted sm:px-6">Tidak ada.</p>}
        </Panel>
      </section>
      <section>
        <h2 className="mb-3 display text-[1.45rem]">Sudah dibayar</h2>
        <Panel className="overflow-hidden">
          {settled.length ? <ul className="divide-y divide-line">{settled.map((a) => row(a, false))}</ul> : <p className="px-4 py-4 text-muted sm:px-6">Belum ada.</p>}
        </Panel>
      </section>
    </div>
  );
}
