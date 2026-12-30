import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { checkboxCls, inputCls } from "@/components/styles";
import { BackLink, Card, FormCard, PageTitle, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { chatSpan, infoFor } from "@/lib/asisten/group-info";
import { readAsisten, readDevices, readMacSync } from "@/lib/asisten/store";
import { stampInTimeZone } from "@/lib/asisten/time";
import { requireAdmin } from "@/lib/auth";
import { getLang, getT, pageTitle } from "@/lib/i18n/server";
import { addDeviceAction, revokeDeviceAction, saveMacGroupsAction } from "./actions";

export const generateMetadata = () => pageTitle("WhatsApp Mac (khusus Dzaka)", "WhatsApp Mac (for Dzaka only)");

/** Khusus Dzaka (spec §17.10): Dzaka's personal sync from WhatsApp for Mac. Not linked in the menu; reached from Pengaturan. */
export default function MacSyncPage() {
  return (
    <>
      <BackLink href="/asisten/pengaturan">
        <T id="Pengaturan" en="Settings" />
      </BackLink>
      <PageTitle
        sub={
          <T
            id="Pemakaian pribadi Dzaka, bukan fitur untuk pengurus lain. Tidak perlu diubah oleh siapa pun selain Dzaka."
            en="Dzaka's personal use, not a feature for the rest of the committee. Nobody but Dzaka needs to change anything here."
          />
        }
      >
        <T id="WhatsApp Mac (khusus Dzaka)" en="WhatsApp Mac (for Dzaka only)" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <MacSync />
      </Suspense>
    </>
  );
}

async function MacSync() {
  await requireAdmin();
  await connection();
  const lang = await getLang();
  const t = await getT();
  const [data, mac, devices, h] = await Promise.all([readAsisten({ withLogs: false }), readMacSync(), readDevices(), headers()]);
  const chosen = new Set(mac.grup);
  const status = mac.status;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}` : "https://<situs>";
  const active = devices.filter((d) => !d.dicabut_pada);
  const gone = [...chosen].filter((n) => !data.infos.some((i) => i.nama === n));
  const revoked = devices.filter((d) => d.dicabut_pada);

  return (
    <div className="max-w-3xl space-y-8">
      <p className="max-w-2xl text-[0.95rem] text-ink-2">
        {t(
          "Skrip di Mac Dzaka membaca WhatsApp untuk Mac dan mengirim pesan baru dari grup yang dicentang di bawah ke situs ini, yang menambahkannya ke tab Chat grup itu, sekali sejam. Dengan begitu asisten tahu isi grup yang nomor asisten tidak bisa masuk. Hanya membaca: tidak ada pesan WhatsApp yang dikirim. Pesan dari chat lain tidak keluar dari Mac. Hanya berjalan selama Mac-nya menyala.",
          "A script on Dzaka's Mac reads WhatsApp for Mac and sends new messages from the groups ticked below to this site, which adds them to that group's Chat tab, once an hour. That way the assistant knows what is in groups its number can't join. It only reads: no WhatsApp messages are sent. Messages from other chats don't leave the Mac. It only runs while the Mac is on.",
        )}
      </p>

      <section>
        <SectionTitle sub={t("Dilaporkan oleh skrip setiap kali berjalan.", "Reported by the script each time it runs.")}>{t("Sinkron terakhir", "Last sync")}</SectionTitle>
        <Panel className="overflow-hidden">
          {!status ? (
            <p className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">{t("Belum pernah berjalan.", "Never run yet.")}</p>
          ) : (
            <div className="divide-y divide-line">
              <p className={`px-4 py-3 text-[0.95rem] sm:px-6 ${status.error ? "text-late-ink" : ""}`}>
                {stampInTimeZone(status.at, lang)}
                {status.perangkat ? ` · ${status.perangkat}` : ""}
                {status.error ? t(`: gagal. ${status.error}`, `: failed. ${status.error}`) : status.grup.length ? "" : t(": tidak ada grup yang dipilih.", ": no groups chosen.")}
              </p>
              {status.grup.length ? (
                <ul className="divide-y divide-line">
                  {status.grup.map((g) => (
                    <li key={g.nama} className="px-4 py-2.5 sm:px-6">
                      <span className="flex justify-between gap-3">
                        <span>{g.nama}</span>
                        <span className="tabular text-sm text-muted">{t(`+${g.ditambahkan} pesan`, `+${g.ditambahkan} message${g.ditambahkan === 1 ? "" : "s"}`)}</span>
                      </span>
                      {g.catatan ? <span lang="id" className="mt-1 block text-sm text-muted">{g.catatan}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}
        </Panel>
      </section>

      <FormCard
        title={t("Grup yang disinkron", "Synced groups")}
        description={t(
          "Dari tab AsistenInfoGrup. Grupnya dikenali dari id_grup, atau dari nama dan nama_lain yang sama persis dengan nama grup di WhatsApp. Grup yang sudah diterima asisten secara langsung hanya ditambah pesan dari sebelum itu.",
          "From the AsistenInfoGrup tab. A group is matched by id_grup, or by a nama or nama_lain that is exactly the group's name in WhatsApp. Groups the assistant already receives live only get messages from before that.",
        )}
      >
        {data.infos.length ? (
          <ActionForm action={saveMacGroupsAction} submitLabel={t("Simpan", "Save")} layout="footer">
            <div className="grid gap-3">
              {data.infos.map((i) => {
                const joined = data.groups.find((g) => infoFor(g, data.infos) === i);
                const until = chatSpan(i.chat_sampai, lang);
                return (
                  <label key={i.nama} className="flex items-start gap-3">
                    <input type="checkbox" name="grup" value={i.nama} defaultChecked={chosen.has(i.nama)} className={`mt-0.5 ${checkboxCls}`} />
                    <span>
                      <span className="font-medium">{i.nama}</span>
                      <span className="block text-sm text-muted">
                        {[
                          joined?.aktif ? t("asisten aktif di grup ini", "the assistant is active in this group") : t("asisten belum menerima grup ini", "the assistant doesn't receive this group yet"),
                          until.until ? t(`chat sampai ${until.until}`, `chat up to ${until.until}`) : t("belum ada chat tersimpan", "no saved chat yet"),
                        ].join(" · ")}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </ActionForm>
        ) : (
          <p className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">{t("Tab AsistenInfoGrup masih kosong. Tulis grupnya di sana dulu.", "The AsistenInfoGrup tab is still empty. Add the groups there first.")}</p>
        )}
        {gone.length ? (
          <p className="px-4 pb-4 text-sm text-muted sm:px-6">
            {t(`Dipilih tetapi tidak ada lagi di AsistenInfoGrup: ${gone.join(", ")}. Simpan untuk membuangnya.`, `Chosen but no longer in AsistenInfoGrup: ${gone.join(", ")}. Save to drop them.`)}
          </p>
        ) : null}
      </FormCard>

      <section>
        <SectionTitle
          sub={t(
            "Setiap Mac punya tokennya sendiri. Token hanya bisa membaca nama grup yang dicentang dan menambah pesan ke tab Chat-nya: tidak bisa membaca chat, mengirim pesan, atau menyentuh grup lain. Cabut token yang tidak dikenal atau perangkat yang hilang.",
            "Each Mac has its own token. A token can only read the names of the ticked groups and add messages to their Chat tab: it can't read chats, send messages or touch other groups. Revoke tokens you don't recognise and lost devices.",
          )}
        >
          {t("Perangkat", "Devices")}
        </SectionTitle>
        <Panel className="overflow-hidden">
          {active.length ? (
            <ul className="divide-y divide-line">
              {active.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
                  <span>
                    <span className="font-medium">{d.nama}</span>
                    <span className="block text-sm text-muted">
                      {t("dibuat", "created")} {stampInTimeZone(d.dibuat_pada, lang)} ·{" "}
                      {d.terakhir_dipakai ? t(`terakhir dipakai ${stampInTimeZone(d.terakhir_dipakai)}`, `last used ${stampInTimeZone(d.terakhir_dipakai, "en")}`) : t("belum pernah dipakai", "never used")}
                    </span>
                  </span>
                  <ActionForm action={revokeDeviceAction} submitLabel={t("Cabut", "Revoke")} pendingLabel={t("Mencabut…", "Revoking…")} variant="danger" layout="button" confirmText={t(`Cabut token "${d.nama}"? Perangkat itu tidak bisa sinkron lagi sampai diberi token baru.`, `Revoke the token for "${d.nama}"? That device can't sync until it gets a new token.`)}>
                    <input type="hidden" name="id" value={d.id} />
                  </ActionForm>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">{t("Belum ada perangkat.", "No devices yet.")}</p>
          )}
        </Panel>
        {revoked.length ? <p className="mt-2 text-sm text-muted">{t("Dicabut", "Revoked")}: {revoked.map((d) => `${d.nama} (${stampInTimeZone(d.dicabut_pada, lang)})`).join(", ")}.</p> : null}
      </section>

      <FormCard title={t("Tambah perangkat", "Add a device")} description={t("Token ditampilkan sekali saja. Di Sheet hanya tersimpan sidik (hash) tokennya.", "The token is shown only once. The Sheet stores just its hash.")}>
        <ActionForm action={addDeviceAction} submitLabel={t("Buat token", "Create token")} pendingLabel={t("Membuat…", "Creating…")} layout="footer">
          <Field label={t("Nama perangkat", "Device name")} hint={t('Mis. "MacBook Dzaka". Muncul di daftar dan di laporan sinkron.', 'E.g. "MacBook Dzaka". Shown in the list and in the sync report.')}>
            <input name="nama" maxLength={60} required className={`${inputCls} max-w-sm`} />
          </Field>
        </ActionForm>
      </FormCard>

      <Card>
        <h3 className="font-semibold">{t("Memasang di Mac", "Setting up on a Mac")}</h3>
        <ol className="mt-2 list-decimal space-y-2 pl-5 text-[0.95rem] text-muted [&_code]:break-all">
          <li>
            {t(
              "Pasang WhatsApp untuk Mac dan masuk dengan nomor Dzaka. Pesan lama ikut tersalin saat pertama masuk; yang lebih lama bisa diimpor dari ekspor chat di HP.",
              "Install WhatsApp for Mac and log in with Dzaka's number. Old messages are copied at the first login; anything older can be imported from a chat export on the phone.",
            )}
          </li>
          <li>
            {t("Ambil salinan repo ini dan jalankan", "Get a copy of this repo and run")} <code className="text-ink">pnpm install</code>.
          </li>
          <li>
            <T
              id={
                <>
                  Buat token di atas, lalu file <code className="text-ink">.env.sinkron</code> di folder repo berisi <code className="break-all text-ink">ASISTEN_SYNC_URL={origin}</code> dan baris{" "}
                  <code className="text-ink">ASISTEN_SYNC_TOKEN=…</code> dari token itu. Tidak perlu kunci Google.
                </>
              }
              en={
                <>
                  Create a token above, then a file <code className="text-ink">.env.sinkron</code> in the repo folder with <code className="break-all text-ink">ASISTEN_SYNC_URL={origin}</code> and the line{" "}
                  <code className="text-ink">ASISTEN_SYNC_TOKEN=…</code> from that token. No Google key needed.
                </>
              }
            />
          </li>
          <li>
            <T
              id={
                <>
                  Beri Full Disk Access ke program node (System Settings → Privacy &amp; Security → Full Disk Access): macOS hanya mengizinkan program dengan akses itu membaca folder WhatsApp. Akses ini luas: node bisa
                  membaca semua file. Jalankan <code className="text-ink">pnpm asisten:mac-sync --env .env.sinkron --cek</code> untuk melihat path node-nya dan mengecek akses serta tokennya.
                </>
              }
              en={
                <>
                  Give the node program Full Disk Access (System Settings → Privacy &amp; Security → Full Disk Access): macOS only lets programs with that access read the WhatsApp folder. This access is broad: node
                  can read every file. Run <code className="text-ink">pnpm asisten:mac-sync --env .env.sinkron --cek</code> to see the path to node and check the access and token.
                </>
              }
            />
          </li>
          <li>
            {/* i18n-ok: commands */}
            {t("Coba sekali:", "Try it once:")} <code className="text-ink">pnpm asisten:mac-sync --env .env.sinkron --dry-run</code>, {t("lalu tanpa", "then without")} <code className="text-ink">--dry-run</code>.
          </li>
          <li>
            {/* i18n-ok: commands */}
            {t("Jalankan tiap jam:", "Run it every hour:")} <code className="text-ink">pnpm -s asisten:mac-sync --env .env.sinkron --plist &gt; ~/Library/LaunchAgents/com.dzaka.asisten-mac-sync.plist</code>, {t("lalu", "then")}{" "}
            {/* i18n-ok: a command and a file */}
            <code className="text-ink">launchctl load -w ~/Library/LaunchAgents/com.dzaka.asisten-mac-sync.plist</code>. {t("Lognya di", "The log is in")} <code className="text-ink">~/Library/Logs/asisten-mac-sync.log</code>.
          </li>
        </ol>
      </Card>
    </div>
  );
}
