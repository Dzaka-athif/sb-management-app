import { ActionForm, type FormActionFn } from "@/components/ActionForm";
import { Panel } from "@/components/ui";
import type { AsistenNote } from "@/lib/asisten/schema";
import { formatInTimeZone } from "@/lib/asisten/time";
import { BlockTitle } from "../_parts/ui";

/** The assistant's notes per group, "Semua grup" first. `name` gives a group's name. */
export function NotesList({ notes, name, remove }: { notes: AsistenNote[]; name: (groupId: string) => string; remove: FormActionFn }) {
  const byGroup = new Map<string, AsistenNote[]>();
  for (const n of notes) byGroup.set(n.grup_id, [...(byGroup.get(n.grup_id) ?? []), n]);
  const order = [...byGroup.keys()].sort((a, b) => (a === "*" ? -1 : b === "*" ? 1 : name(a).localeCompare(name(b))));

  if (!order.length) return <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">Belum ada catatan.</Panel>;
  return (
    <div className="space-y-8">
      {order.map((id) => (
        <section key={id}>
          <BlockTitle sub={id === "*" ? "Dibaca asisten di semua grup dan chat pribadi." : undefined}>
            {name(id)} <span className="tabular font-normal text-muted">({byGroup.get(id)!.length})</span>
          </BlockTitle>
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-line">
              {byGroup.get(id)!.map((n) => (
                <li key={n.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-6">
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-line wrap-anywhere text-ink">{n.isi}</p>
                    {n.oleh || n.dibuat_pada ? (
                      <p className="tabular mt-1 text-sm text-muted">
                        {[n.oleh, n.dibuat_pada ? formatInTimeZone(n.dibuat_pada) : ""].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                  </div>
                  <ActionForm action={remove} submitLabel="Hapus" pendingLabel="Menghapus…" variant="danger" layout="button" confirmText="Hapus catatan ini? Asisten tidak lagi mengingatnya.">
                    <input type="hidden" name="id" value={n.id} />
                  </ActionForm>
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      ))}
    </div>
  );
}
