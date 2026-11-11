import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field, inputCls } from "@/components/ActionForm";
import { Card, PageTitle, Skeleton } from "@/components/ui";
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
    <div className="grid gap-3 sm:grid-cols-4">
      {room ? <input type="hidden" name="id" value={room.id} /> : null}
      <Field label="Rumah">
        <select name="rumah" defaultValue={room?.rumah ?? "SB7"} className={inputCls}>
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
      <Field label="Catatan">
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
    <div className="space-y-10">
      {HOUSES.map((h) => (
        <Card key={h}>
          <h2 className="mb-3 text-lg font-semibold">{h}</h2>
          <div className="divide-y divide-line border-t border-line">
            {rooms
              .filter((r) => r.rumah === h)
              .map((room) => (
                <details key={room.id} className="py-3">
                  <summary className="cursor-pointer">
                    <span className="font-semibold">{room.nama_kamar}</span> · ${room.tarif_mingguan}/minggu
                    <span className="text-muted"> · {occupants(room.id).join(", ") || "kosong"}</span>
                  </summary>
                  <ActionForm action={saveRoomAction} submitLabel="Simpan kamar" className="mt-3">
                    <RoomFields room={room} />
                  </ActionForm>
                </details>
              ))}
          </div>
        </Card>
      ))}
      <Card>
        <h2 className="mb-3 text-lg font-semibold">Tambah kamar</h2>
        <ActionForm action={saveRoomAction} submitLabel="Tambah kamar" resetOnSuccess>
          <RoomFields />
        </ActionForm>
      </Card>
    </div>
  );
}
