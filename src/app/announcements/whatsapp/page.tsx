import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { WhatsAppConsole } from "@/components/whatsapp/WhatsAppConsole";

export const metadata = { title: "WhatsApp" };

export default function PiketWhatsAppPage() {
  return (
    <>
      <PageTitle sub="Bot pengingat: pesan pribadi ke petugas, khotib dan muadzin, dan pengumuman ke grup.">WhatsApp</PageTitle>
      <Suspense fallback={<Skeleton rows={6} />}>
        <WhatsAppConsole section="piket" />
      </Suspense>
    </>
  );
}
