import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { FormCard, Panel } from "@/components/ui";
import { type AsistenSheet, JENIS_LABEL, type SheetJenis, STATUS_LABEL } from "@/lib/asisten/sheet-list";
import { formatInTimeZone } from "@/lib/asisten/time";
import { checkSheetsAction, deleteSheetAction, saveSheetAction } from "../actions";
import { BlockTitle, State, TextLink } from "../_parts/ui";

const SIAPA: Record<AsistenSheet["siapa"], string> = { admin: "Admin saja", pengurus: "Semua pengurus", semua: "Semua, juga di grup" };

/** The Google Sheets the assistant may open (spec §17.12): what it's allowed to do, and what it really can. */
export function SheetList({ sheets, email }: { sheets: AsistenSheet[]; email: string }) {
  return (
    <section aria-labelledby="sheet">
      <BlockTitle
        id="sheet"
        sub="Semua Google Sheet yang dipakai asisten. Perubahan hanya bisa diminta admin lewat chat pribadi, dan baru disimpan setelah dibalas “ya”. Sheet aplikasi punya aturannya sendiri."
        aside={sheets.length ? <ActionForm action={checkSheetsAction} submitLabel="Cek akses" pendingLabel="Mengecek…" variant="secondary" layout="button" /> : null}
      >
        Google Sheet
      </BlockTitle>
      <div className="space-y-3">
        <Panel className="overflow-hidden">
          <p className="px-4 py-3.5 text-[0.95rem] wrap-anywhere text-muted sm:px-6">
            Bagikan setiap sheet ke <span className="font-medium text-ink select-all">{email || "akun layanan Google situs ini"}</span>: sebagai Viewer bila hanya dibaca, Editor bila boleh diubah.
          </p>
          {sheets.length ? (
            <ul className="divide-y divide-line border-t border-line">
              {sheets.map((s) => (
                <SheetItem key={s.nama} sheet={s} />
              ))}
            </ul>
          ) : (
            <p className="border-t border-line px-4 py-4 text-[0.95rem] text-muted sm:px-6">Belum ada. Tambahkan yang pertama di bawah.</p>
          )}
        </Panel>
        <FormCard title="Tambah sheet" description="Asisten langsung mengecek apakah sheetnya bisa dibuka.">
          <ActionForm action={saveSheetAction} submitLabel="Tambah" pendingLabel="Mengecek…" layout="footer" resetOnSuccess>
            <SheetFields />
          </ActionForm>
        </FormCard>
      </div>
    </section>
  );
}

function access(s: AsistenSheet) {
  if (s.status === "") return <State tone="off">Belum dicek</State>;
  if (s.status === "tidak") return <State tone="late">Belum bisa dibuka</State>;
  if (s.akses === "ubah" && s.status === "baca") return <State tone="wait">Baru bisa dibaca</State>;
  if (s.jenis === "aplikasi") return s.status === "baca" ? <State tone="wait">Baru bisa dibaca</State> : <State tone="ok">Punya alat sendiri</State>;
  return <State tone="ok">{s.akses === "ubah" ? "Baca dan ubah" : "Hanya baca"}</State>;
}

function SheetItem({ sheet: s }: { sheet: AsistenSheet }) {
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 hover:bg-well/70 focus-visible:outline-offset-[-2px] sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 gap-x-6 gap-y-1 md:grid-cols-[minmax(0,1fr)_11rem]">
            <span className="min-w-0">
              <span className="block font-semibold wrap-anywhere text-ink">{s.nama}</span>
              <span className="block text-sm wrap-anywhere text-muted">
                {s.jenis === "aplikasi" ? "Sheet aplikasi" : SIAPA[s.siapa]}
                {s.untuk ? ` · ${s.untuk}` : s.jenis !== "umum" ? ` · ${JENIS_LABEL[s.jenis]}` : ""}
              </span>
            </span>
            <span className="md:text-right">{access(s)}</span>
          </span>
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none">
            <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
          </svg>
        </summary>
        <div className="border-t border-line bg-well/40 px-4 py-4 sm:px-6">
          <p className="mb-4 text-sm text-muted">
            {s.status ? (
              <>
                Akses akun aplikasi: <span className="font-medium text-ink">{STATUS_LABEL[s.status]}</span>, dicek <span className="tabular">{formatInTimeZone(s.dicek_pada)}</span>.{" "}
                {s.status === "tidak" ? "Periksa linknya, dan bagikan sheetnya ke akun di atas. " : s.status === "baca" && (s.akses === "ubah" || s.jenis === "aplikasi") ? "Supaya bisa diubah, bagikan sebagai Editor. " : s.status === "ubah" && s.akses === "baca" && s.jenis !== "aplikasi" ? "Asisten tetap hanya membaca. " : ""}
              </>
            ) : (
              "Aksesnya belum dicek. "
            )}
            <TextLink href={s.link} external>
              Buka sheet
            </TextLink>
          </p>
          {s.jenis === "aplikasi" ? (
            <p className="text-sm text-muted">Data aplikasi sendiri, jadi selalu ada di daftar dan tidak dibuka seperti tabel biasa. Asisten memakainya lewat alat khusus dengan aturannya sendiri.</p>
          ) : (
            <>
              <ActionForm action={saveSheetAction} submitLabel="Simpan" pendingLabel="Mengecek…">
                <input type="hidden" name="sekarang" value={s.nama} />
                <SheetFields sheet={s} />
              </ActionForm>
              <div className="mt-4 border-t border-line pt-4">
                <ActionForm action={deleteSheetAction} submitLabel="Hapus dari daftar" pendingLabel="Menghapus…" variant="danger" layout="button" confirmText={`Hapus ${s.nama} dari daftar? Isi Google Sheet-nya tidak berubah.`}>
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

function SheetFields({ sheet: s }: { sheet?: AsistenSheet }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Nama" hint="Sebutannya di chat, mis. “Kas kelompok”.">
        <input name="nama" required maxLength={80} defaultValue={s?.nama} className={inputCls} />
      </Field>
      <Field label="Jenis" hint="Jadwal pengajar dan absensi punya susunan khusus; selain itu pilih tabel biasa.">
        <select name="jenis" defaultValue={s?.jenis ?? "umum"} className={inputCls}>
          {(Object.keys(JENIS_LABEL) as SheetJenis[]).filter((k) => k !== "aplikasi").map((k) => (
            <option key={k} value={k}>
              {JENIS_LABEL[k][0].toUpperCase() + JENIS_LABEL[k].slice(1)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Link Google Sheet" className="sm:col-span-2">
        <input name="link" required defaultValue={s?.link} className={inputCls} placeholder="https://docs.google.com/spreadsheets/d/…" />
      </Field>
      <Field label="Isinya apa" optional className="sm:col-span-2" hint="Supaya asisten tahu kapan membukanya, mis. “Pemasukan dan pengeluaran kas, satu tab per bulan”.">
        <input name="untuk" maxLength={300} defaultValue={s?.untuk} className={inputCls} />
      </Field>
      <Field label="Siapa yang boleh bertanya" hint="Absensi selalu untuk admin saja.">
        <select name="siapa" defaultValue={s?.siapa ?? "admin"} className={inputCls}>
          {(Object.keys(SIAPA) as AsistenSheet["siapa"][]).map((k) => (
            <option key={k} value={k}>
              {SIAPA[k]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Asisten boleh" hint="Mengubah hanya atas permintaan admin.">
        <select name="akses" defaultValue={s?.akses ?? "baca"} className={inputCls}>
          <option value="baca">Hanya membaca</option>
          <option value="ubah">Membaca dan mengubah</option>
        </select>
      </Field>
    </div>
  );
}
