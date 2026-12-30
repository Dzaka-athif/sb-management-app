import { ActionForm } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { SyncControls } from "@/components/AutoRefresh";
import { env } from "@/lib/env";
import { getLang } from "@/lib/i18n/server";
import { type Pair, translator } from "@/lib/i18n/shared";
import { APP_TEMPLATES, linkDiffersFromBot, listTemplates, templateButtons, templateText, textDiffersFromBot, type TemplateInfo } from "@/lib/whatsapp/templates";
import { createTemplatesAction, syncTemplatesAction } from "@/app/sb-management/admin/actions";

/*
 * Meta-approved WhatsApp templates (moved here from Pengaturan). Meta uses them when the 24-hour
 * window is closed; through Kirimi the bot sends the same text as a normal message.
 */

/** The templates the bot sends when someone's 24-hour window is closed, and the languages it needs. */
function usedTemplates() {
  const t = env.waTemplates;
  return [
    { name: t.reminder, languages: ["id", "en"], use: ["Pengingat sewa ke penyewa", "Rent reminder to the renter"] as Pair },
    { name: t.receipt, languages: ["id", "en"], use: ["Kuitansi pembayaran ke penyewa", "Payment receipt to the renter"] as Pair },
    { name: t.adminPayment, languages: ["id"], use: ["Pembayaran baru ke admin (pengganti kartu dengan tombol)", "New payment to the admin (instead of the card with buttons)"] as Pair },
    { name: t.paymentInfo, languages: ["id"], use: ["Pembayaran diterima ke nomor pemberitahuan", "Payment received, to the notification numbers"] as Pair },
    { name: t.adminDigest, languages: ["id"], use: ["Ringkasan mingguan ke admin (Senin)", "Weekly summary to the admin (Monday)"] as Pair },
    { name: "piket_siap_admin", languages: ["id"], use: ["Piket: pengumuman siap dicek (ke admin)", "Duty: announcement ready to check (to the admin)"] as Pair },
    { name: "piket_jumat_tugas", languages: ["id"], use: ["Piket: giliran piket Jumatan", "Duty: Friday duty turn"] as Pair },
    { name: "khotbah_pengingat", languages: ["id"], use: ["Piket: pengingat mingguan khotib dan muadzin", "Duty: weekly khotib and muadzin reminder"] as Pair },
    { name: "khotbah_jadwal", languages: ["id"], use: ["Piket: jadwal bulanan khotib dan muadzin", "Duty: monthly khotib and muadzin schedule"] as Pair },
    { name: "piket_bersih_leader", languages: ["id"], use: ["Piket: leader bersih masjid, minta membagi job", "Duty: masjid cleaning leader, asked to split the jobs"] as Pair },
    { name: "piket_bersih_anggota", languages: ["id"], use: ["Piket: giliran bersih masjid untuk anggota", "Duty: masjid cleaning turn for members"] as Pair },
    { name: "piket_cek", languages: ["id"], use: ["Piket: tanya sudah/belum melaksanakan piket", "Duty: asks if the duty was done"] as Pair },
    { name: "kafaroh_pengingat", languages: ["id"], use: ["Piket: pengingat kafaroh bersih masjid", "Duty: masjid cleaning kafaroh reminder"] as Pair },
    { name: t.oldDebtReminder, languages: ["id", "en"], use: ["Pengingat tunggakan lama ke penyewa (tanggal 1 tiap bulan, atau tombol di halaman penyewa)", "Old arrears reminder to the renter (1st of each month, or the button on the renter's page)"] as Pair },
  ].filter((u) => u.name);
}

const TEMPLATE_STATUS: Record<string, { label: Pair; cls: string }> = {
  APPROVED: { label: ["Disetujui", "Approved"], cls: "bg-ok-soft text-ok-ink" },
  PENDING: { label: ["Dalam review", "In review"], cls: "bg-wait-soft text-wait-ink" },
  IN_APPEAL: { label: ["Banding", "In appeal"], cls: "bg-wait-soft text-wait-ink" },
  REJECTED: { label: ["Ditolak", "Rejected"], cls: "bg-late-soft text-late-ink" },
  PAUSED: { label: ["Dijeda", "Paused"], cls: "bg-late-soft text-late-ink" },
  DISABLED: { label: ["Nonaktif", "Disabled"], cls: "bg-late-soft text-late-ink" },
};

function TemplateBadge({ t }: { t: TemplateInfo | undefined }) {
  const s = t ? (TEMPLATE_STATUS[t.status] ?? { label: [t.status, t.status] as Pair, cls: "bg-out-soft text-out-ink" }) : null;
  return (
    <span className={`inline-flex shrink-0 rounded-[4px] px-2 py-0.5 text-sm ${s ? s.cls : "bg-out-soft text-out-ink"}`}>
      {s ? <T id={s.label[0]} en={s.label[1]} /> : <T id="Belum dibuat" en="Not made yet" />}
    </span>
  );
}

/** Piket templates are named piket_*, khotbah_* and kafaroh_*; everything else belongs to rent. */
const isPiket = (name: string) => /^(piket_|khotbah_|kafaroh_)/.test(name);

/**
 * Approval status of the Meta templates for one section, for its "Nomor Meta lama" sheet
 * (content only, no sheet of its own).
 */
export async function MetaTemplateStatus({ section }: { section: "sewa" | "piket" }) {
  const lang = await getLang();
  const t = translator(lang);
  const intro = (
    <div className="flex flex-col gap-3 border-y border-line bg-well px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <p className="text-[0.95rem] text-ink-2">
        {t("Status template langsung dari Meta, diperiksa", "Template status straight from Meta, checked at")}{" "}
        <span className="tabular text-ink">{new Date().toLocaleTimeString(lang === "en" ? "en-AU" : "id-ID", { timeZone: "Australia/Sydney", timeStyle: "short" })}</span>.
      </p>
      <SyncControls seconds={60} storageKey="sb.templates.autoSync" />
    </div>
  );
  if (!env.waEnabled) {
    return <p className="border-t border-line px-4 py-4 text-muted sm:px-6">{t("Meta Cloud API belum diatur.", "The Meta Cloud API isn't set up.")}</p>;
  }

  let templates: TemplateInfo[] = [];
  let error = "";
  try {
    templates = await listTemplates();
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  const find = (name: string, language: string) => templates.find((t) => t.name === name && t.language === language);
  const used = usedTemplates().filter((u) => (section === "piket") === isPiket(u.name));
  const usedNames = new Set(used.map((u) => u.name));
  const others = section === "sewa" ? templates.filter((t) => !usedNames.has(t.name) && !isPiket(t.name)) : [];
  const missingAppTemplates = !error && APP_TEMPLATES.some((a) => (section === "piket") === isPiket(a.name) && !find(a.name, a.language));
  const differs = error ? [] : templates.filter((t) => (section === "piket") === isPiket(t.name) && (textDiffersFromBot(t) || linkDiffersFromBot(t)));
  const slots = used.flatMap((u) => u.languages.map((lang) => find(u.name, lang)));
  const approved = slots.filter((t) => t?.status === "APPROVED").length;
  const needsWork = slots.length - approved;

  return (
    <>
      <p className="px-4 pb-3 text-[0.95rem] text-ink-2 sm:px-6">
        <span className="tabular text-ink">{approved}</span> {t("disetujui", "approved")}
        {needsWork ? (
          <>
            , <span className="tabular text-ink">{needsWork}</span> {t("belum dibuat atau belum disetujui", "not made or not approved yet")}
          </>
        ) : null}
        .{error ? <span className="text-late-ink"> {t("Gagal dibaca dari Meta.", "Couldn't read from Meta.")}</span> : null}
      </p>
      {intro}
      {error ? (
        <p className="px-4 py-4 text-late sm:px-6">
          {t("Tidak bisa membaca template dari Meta", "Can't read the templates from Meta")}: {error}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {used.map((u) => {
            // Text from Meta; an app-defined template not created yet shows the text it will be submitted with.
            const def = APP_TEMPLATES.find((a) => a.name === u.name);
            const texts = u.languages
              .map((lang) => {
                const info = find(u.name, lang);
                const text = info ? templateText(info) : def?.language === lang ? def.body : "";
                return { lang, text, buttons: info ? templateButtons(info) : [] };
              })
              .filter((x) => x.text);
            return (
              <li key={u.name} className="px-4 py-3.5 sm:px-6">
                <div className="font-semibold break-words">{u.name}</div>
                <div className="text-sm text-muted">{t(...u.use)}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {u.languages.map((lang) => {
                    const info = find(u.name, lang);
                    return (
                      <span key={lang} className="inline-flex items-center gap-1.5 text-sm">
                        <span className="font-medium uppercase text-ink-2">{lang}</span>
                        <TemplateBadge t={info} />
                        {info?.status === "REJECTED" && info.rejected_reason && info.rejected_reason !== "NONE" ? (
                          <span className="text-late">({info.rejected_reason})</span>
                        ) : null}
                        {info && textDiffersFromBot(info) ? <span className="text-late">{t("teks bot berbeda dari template", "the bot's text differs from the template")}</span> : null}
                        {info && linkDiffersFromBot(info) ? <span className="text-late">{t("link tombol masih alamat lama", "the button link is still the old address")}</span> : null}
                      </span>
                    );
                  })}
                </div>
                {texts.length ? (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-muted">{t("Lihat isi template", "See the template text")}</summary>
                    <div className="mt-1 space-y-2">
                      {texts.map(({ lang, text, buttons }) => (
                        <div key={lang}>
                          {texts.length > 1 ? <div className="text-xs font-medium uppercase text-muted">{lang}</div> : null}
                          <p lang={lang} className="rounded-md bg-well px-3 py-2 whitespace-pre-line text-ink-2">{text}</p>
                          {buttons.map((b) => (
                            <p key={b} className="mt-1 break-words text-ink-2 [overflow-wrap:anywhere]">
                              <span className="text-muted">{b.includes(" → ") ? t("Tombol link:", "Link button:") : t("Tombol balas:", "Reply button:")}</span> {b}
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}
              </li>
            );
          })}
          {others.length ? (
            <li className="px-4 py-3.5 text-sm text-muted sm:px-6">
              {t("Template lain di akun (tidak dipakai bot)", "Other templates in the account (not used by the bot)")}: {others.map((t) => `${t.name} (${t.language})`).join(", ")}
            </li>
          ) : null}
        </ul>
      )}
      {differs.length ? (
        <div className="border-t border-line px-4 py-4 sm:px-6">
          <p className="mb-3 text-[0.95rem] text-ink-2">
            {t("Teks atau link bot sudah berubah untuk", "The bot's text or link has changed for")}: {differs.map((d) => `${d.name} (${d.language})`).join(", ")}.{" "}
            {t(
              "Ajukan ke Meta supaya pesan template sama dengan pesan biasa (teks dan link tombol diajukan sekaligus). Meta mereview ulang dan hanya mengizinkan sekitar satu perubahan per template per hari.",
              "Submit them to Meta so template messages match the normal ones (text and button link go together). Meta reviews them again and allows about one change per template per day.",
            )}
          </p>
          <ActionForm
            action={syncTemplatesAction}
            submitLabel={t("Samakan template dengan teks bot", "Match templates to the bot's text")}
            pendingLabel={t("Mengajukan…", "Submitting…")}
            variant="secondary"
            confirmText={t("Ajukan teks bot ke Meta untuk template yang berbeda?", "Submit the bot's text to Meta for the templates that differ?")}
          />
        </div>
      ) : null}
      {missingAppTemplates ? (
        <div className="border-t border-line px-4 py-4 sm:px-6">
          <ActionForm
            action={createTemplatesAction}
            submitLabel={t("Ajukan template yang belum ada ke Meta", "Submit missing templates to Meta")}
            pendingLabel={t("Mengajukan…", "Submitting…")}
            variant="secondary"
            confirmText={t("Ajukan template yang belum dibuat ke Meta untuk direview?", "Submit the templates that don't exist yet to Meta for review?")}
          />
        </div>
      ) : null}
    </>
  );
}
