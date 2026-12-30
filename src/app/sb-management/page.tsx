import { Suspense } from "react";
import { Overview } from "@/components/Overview";
import { T } from "@/components/Lang";
import { PageTitle, Skeleton } from "@/components/ui";
import { requireViewer } from "@/lib/auth";
import { getAllHistoryCached, getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { renterPath } from "@/lib/renter-link";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <>
          <PageTitle>
            <T id="Status sewa" en="Rent status" />
          </PageTitle>
          <Skeleton rows={6} />
        </>
      }
    >
      <RenterOverview />
    </Suspense>
  );
}

async function RenterOverview() {
  await requireViewer();
  const [snap, history] = await Promise.all([getSnapshotCached(), getAllHistoryCached()]);
  return <Overview snap={snap} history={history} today={todaySydney()} hrefOf={(id) => renterPath({ id })} />;
}
