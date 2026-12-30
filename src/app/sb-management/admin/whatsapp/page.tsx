import { Suspense } from "react";
import { T } from "@/components/Lang";
import { PageTitle, Skeleton } from "@/components/ui";
import { WhatsAppConsole } from "@/components/whatsapp/WhatsAppConsole";

/** The link announcement sends its messages one by one after the button press. */
export const maxDuration = 300;

export const metadata = { title: "WhatsApp" };

export default function SewaWhatsAppPage() {
  return (
    <>
      <PageTitle sub={<T id="Bot sewa: pengingat, kuitansi dan bukti bayar dari penyewa." en="The rent bot: reminders, receipts and transfer proofs from renters." />}>WhatsApp</PageTitle>
      <Suspense fallback={<Skeleton rows={6} />}>
        <WhatsAppConsole section="sewa" />
      </Suspense>
    </>
  );
}
