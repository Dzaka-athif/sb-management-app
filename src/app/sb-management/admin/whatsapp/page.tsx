import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { WhatsAppConsole } from "@/components/whatsapp/WhatsAppConsole";

/** The link announcement sends its messages one by one after the button press. */
export const maxDuration = 300;

export const metadata = { title: "WhatsApp" };

export default function SewaWhatsAppPage() {
  return (
    <>
      <PageTitle sub="Bot sewa: pengingat, kuitansi dan bukti bayar dari penyewa.">WhatsApp</PageTitle>
      <Suspense fallback={<Skeleton rows={6} />}>
        <WhatsAppConsole section="sewa" />
      </Suspense>
    </>
  );
}
