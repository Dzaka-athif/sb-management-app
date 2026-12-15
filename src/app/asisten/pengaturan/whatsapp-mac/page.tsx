import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { checkboxCls } from "@/components/styles";
import { Card, FormCard, Notice, PageTitle, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { chatSpan, infoFor } from "@/lib/asisten/group-info";
import { readAsisten, readMacSync } from "@/lib/asisten/store";
import { stampInTimeZone } from "@/lib/asisten/time";
import { requireAdmin } from "@/lib/auth";
import { saveMacGroupsAction } from "./actions";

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
  const [data, mac] = await Promise.all([readAsisten({ withLogs: false }), readMacSync()]);
  const chosen = new Set(mac.grup);
  const status = mac.status;

  return (
    <div className="max-w-3xl space-y-8">
      <Notice>
        Skrip di laptop Dzaka membaca WhatsApp untuk Mac miliknya dan menambahkan pesan baru dari grup yang dicentang di bawah ke tab Chat grup itu, sekali sejam. Dengan begitu asisten tahu isi grup yang nomor
        asisten tidak bisa masuk. Hanya membaca: tidak ada pesan yang dikirim. Pesan dari chat lain tidak keluar dari laptop. Hanya berjalan selama laptop Dzaka menyala.
      </Notice>

      <section>
        <SectionTitle sub="Ditulis oleh skrip di laptop Dzaka setiap kali berjalan.">Sinkron terakhir</SectionTitle>
        <Panel className="overflow-hidden">
          {!status ? (
            <p className="px-4 py-3.5 text-sm text-muted sm:px-6">Belum pernah berjalan.</p>
          ) : (
            <div className="divide-y divide-line">
              <p className={`px-4 py-3 text-[0.95rem] sm:px-6 ${status.error ? "text-late-ink" : ""}`}>
                {stampInTimeZone(status.at)}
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
        description='Dari tab AsistenInfoGrup. Grupnya dikenali dari id_grup, atau dari nama dan nama_lain yang sama persis dengan nama grup di WhatsApp. Grup yang sudah diterima asisten secara langsung hanya ditambah pesan dari sebelum itu.'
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

      <Card>
        <h3 className="font-semibold">Memasang di laptop Dzaka</h3>
        <ol className="mt-2 list-decimal space-y-2 pl-5 text-[0.95rem] text-muted">
          <li>Pasang WhatsApp untuk Mac dan masuk dengan nomor Dzaka. Pesan lama ikut tersalin saat pertama masuk; yang lebih lama bisa diimpor dari ekspor chat di HP.</li>
          <li>
            Beri Full Disk Access ke program node yang menjalankan skrip (System Settings → Privacy &amp; Security → Full Disk Access). Akses ini luas: node bisa membaca semua file. Jalankan{" "}
            <code className="text-ink">pnpm asisten:mac-sync --env .env.asisten --cek</code> untuk melihat path node-nya dan mengecek akses.
          </li>
          <li>
            Coba sekali: <code className="text-ink">pnpm asisten:mac-sync --env .env.asisten --dry-run</code>, lalu tanpa <code className="text-ink">--dry-run</code>.
          </li>
          <li>
            Jalankan tiap jam: <code className="text-ink">pnpm -s asisten:mac-sync --env .env.asisten --plist &gt; ~/Library/LaunchAgents/com.dzaka.asisten-mac-sync.plist</code>, lalu{" "}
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
