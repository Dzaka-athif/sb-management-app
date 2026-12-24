import { ActionForm, type FormActionFn } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { Panel } from "@/components/ui";
import type { AsistenNote } from "@/lib/asisten/schema";
import { formatInTimeZone } from "@/lib/asisten/time";
import { BlockTitle } from "../_parts/ui";

/**
 * The assistant's notes per group, "Semua grup" first. `name` gives a group's name.
 * `scopes`: groups shown even without notes yet (e.g. "*" and the active groups).
 * `add`: a box at the end of each group's list to write a note there; left out, the list is read-only but for `remove`.
 */
export function NotesList({ notes, name, remove, add, scopes = [] }: { notes: AsistenNote[]; name: (groupId: string) => string; remove: FormActionFn; add?: FormActionFn; scopes?: string[] }) {
  const byGroup = new Map<string, AsistenNote[]>(scopes.map((id) => [id, []]));
  for (const n of notes) byGroup.set(n.grup_id, [...(byGroup.get(n.grup_id) ?? []), n]);
  const order = [...byGroup.keys()].sort((a, b) => (a === "*" ? -1 : b === "*" ? 1 : name(a).localeCompare(name(b))));

  if (!order.length) return <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">Belum ada catatan.</Panel>;
  return (
    <div className="space-y-8">
      {order.map((id) => {
        const list = byGroup.get(id)!;
        return (
          <section key={id} aria-label={name(id)}>
            <BlockTitle sub={id === "*" ? "Dibaca asisten di semua grup dan chat pribadi." : undefined}>
              {name(id)} <span className="tabular font-normal text-muted">({list.length})</span>
            </BlockTitle>
            <Panel className="overflow-hidden">
              <ul className="divide-y divide-line">
                {list.map((n) => (
                  <li key={n.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-6">
                    <div className="min-w-0 flex-1">
                      <p className="whitespace-pre-line wrap-anywhere text-ink">{n.isi}</p>
                      {n.oleh || n.dibuat_pada ? (
                        <p className="tabular mt-1 text-sm text-muted">{[n.oleh, n.dibuat_pada ? formatInTimeZone(n.dibuat_pada) : ""].filter(Boolean).join(" · ")}</p>
                      ) : null}
                    </div>
                    <ActionForm action={remove} submitLabel="Hapus" pendingLabel="Menghapus…" variant="danger" layout="button" confirmText="Hapus catatan ini? Asisten tidak lagi mengingatnya.">
                      <input type="hidden" name="id" value={n.id} />
                    </ActionForm>
                  </li>
                ))}
                {!list.length && !add ? <li className="px-4 py-3.5 text-[0.95rem] text-muted sm:px-6">Belum ada catatan.</li> : null}
                {add ? (
                  <li className="bg-well/40 px-4 py-3 sm:px-6">
                    <ActionForm action={add} submitLabel="Tambah" pendingLabel="Menyimpan…" variant="secondary" layout="row" resetOnSuccess>
                      <input type="hidden" name="grup_id" value={id} />
                      <label className="min-w-0 flex-1">
                        <span className="sr-only">Catatan baru untuk {name(id)}</span>
                        <textarea
                          name="isi"
                          rows={1}
                          required
                          placeholder={list.length ? "Tambah catatan…" : "Belum ada catatan. Tulis satu hal yang perlu selalu diingat…"}
                          className={`${inputCls} field-sizing-content h-auto min-h-11 py-2.5`}
                        />
                      </label>
                    </ActionForm>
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
