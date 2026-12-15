import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { isPrivateChatId, type AsistenLogEntry } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { ActivityList } from "./ActivityList";

export const metadata = { title: "Aktivitas" };

/** The filters above the list: everything, or only what did not get an answer. */
const FILTERS = [
  { key: "", label: "Semua", match: () => true },
  { key: "masalah", label: "Gagal atau ditolak", match: (l: AsistenLogEntry) => l.status !== "ok" && l.status !== "demo" },
] as const;

export default function ActivityPage({ searchParams }: PageProps<"/asisten/aktivitas">) {
  return (
    <>
      <PageTitle sub="Setiap permintaan ke asisten dan jawabannya, terbaru di atas.">Aktivitas</PageTitle>
      <Suspense fallback={<Skeleton rows={6} />}>
        <Activity searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Activity({ searchParams }: { searchParams: PageProps<"/asisten/aktivitas">["searchParams"] }) {
  await requireAdmin();
  await connection();
  const [data, sp] = await Promise.all([readAsisten(), searchParams]);
  const current = FILTERS.find((f) => f.key === sp.tampil) ?? FILTERS[0];
  const name = (id: string) => (isPrivateChatId(id) ? "Chat pribadi" : data.groups.find((g) => g.id === id)?.nama || (id.endsWith("@g.us") ? id : "Coba asisten"));
  const shown = data.logs.filter(current.match);

  return (
    <div className="space-y-4">
      <nav aria-label="Saring" className="inline-flex rounded-md border border-line-strong bg-surface p-0.5">
        {FILTERS.map((f) => {
          const count = data.logs.filter(f.match).length;
          const on = f === current;
          return (
            <Link
              key={f.key}
              href={f.key ? `/asisten/aktivitas?tampil=${f.key}` : "/asisten/aktivitas"}
              aria-current={on ? "page" : undefined}
              className={`inline-flex min-h-10 items-center gap-2 rounded-[5px] px-3.5 text-[0.92rem] transition-colors ${
                on ? "bg-well font-semibold text-ink" : "font-medium text-muted hover:text-ink"
              }`}
            >
              {f.label}
              <span className="tabular text-muted">{count}</span>
            </Link>
          );
        })}
      </nav>
      <ActivityList all={shown} name={name} empty={current.key ? "Tidak ada: semua permintaan dijawab." : "Belum ada permintaan. Coba tanya asisten di grup, atau lewat Coba asisten."} />
    </div>
  );
}
