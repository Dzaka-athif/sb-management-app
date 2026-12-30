import { ActionForm, Field } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { inputCls } from "@/components/styles";
import { FormCard, Panel } from "@/components/ui";
import { type AsistenSheet, JENIS_LABEL, JENIS_LABEL_EN, type SheetJenis, STATUS_LABEL, STATUS_LABEL_EN } from "@/lib/asisten/sheet-list";
import { formatInTimeZone } from "@/lib/asisten/time";
import { getLang, getT } from "@/lib/i18n/server";
import type { Pair, Translate } from "@/lib/i18n/shared";
import { checkSheetsAction, deleteSheetAction, saveSheetAction } from "../actions";
import { BlockTitle, State, TextLink } from "../_parts/ui";

const SIAPA: Record<AsistenSheet["siapa"], Pair> = {
  admin: ["Admin saja", "Admin only"],
  pengurus: ["Semua pengurus", "All committee members"],
  semua: ["Semua, juga di grup", "Everyone, also in groups"],
};

/** The Google Sheets the assistant may open (spec §17.12): what it's allowed to do, and what it really can. */
export async function SheetList({ sheets, email }: { sheets: AsistenSheet[]; email: string }) {
  const t = await getT();
  return (
    <section aria-labelledby="sheet">
      <BlockTitle
        id="sheet"
        sub={t(
          "Semua Google Sheet yang dipakai asisten. Perubahan hanya bisa diminta admin lewat chat pribadi, dan baru disimpan setelah dibalas “ya”. Sheet aplikasi punya aturannya sendiri.",
          "Every Google Sheet the assistant uses. Only admins can ask for changes, in a private chat, and they are saved only after the reply “ya” (yes). The app's own sheets have their own rules.",
        )}
        aside={sheets.length ? <ActionForm action={checkSheetsAction} submitLabel={t("Cek akses", "Check access")} pendingLabel={t("Mengecek…", "Checking…")} variant="secondary" layout="button" /> : null}
      >
        Google Sheet
      </BlockTitle>
      <div className="space-y-3">
        <Panel className="overflow-hidden">
          <p className="px-4 py-3.5 text-[0.95rem] wrap-anywhere text-muted sm:px-6">
            <T
              id={
                <>
                  Bagikan setiap sheet ke <span className="font-medium text-ink select-all">{email || "akun layanan Google situs ini"}</span>: sebagai Viewer bila hanya dibaca, Editor bila boleh diubah.
                </>
              }
              en={
                <>
                  Share each sheet with <span className="font-medium text-ink select-all">{email || "this site's Google service account"}</span>: as Viewer if it&apos;s only read, as Editor if it may be edited.
                </>
              }
            />
          </p>
          {sheets.length ? (
            <ul className="divide-y divide-line border-t border-line">
              {sheets.map((s) => (
                <SheetItem key={s.nama} sheet={s} />
              ))}
            </ul>
          ) : (
            <p className="border-t border-line px-4 py-4 text-[0.95rem] text-muted sm:px-6">{t("Belum ada. Tambahkan yang pertama di bawah.", "None yet. Add the first one below.")}</p>
          )}
        </Panel>
        <FormCard title={t("Tambah sheet", "Add a sheet")} description={t("Asisten langsung mengecek apakah sheetnya bisa dibuka.", "The assistant checks right away whether the sheet can be opened.")}>
          <ActionForm action={saveSheetAction} submitLabel={t("Tambah", "Add")} pendingLabel={t("Mengecek…", "Checking…")} layout="footer" resetOnSuccess>
            <SheetFields />
          </ActionForm>
        </FormCard>
      </div>
    </section>
  );
}

function access(s: AsistenSheet, t: Translate) {
  if (s.status === "") return <State tone="off">{t("Belum dicek", "Not checked yet")}</State>;
  if (s.status === "tidak") return <State tone="late">{t("Belum bisa dibuka", "Can't be opened yet")}</State>;
  if (s.akses === "ubah" && s.status === "baca") return <State tone="wait">{t("Baru bisa dibaca", "Can only read so far")}</State>;
  if (s.jenis === "aplikasi") return s.status === "baca" ? <State tone="wait">{t("Baru bisa dibaca", "Can only read so far")}</State> : <State tone="ok">{t("Punya alat sendiri", "Has its own tools")}</State>;
  return <State tone="ok">{s.akses === "ubah" ? t("Baca dan ubah", "Read and edit") : t("Hanya baca", "Read only")}</State>;
}

async function SheetItem({ sheet: s }: { sheet: AsistenSheet }) {
  const lang = await getLang();
  const t = await getT();
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 hover:bg-well/70 focus-visible:outline-offset-[-2px] sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 gap-x-6 gap-y-1 md:grid-cols-[minmax(0,1fr)_11rem]">
            <span className="min-w-0">
              <span className="block font-semibold wrap-anywhere text-ink">{s.nama}</span>
              <span className="block text-sm wrap-anywhere text-muted">
                {s.jenis === "aplikasi" ? t("Sheet aplikasi", "App sheet") : t(...SIAPA[s.siapa])}
                {s.untuk ? ` · ${s.untuk}` : s.jenis !== "umum" ? ` · ${t(JENIS_LABEL[s.jenis], JENIS_LABEL_EN[s.jenis])}` : ""}
              </span>
            </span>
            <span className="md:text-right">{access(s, t)}</span>
          </span>
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none">
            <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
          </svg>
        </summary>
        <div className="border-t border-line bg-well/40 px-4 py-4 sm:px-6">
          <p className="mb-4 text-sm text-muted">
            {s.status ? (
              <>
                <T
                  id={
                    <>
                      Akses akun aplikasi: <span className="font-medium text-ink">{STATUS_LABEL[s.status]}</span>, dicek <span className="tabular">{formatInTimeZone(s.dicek_pada)}</span>.
                    </>
                  }
                  en={
                    <>
                      With the app&apos;s account: <span className="font-medium text-ink">{STATUS_LABEL_EN[s.status]}</span>, checked <span className="tabular">{formatInTimeZone(s.dicek_pada, lang)}</span>.
                    </>
                  }
                />{" "}
                {s.status === "tidak" ? t("Periksa linknya, dan bagikan sheetnya ke akun di atas. ", "Check the link, and share the sheet with the account above. ") : s.status === "baca" && (s.akses === "ubah" || s.jenis === "aplikasi") ? t("Supaya bisa diubah, bagikan sebagai Editor. ", "To allow editing, share it as Editor. ") : s.status === "ubah" && s.akses === "baca" && s.jenis !== "aplikasi" ? t("Asisten tetap hanya membaca. ", "The assistant still only reads it. ") : ""}
              </>
            ) : (
              t("Aksesnya belum dicek. ", "Access hasn't been checked yet. ")
            )}
            <TextLink href={s.link} external>
              {t("Buka sheet", "Open sheet")}
            </TextLink>
          </p>
          {s.jenis === "aplikasi" ? (
            <p className="text-sm text-muted">
              {t(
                "Data aplikasi sendiri, jadi selalu ada di daftar dan tidak dibuka seperti tabel biasa. Asisten memakainya lewat alat khusus dengan aturannya sendiri.",
                "The app's own data, so it is always in the list and isn't opened like a plain table. The assistant uses it through special tools with their own rules.",
              )}
            </p>
          ) : (
            <>
              <ActionForm action={saveSheetAction} submitLabel={t("Simpan", "Save")} pendingLabel={t("Mengecek…", "Checking…")}>
                <input type="hidden" name="sekarang" value={s.nama} />
                <SheetFields sheet={s} />
              </ActionForm>
              <div className="mt-4 border-t border-line pt-4">
                <ActionForm action={deleteSheetAction} submitLabel={t("Hapus dari daftar", "Remove from the list")} pendingLabel={t("Menghapus…", "Removing…")} variant="danger" layout="button" confirmText={t(`Hapus ${s.nama} dari daftar? Isi Google Sheet-nya tidak berubah.`, `Remove ${s.nama} from the list? The Google Sheet itself doesn't change.`)}>
                  <input type="hidden" name="nama" value={s.nama} />
                </ActionForm>
              </div>
            </>
          )}
        </div>
      </details>
    </li>
  );
}

async function SheetFields({ sheet: s }: { sheet?: AsistenSheet }) {
  const t = await getT();
  const jenis = (k: SheetJenis) => t(JENIS_LABEL[k], JENIS_LABEL_EN[k]);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t("Nama", "Name")} hint={t("Sebutannya di chat, mis. “Kas kelompok”.", "What people call it in chat, e.g. “Kas kelompok”.")}>
        <input name="nama" required maxLength={80} defaultValue={s?.nama} className={inputCls} />
      </Field>
      <Field label={t("Jenis", "Type")} hint={t("Jadwal pengajar dan absensi punya susunan khusus; selain itu pilih tabel biasa.", "Teachers' schedules and attendance lists have a special layout; for anything else choose plain table.")}>
        <select name="jenis" defaultValue={s?.jenis ?? "umum"} className={inputCls}>
          {(Object.keys(JENIS_LABEL) as SheetJenis[]).filter((k) => k !== "aplikasi").map((k) => (
            <option key={k} value={k}>
              {jenis(k)[0].toUpperCase() + jenis(k).slice(1)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("Link Google Sheet", "Google Sheet link")} className="sm:col-span-2">
        <input name="link" required defaultValue={s?.link} className={inputCls} placeholder="https://docs.google.com/spreadsheets/d/…" />
      </Field>
      <Field label={t("Isinya apa", "What's in it")} optional className="sm:col-span-2" hint={t("Supaya asisten tahu kapan membukanya, mis. “Pemasukan dan pengeluaran kas, satu tab per bulan”.", "So the assistant knows when to open it, e.g. “Money in and out, one tab per month”.")}>
        <input name="untuk" maxLength={300} defaultValue={s?.untuk} className={inputCls} />
      </Field>
      <Field label={t("Siapa yang boleh bertanya", "Who can ask about it")} hint={t("Absensi selalu untuk admin saja.", "Attendance is always admin only.")}>
        <select name="siapa" defaultValue={s?.siapa ?? "admin"} className={inputCls}>
          {(Object.keys(SIAPA) as AsistenSheet["siapa"][]).map((k) => (
            <option key={k} value={k}>
              {t(...SIAPA[k])}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("Asisten boleh", "The assistant may")} hint={t("Mengubah hanya atas permintaan admin.", "It edits only when an admin asks.")}>
        <select name="akses" defaultValue={s?.akses ?? "baca"} className={inputCls}>
          <option value="baca">{t("Hanya membaca", "Only read")}</option>
          <option value="ubah">{t("Membaca dan mengubah", "Read and edit")}</option>
        </select>
      </Field>
    </div>
  );
}
