import { connection } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/Lang";
import { PageTitle, Skeleton } from "@/components/ui";
import { findUser, isPrivateChatId } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { getT, pageTitle } from "@/lib/i18n/server";
import { addNoteAction, deleteNoteAction } from "../actions";
import { NotesList } from "./NotesList";

export const generateMetadata = () => pageTitle("Catatan", "Notes");

export default function NotesPage() {
  return (
    <>
      <PageTitle
        sub={
          <T
            id="Hal yang selalu diingat asisten, per grup. Tambah di sini, atau di grup dengan “asisten, ingat bahwa …”; hapus dengan “lupakan …”."
            en="Things the assistant always remembers, per group. Add them here, or in the group with “asisten, remember that …”; delete with “forget …”."
          />
        }
      >
        <T id="Catatan" en="Notes" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Notes />
      </Suspense>
    </>
  );
}

async function Notes() {
  await requireAdmin();
  await connection();
  const t = await getT();
  const data = await readAsisten({ withLogs: false });
  const name = (id: string) => {
    if (id === "*") return t("Semua grup", "All groups");
    if (isPrivateChatId(id)) {
      const digits = id.slice("pribadi:".length);
      const who = findUser(data.users, digits)?.nama || env.contactNames.get(digits) || digits;
      return t(`Chat pribadi ${who}`, `Private chat with ${who}`);
    }
    return data.groups.find((g) => g.id === id)?.nama || t("Grup tanpa nama", "Unnamed group");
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
