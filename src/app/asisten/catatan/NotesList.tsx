import type { FormActionFn } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { Panel } from "@/components/ui";
import type { AsistenNote } from "@/lib/asisten/schema";
import { formatInTimeZone } from "@/lib/asisten/time";
import { BlockTitle } from "../_parts/ui";
import { AddNote, DeleteNote } from "./NoteForms";

/**
 * The assistant's notes per group, "Semua grup" first. `name` gives a group's name.
 * `scopes`: groups shown even without notes yet (e.g. "*" and the active groups).
 * `add`: a box at the end of each group's list to write a note there; left out, the list is read-only but for `remove`.
 */
export function NotesList({ notes, name, remove, add, scopes = [] }: { notes: AsistenNote[]; name: (groupId: string) => string; remove: FormActionFn; add?: FormActionFn; scopes?: string[] }) {
  const byGroup = new Map<string, AsistenNote[]>(scopes.map((id) => [id, []]));
  for (const n of notes) byGroup.set(n.grup_id, [...(byGroup.get(n.grup_id) ?? []), n]);
  const order = [...byGroup.keys()].sort((a, b) => (a === "*" ? -1 : b === "*" ? 1 : name(a).localeCompare(name(b))));

  if (!order.length) return <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-6"><T id="Belum ada catatan." en="No notes yet." /></Panel>;
  return (
    <div className="space-y-8">
      {order.map((id) => {
        const list = byGroup.get(id)!;
        return (
          <section key={id} aria-label={name(id)}>
            <BlockTitle sub={id === "*" ? <T id="Dibaca asisten di semua grup dan chat pribadi." en="Read by the assistant in all groups and private chats." /> : undefined}>
              {name(id)} <span className="tabular font-normal text-muted">({list.length})</span>
            </BlockTitle>
            <Panel className="overflow-hidden">
              <ul className="divide-y divide-line">
                {list.map((n) => (
                  <li key={n.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-6">
                    <div className="min-w-0 flex-1">
                      <p className="whitespace-pre-line wrap-anywhere text-ink">{n.isi}</p>
                      {n.oleh || n.dibuat_pada ? (
                        <p className="tabular mt-1 text-sm text-muted">
                          {n.oleh}
                          {n.oleh && n.dibuat_pada ? " · " : ""}
                          {n.dibuat_pada ? <T id={formatInTimeZone(n.dibuat_pada)} en={formatInTimeZone(n.dibuat_pada, "en")} /> : null}
                        </p>
                      ) : null}
                    </div>
                    <DeleteNote action={remove} id={n.id} />
                  </li>
                ))}
                {!list.length && !add ? <li className="px-4 py-3.5 text-[0.95rem] text-muted sm:px-6"><T id="Belum ada catatan." en="No notes yet." /></li> : null}
                {add ? (
                  <li className="bg-well/40 px-4 py-3 sm:px-6">
                    <AddNote action={add} groupId={id} groupName={name(id)} first={!list.length} />
                  </li>
                ) : null}
              </ul>
            </Panel>
          </section>
        );
      })}
    </div>
  );
}
