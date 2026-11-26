import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { messageCatalog, type CatalogEntry, type CatalogSection } from "@/lib/whatsapp/catalog";

export const metadata = { title: "Pesan otomatis" };

const SECTIONS: { key: CatalogSection; title: string; sub: string }[] = [
  { key: "sewa", title: "Rumah Sabilillah", sub: "Ke penyewa, pengurus dan penerima notifikasi bayar." },
  { key: "piket", title: "Piket & Pengumuman", sub: "Ke petugas piket, khotib, muadzin dan pengurus." },
];

export default function MessagesPage() {
  return (
    <>
      <PageTitle sub="Semua pesan yang dikirim bot. Buka satu pesan untuk melihat contohnya; bagian bergaris diisi otomatis.">Pesan otomatis</PageTitle>
      <Suspense fallback={<Skeleton rows={6} />}>
        <Catalog />
      </Suspense>
    </>
  );
}

async function Catalog() {
  await requireAdmin();
  const catalog = messageCatalog();
  return (
    <>
      <div className="space-y-10">
        {SECTIONS.map((sec) => {
          const entries = catalog.filter((e) => e.section === sec.key);
          return (
            <section key={sec.key} aria-labelledby={`sec-${sec.key}`}>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <div>
                  <h2 id={`sec-${sec.key}`} className="text-lg font-bold text-sampul">
                    {sec.title}
                  </h2>
                  <p className="mt-0.5 text-[0.95rem] text-muted">{sec.sub}</p>
                </div>
                <span className="shrink-0 text-sm text-muted">
                  <span className="tabular text-figure">{entries.length}</span> pesan
                </span>
              </div>
              <ul className="sheet divide-y divide-line overflow-hidden">
                {entries.map((e) => (
                  <MessageRow key={e.key} entry={e} />
                ))}
              </ul>
            </section>
          );
        })}
        <p className="max-w-[70ch] text-[0.95rem] text-muted">
          Lewat Kirimi, tombol di bawah pesan dikirim sebagai link yang ditulis lengkap atau pilihan &ldquo;Balas dengan angka&rdquo;. Teksnya diatur di kode
          aplikasi; minta perubahan ke pengurus teknis.
        </p>
      </div>
    </>
  );
}

function MessageRow({ entry }: { entry: CatalogEntry }) {
  const langs = entry.versions.map((v) => v.lang);
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3 px-4 py-3.5 hover:bg-paper/60 sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="block font-semibold text-ink">{entry.label}</span>
            <span className="mt-0.5 block text-[0.95rem] text-muted">
              Ke {entry.to.charAt(0).toLowerCase() + entry.to.slice(1)} · {entry.when.charAt(0).toLowerCase() + entry.when.slice(1)}
            </span>
          </span>
          <span className="mt-0.5 flex shrink-0 items-center gap-2">
            {langs.map((l) => (
              <span key={l} className="rounded-[4px] bg-paper px-1.5 py-0.5 text-xs font-semibold tracking-wide text-ink-2 uppercase ring-1 ring-line-strong ring-inset">
                {l}
              </span>
            ))}
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none">
              <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
            </svg>
          </span>
        </summary>
        <div className="grid gap-4 border-t border-line bg-paper px-4 py-4 sm:px-6 lg:grid-cols-2">
          {entry.versions.map((v) => (
            <figure key={v.lang} className="min-w-0">
              {entry.versions.length > 1 ? (
                <figcaption className="mb-1.5 text-sm font-semibold text-ink-2">{v.lang === "en" ? "English" : "Bahasa Indonesia"}</figcaption>
              ) : null}
              <div className="rounded-md border border-line bg-slip px-3.5 py-3 text-[0.95rem] leading-relaxed whitespace-pre-line text-ink">
                {v.segments.map((s, i) =>
                  s.value ? (
                    <span key={i} className="font-semibold text-figure underline decoration-figure/40 decoration-dashed underline-offset-4">
                      {s.text}
                    </span>
                  ) : (
                    <span key={i}>{s.text}</span>
                  ),
                )}
              </div>
              {entry.buttons.length ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-muted">
                  <span>Tombol:</span>
                  {entry.buttons.map((b) => (
                    <span key={b} className="rounded-[4px] bg-slip px-2 py-0.5 font-semibold text-sampul ring-1 ring-line-strong ring-inset">
                      {b}
                    </span>
                  ))}
                </div>
              ) : null}
            </figure>
          ))}
        </div>
      </details>
    </li>
  );
}
