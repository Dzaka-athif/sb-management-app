import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls, selectCls } from "@/components/styles";
import { FormCard, PageTitle, Skeleton } from "@/components/ui";
import { findUser, isPrivateChatId } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { addNoteAction, deleteNoteAction } from "../actions";
import { NotesList } from "./NotesList";

export const metadata = { title: "Catatan" };

export default function NotesPage() {
  return (
    <>
      <PageTitle sub="Hal yang selalu diingat asisten. Di grup, minta “asisten, ingat bahwa …” untuk menambah, atau “lupakan …” untuk menghapus.">Catatan</PageTitle>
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
      const who = findUser(data.users, digits)?.nama || env.contactNames.get(digits) || digits;
      return `Chat pribadi ${who}`;
    }
    return data.groups.find((g) => g.id === id)?.nama || "Grup tanpa nama";
  };

  return (
    <div className="space-y-10">
      <FormCard title="Catatan baru" className="max-w-3xl">
        <ActionForm action={addNoteAction} submitLabel="Simpan catatan" layout="footer" resetOnSuccess>
          <div className="grid gap-4 sm:grid-cols-[14rem_minmax(0,1fr)]">
            <Field label="Untuk">
              <select name="grup_id" className={selectCls} defaultValue="*">
                <option value="*">Semua grup</option>
                {data.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nama || "Grup tanpa nama"}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Isi" hint="Satu hal per catatan, mis. “Pengumuman piket selalu dikirim Rabu malam.”">
              <textarea name="isi" rows={2} required className={`${inputCls} h-auto py-2.5`} />
            </Field>
          </div>
        </ActionForm>
      </FormCard>

      <NotesList notes={data.notes} name={name} remove={deleteNoteAction} />
    </div>
  );
}
