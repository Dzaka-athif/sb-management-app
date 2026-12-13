import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { FormCard, Notice, PageTitle, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { formatInTimeZone } from "@/lib/asisten/time";
import { type AsistenUser, idDigits, privateChatId } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { addUserAction, deleteUserAction, recordMembersAction, setUserPermitAction } from "../actions";

export const metadata = { title: "Chat pribadi" };

export default function PrivateChatPage() {
  return (
    <>
      <PageTitle sub='Asisten juga menjawab di chat pribadi dengan nomor bot, supaya grup tidak ramai: susun pengumuman atau kalender di sana, lalu minta "kirim ke grup …". Pesan ke grup atau orang lain baru dikirim setelah dibalas "ya".'>
        Chat pribadi
      </PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <PrivateChat />
      </Suspense>
    </>
  );
}

async function PrivateChat() {
  await requireAdmin();
  await connection();
  const data = await readAsisten();
  const groupName = (id: string) => data.groups.find((g) => g.id === id)?.nama || id;
  const sources = data.groups.filter((g) => g.pribadi);
  const users = [...data.users].sort((a, b) => Number(b.izin) - Number(a.izin) || (a.nama || a.id).localeCompare(b.nama || b.id));
  const pengurus = [...env.adminContacts.map((c) => c.name || c.phone), ...data.settings.pengirimTambahan];

  return (
    <div className="space-y-8">
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          <Item
            label="Pengurus"
            value={`${pengurus.join(", ") || "belum ada"}. Selalu boleh, membaca semua grup, dan bisa mengirim pesan ke grup atau orang lewat asisten. Di nomor admin, perintah program (cash, status, piket, khotbah) tetap seperti biasa; pesan lain dijawab asisten, atau awali dengan "asisten".`}
          />
          <Item
            label="Daftar di bawah"
            value='Boleh bertanya ke asisten di chat pribadi dan membaca grup tempat mereka tercatat, tetapi tidak bisa mengirim pesan lewat asisten. Penyewa di daftar ini tetap mendapat menu penyewa; mereka memanggil asisten dengan mengawali pesan dengan "asisten".'

          />
          <Item
            label="Grup sumber"
            value={
              sources.length
                ? `${sources.map((g) => g.nama || g.id).join(", ")}: semua yang menulis di grup ini otomatis masuk daftar.`
                : 'Belum ada. Centang "Anggota boleh memakai asisten di chat pribadi" pada grup di menu Grup.'
            }
          />
        </ul>
      </Panel>

      {sources.length ? (
        <div className="flex flex-wrap gap-2">
          {sources.map((g) => (
            <ActionForm key={g.id} action={recordMembersAction} submitLabel={`Ambil anggota dari riwayat ${g.nama || "grup"}`} pendingLabel="Membaca riwayat…" variant="secondary" layout="button">
              <input type="hidden" name="grup_id" value={g.id} />
            </ActionForm>
          ))}
        </div>
      ) : null}

      <section>
        <SectionTitle sub="Nomor muncul sebagai LID (angka panjang berakhiran @lid) bila WhatsApp menyembunyikan nomornya di grup. Isi nama supaya asisten dan pengurus tahu siapa itu.">
          Boleh memakai asisten ({users.filter((u) => u.izin).length})
        </SectionTitle>
        {users.length ? (
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-line">
              {users.map((u) => (
                <UserRow key={u.id} user={u} groupName={groupName} lastUsed={lastUsed(data.logs, u)} />
              ))}
            </ul>
          </Panel>
        ) : (
          <Notice>Belum ada. Tambahkan di bawah, atau tandai grup yang anggotanya boleh memakai asisten.</Notice>
        )}
      </section>

      <FormCard title="Tambah orang" description="Untuk yang belum pernah menulis di grup sumber, atau orang di luar grup." className="max-w-2xl">
        <ActionForm action={addUserAction} submitLabel="Tambah" layout="footer" resetOnSuccess>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama">
              <input name="nama" required className={inputCls} />
            </Field>
            <Field label="Nomor WhatsApp" hint="Dengan kode negara, mis. 61412345678.">
              <input name="nomor" required inputMode="tel" className={inputCls} />
            </Field>
          </div>
        </ActionForm>
      </FormCard>
    </div>
  );

  function lastUsed(logs: typeof data.logs, u: AsistenUser): string {
    const id = privateChatId(u.id);
    return logs.find((l) => l.grup_id === id)?.dibuat_pada ?? "";
  }
}

function UserRow({ user: u, groupName, lastUsed }: { user: AsistenUser; groupName: (id: string) => string; lastUsed: string }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 sm:px-6">
      <div className="min-w-0 flex-1">
        <p className={`font-medium ${u.izin ? "text-ink" : "text-muted line-through"}`}>{u.nama || "(tanpa nama)"}</p>
        <p className="mt-0.5 text-sm text-muted">
          <span className="tabular break-all">{u.id.endsWith("@lid") ? u.id : `+${idDigits(u.id)}`}</span>
          {u.grup.length ? ` · ${u.grup.map(groupName).join(", ")}` : " · ditambahkan manual"}
          {lastUsed ? ` · terakhir bertanya ${formatInTimeZone(lastUsed)}` : ""}
        </p>
      </div>
      <div className="flex gap-2">
        <ActionForm action={setUserPermitAction} submitLabel={u.izin ? "Cabut izin" : "Beri izin"} pendingLabel="…" variant="secondary" layout="button">
          <input type="hidden" name="id" value={u.id} />
          <input type="hidden" name="izin" value={u.izin ? "tidak" : "ya"} />
        </ActionForm>
        {!u.izin || !u.grup.length ? (
          <ActionForm action={deleteUserAction} submitLabel="Hapus" pendingLabel="…" variant="secondary" layout="button" confirmText="Hapus dari daftar? Bila ia masih di grup sumber, ia ditambahkan lagi saat menulis di sana (gunakan Cabut izin untuk mencegahnya).">
            <input type="hidden" name="id" value={u.id} />
          </ActionForm>
        ) : null}
      </div>
    </li>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <li className="px-4 py-3.5 sm:px-6">
      <div className="font-semibold">{label}</div>
      <div className="text-sm break-words text-muted">{value}</div>
    </li>
  );
}
