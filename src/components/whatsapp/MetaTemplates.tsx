import { ActionForm } from "@/components/ActionForm";
import { SyncControls } from "@/components/AutoRefresh";
import { env } from "@/lib/env";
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
    { name: t.reminder, languages: ["id", "en"], use: "Pengingat sewa ke penyewa" },
    { name: t.receipt, languages: ["id", "en"], use: "Kuitansi pembayaran ke penyewa" },
    { name: t.adminPayment, languages: ["id"], use: "Pembayaran baru ke admin (pengganti kartu dengan tombol)" },
    { name: t.paymentInfo, languages: ["id"], use: "Pembayaran diterima ke nomor pemberitahuan" },
    { name: t.adminDigest, languages: ["id"], use: "Ringkasan mingguan ke admin (Senin)" },
    { name: "piket_siap_admin", languages: ["id"], use: "Piket: pengumuman siap dicek (ke admin)" },
    { name: "piket_jumat_tugas", languages: ["id"], use: "Piket: giliran piket Jumatan" },
    { name: "khotbah_pengingat", languages: ["id"], use: "Piket: pengingat mingguan khotib dan muadzin" },
    { name: "khotbah_jadwal", languages: ["id"], use: "Piket: jadwal bulanan khotib dan muadzin" },
    { name: "piket_bersih_leader", languages: ["id"], use: "Piket: leader bersih masjid, minta membagi job" },
    { name: "piket_bersih_anggota", languages: ["id"], use: "Piket: giliran bersih masjid untuk anggota" },
    { name: "piket_cek", languages: ["id"], use: "Piket: tanya sudah/belum melaksanakan piket" },
    { name: "kafaroh_pengingat", languages: ["id"], use: "Piket: pengingat kafaroh bersih masjid" },
    { name: t.oldDebtReminder, languages: ["id", "en"], use: "Pengingat tunggakan lama ke penyewa (tanggal 1 tiap bulan, atau tombol di halaman penyewa)" },
  ].filter((u) => u.name);
}

const TEMPLATE_STATUS: Record<string, { label: string; cls: string }> = {
  APPROVED: { label: "Disetujui", cls: "bg-ok-soft text-ok-ink" },
  PENDING: { label: "Dalam review", cls: "bg-wait-soft text-wait-ink" },
  IN_APPEAL: { label: "Banding", cls: "bg-wait-soft text-wait-ink" },
  REJECTED: { label: "Ditolak", cls: "bg-late-soft text-late-ink" },
  PAUSED: { label: "Dijeda", cls: "bg-late-soft text-late-ink" },
  DISABLED: { label: "Nonaktif", cls: "bg-late-soft text-late-ink" },
};

function TemplateBadge({ t }: { t: TemplateInfo | undefined }) {
  const s = t ? (TEMPLATE_STATUS[t.status] ?? { label: t.status, cls: "bg-out-soft text-out-ink" }) : null;
  return (
    <span className={`inline-flex shrink-0 rounded-[4px] px-2 py-0.5 text-sm ${s ? s.cls : "bg-out-soft text-out-ink"}`}>
      {s ? s.label : "Belum dibuat"}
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
  const intro = (
    <div className="flex flex-col gap-3 border-y border-line bg-paper px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <p className="text-[0.95rem] text-ink-2">
        Status template langsung dari Meta, diperiksa{" "}
        <span className="tabular text-figure">{new Date().toLocaleTimeString("id-ID", { timeZone: "Australia/Sydney", timeStyle: "short" })}</span>.
      </p>
      <SyncControls seconds={60} storageKey="sb.templates.autoSync" />
    </div>
  );
  if (!env.waEnabled) {
    return <p className="border-t border-line px-4 py-4 text-muted sm:px-6">Meta Cloud API belum diatur.</p>;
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
        <span className="tabular text-figure">{approved}</span> disetujui
        {needsWork ? (
          <>
            , <span className="tabular text-figure">{needsWork}</span> belum dibuat atau belum disetujui
          </>
        ) : null}
        .{error ? <span className="text-late-ink"> Gagal dibaca dari Meta.</span> : null}
      </p>
      {intro}
      {error ? (
        <p className="px-4 py-4 text-late sm:px-6">Tidak bisa membaca template dari Meta: {error}</p>
      ) : (
        <ul className="divide-y divide-line">
          {used.map((u) => {
            // Text from Meta; an app-defined template not created yet shows the text it will be submitted with.
            const def = APP_TEMPLATES.find((a) => a.name === u.name);
            const texts = u.languages
              .map((lang) => {
                const t = find(u.name, lang);
                const text = t ? templateText(t) : def?.language === lang ? def.body : "";
                return { lang, text, buttons: t ? templateButtons(t) : [] };
              })
              .filter((x) => x.text);
            return (
              <li key={u.name} className="px-4 py-3.5 sm:px-6">
                <div className="font-semibold break-words">{u.name}</div>
                <div className="text-sm text-muted">{u.use}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {u.languages.map((lang) => {
                    const t = find(u.name, lang);
                    return (
                      <span key={lang} className="inline-flex items-center gap-1.5 text-sm">
                        <span className="font-medium uppercase text-ink-2">{lang}</span>
                        <TemplateBadge t={t} />
                        {t?.status === "REJECTED" && t.rejected_reason && t.rejected_reason !== "NONE" ? (
                          <span className="text-late">({t.rejected_reason})</span>
                        ) : null}
                        {t && textDiffersFromBot(t) ? <span className="text-late">teks bot berbeda dari template</span> : null}
                        {t && linkDiffersFromBot(t) ? <span className="text-late">link tombol masih alamat lama</span> : null}
                      </span>
                    );
                  })}
                </div>
                {texts.length ? (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-muted">Lihat isi template</summary>
                    <div className="mt-1 space-y-2">
                      {texts.map(({ lang, text, buttons }) => (
                        <div key={lang}>
                          {texts.length > 1 ? <div className="text-xs font-medium uppercase text-muted">{lang}</div> : null}
                          <p className="rounded-md bg-paper px-3 py-2 whitespace-pre-line text-ink-2">{text}</p>
                          {buttons.map((b) => (
                            <p key={b} className="mt-1 break-words text-ink-2 [overflow-wrap:anywhere]">
                              <span className="text-muted">{b.includes(" → ") ? "Tombol link:" : "Tombol balas:"}</span> {b}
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
              Template lain di akun (tidak dipakai bot): {others.map((t) => `${t.name} (${t.language})`).join(", ")}
            </li>
          ) : null}
        </ul>
      )}
      {differs.length ? (
        <div className="border-t border-line px-4 py-4 sm:px-6">
          <p className="mb-3 text-[0.95rem] text-ink-2">
            Teks atau link bot sudah berubah untuk: {differs.map((t) => `${t.name} (${t.language})`).join(", ")}. Ajukan ke Meta supaya pesan template sama dengan
            pesan biasa (teks dan link tombol diajukan sekaligus). Meta mereview ulang dan hanya mengizinkan sekitar satu perubahan per template per hari.
          </p>
          <ActionForm
            action={syncTemplatesAction}
            submitLabel="Samakan template dengan teks bot"
            pendingLabel="Mengajukan…"
            variant="secondary"
            confirmText="Ajukan teks bot ke Meta untuk template yang berbeda?"
          />
        </div>
      ) : null}
      {missingAppTemplates ? (
        <div className="border-t border-line px-4 py-4 sm:px-6">
          <ActionForm
            action={createTemplatesAction}
            submitLabel="Ajukan template yang belum ada ke Meta"
            pendingLabel="Mengajukan…"
            variant="secondary"
            confirmText="Ajukan template yang belum dibuat ke Meta untuk direview?"
          />
        </div>
      ) : null}
    </>
  );
}
