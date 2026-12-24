import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { isPrivateChatId, type AsistenLogEntry } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { ActivityList, isTry } from "./ActivityList";
import { PlaceSelect } from "./PlaceSelect";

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
  const groupName = (id: string) => data.groups.find((g) => g.id === id)?.nama || "Grup tanpa nama";
  const name = (id: string) => (isPrivateChatId(id) ? "Chat pribadi" : id.endsWith("@g.us") ? groupName(id) : "Coba asisten");

  // Where a request came from: a group, a private chat, or the website.
  const placeOf = (l: AsistenLogEntry) => (isTry(l) || !l.grup_id.endsWith("@g.us") ? (isPrivateChatId(l.grup_id) ? "pribadi" : "coba") : l.grup_id);
  const counts = new Map<string, number>();
  for (const l of data.logs) counts.set(placeOf(l), (counts.get(placeOf(l)) ?? 0) + 1);
  const places = [
    { value: "", label: `Semua tempat (${data.logs.length})` },
    ...[...counts.entries()]
      .filter(([k]) => k.endsWith("@g.us"))
      .sort((a, b) => groupName(a[0]).localeCompare(groupName(b[0])))
      .map(([k, c]) => ({ value: k, label: `${groupName(k)} (${c})` })),
    ...(counts.get("pribadi") ? [{ value: "pribadi", label: `Chat pribadi (${counts.get("pribadi")})` }] : []),
    ...(counts.get("coba") ? [{ value: "coba", label: `Coba asisten (${counts.get("coba")})` }] : []),
  ];
  const place = typeof sp.dari === "string" && places.some((p) => p.value === sp.dari) ? sp.dari : "";
  const inPlace = data.logs.filter((l) => !place || placeOf(l) === place);
  const shown = inPlace.filter(current.match);
  const href = (key: string) => {
    const p = new URLSearchParams();
    if (key) p.set("tampil", key);
    if (place) p.set("dari", place);
    return p.size ? `/asisten/aktivitas?${p}` : "/asisten/aktivitas";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Saring menurut hasil" className="inline-flex self-start rounded-md border border-line-strong bg-surface p-0.5">
          {FILTERS.map((f) => {
            const count = inPlace.filter(f.match).length;
            const on = f === current;
            return (
              <Link
                key={f.key}
                href={href(f.key)}
                scroll={false}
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
        <PlaceSelect options={places} value={place} base={current.key ? `tampil=${current.key}` : ""} />
      </div>
      <ActivityList
        all={shown}
        name={place && place.endsWith("@g.us") ? (id) => (id === place ? "" : name(id)) : name}
        empty={current.key ? "Tidak ada: semua permintaan dijawab." : "Belum ada permintaan. Coba tanya asisten di grup, atau lewat Coba asisten."}
      />
    </div>
  );
}
