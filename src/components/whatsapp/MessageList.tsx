import { T } from "@/components/Lang";
import { messageCatalog, type CatalogEntry, type CatalogSection } from "@/lib/whatsapp/catalog";

/** One section's automated messages as a ruled sheet; each row opens to an example. */
export function MessageList({ section }: { section: CatalogSection }) {
  const entries = messageCatalog().filter((e) => e.section === section);
  return (
    <ul className="sheet divide-y divide-line overflow-hidden">
      {entries.map((e) => (
        <MessageRow key={e.key} entry={e} />
      ))}
    </ul>
  );
}

function MessageRow({ entry }: { entry: CatalogEntry }) {
  const [to, toEn] = entry.to;
  const langs = entry.versions.map((v) => v.lang);
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3 px-4 py-3.5 hover:bg-well/60 sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="block font-semibold text-ink">
              <T id={entry.label[0]} en={entry.label[1]} />
            </span>
            <span className="mt-0.5 block text-[0.95rem] text-muted">
              <T id={`Ke ${to.charAt(0).toLowerCase() + to.slice(1)} · ${entry.when[0]}`} en={`To ${toEn} · ${entry.when[1]}`} />
            </span>
          </span>
          <span className="mt-0.5 flex shrink-0 items-center gap-2">
            {langs.map((l) => (
              <span key={l} className="rounded-[4px] bg-well px-1.5 py-0.5 text-xs font-semibold tracking-wide text-ink-2 uppercase ring-1 ring-line-strong ring-inset">
                {l}
              </span>
            ))}
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none">
              <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
            </svg>
          </span>
        </summary>
        <div className="grid gap-4 border-t border-line bg-well px-4 py-4 sm:px-6 lg:grid-cols-2">
          {entry.versions.map((v) => (
            <figure key={v.lang} className="min-w-0">
              {entry.versions.length > 1 ? (
                <figcaption className="mb-1.5 text-sm font-semibold text-ink-2">{v.lang === "en" ? "English" : "Bahasa Indonesia"}</figcaption>
              ) : null}
              <div lang={v.lang} className="rounded-md border border-line bg-surface px-3.5 py-3 text-[0.95rem] leading-relaxed whitespace-pre-line text-ink">
                {v.segments.map((s, i) =>
                  s.value ? (
                    <span key={i} className="font-semibold text-ink underline decoration-ink/40 decoration-dashed underline-offset-4">
                      {s.text}
                    </span>
                  ) : (
                    <span key={i}>{s.text}</span>
                  ),
                )}
              </div>
              {entry.buttons.length ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-muted">
                  <span>
                    <T id="Tombol" en="Buttons" />:
                  </span>
                  {entry.buttons.map((b) => (
                    <span key={b} lang="id" className="rounded-[4px] bg-surface px-2 py-0.5 font-semibold text-ink ring-1 ring-line-strong ring-inset">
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
