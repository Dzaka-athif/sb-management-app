import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls, selectCls } from "@/components/styles";
import { FormCard, PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readSnapshot } from "@/lib/db/store";
import { HOUSES, type Room } from "@/lib/types";
import { saveRoomAction } from "../actions";

export const metadata = { title: "Kamar" };

export default function RoomsPage() {
  return (
    <>
      <PageTitle sub="Tarif kamar menjadi tarif awal penyewa baru. Mengubah tarif kamar tidak mengubah tarif penyewa yang sudah ada.">
        Kamar
      </PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Rooms />
      </Suspense>
    </>
  );
}

function RoomFields({ room }: { room?: Room }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {room ? <input type="hidden" name="id" value={room.id} /> : null}
      <Field label="Rumah">
        <select name="rumah" defaultValue={room?.rumah ?? "SB7"} className={selectCls}>
          {HOUSES.map((h) => (
            <option key={h}>{h}</option>
          ))}
        </select>
      </Field>
      <Field label="Nama kamar">
        <input name="nama_kamar" required defaultValue={room?.nama_kamar} className={inputCls} />
      </Field>
      <Field label="Tarif mingguan ($)">
        <input name="tarif_mingguan" required inputMode="decimal" defaultValue={room?.tarif_mingguan} className={inputCls} />
      </Field>
      <Field label="Catatan" optional>
        <input name="catatan" defaultValue={room?.catatan} className={inputCls} />
      </Field>
    </div>
  );
}

async function Rooms() {
  await requireAdmin();
  await connection();
  const snap = await readSnapshot();
  const occupants = (id: string) => snap.renters.filter((r) => r.kamar_id === id && r.status === "aktif").map((r) => r.nama);
  const rooms = [...snap.rooms].sort((a, b) => `${a.rumah}${a.nama_kamar}`.localeCompare(`${b.rumah}${b.nama_kamar}`));

  return (
    <div className="space-y-8">
      {HOUSES.map((h) => {
        const list = rooms.filter((r) => r.rumah === h);
        return (
          <Panel key={h} className="overflow-hidden">
            <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
              <h2 className="display text-[1.45rem]">{h}</h2>
              <span className="text-[0.95rem] text-muted">{list.length} kamar</span>
            </div>
            {list.length === 0 ? (
              <p className="px-4 py-6 text-muted sm:px-6">Belum ada kamar.</p>
            ) : (
              <ul className="divide-y divide-line">
                {list.map((room) => {
                  const who = occupants(room.id);
                  return (
                    <li key={room.id}>
                      <details className="group">
                        <summary className="flex cursor-pointer list-none items-center gap-4 px-4 py-3.5 hover:bg-well/70 sm:px-6">
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold">{room.nama_kamar}</div>
                            <div className="text-sm text-muted">{who.length ? who.join(", ") : "Kosong"}</div>
                          </div>
                          <span className="shrink-0 text-[0.85rem] text-muted"><span className="numeral text-[1.3rem] text-ink">${room.tarif_mingguan}</span> /mgg</span>
                          <span className="shrink-0 rounded-md border border-line-strong px-3 py-1 text-sm font-medium group-open:bg-well">
                            <span className="group-open:hidden">Ubah</span>
                            <span className="hidden group-open:inline">Tutup</span>
                          </span>
                        </summary>
                        <div className="border-t border-line bg-well/40 px-4 py-4 sm:px-6">
                          <ActionForm action={saveRoomAction} submitLabel="Simpan kamar">
                            <RoomFields room={room} />
                          </ActionForm>
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        );
      })}
      <FormCard title="Tambah kamar">
        <ActionForm action={saveRoomAction} submitLabel="Tambah kamar" resetOnSuccess layout="footer">
          <RoomFields />
        </ActionForm>
      </FormCard>
    </div>
  );
}
