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
      const who = findUser(data.users, digits)?.nama || env.contactNames.get(digits) || digits;
      return `Chat pribadi ${who}`;
    }
    return data.groups.find((g) => g.id === id)?.nama || id;
  };

  return (
    <div className="space-y-8">
      <NotesList notes={data.notes} name={name} remove={deleteNoteAction} />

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
