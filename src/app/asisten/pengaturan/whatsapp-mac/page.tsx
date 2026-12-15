import { headers } from "next/headers";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { checkboxCls, inputCls } from "@/components/styles";
import { Card, FormCard, Notice, PageTitle, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { chatSpan, infoFor } from "@/lib/asisten/group-info";
import { readAsisten, readDevices, readMacSync } from "@/lib/asisten/store";
import { stampInTimeZone } from "@/lib/asisten/time";
import { requireAdmin } from "@/lib/auth";
import { addDeviceAction, revokeDeviceAction, saveMacGroupsAction } from "./actions";

export const metadata = { title: "WhatsApp Mac (khusus Dzaka)" };

/** Khusus Dzaka (spec §17.10): Dzaka's personal sync from WhatsApp for Mac. Not linked in the menu; reached from Pengaturan. */
export default function MacSyncPage() {
  return (
    <>
      <PageTitle sub="Pemakaian pribadi Dzaka, bukan fitur untuk pengurus lain. Tidak perlu diubah oleh siapa pun selain Dzaka.">WhatsApp Mac (khusus Dzaka)</PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <MacSync />
      </Suspense>
    </>
  );
}

async function MacSync() {
  await requireAdmin();
  await connection();
  const [data, mac, devices, h] = await Promise.all([readAsisten({ withLogs: false }), readMacSync(), readDevices(), headers()]);
  const chosen = new Set(mac.grup);
  const status = mac.status;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}` : "https://<situs>";
  const active = devices.filter((d) => !d.dicabut_pada);
  const revoked = devices.filter((d) => d.dicabut_pada);

  return (
    <div className="max-w-3xl space-y-8">
      <Notice>
        Skrip di Mac Dzaka membaca WhatsApp untuk Mac dan mengirim pesan baru dari grup yang dicentang di bawah ke situs ini, yang menambahkannya ke tab Chat grup itu, sekali sejam. Dengan begitu asisten tahu isi
        grup yang nomor asisten tidak bisa masuk. Hanya membaca: tidak ada pesan WhatsApp yang dikirim. Pesan dari chat lain tidak keluar dari Mac. Hanya berjalan selama Mac-nya menyala.
      </Notice>

      <section>
        <SectionTitle sub="Dilaporkan oleh skrip setiap kali berjalan.">Sinkron terakhir</SectionTitle>
        <Panel className="overflow-hidden">
          {!status ? (
            <p className="px-4 py-3.5 text-sm text-muted sm:px-6">Belum pernah berjalan.</p>
          ) : (
            <div className="divide-y divide-line">
              <p className={`px-4 py-3 text-[0.95rem] sm:px-6 ${status.error ? "text-late-ink" : ""}`}>
                {stampInTimeZone(status.at)}
                {status.perangkat ? ` · ${status.perangkat}` : ""}
                {status.error ? `: gagal. ${status.error}` : status.grup.length ? "" : ": tidak ada grup yang dipilih."}
              </p>
              {status.grup.length ? (
                <ul className="divide-y divide-line">
                  {status.grup.map((g) => (
                    <li key={g.nama} className="px-4 py-2.5 sm:px-6">
                      <span className="flex justify-between gap-3">
                        <span>{g.nama}</span>
                        <span className="tabular text-sm text-muted">+{g.ditambahkan} pesan</span>
                      </span>
                      {g.catatan ? <span className="mt-1 block text-sm text-muted">{g.catatan}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}
        </Panel>
      </section>

      <FormCard
        title="Grup yang disinkron"
        description="Dari tab AsistenInfoGrup. Grupnya dikenali dari id_grup, atau dari nama dan nama_lain yang sama persis dengan nama grup di WhatsApp. Grup yang sudah diterima asisten secara langsung hanya ditambah pesan dari sebelum itu."
      >
        {data.infos.length ? (
          <ActionForm action={saveMacGroupsAction} submitLabel="Simpan" layout="footer">
            <div className="grid gap-3">
              {data.infos.map((i) => {
                const joined = data.groups.find((g) => infoFor(g, data.infos) === i);
                const until = chatSpan(i.chat_sampai);
                return (
                  <label key={i.nama} className="flex items-start gap-3">
                    <input type="checkbox" name="grup" value={i.nama} defaultChecked={chosen.has(i.nama)} className={`mt-0.5 ${checkboxCls}`} />
                    <span>
                      <span className="font-medium">{i.nama}</span>
                      <span className="block text-sm text-muted">
                        {[joined?.aktif ? "asisten aktif di grup ini" : "asisten belum menerima grup ini", until.until ? `chat sampai ${until.until}` : "belum ada chat tersimpan"].join(" · ")}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </ActionForm>
        ) : (
          <p className="text-[0.95rem] text-muted">Tab AsistenInfoGrup masih kosong. Tulis grupnya di sana dulu.</p>
        )}
        {[...chosen].some((n) => !data.infos.some((i) => i.nama === n)) ? (
          <p className="mt-3 text-sm text-muted">Dipilih tetapi tidak ada lagi di AsistenInfoGrup: {[...chosen].filter((n) => !data.infos.some((i) => i.nama === n)).join(", ")}. Simpan untuk membuangnya.</p>
        ) : null}
      </FormCard>

      <section>
        <SectionTitle sub="Setiap Mac punya tokennya sendiri. Token hanya bisa membaca nama grup yang dicentang dan menambah pesan ke tab Chat-nya: tidak bisa membaca chat, mengirim pesan, atau menyentuh grup lain. Cabut token yang tidak dikenal atau perangkat yang hilang.">
          Perangkat
        </SectionTitle>
        <Panel className="overflow-hidden">
          {active.length ? (
            <ul className="divide-y divide-line">
              {active.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
                  <span>
                    <span className="font-medium">{d.nama}</span>
                    <span className="block text-sm text-muted">
                      dibuat {stampInTimeZone(d.dibuat_pada)} · {d.terakhir_dipakai ? `terakhir dipakai ${stampInTimeZone(d.terakhir_dipakai)}` : "belum pernah dipakai"}
                    </span>
                  </span>
                  <ActionForm action={revokeDeviceAction} submitLabel="Cabut" pendingLabel="…" variant="secondary" layout="button" confirmText={`Cabut token "${d.nama}"? Perangkat itu tidak bisa sinkron lagi sampai diberi token baru.`}>
                    <input type="hidden" name="id" value={d.id} />
                  </ActionForm>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-3.5 text-sm text-muted sm:px-6">Belum ada perangkat.</p>
          )}
        </Panel>
        {revoked.length ? <p className="mt-2 text-sm text-muted">Dicabut: {revoked.map((d) => `${d.nama} (${stampInTimeZone(d.dicabut_pada)})`).join(", ")}.</p> : null}
      </section>

      <FormCard title="Tambah perangkat" description="Token ditampilkan sekali saja. Di Sheet hanya tersimpan sidik (hash) tokennya.">
        <ActionForm action={addDeviceAction} submitLabel="Buat token" pendingLabel="Membuat…" layout="footer">
          <Field label="Nama perangkat" hint='Mis. "MacBook Dzaka". Muncul di daftar dan di laporan sinkron.'>
            <input name="nama" maxLength={60} required className={`${inputCls} max-w-sm`} />
          </Field>
        </ActionForm>
      </FormCard>

      <Card>
        <h3 className="font-semibold">Memasang di Mac</h3>
        <ol className="mt-2 list-decimal space-y-2 pl-5 text-[0.95rem] text-muted">
          <li>Pasang WhatsApp untuk Mac dan masuk dengan nomor Dzaka. Pesan lama ikut tersalin saat pertama masuk; yang lebih lama bisa diimpor dari ekspor chat di HP.</li>
          <li>Ambil salinan repo ini dan jalankan <code className="text-ink">pnpm install</code>.</li>
          <li>
            Buat token di atas, lalu file <code className="text-ink">.env.sinkron</code> di folder repo berisi <code className="break-all text-ink">ASISTEN_SYNC_URL={origin}</code> dan baris{" "}
            <code className="text-ink">ASISTEN_SYNC_TOKEN=…</code> dari token itu. Tidak perlu kunci Google.
          </li>
          <li>
            Beri Full Disk Access ke program node (System Settings → Privacy &amp; Security → Full Disk Access): macOS hanya mengizinkan program dengan akses itu membaca folder WhatsApp. Akses ini luas: node bisa
            membaca semua file. Jalankan <code className="text-ink">pnpm asisten:mac-sync --env .env.sinkron --cek</code> untuk melihat path node-nya dan mengecek akses serta tokennya.
          </li>
          <li>
            Coba sekali: <code className="text-ink">pnpm asisten:mac-sync --env .env.sinkron --dry-run</code>, lalu tanpa <code className="text-ink">--dry-run</code>.
          </li>
          <li>
            Jalankan tiap jam: <code className="text-ink">pnpm -s asisten:mac-sync --env .env.sinkron --plist &gt; ~/Library/LaunchAgents/com.dzaka.asisten-mac-sync.plist</code>, lalu{" "}
            <code className="text-ink">launchctl load -w ~/Library/LaunchAgents/com.dzaka.asisten-mac-sync.plist</code>. Lognya di <code className="text-ink">~/Library/Logs/asisten-mac-sync.log</code>.
          </li>
        </ol>
        <p className="mt-3 text-[0.95rem] text-muted">
          Kembali ke{" "}
          <Link href="/asisten/pengaturan" className="font-semibold text-ink underline">
            Pengaturan
          </Link>
          .
        </p>
      </Card>
    </div>
  );
}
