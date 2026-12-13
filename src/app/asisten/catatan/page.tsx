import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls, selectCls } from "@/components/styles";
import { FormCard, Notice, PageTitle, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { formatInTimeZone } from "@/lib/asisten/time";
import { type AsistenNote, idDigits, isPrivateChatId } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { addNoteAction, deleteNoteAction } from "../actions";

export const metadata = { title: "Catatan" };

export default function NotesPage() {
  return (
    <>
      <PageTitle sub='Ingatan jangka panjang asisten. Di grup, minta "asisten, ingat bahwa …" untuk menambah, atau "lupakan …" untuk menghapus. Catatan umum dibaca di semua grup.'>Catatan</PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Notes />
      </Suspense>
    </>
  );
}

async function Notes() {
  await requireAdmin();
  await connection();
  const data = await readAsisten({ withLogs: false });
  const name = (id: string) => {
    if (id === "*") return "Semua grup";
    if (isPrivateChatId(id)) {
      const digits = id.slice("pribadi:".length);
      const who = data.users.find((u) => idDigits(u.id) === digits)?.nama || env.contactNames.get(digits) || digits;
      return `Chat pribadi ${who}`;
    }
    return data.groups.find((g) => g.id === id)?.nama || id;
  };
  const byGroup = new Map<string, AsistenNote[]>();
  for (const n of data.notes) byGroup.set(n.grup_id, [...(byGroup.get(n.grup_id) ?? []), n]);
  const order = [...byGroup.keys()].sort((a, b) => (a === "*" ? -1 : b === "*" ? 1 : name(a).localeCompare(name(b))));

  return (
    <div className="space-y-8">
      {order.length ? (
        order.map((id) => (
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
                    <ActionForm action={deleteNoteAction} submitLabel="Hapus" pendingLabel="…" variant="secondary" layout="button" confirmText="Hapus catatan ini?">
                      <input type="hidden" name="id" value={n.id} />
                    </ActionForm>
                  </li>
                ))}
              </ul>
            </Panel>
          </section>
        ))
      ) : (
        <Notice>Belum ada catatan.</Notice>
      )}

      <FormCard title="Tambah catatan" className="max-w-2xl">
        <ActionForm action={addNoteAction} submitLabel="Simpan" layout="footer" resetOnSuccess>
          <div className="grid gap-4">
            <Field label="Untuk">
              <select name="grup_id" className={selectCls} defaultValue="*">
                <option value="*">Semua grup</option>
                {data.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nama || g.id}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Isi" hint="Satu fakta per catatan, mis. “Pengumuman piket selalu dikirim Rabu malam.”">
              <textarea name="isi" rows={3} required className={inputCls} />
            </Field>
          </div>
        </ActionForm>
      </FormCard>
    </div>
  );
}
