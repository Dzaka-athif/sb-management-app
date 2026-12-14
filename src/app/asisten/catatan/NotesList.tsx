import { ActionForm, type FormActionFn } from "@/components/ActionForm";
import { Notice, Panel, SectionTitle } from "@/components/ui";
import type { AsistenNote } from "@/lib/asisten/schema";
import { formatInTimeZone } from "@/lib/asisten/time";

/** The assistant's notes per group, "Semua grup" first. `name` gives a group's name. */
export function NotesList({ notes, name, remove }: { notes: AsistenNote[]; name: (groupId: string) => string; remove: FormActionFn }) {
  const byGroup = new Map<string, AsistenNote[]>();
  for (const n of notes) byGroup.set(n.grup_id, [...(byGroup.get(n.grup_id) ?? []), n]);
  const order = [...byGroup.keys()].sort((a, b) => (a === "*" ? -1 : b === "*" ? 1 : name(a).localeCompare(name(b))));

  if (!order.length) return <Notice>Belum ada catatan.</Notice>;
  return order.map((id) => (
    <section key={id}>
      <SectionTitle>{name(id)}</SectionTitle>
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          {byGroup.get(id)!.map((n) => (
            <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 sm:px-6">
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-line text-ink">{n.isi}</p>
                <p className="mt-1 text-sm text-muted">
                  {n.oleh ? `${n.oleh} · ` : ""}
                  {n.dibuat_pada ? formatInTimeZone(n.dibuat_pada) : ""} · {n.id}
                </p>
              </div>
              <ActionForm action={remove} submitLabel="Hapus" pendingLabel="…" variant="secondary" layout="button" confirmText="Hapus catatan ini?">
                <input type="hidden" name="id" value={n.id} />
              </ActionForm>
            </li>
          ))}
        </ul>
      </Panel>
    </section>
  ));
}
