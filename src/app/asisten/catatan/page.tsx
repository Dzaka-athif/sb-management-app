import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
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
      <PageTitle sub="Hal yang selalu diingat asisten, per grup. Tambah di sini, atau di grup dengan “asisten, ingat bahwa …”; hapus dengan “lupakan …”.">Catatan</PageTitle>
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
    <NotesList
      notes={data.notes}
      name={name}
      remove={deleteNoteAction}
      add={addNoteAction}
      // Every active group gets its section (and box) even before its first note.
      scopes={["*", ...data.groups.filter((g) => g.aktif).map((g) => g.id)]}
    />
  );
}
