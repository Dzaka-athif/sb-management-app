import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field, FieldGroup } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { inputCls } from "@/components/styles";
import { buttonCls, FormCard, PageTitle, Panel, Skeleton } from "@/components/ui";
import { BlockTitle } from "../_parts/ui";
import { SheetList } from "./SheetList";
import { type Suggestion, Suggestions } from "./Suggestions";
import { mentionTokens } from "@/lib/asisten/address";
import { serviceAccountEmail } from "@/lib/asisten/pengajar-sheet";
import { idDigits, isHiddenId } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { getT, pageTitle } from "@/lib/i18n/server";
import { saveSettingsAction, setupTabsAction } from "../actions";

export const generateMetadata = () => pageTitle("Pengaturan", "Settings");

export default function AsistenSettingsPage() {
  return (
    <>
      <PageTitle sub={<T id="Berlaku untuk semua grup. Pengaturan per grup ada di halaman grupnya." en="Applies to all groups. Each group has its own settings on its page." />}>
        <T id="Pengaturan" en="Settings" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  await requireAdmin();
  await connection();
  const t = await getT();
  const data = await readAsisten({ withLogs: false });
  const s = data.settings;

  // Help for the two id fields: the "@digits" tags and the senders seen in the remembered group messages.
  const tags = new Map<string, number>();
  const senders = new Map<string, string>();
  for (const h of data.history.values()) {
    for (const m of h.messages) {
      for (const tag of mentionTokens(m.text)) tags.set(tag, (tags.get(tag) ?? 0) + 1);
      if (m.from && m.from !== "bot") senders.set(m.from, m.name || senders.get(m.from) || "");
    }
  }
  // Offered under the two id fields, most seen first, leaving out what is already filled in.
  const tagHints: Suggestion[] = [...tags.entries()]
    .filter(([tag]) => !s.identitas.includes(tag))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tag, n]) => ({ value: tag, label: `@${tag}`, meta: `${n}×` }));
  const senderHints: Suggestion[] = [...senders.entries()]
    .filter(([id]) => isHiddenId(id) && !s.pengirimTambahan.includes(idDigits(id)))
    .slice(0, 12)
    .map(([id, name]) => ({ value: idDigits(id), label: name || t("Tanpa nama", "No name"), meta: idDigits(id) }));
  const mainPengurus = env.adminContacts.map((c) => c.name || c.phone).join(", ");
  const url = env.asistenSheetId ? `https://docs.google.com/spreadsheets/d/${env.asistenSheetId}` : null;

  return (
    <div className="space-y-10">
      <FormCard>
        <ActionForm action={saveSettingsAction} submitLabel={t("Simpan pengaturan", "Save settings")} layout="footer">
          <FieldGroup title={t("Memanggil asisten", "Calling the assistant")} description={t("Selain dengan men-tag nomor asisten di grup.", "Besides tagging the assistant's number in the group.")}>
            <Field label={t("Kata panggil", "Call words")} className="sm:col-span-2" hint={t("Pesan yang diawali kata ini memanggil asisten, mis. “asisten, rangkum diskusi tadi”. Pisahkan dengan koma.", "Messages that start with one of these words call the assistant, e.g. “asisten, summarise that discussion”. Separate with commas.")}>
              <input name="kata_panggil" defaultValue={s.kataPanggil.join(", ")} className={inputCls} />
            </Field>
          </FieldGroup>

          <FieldGroup title={t("Batas", "Limits")} description={t("Pengaman biaya dan supaya grup tidak dibanjiri jawaban.", "Keeps costs down and stops groups being flooded with answers.")}>
            <Field label={t("Jawaban per grup per hari", "Answers per group per day")} className="sm:col-span-2">
              <input type="number" name="batas_harian" min={1} max={500} defaultValue={s.batasHarian} className={`${inputCls} tabular max-w-32`} />
            </Field>
          </FieldGroup>

          {/* Fields only Dzaka needs: folded, but still sent with the form. */}
          <details className="group/teknis mt-6 border-t border-line pt-4">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-semibold text-ink [&::-webkit-details-marker]:hidden">
              <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 text-muted transition-transform group-open/teknis:rotate-90 motion-reduce:transition-none">
                <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
              </svg>
              {t("Pengaturan teknis", "Technical settings")}
              <span className="font-normal text-muted">{t("(biasanya diatur Dzaka)", "(usually set by Dzaka)")}</span>
            </summary>
            <div className="mt-4">
              <FieldGroup title={t("Nomor asisten", "Assistant's number")} description={t("Supaya tag di grup sampai ke asisten.", "So that tags in groups reach the assistant.")}>
                <Field
                  label={t("Nomor dan id WhatsApp asisten", "The assistant's WhatsApp number and id")}
                  className="sm:col-span-2"
                  hint={t(
                    "Pisahkan dengan koma. Di grup, tag sering tertulis “@” + angka id, bukan nomor telepon. Tag asisten sekali di grup aktif, lalu pilih angka yang muncul di bawah.",
                    "Separate with commas. In groups, a tag is often written as “@” + an id number, not the phone number. Tag the assistant once in an active group, then choose the number that appears below.",
                  )}
                >
                  <input name="identitas" defaultValue={s.identitas.join(", ")} className={`${inputCls} tabular`} placeholder="61400000000, 123456789012345" />
                </Field>
                <div className="sm:col-span-2">
                  <Suggestions field="identitas" title={t("Tag yang sering muncul di grup (yang teratas biasanya asisten):", "Tags often seen in groups (the first is usually the assistant):")} items={tagHints} />
                </div>
              </FieldGroup>
              <FieldGroup
                title={t("Pengurus tambahan", "Extra committee members")}
                description={t(
                  `Pengurus utama: ${mainPengurus || "belum ada"}. Tambahkan di sini pengurus yang di grup hanya terlihat sebagai angka id.`,
                  `Main committee members: ${mainPengurus || "none yet"}. Add here anyone on the committee who only shows as an id number in groups.`,
                )}
              >
                <Field label={t("Id WhatsApp", "WhatsApp id")} optional className="sm:col-span-2" hint={t("Pisahkan dengan koma, atau pilih dari pengirim di bawah.", "Separate with commas, or choose from the senders below.")}>
                  <input name="pengirim_tambahan" defaultValue={s.pengirimTambahan.join(", ")} className={`${inputCls} tabular`} />
                </Field>
                <div className="sm:col-span-2">
                  <Suggestions field="pengirim_tambahan" title={t("Pengirim di grup yang terlihat hanya sebagai angka id:", "Senders in groups who only show as an id number:")} items={senderHints} />
                </div>
              </FieldGroup>
              <FieldGroup title={t("Foto grup", "Group photos")} description={t("Foto di grup aktif disimpan sementara; teks pesannya tetap.", "Photos in active groups are kept for a while; the message text stays.")}>
                <Field label={t("Disimpan selama (hari)", "Keep for (days)")} className="sm:col-span-2">
                  <input type="number" name="simpan_foto_hari" min={1} max={3650} defaultValue={s.simpanFotoHari} className={`${inputCls} tabular max-w-32`} />
                </Field>
              </FieldGroup>
            </div>
          </details>
        </ActionForm>
      </FormCard>

      <SheetList sheets={data.sheets} email={serviceAccountEmail()} />

      <section aria-labelledby="lainnya">
        <BlockTitle id="lainnya">{t("Lainnya", "Other")}</BlockTitle>
        <Panel className="overflow-hidden">
          <ul className="divide-y divide-line">
            <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="min-w-0">
                <p className="font-semibold text-ink">{t("Data asisten", "Assistant data")}</p>
                <p className="text-sm text-muted">
                  {env.asistenDemoMode
                    ? t("Data contoh di komputer ini: Google Sheet asisten belum disambungkan.", "Sample data on this computer: the assistant's Google Sheet isn't connected yet.")
                    : env.asistenOwnSheet
                      ? t("Semua data asisten dan satu tab chat per grup ada di Google Sheet asisten.", "All the assistant's data and one chat tab per group are in the assistant's Google Sheet.")
                      : t(
                          "Semua data asisten dan satu tab chat per grup ada di Google Sheet piket. (Dzaka: Sheet terpisah untuk asisten bisa diatur dengan ASISTEN_SHEET_ID.)",
                          "All the assistant's data and one chat tab per group are in the duty roster's Google Sheet. (Dzaka: a separate Sheet for the assistant can be set with ASISTEN_SHEET_ID.)",
                        )}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {url ? (
                  <a href={url} target="_blank" rel="noreferrer" className={buttonCls("secondary")}>
                    {t("Buka Sheet", "Open Sheet")}
                  </a>
                ) : null}
                <ActionForm action={setupTabsAction} submitLabel={t("Siapkan tab", "Set up tabs")} pendingLabel={t("Menyiapkan…", "Setting up…")} variant="secondary" layout="button" />
              </div>
            </li>
            <li className="relative flex items-center justify-between gap-3 px-4 py-4 hover:bg-well/70 sm:px-6">
              <div className="min-w-0">
                <Link href="/asisten/pengaturan/whatsapp-mac" className="font-semibold text-ink after:absolute after:inset-0">
                  WhatsApp Mac <span className="font-normal text-muted">{t("(khusus Dzaka)", "(for Dzaka only)")}</span>
                </Link>
                <p className="text-sm text-muted">{t("Pemakaian pribadi Dzaka: menyalin pesan grup yang tidak bisa dimasuki asisten. Pengurus lain tidak perlu membukanya.", "Dzaka's personal use: copies messages from groups the assistant can't join. The rest of the committee doesn't need to open it.")}</p>
              </div>
              <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 shrink-0 text-muted">
                <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
              </svg>
            </li>
          </ul>
        </Panel>
      </section>
    </div>
  );
}
